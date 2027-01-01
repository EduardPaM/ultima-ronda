// Multijugador en línea: el teléfono que crea la sala corre el motor y los demás se conectan a él.
// Usa la sala en vivo de la página (claude.use('room')):
//  - anfitrión -> todos: mensajes "v" con el estado, en trozos numerados. Si a alguien le falta uno, se repite.
//  - jugador -> anfitrión: su presencia lleva sus últimas jugadas numeradas, así ninguna se pierde.
const TOPIC = 'v', CHUNK = 2300;
const swap = s => s.replace(/["`]/g, c => c === '"' ? '`' : '"'); // evita que cada comilla se duplique al empaquetar
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => 'abcdefghjkmnpqrstuvwxyz'[b % 23]).join('');
const diff = (b, v) => { const o = {}, del = []; for (const k in v) if (JSON.stringify(v[k]) !== JSON.stringify(b[k])) o[k] = v[k]; for (const k in b) if (!(k in v)) del.push(k); return del.length ? { o, del } : { o }; };
const patch = (b, d) => { const r = { ...b, ...d.o }; (d.del || []).forEach(k => delete r[k]); return r; };

export async function connect() {
  if (!window.claude || !window.claude.use) return (await import('./relay.js')).connect();
  return Promise.race([window.claude.use('room').catch(() => null), new Promise(r => setTimeout(() => r(null), 15000))]);
}
// salas abiertas que se anuncian en el vestíbulo
export function watchRooms(room, cb, fail) {
  return room.onPeers(ch => { const m = new Map(); for (const p of ch.peers) { const s = p.presence && p.presence.sala; if (s && typeof s.c === 'string' && /^[a-z]{4}$/.test(s.c) && !p.sameTab) m.set(s.c, { c: s.c, n: String(s.n || '').slice(0, 14), k: +s.k || 1 }); } cb([...m.values()]); }, fail);
}

// ---------- quien crea la sala ----------
export async function host(room, me, hooks, saved) {
  const c = saved ? saved.c : room.code ? room.code() : code(), nr = await room.join(c), R = Engine.Room(), hs = saved ? saved.hs : code() + code(), owner = new Map(), seen = saved ? saved.seen : {};
  if (saved) R.load(saved.s); R.join(me.key, me.name, me.alc);
  let s = saved ? saved.n + 1 : 1, last = '', dirty = true, busy = false, sentAt = 0, savedAt = 0, savedSt = '', dead = false, rtt = 350, soon = 0, sent = null, echo = false;
  await nr.presence({ host: 1, hs });
  const info = () => room.presence({ sala: { c, n: me.name, k: R._S.players.filter(p => p.on).length } }).catch(() => {});
  const mine = () => hooks.view(JSON.parse(JSON.stringify(R.view(me.key, Date.now()))));
  async function push(again) {
    if (busy || dead) return; busy = true; dirty = echo = false; sentAt = Date.now();
    try {
      if (again && sent) { for (const m of sent) await nr.emit(TOPIC, m); busy = false; if (dirty) later(); return; } // repite los mismos trozos: a cada quien solo le falta completar los que perdió
      const now = Date.now(), base = JSON.parse(JSON.stringify(R.view('tv', now))), priv = {}; const n = ++s;
      for (const k of new Set([...owner.values()].map(o => o.k))) { if (k === 'tv') continue; const v = JSON.parse(JSON.stringify(R.view(k, now))), g = base.g && v.g ? diff(base.g, v.g) : v.g ? { o: v.g } : null, t = diff({ ...base, g: 0 }, { ...v, g: 0 }); priv[k] = { t, g, off: !v.g }; }
      const ack = {}; for (const [peer, o] of owner) { const id = o.k === 'tv' ? peer : o.k; if (seen[id]) ack[id] = seen[id]; }
      const txt = swap(JSON.stringify({ base, priv, ack })), parts = []; for (let i = 0; i < txt.length; i += CHUNK) parts.push(txt.slice(i, i + CHUNK));
      sent = parts.map((d, i) => ({ h: hs, s: n, i, n: parts.length, d })); for (const m of sent) await nr.emit(TOPIC, m);
    } catch (e) { if (e && e.code === 'not_permitted') { dead = true; hooks.fail('permiso'); } else if (e && ['revoked', 'not_granted', 'capability_disabled', 'capability_removed'].includes(e.code)) { dead = true; hooks.fail('fin'); } else dirty = true; }
    busy = false; if (dirty) later();
  }
  const later = () => { clearTimeout(soon); soon = setTimeout(step, 30); };
  function read(p) { // jugadas nuevas de un teléfono
    const q = p.presence || {}; if (p.sameTab || typeof q.k !== 'string' || q.k.length > 40 || !Array.isArray(q.out)) return;
    const prev = owner.get(p.peer), got = +q.got || 0; owner.set(p.peer, { k: q.k, got, tries: prev && prev.got === got ? prev.tries : 0 }); if (!prev) dirty = true; if (got === s && sentAt) rtt = rtt * .7 + Math.min(2000, Date.now() - sentAt) * .3;
    if (q.k !== 'tv') R._S.players.forEach(x => { if (x.key === q.k && !x.on) { x.on = true; } });
    const id = q.k === 'tv' ? p.peer : q.k;
    let fresh = false; for (const m of q.out) { if (!Array.isArray(m) || typeof m[0] !== 'number' || m[0] <= (seen[id] || 0) || typeof m[1] !== 'string') { if (Array.isArray(m) && m[0] <= (seen[id] || 0)) echo = true; continue; } seen[id] = m[0]; fresh = true; const d = m[2] && typeof m[2] === 'object' ? m[2] : {}; if (m[1] === 'join') { if (q.k !== 'tv') R.join(q.k, d.name, !!d.alc); } else if (m[1] === 'bye') R.leave(q.k); else R.msg(q.k, m[1], d, Date.now()); }
    if (fresh) dirty = true; // aunque la jugada no cambie nada, hay que confirmar que llegó
  }
  nr.onPeers(ch => { ch.left.forEach(p => { const o = owner.get(p.peer); owner.delete(p.peer); if (o && o.k !== 'tv' && ![...owner.values()].some(x => x.k === o.k)) R.leave(o.k); }); ch.joined.forEach(read); ch.updated.forEach(read); step(); }, () => { dead = true; hooks.fail('fin'); });
  nr.onConnection(ok => hooks.link(ok));
  function step() {
    if (dead) return;
    const now = Date.now(); R.tick(now); const st = R.stamp(); if (st !== last) { last = st; dirty = true; mine(); }
    const wait = Math.max(nr.via ? 450 : 1100, Math.min(nr.via ? 1300 : 2500, rtt * 2.2 + 120)), late = [...owner.values()].filter(o => o.got < s && now - sentAt > wait * Math.min(4, 1 + o.tries)); // alguien se perdió un trozo: se repite, cada vez con más calma
    if (dirty) { if (now - sentAt > (nr.via ? 45 : 130)) push(); else later(); } else if (echo && now - sentAt > (nr.via ? 200 : 900)) push(true); // repitió una jugada que ya tengo: no le llegó la confirmación
    else if (late.length) { late.forEach(o => o.tries++); push(true); }
    if (now - savedAt > 4000 && st !== savedSt) { savedAt = now; savedSt = st; info(); hooks.save({ c, hs, n: s, seen, s: R.save(), at: now }); }
  }
  const iv = setInterval(step, 100); step();
  return { code: c, dueno: true, via: nr.via, send: (t, d) => { R.msg(me.key, t, d || {}, Date.now()); step(); }, join: (name, alc) => { me.name = name; R.join(me.key, name, alc); step(); }, close: async () => { // elimina la sala: avisa varias veces por si algún mensaje se pierde
    dead = true; clearInterval(iv); hooks.save(null); room.presence({ sala: null }).catch(() => {});
    for (let i = 0; i < 4; i++) { nr.presence({ host: null, fin: 1 }).catch(() => {}); nr.emit(TOPIC, { fin: 1, h: hs }).catch(() => {}); await new Promise(r => setTimeout(r, 200)); }
    await nr.leave().catch(() => {});
  } };
}

// ---------- quien entra ----------
export async function guest(room, c, key, hooks) {
  const nr = await room.join(c); const self = nr.peers().find(p => p.sameTab), mine = self ? self.peer : ''; let n = Date.now() % 1e9 * 1000, out = [], got = 0, hs = null, parts = {}, gone = 0, boss = null, over = false;
  let z = 0, toldAt = 0, since = 0, tries = 0; const tell = () => { toldAt = Date.now(); return nr.presence({ k: key, out, got, z: ++z }).catch(() => {}); };
  const again = setInterval(() => { if (over) return clearInterval(again); if (out.length && Date.now() - toldAt > Math.min(nr.via ? 900 : 1600, (nr.via ? 380 : 900) * (1 + tries * .5))) { tries++; tell(); } }, 90); // insiste hasta que el anfitrión confirme
  nr.on(TOPIC, m => {
    const d = m.data; if (d && d.fin && m.peer === boss) return closed(); if (!d || typeof d.d !== 'string' || typeof d.s !== 'number' || !(d.n > 0 && d.n < 60)) return; const src = nr.peers().find(p => p.peer === m.peer); if (!src || !src.presence.host) return;
    if (d.h !== hs) { hs = d.h; got = 0; parts = {}; } if (d.s <= got) { if (Date.now() - toldAt > 350) tell(); return; } const p = parts[d.s] || (parts[d.s] = []); p[d.i] = d.d;
    if (Object.keys(p).length < d.n) return;
    let x; try { x = JSON.parse(swap(p.join(''))); } catch (e) { delete parts[d.s]; return; } got = d.s; for (const k in parts) if (+k <= got) delete parts[k]; const ok = x.ack && x.ack[key === 'tv' ? mine : key]; if (ok) { out = out.filter(m => m[0] > ok); if (!out.length) since = tries = 0; } tell();
    let v = x.base; if (key !== 'tv') { const q = x.priv[key]; if (!q) return; v = patch(x.base, q.t); v.g = q.off ? null : q.g ? patch(x.base.g || {}, q.g) : x.base.g; }
    hooks.view(v);
  }, () => hooks.fail('fin'));
  function closed() { if (over) return; over = true; clearInterval(iv); hooks.fail('cerrada'); nr.leave().catch(() => {}); }
  const look = () => { if (over) return; const b = nr.peers().find(p => p.presence && p.presence.host), h = !!b; if (b) boss = b.peer; else if (nr.peers().some(p => p.peer === boss && p.presence && p.presence.fin)) return closed(); if (h) { gone = 0; hooks.link(true); } else if (!gone) gone = Date.now(); else if (Date.now() - gone > 4000) hooks.link(false); };
  nr.onPeers(look, () => hooks.fail('fin')); const iv = setInterval(look, 1000); await tell();
  const send = (t, d) => { if (!out.length) { since = Date.now(); tries = 0; } out = [...out.slice(-7), [++n, t, d || {}]]; while (JSON.stringify(out).length > 3000 && out.length > 1) out.shift(); tell(); };
  return { code: c, send, pending: () => out.length ? Date.now() - since : 0, join: (name, alc) => send('join', { name, alc }), close: async () => { over = true; clearInterval(iv); send('bye'); await new Promise(r => setTimeout(r, 350)); await nr.leave().catch(() => {}); } };
}

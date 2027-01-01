// Salas sin cuenta: varios servicios públicos MQTT a la vez, con todo cifrado con el código de la sala.
// Ofrece la misma interfaz que claude.use('room'), así online.js no nota la diferencia.
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://mqtt.eclipseprojects.io:443/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const enc = new TextEncoder(), dec = new TextDecoder(), ABC = 'abcdefghjkmnpqrstuvwxyz';
const rnd = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => ABC[b % 23]).join('');
const list = () => { const q = /^(localhost|127\.)/.test(location.hostname) && /[?&]brokers=([^&]+)/.exec(location.search); return q ? decodeURIComponent(q[1]).split(',') : BROKERS; };

// ---------- cliente MQTT 3.1.1 mínimo (solo QoS 0) ----------
const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(type, ...parts) { let n = 0; for (const p of parts) n += p.length; const head = [type]; let r = n; do { let b = r % 128; r = r / 128 | 0; if (r) b |= 128; head.push(b); } while (r); const out = new Uint8Array(head.length + n); out.set(head); let at = head.length; for (const p of parts) { out.set(p, at); at += p.length; } return out; }
function mqtt(url, topic, got, state) {
  let ws, up = false, dead = false, tries = 0, ping = 0, heard = 0, buf = new Uint8Array(0);
  const open = () => {
    if (dead) return; try { ws = new WebSocket(url, 'mqtt'); } catch (e) { return; } const me = ws; ws.binaryType = 'arraybuffer'; buf = new Uint8Array(0); heard = Date.now();
    ws.onopen = () => ws.send(packet(0x10, str('MQTT'), [4, 2, 0, 40], str('ur' + rnd(18))));
    ws.onmessage = e => { heard = Date.now(); const a = new Uint8Array(e.data), b = new Uint8Array(buf.length + a.length); b.set(buf); b.set(a, buf.length); buf = b; read(); };
    ws.onclose = () => { if (me !== ws) return; clearInterval(ping); if (up) { up = false; state(); } if (!dead) setTimeout(open, Math.min(15000, 700 * 2 ** tries++)); };
    ws.onerror = () => {};
  };
  function read() {
    for (;;) {
      if (buf.length < 2) return; let n = 0, k = 1, m = 1, b; do { if (k >= buf.length) return; b = buf[k++]; n += (b & 127) * m; m *= 128; } while (b & 128 && k < 5); if (buf.length < k + n) return;
      const type = buf[0] >> 4, body = buf.slice(k, k + n); buf = buf.slice(k + n);
      if (type === 2) { if (body[1] !== 0) return ws.close(); ws.send(packet(0x82, [0, 1], str(topic), [0])); ping = setInterval(() => { if (Date.now() - heard > 50000) return ws.close(); if (ws.readyState === 1) ws.send(new Uint8Array([0xc0, 0])); }, 18000); }
      else if (type === 9) { up = true; tries = 0; state(); }
      else if (type === 3) { const t = body[0] << 8 | body[1]; got(body.slice(2 + t)); }
    }
  }
  open();
  return { get up() { return up; }, send: d => { if (up && ws.readyState === 1) ws.send(packet(0x30, str(topic), d)); }, wake: () => { if (!dead && ws && ws.readyState > 1) { tries = 0; open(); } }, close: () => { dead = true; clearInterval(ping); if (ws) ws.close(); } };
}

// ---------- sala ----------
const noop = () => () => {};
export function connect() { if (!crypto.subtle || !('WebSocket' in window)) return null; return { sinCuenta: true, code: () => rnd(6), presence: async () => {}, onPeers: noop, join }; }
async function join(code) {
  const raw = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']), bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('ultima-ronda/1'), iterations: 120000 }, raw, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']), topic = 'ultimaronda/1/' + Array.from(bits.slice(32), b => b.toString(16).padStart(2, '0')).join('');
  const me = rnd(12), subs = {}, watch = [], links = []; let peers = [{ peer: me, presence: {}, sameTab: true, isMe: true, kind: 'viewer', by: null, guest: false, updatedAt: Date.now() }], seq = 0, timer = 0, dead = false, lastTick = Date.now(); const seen = new Map(), at = new Map();
  const all = list().map(u => mqtt(u, topic, got, () => { const c = all.some(x => x.up); links.forEach(f => f(c)); if (c) say(); }));
  const set = (nw, ch) => { peers = nw; const c = { peers, joined: [], left: [], updated: [], ...ch }; watch.forEach(f => f(c)); };
  async function put(o) { const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify({ ...o, p: me, n: ++seq })))), d = new Uint8Array(12 + ct.length); d.set(iv); d.set(ct, 12); all.forEach(b => b.send(d)); }
  const say = () => put({ t: 'pr', d: peers.find(p => p.sameTab).presence });
  async function got(d) {
    let m; try { m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12) }, key, d.slice(12)))); } catch (e) { return; }
    if (dead || !m || typeof m.p !== 'string' || m.p === me || typeof m.n !== 'number') return; let s = seen.get(m.p); if (!s) seen.set(m.p, s = { set: new Set(), pr: 0 }); if (s.set.has(m.n)) return; s.set.add(m.n); if (s.set.size > 400) s.set.delete(s.set.values().next().value); at.set(m.p, Date.now());
    const old = peers.find(p => p.peer === m.p);
    if (m.t === 'bye') { if (old) set(peers.filter(p => p !== old), { left: [old] }); return; }
    if (m.t === 'pr') { if (m.n < s.pr || !m.d || typeof m.d !== 'object') return; s.pr = m.n; if (old && JSON.stringify(old.presence) === JSON.stringify(m.d)) return; const nw = { peer: m.p, presence: m.d, sameTab: false, isMe: false, kind: 'viewer', by: null, guest: true, updatedAt: Date.now() }; if (old) set(peers.map(p => p === old ? nw : p), { updated: [nw] }); else { set([...peers, nw], { joined: [nw] }); setTimeout(say, Math.random() * 250); } }
    else if (m.t === 'ev') (subs[m.k] || []).forEach(f => f({ topic: m.k, data: m.d, peer: m.p, sameTab: false, isMe: false, kind: 'viewer', by: null, guest: true }));
  }
  const iv = setInterval(() => { // latido y limpieza; si el teléfono estuvo dormido, da tiempo a que todos vuelvan a hablar
    const now = Date.now(); if (now - lastTick > 6000) { at.forEach((v, k) => at.set(k, now)); all.forEach(b => b.wake()); } lastTick = now; say(); const gone = peers.filter(p => !p.sameTab && now - (at.get(p.peer) || 0) > 13000); if (gone.length) set(peers.filter(p => !gone.includes(p)), { left: gone });
  }, 3000);
  const wake = () => { if (!document.hidden) { all.forEach(b => b.wake()); say(); } }, bye = () => put({ t: 'bye' }); document.addEventListener('visibilitychange', wake); addEventListener('online', wake); addEventListener('pagehide', bye);
  await new Promise((ok, no) => { const t0 = Date.now(), w = setInterval(() => { if (all.some(b => b.up)) { clearInterval(w); setTimeout(ok, 250); } else if (Date.now() - t0 > 14000) { clearInterval(w); end(); no(Object.assign(new Error('sin servicio'), { code: 'sin_servicio' })); } }, 60); });
  function end() { dead = true; clearInterval(iv); document.removeEventListener('visibilitychange', wake); removeEventListener('online', wake); removeEventListener('pagehide', bye); all.forEach(b => b.close()); }
  return {
    name: code, emit: (k, d) => put({ t: 'ev', k, d }), on: (k, f) => { (subs[k] = subs[k] || []).push(f); return () => {}; },
    presence: async p => { const m = peers.find(x => x.sameTab), pr = { ...m.presence, ...p }; for (const k in pr) if (pr[k] === null) delete pr[k]; peers = peers.map(x => x === m ? { ...m, presence: pr } : x); clearTimeout(timer); timer = setTimeout(say, 12); },
    peers: () => peers, onPeers: f => { watch.push(f); queueMicrotask(() => f({ peers, joined: peers, left: [], updated: [] })); return () => {}; }, connected: () => all.some(b => b.up), onConnection: f => { links.push(f); queueMicrotask(() => f(all.some(b => b.up))); return () => {}; },
    leave: async () => { await bye(); setTimeout(end, 200); }, via: () => all.map(b => b.up)
  };
}

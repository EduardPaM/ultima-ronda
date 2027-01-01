// Pantalla: dibuja el estado que manda el motor y envía lo que toca cada persona.
const $ = id => document.getElementById(id), HOST = document.documentElement.dataset.net === 'lan', SOLO = /[?&]solo/.test(location.search), LAN = HOST && !SOLO;
let TV = LAN && location.pathname === '/tv'; // en línea, un teléfono o computadora puede volverse la mesa
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }, ses(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) {} } };
const each = (a, f) => a.map(f).join(''), un = (n, a, b) => n + ' ' + (n === 1 ? a : b);
let V = null, prev = null, off = 0, lastEv = -1, info = null, connected = !LAN;
const ui = { sheet: null, sel: null, item: null, j: null, reveal: false, cover: null, name: store.get('ur-nombre') || '', alc: store.get('ur-alc') !== '0', joining: false };
const P = id => V.players.find(p => p.id === id) || { id, name: '—', c: 13, on: false, sips: 0, score: 0, alc: true };
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1];
const nm = id => esc(P(id).name), now = () => Date.now() + off;
if (TV) document.body.classList.add('tv');

const GAMES = {
  ruleta: { n: 'Ruleta', min: 2, t: 'Una escopeta, cartuchos vivos y de salva, y objetos para hacer trampa. Gana quien quede en pie.', r: ['Al recargar se ve cuántos cartuchos hay de cada tipo, pero no el orden.', 'En tu turno usas los objetos que quieras y disparas a alguien o a ti.', 'Si te disparas y era de salva, sigues jugando.', 'Si te dan, bebes. Si fallas contra otro, bebes 1. Si quedas fuera, apuestas en cada disparo.'] },
  cartas: { n: 'Última carta', min: 2, t: 'Descarta por color o número hasta quedarte sin cartas. Con cartas nuevas para beber y fregar a los demás.', r: ['En tu turno echas una carta del mismo color, número o símbolo. Si no tienes, robas una.', 'Con un +2 o un +4 encima puedes robar todo, o beber y robar solo la mitad.', 'Al quedarte con una carta, toca ¡Última! antes de que te atrapen: son 2 cartas y 1 trago.', 'Gana quien se queda sin cartas y reparte 5 tragos. Los demás beben según lo que les quedó.'] },
  charadas: { n: 'Charadas', min: 4, t: 'Por equipos, contra el reloj. Solo quien actúa ve la palabra.', r: ['Cada acierto suma un punto. Se puede pasar hasta 3 veces.', 'Cero aciertos: bebe todo tu equipo. Uno o dos: bebes tú. Tres o más: beben los rivales.'] },
  impostor: { n: 'Impostor', min: 3, t: 'Todos ven la misma palabra, menos quien es impostor. Descúbranlo hablando.', r: ['Por turnos, cada quien dice una pista de una sola palabra.', 'Después votan. Si cae el impostor, bebe 3. Si se escapa, los demás beben 2.'] },
  bomba: { n: 'La bomba', min: 3, t: 'Di algo de la categoría y pasa la bomba antes de que explote en tus manos.', r: ['No se repite. Si te quedas en blanco, la bomba se queda contigo.', 'A quien le explote bebe 3.'] },
  nunca: { n: 'Yo nunca', min: 2, t: 'Responde en secreto. Luego se sabe todo.', r: ['Quien sí lo ha hecho, bebe 1. Si eres la única persona, bebes 2.'] },
  probable: { n: '¿Quién es más probable?', min: 3, t: 'Voten en secreto por alguien del grupo.', r: ['Quien tenga más votos bebe uno por voto, máximo 3.'] }
};

// ---------- red o motor local ----------
let send, joinAs;
if (LAN) {
  let key = TV ? 'tv' : store.get('ur-clave');
  if (!key) { key = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join(''); store.set('ur-clave', key); }
  let ws, retry = 0, timer, greet = !!ui.name && store.get('ur-dentro') === '1';
  const open = () => {
    clearTimeout(timer);
    ws = new WebSocket(`ws://${location.host}/ws?k=${key}`); const me = ws;
    ws.onopen = () => { retry = 0; connected = true; ui.sync = 1; if (greet && !TV && store.get('ur-dentro') === '1') joinAs(ui.name, ui.alc); render(); };
    ws.onmessage = m => { if (me === ws) take(JSON.parse(m.data)); };
    ws.onclose = () => { if (me !== ws) return; connected = false; render(); timer = setTimeout(open, Math.min(3000, 300 * 2 ** retry++)); };
  };
  send = (t, d) => { if (ws.readyState === 1) ws.send(JSON.stringify({ t, d })); };
  joinAs = (name, alc) => { greet = true; store.set('ur-dentro', '1'); send('join', { name, alc }); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ws.readyState > 1) { retry = 0; open(); } });
  open();
  fetch('info').then(r => r.json()).then(i => { info = i; render(); }).catch(() => {});
} else if (SOLO || store.ses('ur-modo') === 'solo') startSolo();
else { ui.menu = 'como'; send = () => {}; joinAs = () => {}; if (['linea', 'crear'].includes(store.ses('ur-modo'))) { ui.auto = store.ses('ur-modo') === 'crear'; store.ses('ur-modo', ''); queueMicrotask(goOnline); } else if (/^#sala=[a-z]{4,8}$/.test(location.hash)) queueMicrotask(goOnline); }

function startSolo() {
  ui.menu = null; if (ui.solo) return render(); ui.solo = true; // volver desde la portada no borra el grupo
  const R = Engine.Room(); R.setHot(true); let last = '', n = 0, seat = null;
  const push = () => { const a = R.actor(); if (a && R.keyOf(a)) seat = R.keyOf(a); if (!seat || !R._S.players.some(p => p.key === seat)) seat = R._S.players[0] ? R._S.players[0].key : null; take(JSON.parse(JSON.stringify(R.view(seat, Date.now())))); };
  const keep = () => store.set('ur-grupo', JSON.stringify(R._S.players.map(p => p.name)));
  const step = () => { R.tick(Date.now()); const s = R.stamp(); if (s !== last) { last = s; push(); } };
  send = (t, d) => { R.msg(seat, t, d, Date.now()); if (t === 'room:kick') keep(); step(); };
  joinAs = (name, alc) => { const id = R.join('k' + ++n, name, alc), l = id && soloLooks()[name.trim()]; if (l) R.msg('k' + n, 'look', { look: l }, Date.now()); keep(); step(); };
  setInterval(step, 100);
  queueMicrotask(() => { let g = []; try { g = JSON.parse(store.get('ur-grupo') || '[]'); } catch (e) {} if (g.length) g.forEach(x => joinAs(String(x), true)); else push(); });
}

// ---------- en línea ----------
let net = null, lobbyRoom = null, O = null;
const SAVE = 'ur-sala', hooks = {
  view: v => { ui.menu = null; connected = true; take(v); }, link: ok => { if (ok === connected || ui.menu) return; connected = ok; render(); },
  fail: w => { ui.menu = 'falla'; ui.falla = w; render(); }, save: d => { try { d ? localStorage.setItem(SAVE, JSON.stringify(d)) : localStorage.removeItem(SAVE); } catch (e) {} }
};
const myKey = () => { let k = store.get('ur-clave'); if (!k) { k = Array.from(crypto.getRandomValues(new Uint8Array(9)), b => b.toString(16).padStart(2, '0')).join(''); store.set('ur-clave', k); } return k; };
const cleanUrl = () => { try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {} };
const inviteUrl = () => location.origin + location.pathname + '#sala=' + ui.code;
const hashRoom = () => (/^#sala=([a-z]{4,8})$/.exec(location.hash) || [])[1] || null;
addEventListener('hashchange', () => { if (Back.skipHash) { Back.skipHash = false; return; } if (hashRoom() && !net) { ui.cod = hashRoom(); goOnline(); } });
async function goOnline() {
  ui.menu = 'busca'; render(); O = O || await import('./online.js'); lobbyRoom = lobbyRoom || await O.connect(); if (ui.menu !== 'busca') return;
  if (!lobbyRoom) { ui.menu = 'falla'; ui.falla = 'cuenta'; return render(); }
  if (!ui.watch) { ui.watch = true; O.watchRooms(lobbyRoom, l => { ui.salas = l; if (ui.menu === 'salas') render(); }, () => hooks.fail('cuenta')); }
  try { const d = JSON.parse(localStorage.getItem(SAVE)); ui.vieja = d && Date.now() - d.at < 6 * 36e5 ? d : null; } catch (e) { ui.vieja = null; }
  ui.sinCuenta = !!lobbyRoom.sinCuenta; ui.cod = ui.cod || hashRoom(); ui.menu = 'salas'; render(); if (ui.auto) { ui.auto = false; if (ui.name) openRoom('crear'); }
}
// sale de la sala (o la elimina, si este teléfono la creó) y deja la página limpia
async function quit(next) {
  const n = net; if (!n || ui.yendo) return; ui.yendo = true; ui.menu = 'busca'; render(); await n.close(); cleanUrl(); store.ses('ur-modo', next); location.reload();
}
async function openRoom(how, c) { // how: crear, seguir, entrar o mesa
  const n = ($('name') ? $('name').value : ui.name).trim().slice(0, 14); if (how !== 'mesa' && !n) { toast('Escribe tu nombre primero'); return $('name') && $('name').focus(); }
  V = prev = null; lastEv = -1; if (n) { ui.name = n; store.set('ur-nombre', n); } const old = how === 'seguir' ? ui.vieja : null; ui.menu = 'busca'; render();
  try {
    if (how === 'crear' || how === 'seguir') net = await O.host(lobbyRoom, { key: myKey(), name: n, alc: ui.alc }, hooks, old);
    else { if (how === 'mesa') { TV = true; document.body.classList.add('tv'); } net = await O.guest(lobbyRoom, c, how === 'mesa' ? 'tv' : myKey(), hooks); ui.espera = setTimeout(() => { if (ui.menu === 'busca') hooks.fail('sala'); }, 14000); if (how === 'entrar') net.join(n, ui.alc); }
    ui.code = net.code; send = net.send; joinAs = net.join;
    if (how === 'crear') ui.sheet = 'invitar'; // quien crea la sala ve primero el código
    if (V) render();
  } catch (e) { hooks.fail(e && e.code === 'sin_servicio' ? 'red' : e && e.code === 'not_permitted' ? 'cuenta' : 'sala'); }
}

// ---------- vestidor ----------
const faces = new Map(); let faceQ = [], faceOn = false, faceBad = false, W3 = null;
const ward = () => W3 || (W3 = import('./wardrobe.js'));
function face(a, view = 'busto', size = 48) { // retrato ya hecho, o null mientras se dibuja
  const k = Looks.str(a) + view; if (faces.has(k)) return faces.get(k); if (!faceBad && !faceQ.some(q => q.k === k)) { faceQ.push({ k, a: a.slice(), view, size }); faceGo(); } return null;
}
async function faceGo() {
  if (faceOn) return; faceOn = true; let t = performance.now();
  try { const w = await ward(); while (faceQ.length) { const q = faceQ.shift(); if (!faces.has(q.k)) faces.set(q.k, await w.portrait(q.a, q.size, q.view)); if (faces.size > 400) faces.delete(faces.keys().next().value); if (performance.now() - t > 220) { render(); t = performance.now(); } await new Promise(r => requestAnimationFrame(() => setTimeout(r))); } } catch (e) { console.warn('Sin retratos:', e); faceBad = true; faceQ = []; }
  faceOn = false; render();
}
const plain = Art.avatar; Art.avatar = p => { if (Looks.isBase(p) || p.look === Looks.str(Looks.base(p.c))) return plain(p); const u = face(Looks.parse(p.look)); return u ? `<img src="${u}" class="av" alt="" draggable="false">` : plain(p); };
ui.look = Looks.parse(store.get('ur-look')) ? store.get('ur-look') : null;
const soloLooks = () => { try { return JSON.parse(store.get('ur-looks') || '{}') || {}; } catch (e) { return {}; } };
let vest = null, lookSent = 0;
function syncLook() { // si el motor no tiene mi aspecto (recién entré o se reinició), se lo mando
  if (!V || V.hot || !V.me || V.me === 'tv' || !ui.look || P(V.me).look === ui.look || Date.now() - lookSent < 1500) return; lookSent = Date.now(); send('look', { look: ui.look });
}
function vestTick() { // enciende la vista previa al abrir y guarda al cerrar
  const open = ui.sheet === 'vestidor' && !ui.menu, c = $('maniqui');
  if (open && c && !vest) { const v = vest = { stop: null, dead: false }; ward().then(w => w.preview(c, () => ui.vl, () => Looks.PARTS[ui.vtab].k === 'capa')).then(f => { if (v.dead) return f(); v.stop = f; const e = document.querySelector('.maniqui'); if (e) e.classList.add('ya'); ui.vya = true; }).catch(e => { console.warn(e); faceBad = true; render(); }); }
  else if (!open && vest) {
    vest.dead = true; if (vest.stop) vest.stop(); vest = null; ui.vya = false; faceQ = faceQ.filter(q => q.view === 'busto' && V && V.players.some(p => p.look && q.k.startsWith(p.look))); const k = Looks.str(ui.vl); if (!V) return;
    if (V.hot) { const m = soloLooks(); m[P(ui.vp).name] = k; store.set('ur-looks', JSON.stringify(m)); send('look', { pid: ui.vp, look: k }); } else { ui.look = k; store.set('ur-look', k); lookSent = Date.now(); send('look', { look: k }); }
  }
}
function vestUI() {
  const L = Looks.PARTS, a = ui.vl, t = ui.vtab, p = L[t], sw = (i, big) => `<div class="tonos ${big ? 'big' : ''}">${each(L[i].h.map((h, v) => [h, v]), ([h, v]) => `<button aria-label="${v ? 'Color ' + v : 'Original'}" aria-pressed="${a[i] === v}" ${h ? `style="background:${h}"` : 'class="orig"'} ${T('ui:vset', [i, v])}></button>`)}</div>`, calvo = t === 4 && ![0, 3, 4, 6].includes(a[0]);
  const view = p.k === 'capa' ? 'espalda' : p.k === 'ropa' ? 'cuerpo' : 'busto';
  return `<div class="vest"><div class="maniqui ${ui.vya ? 'ya' : ''}"><canvas id="maniqui" width="150" height="190" aria-label="Tu personaje, arrastra para girarlo"></canvas><span class="abre">${faceBad ? 'Este teléfono no pudo abrir el vestidor' : 'Abriendo el vestidor'}</span><b>${nm(ui.vp)}</b><button class="mini" ${T('ui:vazar')}>Al azar</button></div>
    <div class="pest" role="tablist">${each(L.map((x, i) => [x, i]).filter(x => x[0].n), ([x, i]) => `<button role="tab" aria-selected="${t === i}" ${T('ui:vtab', i)}>${x.n}</button>`)}</div>
    <div class="percha">${p.o ? `<div class="ropas">${each(p.o.map((n, v) => [n, v]), ([n, v]) => { const b = a.slice(); b[t] = v; const u = face(b, view, 64); return `<button aria-pressed="${a[t] === v}" ${T('ui:vset', [t, v])}>${u ? `<img src="${u}" alt="">` : '<i class="hueco"></i>'}<span>${n}</span></button>`; })}</div>${p.c && a[t] ? `<p class="soft">Color</p>${sw(p.c)}` : p.c && p.k === 'ropa' ? `<p class="soft">Color</p>${sw(p.c)}` : ''}` : sw(t, true) + (calvo ? '<p class="soft">Este personaje no tiene pelo a la vista.</p>' : '')}</div>
    ${btn('Listo', 'ui:sheet', null, 'brass')}</div>`;
}

// ---------- app instalable (solo en la versión web) ----------
const WEB = document.documentElement.dataset.net === 'web', APP = { can: null, ios: WEB && /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone };
if (WEB) {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); APP.can = e; if (ui.menu) render(); });
  addEventListener('appinstalled', () => { APP.can = null; if (ui.menu) render(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => { // una versión nueva entra solo desde la portada, nunca a mitad de una partida
    const swap = w => { if (w && navigator.serviceWorker.controller && ui.menu === 'como') w.postMessage('ya'); }; swap(r.waiting); r.addEventListener('updatefound', () => { const w = r.installing; w.addEventListener('statechange', () => { if (w.state === 'installed') swap(w); }); });
    let once = !navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener('controllerchange', () => { if (!once && ui.menu === 'como') location.reload(); once = false; });
  }).catch(() => {});
}

// ---------- llega un estado nuevo ----------
let scene = null, sceneWait = null;
function take(v) {
  if (V && V.me && !v.me && !v.hot && !ui.sync && !TV) { store.set('ur-dentro', '0'); ui.sheet = null; owed = null; $('drink').innerHTML = ''; toast('Te expulsaron de la sala', '', 6000); }
  ui.sync = 0; prev = V; V = v; off = v.now - Date.now();
  if (lastEv < 0) lastEv = v.ev.length ? v.ev[v.ev.length - 1].id : 0;
  const fresh = v.ev.filter(e => e.id > lastEv); if (v.ev.length) lastEv = v.ev[v.ev.length - 1].id;
  const sig = x => x && x.game + '|' + (x.g ? [x.g.phase, x.g.turn, x.g.n, x.g.left].join() : '') + '|' + x.actor;
  if (sig(prev) !== sig(v)) { ui.reveal = false; if (!v.g || !prev || !prev.g || prev.g.turn !== v.g.turn || v.g.phase !== prev.g.phase) ui.card = ui.col = null; if (!v.g || v.g.phase !== 'turn' || (prev && prev.g && prev.g.turn !== v.g.turn)) { ui.sel = ui.item = ui.j = null; } }
  if (v.hot && v.game && v.game !== 'bomba' && v.actor && ui.seen !== v.actor && ['turn', 'ready', 'see', 'vote'].includes(v.g.phase)) ui.cover = v.actor;
  if (!v.game || !v.actor) { ui.cover = null; ui.seen = v.game ? ui.seen : null; }
  if (v.game && ['charadas', 'ruleta', 'cartas'].includes(v.game) && ui.cover && v.actor !== ui.cover) ui.cover = null;
  if (v.game && prev && !prev.game) ui.sheet = null;
  if (ui.espera2 && !(net && net.pending && net.pending())) { ui.espera2 = 0; document.body.classList.remove('espera'); }
  render(); syncLook(); fresh.forEach(happen);
}

let owed = null, tab = null; // tab: tragos por anunciar juntos
function happen(e) {
  if (scene && (V.game === 'ruleta' || (TV && V.game === 'cartas') || (TV && e.t === 'join'))) scene.event(e);
  FX.event(e, V, TV);
  const me = V.me, mine = !V.hot && !TV;
  switch (e.t) {
    case 'sip':
      if (mine && e.pid === me) { owed = { n: (owed && !owed.go ? owed.n : 0) + e.n, why: e.why }; setTimeout(drawDrink, V.game === 'ruleta' ? 900 : 250); }
      else if (!mine) { if (!tab) { tab = {}; setTimeout(() => { for (const n in tab) toast(`${list(tab[n])} ${tab[n].length > 1 ? 'beben' : 'bebe'} ${n}`, 'sip', 5000); tab = null; }, V.game === 'ruleta' ? 700 : 60); } (tab[e.n] = tab[e.n] || []).push(P(e.pid).name); }
      break;
    case 'agua': if (!mine || e.pid === me) toast(mine ? `Llevas ${P(me).sips} tragos. Toma un vaso de agua antes de seguir.` : `${P(e.pid).name} lleva ${P(e.pid).sips} tragos: le toca agua.`, 'agua', 7000); break;
    case 'join': if (TV) Sound.play('hit'); break;
    case 'skip': if (!e.carta || !mine || e.pid === me) toast(P(e.pid).name + (e.carta ? ' pierde el turno' : ' está con esposas y pierde el turno')); break;
    case 'reparte': for (let i = 0; i < 7; i++) Sound.play('flip', 1 + i * .09, { rate: 1.2 }); break;
    case 'carta': { const a = P(e.by).name, b = e.to && P(e.to).name, x = { trago: `${a} le manda 2 a ${b}`, cambio: `${a} cambia su mano con ${b}`, compadre: `${b} es compadre de ${a}`, brindis: `${a} pide un brindis` }[e.v]; if (x) toast(x); Sound.play('pass'); const s = { salta: 'esposas', brindis: 'compadre', trago: 'cerveza', veneno: 'lupa', bala: 'rack', compadre: 'compadre', cambio: 'ganzua', '+4': 'hurt', '+2': 'item' }[e.v]; if (s) Sound.play(s, .2); break; }
    case 'roba': for (let i = 0; i < Math.min(e.n, 6); i++) Sound.play('flip', .1 + i * .09); break;
    case 'ultima': FX.shout('¡Última!', P(e.pid).name); Sound.play('hit'); break;
    case 'cacha': FX.shout('¡Te caché!', P(e.pid).name); Sound.play('hurt'); break;
    case 'corte': FX.shout('¡Corte!', P(e.pid).name); break;
    case 'dormido': toast('A ' + P(e.pid).name + ' se le pasó el turno'); break;
    case 'item': {
      const a = P(e.by).name, k = Engine.ITEMS[e.k].n, b = e.to && P(e.to).name;
      toast(e.k === 'cerveza' ? `${a} expulsó un cartucho: era ${e.live ? 'viva' : 'de salva'}` : e.k === 'ganzua' ? `${a} le robó ${Engine.ITEMS[e.stole].n} a ${b}` : b ? `${a} usó ${k} con ${b}` : `${a} usó ${k}`);
      Sound.play('item'); if (e.k !== 'inversor' && e.k !== 'reversa' && e.k !== 'telefono') Sound.play(e.k, .5); else Sound.play('turn', .5, { rate: e.k === 'telefono' ? 1.5 : .7 }); if (e.k === 'cerveza') Sound.play('rack', .9); break;
    }
    case 'load': for (let i = 0; i < e.live + e.blank; i++) { Sound.play('casing', .5 + i * .09, { rate: .8, vol: .5 }); Sound.play('shell', 2.85 + i * .16); } Sound.play('rack', 4.1); break;
    case 'aim': Sound.play('chair'); [.35, 1.05, 1.65, 2.1].forEach((t, i) => Sound.play('heart', t, { rate: 1 + i * .08, vol: .7 + i * .1 })); break;
    case 'bang': Sound.play(e.live ? 'bang' : 'click'); if (e.live) Sound.play(e.dead ? 'fall' : 'hurt', e.dead ? .45 : .06); Sound.play('rack', .85); Sound.play('casing', 1.35); if (e.live && mine && e.to === me && navigator.vibrate) navigator.vibrate([300, 60, 120]); break;
    case 'turn': if ((mine && e.pid === me) || TV) Sound.play('turn'); if (mine && e.pid === me && navigator.vibrate) navigator.vibrate(60); break;
    case 'paso': Sound.play('pass'); if (mine && e.pid === me && navigator.vibrate) navigator.vibrate(120); break;
    case 'boom': Sound.play('boom'); if (navigator.vibrate) navigator.vibrate(mine && e.pid !== me ? 100 : [500]); break;
    case 'ring': [0, .2, .4].forEach(t => Sound.play('hit', t, { rate: 1.25 })); break;
    case 'game': Sound.play('rack', .08); Sound.play('fall', .1, { vol: .5 }); break;
    case 'hit': case 'pass': case 'reveal': case 'win': Sound.play(e.t); break;
  }
}
function toast(text, cls = '', ms = 3200) {
  const d = document.createElement('div'); d.className = 'toast ' + cls; d.textContent = text; $('toasts').append(d);
  while ($('toasts').children.length > 5) $('toasts').firstChild.remove(); setTimeout(() => d.remove(), ms);
}
function drawDrink() {
  const o = owed; if (!o || o.go) return; const sin = !P(V.me).alc;
  $('drink').innerHTML = `<div class="${sin ? 'sin' : ''}"><svg class="glass" viewBox="0 0 100 110" aria-hidden="true"><defs><clipPath id="gl0"><path d="M17 12h66l-8 88H25Z"/></clipPath></defs><g clip-path="url(#gl0)"><g class="liq"><rect y="26" width="100" height="90" fill="${sin ? '#7cc4dd' : '#dba32e'}"/><rect y="18" width="100" height="14" fill="#f6ecd2"/></g></g><path d="M13 6h74l-9 98H22Z" fill="none" stroke="#e9e0c7" stroke-width="6" stroke-linejoin="round"/></svg><p class="big">Bebe ${o.n}</p><p>${esc(o.why)}</p>${sin ? '<p><b>Lo tuyo va sin alcohol</b></p>' : ''}<button class="btn" data-a="salud">Listo, salud</button></div>`;
  if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
}

// ---------- piezas ----------
const T = (a, d) => `type="button" data-a="${a}"${d === undefined ? '' : ` data-d="${esc(JSON.stringify(d))}"`}`;
const btn = (label, a, d, cls = '', dis) => `<button class="btn ${cls}" ${T(a, d)}${dis ? ' disabled' : ''}>${label}</button>`;
const tog = (on, label, a, d) => `<button aria-pressed="${!!on}" ${T(a, d)}>${label}</button>`;
const seg = (label, opts) => `<div class="opt"><span>${label}</span><div class="seg">${opts}</div></div>`;
const clock = (until, extra = '') => `<span class="count" data-until="${until}" ${extra}></span>`;
const hostName = () => P(V.host).on ? nm(V.host) : 'alguien';
const wait = t => `<p class="note c">${t}</p>`;
const COLN = { r: 'rojo', a: 'amarillo', z: 'azul', v: 'verde' }, cardName = (c, v) => /^\d$/.test(v) ? `${v} ${COLN[c]}` : Engine.CARTAS[v].n + (c === 'n' ? '' : ' ' + COLN[c]);
const bossBtn = (label, a, d, who) => V.boss ? btn(label, a, d, 'brass') : wait(`${who || hostName()} ${'continúa cuando estén listos'}.`);

function bar(title) {
  const inGame = !!V.game;
  return `<div class="bar"><div class="who">${TV ? `<h3>${title || 'Última Ronda'}</h3>` : V.hot ? `<h3>${title || 'Última Ronda'}</h3>` : Art.avatar(P(V.me)) + nm(V.me) + ` <span class="count soft vt">${P(V.me).sips}${Art.shot(true)}</span>`}</div>
  <button class="t" ${T('ui:sound')}>${Sound.on ? 'Sonido sí' : 'Sonido no'}</button>${inGame && (V.game === 'ruleta' || V.game === 'cartas') ? `<button class="t" ${T('ui:manual', V.game === 'ruleta' ? 'objetos' : 'reglas')}>Manual</button>` : ''}${V.players.length && !(inGame && !TV && V.boss && (V.game === 'ruleta' || V.game === 'cartas')) ? `<button class="t" ${T('ui:sheet', 'sala')}>Sala</button>` : ''}${inGame && V.boss ? `<button class="t" ${T('ui:sheet', 'salir')}>Salir</button>` : ''}</div>`;
}
function nye() {
  const d = new Date(), y = d.getMonth() === 11 && d.getDate() === 31 ? d.getFullYear() + 1 : 0;
  return y ? `<div class="year"><span>Para el ${y} faltan</span><span class="count" data-nye="${new Date(y, 0, 1).getTime()}"></span></div>` : '';
}

// ---------- pantallas ----------
function entry() {
  return `<div class="fill"><div class="hero"><h1 class="c">Última<br>Ronda</h1><div class="caps">${Art.img('gun', '')}</div></div>
  ${HOST ? '' : '<!--'}<div class="opt"><span>¿Cómo van a jugar?</span><div class="seg"><button type="button" aria-pressed="true">Cada quien con su teléfono</button><button aria-pressed="false" ${T('ui:solo')}>Un solo teléfono</button></div></div>${HOST ? '' : '-->'}
  <form class="stack" data-form="join"><input class="field" id="name" name="name" maxlength="14" placeholder="Tu nombre" aria-label="Tu nombre" autocomplete="off" autocapitalize="words" value="${esc(ui.name)}">
  <div class="seg">${tog(ui.alc, 'Con alcohol', 'ui:alc', true)}${tog(!ui.alc, 'Sin alcohol', 'ui:alc', false)}</div>
  ${V.ban > now() ? `<p class="note">Te expulsaron. Puedes volver a entrar en <span data-until="${V.ban}"></span> segundos.</p>` : '<button class="btn brass">Entrar</button>'}</form>
  <p class="soft c">Solo para mayores de edad. Nadie está obligado a beber, y quien bebe no maneja.</p></div>`;
}
// ---------- puerta de la versión en línea ----------
const qr = () => { const q = globalThis.qrcode(0, 'M'); q.addData(inviteUrl()); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; return `<svg class="qrs" viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="Código QR de la sala"><path fill="#fff" d="M-2-2h${n + 4}v${n + 4}h-${n + 4}z"/><path fill="#000" d="${d}"/></svg>`; };
const logo = `<div class="hero"><h1 class="c">Última<br>Ronda</h1><div class="caps">${Art.img('gun', '')}</div></div>`;
const DOOR = {
  como: () => `<div class="fill">${logo}<h2 class="c">¿Cómo van a jugar?</h2><div class="stack">${btn('Cada quien con su teléfono', 'ui:linea', undefined, 'brass')}${btn('Un solo teléfono', 'ui:uno')}${APP.can ? btn('Instalar la app', 'ui:instalar', undefined, 'ghost') : ''}</div>${APP.ios ? '<p class="note">Para instalarla en iPhone: toca Compartir en Safari y luego "Agregar a inicio".</p>' : ''}<p class="soft c">Solo para mayores de edad. Nadie está obligado a beber, y quien bebe no maneja.</p></div>`,
  busca: () => `<div class="fill c">${logo}<h2>Buscando la sala</h2></div>`,
  salas: () => `<div class="fill">${logo}<div class="stack"><input class="field" id="name" name="name" maxlength="14" placeholder="Tu nombre" aria-label="Tu nombre" autocomplete="off" autocapitalize="words" value="${esc(ui.name)}"><div class="seg">${tog(ui.alc, 'Con alcohol', 'ui:alc', true)}${tog(!ui.alc, 'Sin alcohol', 'ui:alc', false)}</div></div>
    ${ui.sinCuenta ? `<div class="opt"><span>${hashRoom() ? 'Te invitaron a esta sala' : '¿Ya hay una sala? Escribe su código'}</span><div class="two" style="grid-template-columns:1fr auto"><input class="field cod" id="cod" maxlength="8" placeholder="Código" aria-label="Código de la sala" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(ui.cod || '')}">${btn('Entrar', 'ui:concod', 'entrar', 'brass')}</div><button class="mini" ${T('ui:concod', 'mesa')}>Usar esta pantalla como mesa</button></div>` : ui.salas && ui.salas.length ? `<div class="opt"><span>Salas abiertas</span><div class="stack">${each(ui.salas, r => `<div class="salaf"><div><b>${r.c}</b><span class="soft">${esc(r.n)}, ${un(r.k, 'persona', 'personas')}</span></div><button class="mini" ${T('ui:mesa', r.c)}>Ser la mesa</button>${btn('Entrar', 'ui:entrar', r.c, 'brass')}</div>`)}</div></div>` : '<p class="note">Todavía no hay salas. Crea una, o espera aquí: aparecerá sola cuando alguien la cree.</p>'}
    <div class="stack">${ui.vieja ? btn('Seguir mi sala ' + ui.vieja.c.toUpperCase(), 'ui:seguir', undefined, 'red') + `<button class="mini" ${T('ui:olvida')}>Eliminar esa sala</button>` : ''}${btn('Crear una sala', 'ui:crear', undefined, ui.cod || (ui.salas && ui.salas.length) ? 'ghost' : ui.sinCuenta ? '' : 'brass')}${btn('Volver', 'ui:volver', undefined, 'ghost')}</div><p class="soft c">El teléfono que crea la sala lleva la partida: que no cierre la página ni se bloquee.</p></div>`,
  falla: () => `<div class="fill c">${logo}<h2>${{ cerrada: 'La sala se cerró', red: 'No hay conexión con las salas', cuenta: 'No pude conectarte', permiso: 'No puedes crear salas', sala: 'La sala no respondió', fin: 'Se cerró la conexión' }[ui.falla]}</h2><p>${{ cerrada: 'Quien la creó la eliminó. Si hizo otra, pídele el código nuevo.', red: 'Revisa tu internet y vuelve a intentarlo. Algunos wifi de trabajo o escuela bloquean el servicio: prueba con datos móviles.', cuenta: 'Para jugar en línea hay que abrir esta página con una cuenta de Claude e invitación de quien la compartió. Un enlace público sin cuenta no alcanza.', permiso: 'Tu invitación solo permite entrar a salas. Pide que la cree quien compartió la página, o que te dé permiso de colaborar.', sala: 'Revisa el código, y que quien creó la sala tenga la página abierta.', fin: 'Se perdió el acceso a la sala. Recarga la página para volver a entrar.' }[ui.falla]}</p><div class="stack">${btn(ui.falla === 'cerrada' ? 'Entrar a otra sala' : 'Intentar otra vez', 'ui:otra', undefined, 'brass')}${btn('Jugar con un solo teléfono', 'ui:uno', undefined, 'ghost')}</div></div>`
};
// ---------- palabras propias para charadas ----------
const WMIN = 5, WMAX = 15; try { ui.words = JSON.parse(store.get('ur-palabras') || '[]').filter(x => typeof x === 'string').slice(0, WMAX); } catch (e) { ui.words = []; }
function sendWords() { store.set('ur-palabras', JSON.stringify(ui.words)); send('room:opt', { propias: ui.words.length >= WMIN ? ui.words : [] }); }
function addWords(t) { let full = false; t.split(/[,;\n]+/).map(x => x.replace(/\s+/g, ' ').trim().slice(0, 40)).filter(Boolean).forEach(x => { if (ui.words.some(y => y.toLowerCase() === x.toLowerCase())) return; if (ui.words.length >= WMAX) full = true; else ui.words.push(x); }); if (full) toast('Máximo 15 palabras'); sendWords(); }
const wordsUI = o => { const n = ui.words.length, ok = n >= WMIN; return `<div class="opt prop"><span>Mis palabras: ${n} de ${WMAX}</span><form class="two" style="grid-template-columns:1fr auto" data-form="word"><input class="field" name="name" id="word" maxlength="200" placeholder="${n >= WMAX ? 'Lista llena' : 'Escribe una palabra'}" aria-label="Palabra nueva" autocomplete="off" ${n >= WMAX ? 'disabled' : ''}><button class="btn brass" style="width:auto" ${n >= WMAX ? 'disabled' : ''}>Agregar</button></form>${n ? `<div class="chips">${each(ui.words, (w, i) => `<button aria-label="Quitar ${esc(w)}" ${T('ui:delw', i)}>${esc(w)} <i class="eks"></i></button>`)}</div>` : ''}<p class="soft">${ok ? 'Listas. Se mezclan con los temas que elijas.' : `Agrega al menos ${WMIN} para usarlas. ${n ? `Faltan ${WMIN - n}.` : 'Puedes pegar varias separadas por comas.'}`}</p>${ok ? `<div class="two">${btn('Solo mis palabras', 'room:opt', { solo: Engine.MIAS }, 'ghost')}${btn('Borrar todas', 'ui:delall', undefined, 'ghost')}</div>` : ''}</div>`; };
function people(kick) {
  const l = V.players.slice().sort((a, b) => b.score - a.score), can = p => V.boss && (kick || !TV) && (V.hot || (p.id !== V.me && !(TV && p.id === V.host && l.length === 1)));
  return `<ul class="people">${each(l, p => `<li class="${p.on ? '' : 'off'}">${V.hot && !kick ? `<button class="viste" aria-label="Vestir a ${esc(p.name)}" ${T('ui:vest', p.id)}>${Art.avatar(p)}</button>` : Art.avatar(p)}<b>${esc(p.name)}</b>${p.id === V.host && !V.hot ? '<span class="tagx host">Anfitrión</span>' : ''}${p.alc ? '' : '<span class="tagx" style="background:var(--celeste)">Sin alcohol</span>'}<span class="n">${kick ? '' : `${p.score} pts ${p.sips}${Art.shot(true)}`}${kick && !V.hot && p.id !== V.host && p.on ? `<button class="mini" ${T('room:host', { pid: p.id })}>Hacer anfitrión</button>` : ''}${can(p) ? ui.kick === p.id ? `<button class="mini red" ${T('room:kick', { pid: p.id })}>¿Seguro? Sí</button>` : `<button class="mini" aria-label="Expulsar a ${esc(p.name)}" ${T('ui:kick', p.id)}>Expulsar</button>` : ''}</span></li>`)}</ul>`;
}
const menu = () => `<div class="menu">${each(Object.keys(GAMES), k => `<button ${T('ui:sheet', k)}>${Art.game(k)}<span>${GAMES[k].n}</span></button>`)}</div>`;
function lobby() {
  if (TV) {
    const u = info && info.urls || [];
    return bar(' ') + `<div class="lob"><div class="l"><h1>Última<br>Ronda</h1>${nye()}${menu()}</div><div class="r">${V.players.length && scene && !scene.debug ? people() : ''}<div class="qr ${ui.code && !ui.sinCuenta ? 'cod' : ''}">${ui.code && ui.sinCuenta ? `${qr()}<div><span>Escaneen para entrar. Código:</span><b>${ui.code.toUpperCase()}</b></div>` : ui.code ? `<div><span>Abran esta misma página y entren a la sala</span><b class="cod">${ui.code}</b></div>` : u.length ? `<img src="qr.png?i=${ui.qr || 0}" alt="Código QR para entrar"><div><span>${V.players.length ? 'Para entrar, en este wifi:' : 'Conéctense a este wifi y escaneen. Quien entre primero será el anfitrión.'}</span><b>${esc(u[ui.qr || 0].replace('http://', ''))}</b>${u.length > 1 ? `<button ${T('ui:qr')}><u>¿No abre? Probar otra</u></button>` : ''}</div>` : '<b>Sin red</b><span>Conecta esta computadora al wifi o a un hotspot y recarga la página.</span>'}</div></div></div>`;
  }
  if (V.hot) return bar() + nye() + `<div class="opt"><span>¿Cómo van a jugar?</span><div class="seg"><button aria-pressed="false" ${T('ui:multi')}>Cada quien con su teléfono</button><button type="button" aria-pressed="true">Un solo teléfono</button></div></div><h2>¿Quiénes juegan?</h2><form class="two" style="grid-template-columns:1fr auto" data-form="add"><input class="field" id="add" name="name" maxlength="14" placeholder="Nombre" aria-label="Nombre" autocomplete="off" autocapitalize="words"><button class="btn brass" style="width:auto">Agregar</button></form>
    ${V.players.length ? people() + '<p class="soft">Toca la cara de alguien para cambiar su personaje.</p>' : `<p class="soft">Agrega a todos. El celular pasará de mano en mano y avisará a quién le toca.</p>`}<h2>Elige un juego</h2>${menu()}<p class="soft">Solo para mayores de edad. Quien bebe no maneja.</p>`;
  return bar() + nye() + (ui.code ? `<div class="sala"><span>Sala</span><b>${ui.code}</b>${ui.sinCuenta ? `<button class="mini inv" ${T('ui:sheet', 'invitar')}>Invitar</button>` : `<button class="mini inv" ${T('ui:sheet', 'invitar')}>Ver</button>`}</div>` : '') + `<button class="yo" ${T('ui:vest')}>${Art.avatar(P(V.me))}<span><b>Tu personaje</b>Cambia su cara, piel, ropa y accesorios</span></button>` + `<h2>${V.boss ? 'Elige un juego' : hostName() + ' elige el juego'}</h2>${menu()}<h3>En la mesa</h3>${people()}`;
}

function sheet() {
  const k = ui.sheet; if (!k || !V) return '';
  let h = '';
  if (k === 'vestidor') h = vestUI();
  else if (k === 'invitar') {
    const o = V.players.filter(p => p.on && p.id !== V.me);
    h = `<div class="invi"><p>Código de la sala</p><b class="codigo">${each([...ui.code], c => `<i>${c}</i>`)}</b>${ui.sinCuenta ? `<div class="qrbig">${qr()}</div><p class="soft">Que escaneen el QR, abran tu enlace o escriban el código en ${esc(location.host + location.pathname)}</p>${btn('Compartir el enlace', 'ui:compartir', undefined, 'brass')}` : '<p class="soft">Que los demás abran esta misma página y elijan tu sala en la lista.</p>'}
      <div class="entraron"><p>${o.length ? un(o.length, 'persona ya entró', 'personas ya entraron') : 'Esperando a que entren'}</p><div>${each(o, p => `<span>${Art.avatar(p)}${esc(p.name)}</span>`)}</div></div>
      ${btn(V.game ? 'Cerrar' : 'Elegir juego', 'ui:sheet', null, o.length ? '' : 'ghost')}${net && net.dueno ? `<button class="mini" ${T('ui:sheet', 'eliminar')}>Eliminar la sala o cambiar el código</button>` : ''}${net && net.via ? `<p class="soft c">Conexión: ${net.via().filter(Boolean).length} de ${net.via().length} servicios. Con uno basta.</p>` : ''}</div>`;
  } else if (k === 'salir') h = `<h2>¿Terminar este juego?</h2><p>Los tragos y puntos se quedan. Vuelven todos al menú.</p>${btn('Terminar y volver al menú', 'room:menu', undefined, 'red')}${btn('Ver jugadores y expulsar', 'ui:sheet', 'sala', 'ghost')}${btn('Seguir jugando', 'ui:sheet', null, 'ghost')}`;
  else if (k === 'irse') h = `<h2>¿Salir de la sala ${ui.code.toUpperCase()}?</h2><p>La partida sigue sin ti. Puedes volver a entrar con el mismo código.</p>${btn('Salir de la sala', 'ui:irse', undefined, 'red')}${btn('Quedarme', 'ui:sheet', null)}`;
  else if (k === 'eliminar') h = `<h2>¿Eliminar la sala ${ui.code.toUpperCase()}?</h2><p>Salen todos y se borran los puntos y los tragos. El código deja de servir.</p>${btn('Eliminar y crear otra', 'ui:cerrar', 'crear', 'red')}${btn('Solo eliminarla', 'ui:cerrar', 'linea', 'ghost')}${btn('Cancelar', 'ui:sheet', null)}`;
  else if (k === 'sala') h = `<h2>La sala</h2>${ui.code ? `<div class="sala"><span>Código</span><b>${ui.code}</b><button class="mini inv" ${T('ui:sheet', 'invitar')}>Invitar</button></div>` : ''}${V.boss ? `${seg('Cantidad de tragos', tog(!V.cfg.suave, 'Normal', 'room:cfg', { suave: false }) + tog(V.cfg.suave, 'Suave, la mitad', 'room:cfg', { suave: true }))}${people(true)}${btn('Poner puntos y tragos en cero', 'room:reset', undefined, 'ghost')}` : people()}${!V.hot && !TV && V.me ? btn('Cambiar mi personaje', 'ui:vest', undefined, 'ghost') : ''}${!V.hot && !TV ? seg('Lo mío es', tog(P(V.me).alc, 'Con alcohol', 'me', { alc: true }) + tog(!P(V.me).alc, 'Sin alcohol', 'me', { alc: false })) : ''}${net ? net.dueno ? btn('Eliminar la sala', 'ui:sheet', 'eliminar', 'ghost') : btn('Salir de la sala', 'ui:irse', undefined, 'ghost') : ''}${seg('Gráficos de la ruleta', ['auto', 'alto', 'bajo'].map(x => tog((store.get('ur-graf') || 'auto') === x, x[0].toUpperCase() + x.slice(1), 'ui:graf', x)).join(''))}${btn('Cerrar', 'ui:sheet', null, 'ghost')}`;
  else if (k === 'manual') h = Manual.html(ui.manK, ui.manI || 0, T, btn) + btn('Cerrar', 'ui:manoff', undefined, '');
  else {
    const G = GAMES[k], o = V.opt, n = V.players.filter(p => p.on).length; let op = '';
    if (V.boss) {
      if (k === 'ruleta') op = seg('Vidas', each([2, 3, 4, 5], x => tog(o.ruleta.hp === x, x, 'room:opt', { hp: x }))) + seg('Objetos en cada recarga', each([0, 1, 2, 3, 4], x => tog(o.ruleta.items === x, x, 'room:opt', { items: x }))) + seg('Cuenta de cartuchos', tog(o.ruleta.ayuda, 'A la vista', 'room:opt', { ayuda: true }) + tog(!o.ruleta.ayuda, 'De memoria', 'room:opt', { ayuda: false }));
      if (k === 'cartas') op = seg('Cartas al empezar', each([5, 7, 9], x => tog(o.cartas.mano === x, x, 'room:opt', { mano: x }))) + seg('Cartas para beber', tog(o.cartas.nuevas, 'Con todas', 'room:opt', { nuevas: true }) + tog(!o.cartas.nuevas, 'Clásico', 'room:opt', { nuevas: false })) + seg('Sumar +2 y +4', tog(o.cartas.acum, 'Se acumulan', 'room:opt', { acum: true }) + tog(!o.cartas.acum, 'No', 'room:opt', { acum: false })) + (V.hot ? '' : seg('Corte: echar la misma carta fuera de turno', tog(!o.cartas.corte, 'No', 'room:opt', { corte: false }) + tog(o.cartas.corte, 'Se vale', 'room:opt', { corte: true })));
      if (k === 'charadas') op = seg('Cómo se dan las pistas', tog(o.charadas.modo === 'mimica', 'Mímica', 'room:opt', { modo: 'mimica' }) + tog(o.charadas.modo === 'describir', 'Describir', 'room:opt', { modo: 'describir' }) + tog(o.charadas.modo === 'palabra', 'Una palabra', 'room:opt', { modo: 'palabra' })) + seg('Segundos por turno', each([45, 60, 90], x => tog(o.charadas.secs === x, x, 'room:opt', { secs: x }))) + seg('Turnos por persona', each([1, 2, 3], x => tog(o.charadas.vueltas === x, x, 'room:opt', { vueltas: x }))) + `<div class="opt"><span>Temas</span><div class="chips">${each(Object.keys(CONTENT.charadas).concat(o.charadas.nprop ? [Engine.MIAS] : []), c => tog(o.charadas.cats.includes(c), c, 'room:opt', { cat: c }))}</div></div>` + wordsUI(o);
      if (k === 'impostor' && n >= 5) op = seg('Impostores', tog(o.impostor.imps === 1, '1', 'room:opt', { imps: 1 }) + tog(o.impostor.imps === 2, '2', 'room:opt', { imps: 2 }));
      if (k === 'nunca' || k === 'probable') op = seg('Preguntas', tog(!V.cfg.picante, 'Normales', 'room:cfg', { picante: false }) + tog(V.cfg.picante, 'Con picante', 'room:cfg', { picante: true }));
    }
    h = `<div class="hd">${Art.game(k)}<h2>${G.n}</h2></div><p>${G.t}</p><ul class="rules">${each(G.r, x => `<li>${x}</li>`)}</ul>${k === 'ruleta' || k === 'cartas' ? btn(k === 'ruleta' ? 'Ver el manual de objetos' : 'Ver el manual del juego', 'ui:manual', k === 'ruleta' ? 'objetos' : 'reglas', 'ghost') : ''}${op}
    ${!V.boss ? wait(hostName() + ' es quien inicia los juegos.') : n < G.min ? wait(`Hacen falta al menos ${G.min} personas. Hay ${n}.`) : btn('Empezar', 'room:start', { game: k }, 'red')}${btn('Volver', 'ui:sheet', null, 'ghost')}`;
  }
  return `<button class="back" aria-label="Cerrar" ${T('ui:sheet', null)}></button><div class="in" role="dialog" aria-modal="true">${h}</div>`;
}

// ---------- última carta ----------
const felt = (g, big) => { const t = g.pile[g.pile.length - 1]; return `<div class="felt" data-c="${g.color}"><button class="mazo" aria-label="Robar del mazo" ${T('draw')}>${Art.card('x', 'x')}${Art.card('x', 'x')}<span class="count">${g.left}</span></button><div class="pila">${each(g.pile, (c, i) => Art.card(c.c, c.v, c === t ? 'top' : '', `style="--r:${(c.i.charCodeAt(c.i.length - 1) * 37 + c.i.length * 11) % 23 - 11}deg" data-i="${c.i}"`))}</div><div class="luz"><i></i><b>${COLN[g.color]}</b>${g.pen ? `<span class="pen">+${g.pen}</span>` : ''}</div></div>`; };
const ops = (g, pick) => `<div class="ops ${g.dir < 0 ? 'rev' : ''}">${each(g.order.filter(id => TV || V.hot || id !== V.me), id => { const can = pick && id !== V.me; return `<button data-pid="${id}" class="${g.turn === id && g.phase !== 'end' ? 'turn' : ''}" ${can ? '' : 'disabled'} aria-pressed="${ui.sel === id}" ${T('ui:sel', id)}>${Art.avatar(P(id))}<b>${nm(id)}</b><span class="nc">${Art.card('x', 'x')}${g.cnt[id]}</span>${(g.buddy[V.me] || []).includes(id) ? '<span class="tagx">Compadre</span>' : ''}</button>`; })}</div>`;
const lastMsg = g => g.last ? `${nm(g.last.by)} echó ${cardName(g.last.c, g.last.v)}${g.last.c === 'n' ? ', pide ' + COLN[g.last.k] : ''}` : 'Se repartieron las cartas';
const caza = g => g.vuln && (g.vuln !== V.me || V.hot) ? btn(`¡Atrapar a ${nm(g.vuln)}!`, 'cacha', undefined, 'red') : '';
const SCREENS = {
  cartas() {
    const g = V.g, me = g.hand, mine = me && g.phase === 'turn' && g.turn === V.me, sel = me && me.find(c => c.i === ui.card), info = sel && Engine.CARTAS[sel.v];
    let head = mine && !V.hot ? 'Tu turno' : `Turno de ${nm(g.turn)}`;
    if (g.phase === 'shell') head = `${nm(g.shot.by)} le apunta a ${nm(g.shot.to)}`; else if (g.phase === 'bang') head = g.shot.live ? `Le dio a ${nm(g.shot.to)}` : 'Era de salva'; else if (g.phase === 'end') head = g.winner ? `Gana ${nm(g.winner)}` : 'Fin';
    else if (g.pend) head = `${mine && !V.hot ? 'Elige' : nm(g.turn) + ' elige'} tu veneno`.replace(/(.+ elige) tu/, '$1 su'); else if (g.pen && mine) head = `Te cayeron ${g.pen}`;
    const top = `<div class="line"><h2>${head}</h2>${g.phase === 'turn' && g.turnEnds ? clock(g.turnEnds, 'data-low="10"') : ''}</div>`;
    const tiro = g.shot ? `<div class="tiro ${g.phase === 'bang' ? 'ya' : ''}">${Art.img('gun', 'gunx')}${g.phase === 'bang' ? Art.shell(g.shot.live, 'res') : Art.shell(null, 'res')}</div>` : '';
    if (TV) return `<div class="line"><span class="logo">Última carta</span><div class="chips"><button ${T('ui:manual', 'reglas')}>Manual</button><button ${T('ui:sound')}>${Sound.on ? 'Sonido sí' : 'Sonido no'}</button><button ${T('ui:sheet', 'salir')}>Salir</button></div></div>${scene && scene.debug ? '' : ops(g) + felt(g) + tiro}<div class="foot">${top}${g.phase === 'end' ? btn('Otra partida', 'room:start', { game: 'cartas' }, 'red') : `<div class="ult">${Art.card(g.pile[g.pile.length - 1].c, g.pile[g.pile.length - 1].v)}<div><p>${lastMsg(g)}</p><div class="luz" data-c="${g.color}"><i></i><b>${COLN[g.color]}</b>${g.pen ? `<span class="pen">+${g.pen}</span>` : ''}</div></div></div>`}</div>`;
    let act = '';
    if (g.phase === 'end') act = (g.give > 0 && g.winner === V.me ? `<p class="note">Reparte ${un(g.give, 'trago', 'tragos')}. Toca a quien quieras.</p><div class="votes">${each(V.players.filter(p => p.id !== V.me), p => `<button ${T('give', { to: p.id })}>${Art.avatar(p)}${esc(p.name)}</button>`)}</div>` : '') + (V.boss ? btn('Otra partida', 'room:start', { game: 'cartas' }, 'brass') + btn('Volver al menú', 'room:menu', undefined, 'ghost') : '');
    else if (!me) act = wait('Entras en la próxima partida.');
    else {
      act = caza(g);
      if (!g.said && (g.vuln === V.me || (mine && me.length === 2 && me.some(c => c.ok)))) act += btn('¡Última!', 'ultima', undefined, 'brass');
      if (sel && sel.ok) {
        const w = sel.c === 'n', tg = info && info.target, ok = (!w || ui.col) && (!tg || (ui.sel && ui.sel !== V.me));
        act += `${info ? `<div class="note"><b>${info.n}.</b> ${info.d}</div>` : ''}${w ? `<div class="cols">${each(['r', 'a', 'z', 'v'], c => `<button data-c="${c}" aria-pressed="${ui.col === c}" ${T('ui:col', c)}>${COLN[c]}</button>`)}</div>` : ''}${btn(ok ? 'Echar ' + cardName(sel.c, sel.v) : w && !ui.col ? 'Elige un color' : 'Toca a alguien arriba', 'play', { i: sel.i, c: ui.col, to: ui.sel }, 'red', !ok)}`;
      } else if (mine) {
        if (g.pen) act += `<div class="two">${btn(`Robar ${g.pen}`, 'draw', undefined, 'ghost')}${btn(`Beber ${g.pen / 2} y robar ${g.pen / 2}`, 'drink', undefined, 'red')}</div>`;
        else if (g.pend) act += `<div class="two">${btn('Robar 3', 'draw', undefined, 'ghost')}${btn('Beber 2', 'drink', undefined, 'red')}</div>`;
        else act += g.drew ? btn('Pasar', 'pass', undefined, 'ghost') : btn(me.some(c => c.ok) ? 'Robar una' : 'No tienes: roba una', 'draw', undefined, me.some(c => c.ok) ? 'ghost' : '');
      }
    }
    const ord = c => ('razvn'.indexOf(c.c)) * 100 + c.v.charCodeAt(0), hs = me ? me.slice().sort((a, b) => ord(a) - ord(b)) : [], hide = V.hot && g.phase !== 'turn', mid = (hs.length - 1) / 2;
    return bar('Última carta') + ops(g, sel && sel.ok && info && info.target) + (g.shot ? tiro : felt(g)) + top + `<p class="soft ult1">${lastMsg(g)}</p>` + (me && g.phase !== 'end' && !hide ? `<div class="mano ${mine ? 'mia' : ''}">${each(hs, (c, i) => `<button style="--r:${((i - mid) * Math.min(3, 22 / hs.length)).toFixed(1)}deg;--y:${(Math.abs(i - mid) ** 2 * Math.min(1.4, 16 / hs.length ** 1.5)).toFixed(1)}px" class="${c.ok ? 'ok' : ''} ${c.i === g.drew ? 'new' : ''}" aria-label="${cardName(c.c, c.v)}" aria-pressed="${ui.card === c.i}" ${T('ui:card', c.i)}>${Art.card(c.c, c.v)}</button>`)}</div>` : '') + `<div class="act stack">${act}</div>`;
  },
  ruleta() {
    const g = V.g, st = g.st, me = st[V.me], my = me && me.hp > 0, turn = g.phase === 'turn' && g.turn === V.me, it = ui.item !== null && me ? me.items[ui.item] : null, def = it && Engine.ITEMS[it];
    let head = '';
    if (g.phase === 'load') head = `${g.shells.filter(Boolean).length} ${g.shells.filter(Boolean).length === 1 ? 'viva' : 'vivas'}, ${g.shells.filter(x => !x).length} de salva`;
    else if (g.phase === 'shot') head = g.shot.by === g.shot.to ? `${nm(g.shot.by)} se apunta` : `${nm(g.shot.by)} apunta a ${nm(g.shot.to)}`;
    else if (g.phase === 'after') head = g.shot.live ? (g.shot.dead ? `${nm(g.shot.to)} queda fuera` : `Le dio a ${nm(g.shot.to)}`) : 'Era de salva';
    else if (g.phase === 'end') head = g.winner ? `Gana ${nm(g.winner)}` : 'No quedó nadie';
    else head = turn && !V.hot ? 'Tu turno' : `Turno de ${nm(g.turn)}`;
    const kn = Object.fromEntries(g.known.map(k => [k.i, k.live])), show = g.phase !== 'load' && g.phase !== 'end';
    const strip = g.phase === 'load' ? `<div class="shells">${each(g.shells, x => Art.shell(x))}</div>` : show ? `<div class="shells">${g.ayuda ? each(g.fired, x => Art.shell(x, 'gone')) : ''}${each(Array.from({ length: g.ayuda ? g.left : Math.max(1, ...g.known.map(k => k.i + 1)) }, (_, i) => i), i => Art.shell(kn[i], i ? '' : 'cur'))}${g.ayuda ? `<span class="count">Quedan ${un(g.count[0], 'viva', 'vivas')}<br>y ${g.count[1]} de salva</span>` : ''}</div>` : '';
    const top = `<div class="line"><h2>${head}</h2>${g.phase === 'turn' && g.turnEnds ? clock(g.turnEnds, 'data-low="15"') : ''}</div>`;
    const gift = g.phase === 'end' && g.give > 0 && g.winner === V.me;
    if (TV) return `<div class="line"><span class="logo">Última Ronda</span><div class="chips"><button ${T('ui:sound')}>${Sound.on ? 'Sonido sí' : 'Sonido no'}</button><button ${T('ui:sheet', 'salir')}>Salir</button></div></div><div class="foot">${top}${strip}${g.phase === 'end' ? btn('Otra partida', 'room:start', { game: 'ruleta' }, 'red') : ''}</div>`;
    const cards = each(g.order, id => {
      const s = st[id], dead = s.hp <= 0, self = id === V.me;
      return `<button class="tgt ${dead ? 'dead' : ''} ${g.turn === id ? 'turn' : ''}" ${dead ? 'disabled' : ''} aria-pressed="${ui.sel === id}" ${T('ui:sel', id)}><b>${self && !V.hot ? 'Yo' : nm(id)}</b><span>${each(Array.from({ length: g.max }, (_, i) => i), i => Art.shot(i < s.hp))}</span>${s.items.length && !self ? `<span>${each(s.items, Art.icon)}</span>` : ''}${s.cuff ? '<span class="tagx">Esposas</span>' : ''}</button>`;
    });
    let act = '';
    if (gift) act = `<p class="note">Reparte ${un(g.give, 'trago', 'tragos')}. Toca a quien quieras.</p><div class="votes">${each(V.players.filter(p => p.id !== V.me), p => `<button ${T('give', { to: p.id })}>${Art.avatar(p)}${esc(p.name)}</button>`)}</div>`;
    else if (g.phase === 'end') act = '';
    else if (turn) {
      if (def) {
        const needs = def.target, ok = !needs || (ui.sel && ui.sel !== V.me && (it !== 'ganzua' || ui.j !== null));
        const loot = it === 'ganzua' && ui.sel && ui.sel !== V.me ? st[ui.sel].items : null;
        act = `<div class="note"><b>${def.n}.</b> ${def.d}${loot ? loot.length ? `<div class="items" style="margin-top:8px">${each(loot.map((x, j) => [x, j]), ([x, j]) => `<button aria-label="${Engine.ITEMS[x].n}" aria-pressed="${ui.j === j}" ${T('ui:j', j)}>${Art.icon(x)}</button>`)}</div>` : '<br>No tiene nada que robar.' : ''}</div><div class="two">${btn('Cancelar', 'ui:item', null, 'ghost')}${btn(needs && !ok ? (loot ? 'Elige un objeto' : 'Elige a quién') : 'Usar', 'use', { i: ui.item, to: ui.sel, j: ui.j }, 'brass', !ok || blocked(it, me, g))}</div>${blocked(it, me, g) ? `<p class="soft c">${blocked(it, me, g)}</p>` : ''}`;
      } else act = btn(!ui.sel ? 'Elige a quién dispararle' : ui.sel === V.me ? 'Dispararme' : 'Disparar a ' + nm(ui.sel), 'shoot', { to: ui.sel }, 'red', !ui.sel);
    } else if (!my && g.phase === 'turn' && !V.hot) act = `<p class="note">${me ? 'Estás fuera' : 'Entras en la próxima partida'}, pero puedes apostar. Cada dos fallos, bebes 1.</p><div class="two">${btn(g.bet === true ? 'Aposté: viva' : 'Va a ser viva', 'bet', { v: true }, 'red', g.bet !== null)}${btn(g.bet === false ? 'Aposté: salva' : 'Va a ser salva', 'bet', { v: false }, 'sky', g.bet !== null)}</div>`;
    const mine = my && g.phase !== 'end' ? `<div class="items">${each(Array.from({ length: 6 }, (_, i) => i), i => me.items[i] ? `<button aria-label="${Engine.ITEMS[me.items[i]].n}" aria-pressed="${ui.item === i}" ${turn ? '' : 'disabled'} ${T('ui:item', i)}>${Art.icon(me.items[i])}</button>` : '<button disabled aria-label="Vacío"></button>')}</div>` : '';
    return bar(' ') + top + strip + (g.phase === 'end' ? '' : `<div class="targets ${g.order.length > 6 ? 'many' : ''}">${cards}</div>`) + mine + `<div class="act stack">${act}${g.phase === 'end' && V.boss ? btn('Otra partida', 'room:start', { game: 'ruleta' }, 'brass') + btn('Volver al menú', 'room:menu', undefined, 'ghost') : ''}</div>`;
  },

  charadas() {
    const g = V.g, mine = V.me === g.actor, box = (extra) => `<div class="teams">${each(g.teams.map((t, i) => [t, i]), ([t, i]) => `<div class="team t${i} ${g.team === i && g.phase !== 'end' ? 'on' : ''}"><span>Equipo ${['oro', 'cielo', 'rosa'][i]}</span><span class="big">${t.score}</span>${extra ? `<ul>${each(t.m, id => `<li>${V.boss && g.phase === 'setup' ? `<button ${T('team', { pid: id })} style="min-height:44px;font-weight:700">${nm(id)}</button>` : nm(id)}</li>`)}</ul>` : ''}</div>`)}</div>`;
    if (g.phase === 'setup') return bar('Charadas') + `<h2>Los equipos</h2><p>${V.boss ? 'Toca un nombre para cambiarlo de equipo.' : 'Si quieres, cámbiate de equipo.'} ${esc(g.regla)}</p>${box(true)}<div class="stack">${!V.hot && !TV && !V.boss ? btn('Cambiarme de equipo', 'team', {}, 'ghost') : ''}${V.boss ? btn('Mezclar otra vez', 'mix', undefined, 'ghost') : ''}${bossBtn('Empezar', 'go')}</div>`;
    if (g.phase === 'ready') return bar('Charadas') + box() + `<div class="fill c"><p>Turno ${g.turn + 1} de ${g.total}</p><p class="word">${mine && !V.hot ? 'Te toca actuar' : 'Actúa ' + nm(g.actor)}</p><p>${esc(g.regla)}</p>${mine || TV ? btn(mine ? 'Ver la palabra y empezar' : 'Empezar el reloj', 'go', undefined, 'red') : ''}${V.boss && !mine ? btn('Saltar a ' + nm(g.actor), 'skip', undefined, 'ghost') : ''}</div>`;
    if (g.phase === 'act') return bar('Charadas') + `<div class="fill c">${mine ? `<div class="line"><span class="tagx">${esc(g.cat)}</span>${clock(g.until, 'data-low="10" style="font-size:40px"')}</div><div class="cover"><p class="word">${esc(g.word)}</p></div><p class="count">${un(g.hits, 'acierto', 'aciertos')}</p><div class="stack">${btn('Adivinaron', 'hit', undefined, 'brass')}${btn(g.miss >= 3 ? 'Ya no puedes pasar' : `Pasar (quedan ${3 - g.miss})`, 'pass', undefined, 'ghost', g.miss >= 3)}</div>` : `<p>Adivina el equipo ${['oro', 'cielo', 'rosa'][g.team]}. Actúa ${nm(g.actor)}</p><p class="time" data-until="${g.until}" data-low="10" data-tick="1"></p><p><span class="tagx" style="font-size:1.2em">${esc(g.cat)}</span></p><h3>${un(g.hits, 'acierto', 'aciertos')}</h3>`}</div>`;
    if (g.phase === 'sum') return bar('Charadas') + box() + `<div class="fill c"><p class="word">${un(g.hits, 'acierto', 'aciertos')}</p><p>${esc(g.sum)}</p>${g.hitW.length ? `<p><b>Adivinadas:</b> ${esc(g.hitW.join(', '))}</p>` : ''}${g.missW.length ? `<p class="soft">Pasadas: ${esc(g.missW.join(', '))}</p>` : ''}${mine || V.boss ? btn('Siguiente turno', 'go', undefined, 'brass') : ''}</div>`;
    return bar('Charadas') + `<div class="fill c"><p class="word">${g.win.length > 1 ? 'Empate' : 'Gana el equipo ' + ['oro', 'cielo', 'rosa'][g.win[0]]}</p></div>${box(true)}${V.boss ? btn('Otra partida', 'room:start', { game: 'charadas' }, 'brass') : ''}${V.boss ? btn('Volver al menú', 'room:menu', undefined, 'ghost') : ''}`;
  },

  impostor() {
    const g = V.g, B = bar('Impostor');
    if (g.phase === 'see') return B + `<div class="fill c">${TV || !g.inGame ? `<p class="word">Miren su celular</p><p>Tema: <b>${esc(g.cat)}</b></p>${dots(g.seen)}` : g.seen.includes(V.me) && !V.hot ? `<h2>Memorízala y disimula</h2>${secret(g)}${dots(g.seen)}` : `<h2>Tu palabra secreta</h2>${secret(g)}${btn('Ya la vi', 'seen', undefined, 'brass', !ui.peeked)}`}${V.boss && !V.hot ? btn('Empezar sin esperar', 'force', undefined, 'ghost') : ''}</div>`;
    if (g.phase === 'talk') return B + `<div class="fill c"><p>Tema: <b>${esc(g.cat)}</b></p><p class="word">Empieza ${nm(g.first)}</p><p>Cada quien dice una pista de una palabra, hacia la derecha. Den dos vueltas y voten. ${g.nimps > 1 ? 'Hay 2 impostores.' : ''}</p>${!TV && !V.hot && g.inGame ? secret(g) : ''}${bossBtn('Ir a votar', 'tovote')}</div>`;
    if (g.phase === 'vote') return B + `<h2 class="c">¿Quién es el impostor?</h2>${ballot(g, true)}`;
    const c = g.res;
    return B + `<div class="fill c"><p class="word">${c.caught ? 'Lo descubrieron' : 'Se escapó'}</p><p>${g.imps.length > 1 ? 'Los impostores eran' : 'El impostor era'} <b>${g.imps.map(nm).join(' y ')}</b>. La palabra era <b>${esc(g.word)}</b>.</p>${results(g.who, c.c, g.imps)}<p>${c.caught ? 'Bebe 3 quien era impostor.' : 'Los demás beben 2.'}</p>${bossBtn('Otra ronda', 'next')}</div>`;
  },

  bomba() {
    const g = V.g, mine = g.holder === V.me && !TV, B = bar('La bomba');
    if (g.phase === 'ready') return B + `<div class="fill c"><p>Digan</p><p class="word">${esc(g.text)}</p><p>Empieza ${mine && !V.hot ? '<b>tú</b>' : `<b>${nm(g.holder)}</b>`}. Di una y pasa la bomba.</p>${mine || V.boss ? btn('Encender la mecha', 'go', undefined, 'red') + btn('Otra categoría', 'other', undefined, 'ghost') : ''}</div>`;
    if (g.phase === 'tick') return B + `<div class="fill c"><h2>${esc(g.text)}</h2><div class="bomb lit">${Art.game('bomba')}<canvas class="fuse" data-fuse="1"></canvas></div>${mine ? `<h3>${V.hot ? 'La tiene ' + nm(g.holder) : 'La tienes tú'}</h3>${btn('¡Pasar!', 'pass', undefined, 'huge')}` : `<p>La tiene</p><p class="word">${nm(g.holder)}</p>`}</div>`;
    return B + `<div class="fill c"><p class="word">¡Boom!</p><p>Le explotó a <b>${nm(g.holder)}</b> después de ${un(g.passes, 'pase', 'pases')}. Bebe 3.</p>${mine || V.boss ? btn('Otra bomba', 'next', undefined, 'brass') : ''}</div>`;
  },

  nunca() {
    const g = V.g, B = bar('Yo nunca');
    if (g.phase === 'vote') return B + `<div class="fill c"><p>Yo nunca</p><p class="word" style="font-size:${TV ? '' : 'clamp(32px,10vw,46px)'}">${esc(g.text)}</p>${TV || !g.who.includes(V.me) ? '' : `<div class="two">${btn('Yo sí', 'vote', { v: true }, g.my === true ? 'brass' : '')}${btn('Yo nunca', 'vote', { v: false }, g.my === false ? 'brass' : '')}</div>`}${V.hot ? '' : dots(g.voted)}${force(g)}</div>`;
    const y = g.res.yes;
    return B + `<div class="fill c"><p>Yo nunca ${esc(g.text)}</p><p class="word">${y.length ? (y.length === 1 ? 'Solo ' + nm(y[0]) : y.length + ' sí lo han hecho') : 'Nadie confesó'}</p>${y.length ? `<div class="votes">${each(y, id => `<div>${Art.avatar(P(id))}${nm(id)}</div>`)}</div>` : '<p>Muy raro. Beben todos.</p>'}${bossBtn('Siguiente', 'next')}</div>`;
  },

  probable() {
    const g = V.g, B = bar('Más probable');
    if (g.phase === 'vote') return B + `<div class="stack c" style="padding:8px 0"><p>¿Quién es más probable de</p><p class="word" style="font-size:${TV ? '' : 'clamp(30px,9vw,42px)'}">${esc(g.text)}?</p></div>${ballot(g)}`;
    return B + `<div class="fill c"><p>Quien más probablemente va a ${esc(g.text)}</p><p class="word">${list(g.res.top.map(nm))}</p>${results(g.who, g.res.c, g.res.top)}${bossBtn('Siguiente', 'next')}</div>`;
  }
};
function blocked(k, me, g) {
  if (k === 'cigarro' && me.hp >= g.max) return 'Ya tienes todas las vidas.';
  if (k === 'sierra' && g.saw) return 'El cañón ya está recortado.';
  if (k === 'telefono' && g.left < 2) return 'Solo queda un cartucho.';
  if (k === 'esposas' && ui.sel && g.st[ui.sel] && g.st[ui.sel].cuff) return 'Ya tiene esposas.';
  if (k === 'compadre' && me.buddy.includes(ui.sel)) return 'Ya es tu compadre.';
  return '';
}
const secret = g => `<button class="flip ${ui.reveal ? 'open' : ''}" ${T('ui:peek')}><span class="cover rev"><h3>Toca para ver</h3><span>Que nadie más mire tu pantalla</span></span><span class="cover face ${g.imp ? 'imp' : ''}">${!ui.reveal ? '' : g.imp ? `<p class="word" style="font-size:44px">Eres el impostor</p><span>Tema: ${esc(g.cat)}. Toca para tapar.</span>` : `<p class="word">${esc(g.word)}</p><span>Toca para tapar</span>`}</span></button>`;
const dots = ok => `<div class="dots" style="width:100%">${each(V.g.who.map(P), p => `<span class="${ok.includes(p.id) ? 'ok' : ''}" title="${esc(p.name)}">${Art.avatar(p)}</span>`)}</div><p class="soft">${ok.length} de ${V.g.who.length} listos</p>`;
const force = g => V.boss && !V.hot && g.voted.length ? btn('Mostrar sin esperar', 'force', undefined, 'ghost') : '';
const ballot = (g, noSelf) => (TV || !g.who.includes(V.me) ? `<div class="fill c"><p>Voten en su celular</p></div>` : `<div class="votes">${each(g.who.filter(id => !(noSelf && id === V.me)), id => `<button aria-pressed="${g.my === id}" ${T('vote', { v: id })}>${Art.avatar(P(id))}${nm(id)}</button>`)}</div>`) + (V.hot ? '' : `<div class="c stack" style="justify-items:center">${dots(g.voted)}</div>`) + force(g);
const results = (who, c, top) => `<div class="votes">${each(who.slice().sort((a, b) => (c[b] || 0) - (c[a] || 0)).filter(id => c[id] || top.includes(id)), id => `<div class="${top.includes(id) ? 'top' : ''}">${Art.avatar(P(id))}${nm(id)}<span class="n">${c[id] || 0}</span></div>`)}</div>`;

// ---------- dibujar sin perder toques ni foco ----------
function morph(a, b) {
  const A = [...a.childNodes], B = [...b.childNodes];
  B.forEach((n, i) => {
    const o = A[i]; if (!o) return a.append(n);
    if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) return o.replaceWith(n);
    if (n.nodeType !== 1) { if (o.data !== n.data) o.data = n.data; return; }
    if (o.isEqualNode(n)) return;
    for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
    for (const { name, value } of [...n.attributes]) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
    morph(o, n);
  });
  A.slice(B.length).forEach(n => n.remove());
}
const paint = (el, html) => { const t = document.createElement(el.tagName); t.innerHTML = html; morph(el, t); };
let shown = '', warm = 0, touched = Date.now();
['pointerdown', 'keydown'].forEach(e => addEventListener(e, () => { touched = Date.now(); }, { passive: true }));
const flat = /[?&]sin3d/.test(location.search);
function makeScene() {
  if (!sceneWait) FX.loader($('wait'), 0, 'Abriendo la cantina');
  return sceneWait = sceneWait || (flat ? Promise.reject('modo sin3d') : import('./scene.js')).then(m => { const w = setInterval(() => FX.loader($('wait'), m.kit.progress * .9), 80); return m.createScene($('gl'), $('tags'), $('flash'), TV).finally(() => clearInterval(w)); })
    .then(s => { scene = s; FX.loaded($('wait')); if (V && (V.game === 'ruleta' || TV)) render(); // y la tele también con las cartas
      if (!V || V.game !== 'ruleta') return; if (V.g && V.g.phase === 'load') { const e = V.ev.filter(x => x.t === 'load').pop(); if (e) scene.event(e); } })
    .catch(e => { console.warn('Sin 3D:', e); scene = { update() {}, event() {}, start() { $('stage').hidden = true; }, stop() {} }; if (V) render(); });
}
let pressing = 0, later = false; // mientras hay un dedo en la pantalla no se mueve nada: así ningún toque se pierde
addEventListener('pointerdown', () => { pressing = Date.now(); }, { passive: true, capture: true });
addEventListener('click', () => { pressing = 0; }, { passive: true, capture: true }); // el toque ya llegó: la respuesta se dibuja en el mismo instante
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => setTimeout(() => { pressing = 0; if (later) { later = false; render(); } }), { passive: true, capture: true });
function render() {
  if (pressing) { if (Date.now() - pressing < 450) { if (!later) setTimeout(() => { if (later) { later = false; pressing = 0; render(); } }, 460); later = true; return; } pressing = 0; }
  if (ui.menu) { FX.ready(); const f = shown !== 'm' + ui.menu; shown = 'm' + ui.menu; paint($('app'), DOOR[ui.menu]()); paint($('sheet'), ''); $('stage').hidden = true; document.body.classList.remove('play', 'live'); if (f) FX.enter($('app')); return; }
  if (!V) return paint($('app'), `<div class="fill c"><h2>${connected ? 'Entrando' : 'Buscando la mesa'}</h2></div>`);
  let h, inside = V.me || V.hot, play = false;
  if (!connected) h = `<div class="fill c"><h2>Se cortó la conexión</h2><p>${ui.code ? 'El teléfono que creó la sala se desconectó. Que abra la página y toque "Seguir mi sala": la partida continúa donde iba.' : 'Reconectando. Revisa que sigas en el mismo wifi y que la computadora no se haya dormido.'}</p>${net ? btn('Salir de la sala', 'ui:irse', undefined, 'ghost') : ''}</div>`;
  else if (!inside) h = entry();
  else if (!V.game) h = lobby();
  else if (ui.cover && V.hot) h = bar(GAMES[V.game].n) + `<div class="fill c"><p>Pásale el celular a</p><p class="word">${nm(ui.cover)}</p>${V.game === 'cartas' ? felt(V.g) + `<p>${lastMsg(V.g)}</p>` : ''}<div class="stack">${V.game === 'cartas' ? caza(V.g) : ''}${btn('Soy ' + nm(ui.cover), 'ui:uncover', undefined, 'brass')}</div></div>`;
  else { h = SCREENS[V.game](); play = V.game === 'ruleta' || (TV && V.game === 'cartas'); }
  const key = (V.game || '') + (V.g ? V.g.phase + (play ? '' : V.g.n || V.g.turn || '') : '') + inside + (ui.cover || ''), fresh = key !== shown;
  if (fresh) { shown = key; if (!play) scrollTo(0, 0); }
  if (inside && !warm) { // arma la cantina en el menú tras 2.5 s sin toques; nunca durante otro juego
    warm = setInterval(() => { if (sceneWait) return clearInterval(warm); if (V && !V.game && !ui.sheet && !document.hidden && Date.now() - touched > 2500) { clearInterval(warm); Sound.load(); makeScene(); } }, 500);
  }
  document.body.dataset.game = V.game || ''; document.body.classList.toggle('pasa', !!(V.hot && ui.cover && V.game));
  document.body.classList.toggle('play', play);
  document.body.classList.toggle('mine', V.game === 'bomba' && !TV && !V.hot && V.g.phase === 'tick' && V.g.holder === V.me);
  const live = TV && connected && !V.game; // en la mesa, el menú va sobre la cantina en vivo
  document.body.classList.toggle('live', live);
  if (play || live) $('stage').hidden = false;
  FX.ready();
  paint($('app'), h); paint($('sheet'), sheet()); vestTick();
  if (play) {
    if (scene) { scene.update(V.game === 'cartas' ? { ...V, g: { phase: V.g.phase === 'end' ? 'end' : 'cards', order: V.g.order, turn: V.g.turn, winner: V.g.winner, max: 0, loads: 1, key: V.g.n, st: Object.fromEntries(V.g.order.map(id => [id, { hp: 1, items: [], cuff: false }])), cards: { pile: V.g.pile, color: V.g.color, cnt: V.g.cnt, left: V.g.left } } } : V); scene.start(); } else makeScene();
  } else if (live) {
    if (scene) { scene.update({ ...V, g: { phase: 'lobby', order: V.players.map(p => p.id), st: Object.fromEntries(V.players.map(p => [p.id, { hp: 1, items: [], cuff: false }])), max: 0, loads: 1 } }); scene.start(); } else makeScene();
    if (fresh) FX.enter($('app'));
  } else { $('stage').hidden = true; if (scene) scene.stop(); if (fresh) FX.enter($('app')); }
  tick();
}

// ---------- toques ----------
const UI = {
  vest(pid) { ui.vp = pid || V.me; ui.vl = Looks.of(!V.hot && ui.look ? { look: ui.look } : P(ui.vp)).slice(); ui.vtab = 0; UI.sheet('vestidor'); }, vtab(i) { ui.vtab = i; faceQ = []; }, vset([i, v]) { ui.vl = ui.vl.slice(); ui.vl[i] = v; faceQ = []; Sound.play('item'); }, vazar() { ui.vl = Looks.random(); faceQ = []; Sound.play('flip'); },
  manual(d) { ui.backTo = ui.sheet === 'manual' ? ui.backTo : ui.sheet; ui.manK = d; ui.manI = 0; ui.sheet = 'manual'; }, man(d) { ui.manI = d; Sound.play('flip'); }, manoff() { ui.sheet = ui.backTo || null; ui.backTo = null; },
  solo() { location.href = './?solo'; }, multi() { if (HOST) location.href = './'; else { store.ses('ur-modo', 'linea'); location.reload(); } },
  linea() { goOnline(); }, uno() { if (net) { store.ses('ur-modo', 'solo'); return location.reload(); } store.ses('ur-modo', ''); startSolo(); }, volver() { ui.menu = 'como'; }, cerrar(n) { quit(n); }, irse() { quit('linea'); }, olvida() { hooks.save(null); ui.vieja = null; }, otra() { if (ui.falla === 'cerrada') cleanUrl(); if (net || ui.falla === 'fin' || ui.falla === 'cuenta') { store.ses('ur-modo', 'linea'); return location.reload(); } goOnline(); },
  concod(h) { const c = ($('cod').value || '').toLowerCase().replace(/[^a-z]/g, ''); if (c.length < 4) { toast('Escribe el código de la sala'); return $('cod').focus(); } ui.cod = c; openRoom(h, c); },
  compartir() { const u = inviteUrl(), m = { title: 'Última Ronda', text: 'Entra a la sala ' + ui.code.toUpperCase(), url: u }; if (navigator.share) navigator.share(m).catch(() => {}); else if (navigator.clipboard) navigator.clipboard.writeText(u).then(() => toast('Enlace copiado')).catch(() => toast(u, '', 12000)); else toast(u, '', 12000); },
  instalar() { const p = APP.can; if (!p) return; APP.can = null; p.prompt(); },
  crear() { openRoom('crear'); }, seguir() { openRoom('seguir'); }, entrar(c) { openRoom('entrar', c); }, mesa(c) { openRoom('mesa', c); },
  kick(d) { ui.kick = d; clearTimeout(ui.kt); ui.kt = setTimeout(() => { ui.kick = null; if (V) render(); }, 4000); }, delw(i) { ui.words.splice(i, 1); sendWords(); }, delall() { ui.words = []; sendWords(); }, col(d) { ui.col = d; },
  card(d) { const c = V.g.hand && V.g.hand.find(x => x.i === d), i = c && Engine.CARTAS[c.v]; if (ui.card === d && c && c.ok && c.c !== 'n' && !(i && i.target)) { ui.card = null; Sound.play('pass'); return send('play', { i: d }); } ui.card = ui.card === d ? null : d; ui.sel = ui.col = null; },
  sheet(d) { if (!d) ui.pila = []; else if (ui.sheet && ui.sheet !== d) (ui.pila = ui.pila || []).push(ui.sheet); ui.sheet = d; if (d === 'charadas' && V.boss && ui.words.length >= WMIN && !V.opt.charadas.nprop) sendWords(); }, sound() { Sound.toggle(); }, alc(d) { ui.alc = d; store.set('ur-alc', d ? '1' : '0'); },
  qr() { ui.qr = ((ui.qr || 0) + 1) % info.urls.length; }, sel(d) { ui.sel = ui.sel === d ? null : d; ui.j = null; }, item(d) { ui.item = ui.item === d ? null : d; ui.sel = ui.j = null; }, j(d) { ui.j = d; },
  peek() { Sound.play('flip'); ui.reveal = !ui.reveal; ui.peeked = true; }, graf(d) { store.set('ur-graf', d); if (scene || sceneWait) location.reload(); }, uncover() { ui.seen = ui.cover; ui.cover = null; ui.reveal = ui.peeked = false; }
};
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-a]'); if (!b || b.disabled) return;
  const a = b.dataset.a, d = b.dataset.d === undefined ? undefined : JSON.parse(b.dataset.d);
  if (a === 'salud') { const o = owed; if (!o || o.go) return; o.go = true; Sound.play('drink'); $('drink').firstChild.classList.add('go'); b.disabled = true; setTimeout(() => { if (owed === o) { owed = null; $('drink').innerHTML = ''; } else drawDrink(); }, 650); return; }
  Sound.play('tick', 0, { vol: .8 });
  if (a.startsWith('ui:')) { UI[a.slice(3)](d); return render(); }
  if (a === 'play') ui.card = ui.col = ui.sel = null;
  if (a === 'shoot' || a === 'use') { ui.sel = ui.item = ui.j = null; }
  if (a === 'seen' || a === 'next') ui.peeked = false;
  if (a === 'seen' || a === 'vote' || a === 'team') ui.seen = null;
  if (a === 'room:start' || a === 'room:menu') { ui.sheet = null; ui.seen = null; ui.peeked = false; }
  send(a, d);
  if (net && !net.dueno && V.g && !a.startsWith('room:')) { // respuesta inmediata: no espera el viaje de ida y vuelta
    if (a === 'vote') V.g = { ...V.g, my: d.v }; if (a === 'play' && V.g.hand) V.g = { ...V.g, hand: V.g.hand.filter(c => c.i !== d.i) };
    if (['play', 'draw', 'drink', 'pass', 'shoot', 'use'].includes(a)) { ui.espera2 = Date.now(); document.body.classList.add('espera'); } render();
  } else if (!LAN || a.startsWith('room:')) render();
});
document.addEventListener('submit', ev => {
  ev.preventDefault(); const f = ev.target, i = f.elements.name, name = i.value.trim(); if (!name) return i.focus();
  if (f.dataset.form === 'word') { addWords(name); i.value = ''; render(); return $('word') && $('word').focus(); }
  if (f.dataset.form === 'join') { ui.name = name; store.set('ur-nombre', name); joinAs(name, ui.alc); i.blur(); }
  else if (V.players.length >= 16) toast('La mesa está llena: máximo 16 personas'); else { joinAs(name, true); i.value = ''; i.focus(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.sheet) { ui.sheet = null; render(); } });

// Que la pantalla no se apague (los navegadores solo lo permiten en localhost o https: la mesa y el modo de un celular)
const awake = () => { if (!document.hidden && navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {}); };
document.addEventListener('visibilitychange', awake); awake();

// ---------- botón de regresar ----------
// Cada toque guarda un paso en el historial (hasta 5); regresar gasta uno y cierra lo último que se abrió.
const Back = {
  on: WEB || HOST, skipHash: false, mute: false, armed: 0, d: 0,
  step() { // true si había algo a donde regresar dentro de la app
    if (ui.yendo) return true;
    if (!$('midnight').hidden) { const b = $('midnight').querySelector('.btn'); if (b) b.click(); return true; }
    const dr = $('drink').querySelector('.btn'); if (dr) { dr.click(); return true; }
    if (ui.sheet === 'manual') { UI.manoff(); render(); return true; }
    if (ui.sheet) { ui.sheet = (ui.pila || []).pop() || null; render(); return true; }
    if (ui.menu) {
      if (ui.menu === 'como') return false;
      if (net) { store.ses('ur-modo', 'linea'); cleanUrl(); location.reload(); return true; } // sala cerrada o caída: a la lista de salas
      cleanUrl(); ui.cod = null; ui.menu = 'como'; render(); return true;
    }
    if (!V) return false;
    if (ui.card || ui.item !== null && ui.item !== undefined || ui.sel) { ui.card = ui.col = ui.item = ui.sel = ui.j = null; render(); return true; }
    if (net && (!connected || !V.me) && !TV) { ui.sheet = 'irse'; render(); return true; }
    if (V.game && V.boss) { ui.sheet = 'salir'; render(); return true; }
    if (net) { ui.sheet = net.dueno ? 'eliminar' : 'irse'; render(); return true; }
    if (V.hot) { if (HOST) location.href = './'; else { ui.menu = 'como'; render(); } return true; }
    return false;
  },
  grow() { if (Back.on && Back.d < 5 && !Back.mute) { Back.d++; try { history.pushState({ ur: 1, d: Back.d }, ''); } catch (e) { Back.on = false; } } }
};
if (Back.on) {
  const s = history.state; Back.d = s && s.ur ? s.d : 0; if (!s || !s.ur) try { history.replaceState({ ur: 1, d: 0 }, ''); } catch (e) { Back.on = false; }
  document.addEventListener('click', () => Back.grow());
  addEventListener('popstate', e => {
    const st = e.state; if (!st || !st.ur) { Back.d = 0; try { history.replaceState({ ur: 1, d: 0 }, ''); } catch (x) {} return; } // enlace nuevo pegado en la barra
    const was = Back.d; Back.d = st.d; if (Back.mute) { Back.mute = false; return; } if (st.d > was) return;
    if (location.href !== Back.href) { Back.skipHash = location.hash !== new URL(Back.href).hash; try { history.replaceState(st, '', Back.href); } catch (x) {} }
    if (Back.step()) { if (Back.d === 0) Back.grow(); }
    else { toast('Regresa otra vez para salir'); if (Back.d > 0) { Back.mute = true; history.go(-Back.d); } } // queda en la base: el siguiente sí sale
  });
  const keep = () => { Back.href = location.href; }; keep(); for (const k of ['pushState', 'replaceState']) { const f = history[k].bind(history); history[k] = (...a) => { f(...a); keep(); }; } addEventListener('hashchange', keep);
}

// ---------- relojes ----------
let lastSec = 0, nextTick = 0;
function tick() {
  const lag = net && net.pending ? net.pending() : 0; if ((lag > 350) !== !!ui.lag) { ui.lag = lag > 350; document.body.classList.toggle('manda', ui.lag); } if (ui.espera2 && Date.now() - ui.espera2 > 3500) { ui.espera2 = 0; document.body.classList.remove('espera'); }
  for (const e of document.querySelectorAll('[data-until]')) {
    const s = Math.max(0, Math.ceil((e.dataset.until - now()) / 1000)), low = s <= +(e.dataset.low || 0);
    if (e.textContent !== String(s)) { e.textContent = s; if (low && s && (TV || V.hot || e.dataset.tick) && lastSec !== s) Sound.play('tick'); lastSec = s; }
    e.classList.toggle('low', low);
  }
  for (const e of document.querySelectorAll('[data-nye]')) { const s = Math.max(0, Math.ceil((e.dataset.nye - Date.now()) / 1000)); const t = `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; if (e.textContent !== t) e.textContent = t; }
  if (V && V.game === 'bomba' && V.g && V.g.phase === 'tick' && Date.now() > nextTick) { if (TV || V.hot || V.g.holder === V.me) Sound.play('tick'); nextTick = Date.now() + Math.max(130, 850 - (now() - V.g.t0) / 1000 * 17); }
  midnight();
}
setInterval(tick, 60);
globalThis.UR = { get lag() { return net && net.pending ? net.pending() : 0; }, get q() { return scene && scene.q; } }; // para medir desde la consola
Art.cardsReady.then(() => { if (V) render(); });
if (!/[?&]sin3d/.test(location.search)) import('./scene.js').then(m => m.preload()).catch(() => {}); // descarga mientras escriben su nombre

// ---------- medianoche: cuenta final, 12 uvas y fuegos ----------
const test = /^#medianoche/.test(location.hash) ? Date.now() + 6000 : 0; let party = null, closed = false;
function midnight() {
  if (closed) return;
  const d = new Date(), y = d.getMonth() ? d.getFullYear() + 1 : d.getFullYear(), at = test || new Date(y, 0, 1).getTime(), left = at - Date.now(), M = $('midnight');
  if (left > 10000 || left < -120000) { if (party) { M.hidden = true; party = null; } return; }
  if (left > 0) { const n = Math.ceil(left / 1000); if (party !== n) { party = n; M.hidden = false; M.innerHTML = `<div class="in"><p>Para el ${y}</p><p class="n">${n}</p></div>`; Sound.play('tick'); } return; }
  if (party !== 'ya') {
    party = 'ya'; M.hidden = false;
    M.innerHTML = `<canvas></canvas><div class="in"><h1>¡Feliz ${y}!</h1><div class="uvas">${'<i></i>'.repeat(12)}</div><p>Una uva por campanada. Pide doce deseos.</p><button class="btn brass" data-a="ui:fin">Seguir la fiesta</button></div>`;
    fireworks(M.querySelector('canvas'));
  }
  const n = Math.min(12, Math.floor(-left / 3000) + 1), g = M.querySelectorAll('.uvas i');
  if (g.length && g[0].dataset.n !== String(n)) { g[0].dataset.n = n; g.forEach((e, i) => e.classList.toggle('x', i < n)); if (-left < 36000) Sound.play('bell'); }
}
UI.fin = () => { closed = true; $('midnight').hidden = true; $('midnight').innerHTML = ''; };
function fireworks(c) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const x = c.getContext('2d'); let ps = [], next = 0, last = performance.now(); const W = c.width = innerWidth, H = c.height = innerHeight;
  (function f(t) {
    if (!c.isConnected) return; requestAnimationFrame(f); const dt = Math.min(.05, (t - last) / 1000); last = t;
    if (t > next) { next = t + 500 + Math.random() * 700; const cx = W * (.1 + Math.random() * .8), cy = H * (.08 + Math.random() * .5), col = Art.COLORS[Math.random() * 13 | 0], v = Math.min(W, H) * (.25 + Math.random() * .3); for (let i = 0; i < 60; i++) { const a = i / 60 * 6.283, r = v * (i % 2 ? 1 : .6); ps.push({ x: cx, y: cy, vx: Math.cos(a) * r, vy: Math.sin(a) * r, l: 1, col }); } if (Math.random() < .5) Sound.play('firework'); }
    x.clearRect(0, 0, W, H); ps = ps.filter(p => (p.l -= dt * .6) > 0);
    for (const p of ps) { p.vx *= .97; p.vy = p.vy * .97 + 60 * dt; p.x += p.vx * dt; p.y += p.vy * dt; x.globalAlpha = p.l; x.fillStyle = p.col; const s = 3 + p.l * 5; x.fillRect(p.x, p.y, s, s); }
  })(last);
}
render();

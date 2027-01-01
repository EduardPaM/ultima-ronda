// Animaciones de interfaz: entradas, lluvia de chapas, chispas de la mecha, explosión.
(function () {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, $ = id => document.getElementById(id);
  let cv, x, W, H, dpr, bits = [], run = false, last = 0;
  function size() { cv = $('fx'); dpr = 1; W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; x = cv.getContext('2d'); }
  addEventListener('resize', () => cv && size());
  const SH = [0, 1].map(k => { const i = new Image(); i.src = `icons/s_${k}.png`; return i; });
  function go() { if (!cv) size(); if (!run) { cv.style.display = 'block'; run = true; last = performance.now(); requestAnimationFrame(frame); } }
  function frame(t) {
    const dt = Math.min(.04, (t - last) / 1000); last = t; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    bits = bits.filter(b => (b.l -= dt) > 0 && b.y < H + 60);
    for (const b of bits) {
      b.vy += b.g * dt; b.vx *= 1 - b.d * dt; b.vy *= 1 - b.d * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt; b.f += b.vf * dt; x.globalAlpha = Math.min(1, b.l * 2.5); x.save(); x.translate(b.x, b.y);
      if (b.k === 'cap') { const im = SH[b.live]; x.rotate(b.a); x.imageSmoothingEnabled = false; if (im.complete) x.drawImage(im, -b.s * 1.5, -b.s * 1.5, b.s * 3, b.s * 3); }
      else { x.fillStyle = b.c; x.globalCompositeOperation = 'lighter'; const q = Math.max(1, Math.round(b.s * 1.6 * Math.min(1, b.l * 3))); x.fillRect(-q, -q, q * 2, q * 2); }
      x.restore();
    }
    if (bits.length) requestAnimationFrame(frame); else { run = false; x.clearRect(0, 0, W, H); cv.style.display = 'none'; }
  }
  const put = o => { bits.push({ a: Math.random() * 6, va: (Math.random() - .5) * 8, f: Math.random() * 6, vf: 5 + Math.random() * 9, g: 1100, d: .7, l: 4, ...o }); if (bits.length > 420) bits.shift(); };
  function caps(n, from) { if (calm) return; go(); const C = Art.COLORS; for (let i = 0; i < n; i++) { const s = 11 + Math.random() * 13, c = C[0], live = Math.random() < .5 ? 1 : 0; if (from) { const a = -Math.PI / 2 + (Math.random() - .5) * 2.4, v = 500 + Math.random() * 900; put({ k: 'cap', live, c, s, x: from.x, y: from.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v }); } else { const left = i % 2; put({ k: 'cap', live, c, s, x: left ? -10 : W + 10, y: H * (.55 + Math.random() * .3), vx: (left ? 1 : -1) * (250 + Math.random() * W * .9), vy: -600 - Math.random() * 700 }); } } }
  function burst(px, py, n, col = '#ffb347', v = 500) { if (calm) return; go(); for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, s = v * (.2 + Math.random()); put({ k: 'dot', c: Math.random() < .3 ? '#fff3cf' : col, s: 1.5 + Math.random() * 3.5, x: px, y: py, vx: Math.cos(a) * s, vy: Math.sin(a) * s - v * .2, g: 600, d: 1.6, l: .4 + Math.random() * .7 }); } }
  const center = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

  // ---------- carga: cada cartucho es un octavo del avance ----------
  const TIPS = ['Si te disparas y era de salva, vuelves a jugar.', 'La lupa no miente. Tus amigos sí.', 'Las esposas le quitan el próximo turno a quien elijas.', 'Con la sierra, el disparo quita dos vidas.', 'El compadre bebe cada vez que tú bebes.', 'Cuenta los cartuchos: nadie lo hará por ti.', 'Un vaso de agua entre rondas también cuenta.', 'Quien queda fuera apuesta en cada disparo.', 'El inversor convierte una viva en salva.'];
  function loader(el, p, title) {
    if (!el.querySelector('.load')) {
      el.classList.remove('open'); el.innerHTML = `<div class="load">${title === undefined ? '<h1>Última<br>Ronda</h1>' : ''}<div class="tube">${Array.from({ length: 8 }, (_, i) => `<i><img src="icons/s_${[1, 0, 1, 1, 0, 0, 1, 0][i]}.png" alt=""></i>`).join('')}</div><b></b><p></p></div>`;
      el.querySelector('b').textContent = title || 'Cargando'; const tip = () => { const t = el.querySelector('.load p'); if (t) { t.textContent = TIPS[Math.random() * TIPS.length | 0]; setTimeout(tip, 3200); } }; if (title !== undefined) tip(); else el.querySelector('p').remove();
    }
    // entran de uno en uno aunque el avance salte
    el.want = Math.max(el.want || 0, Math.floor(p * 8 + .001)); if (el.busy) return; const sh = el.querySelectorAll('.tube i'); el.n = el.n || 0;
    if (el.n < el.want && el.n < 8) { el.busy = true; sh[7 - el.n++].classList.add('in'); if (el.id === 'wait' && !el.closest('[hidden]')) Sound.play('shell', 0, { vol: .7 }); setTimeout(() => { el.busy = false; loader(el, 0); }, calm ? 0 : 58); } else if (el.end && el.n >= 8) { const f = el.end; el.end = null; f(); }
  }
  function loaded(el, then) {
    el.end = () => { const l = el.querySelector('.load'); l.classList.add('rack'); if (!el.closest('[hidden]') && el.id === 'wait') Sound.play('rack'); setTimeout(() => { el.classList.add('open'); setTimeout(() => { el.innerHTML = ''; if (then) then(); }, 330); }, calm ? 0 : 300); };
    loader(el, 1);
  }
  let booted = false, bootT = 0;
  function boot() { const b = $('boot'); loader(b, 0); let p = 0; bootT = setInterval(() => { p = Math.min(.62, p + .09); loader(b, p); }, 60); }
  function ready() { if (booted) return; booted = true; clearInterval(bootT); loaded($('boot'), () => $('boot').remove()); }
  // compuertas que se cierran al empezar cada juego
  function toss(k) {
    if (calm || !k) return; const N = { cartas: 'Última carta', ruleta: 'Ruleta', charadas: 'Charadas', impostor: 'Impostor', bomba: 'La bomba', nunca: 'Yo nunca', probable: 'Más probable' }; $('slam')?.remove();
    const d = document.createElement('div'); d.id = 'slam'; d.className = 'gate'; d.innerHTML = `<div>${Art.game(k)}<h2>${N[k]}</h2></div>`; document.body.append(d); d.offsetWidth; d.classList.add('shut'); setTimeout(() => shakeIt(.7), 150);
    setTimeout(() => d.classList.remove('shut'), 950); setTimeout(() => d.remove(), 1250);
  }
  function enter(app) {
    if (calm) return; let i = 0; const box = app.querySelector(':scope>.fill') || app;
    for (const el of box.children) { if (el.classList.contains('bar') || i > 9) continue; const w = el.classList.contains('word') || el.classList.contains('time'); el.animate(w ? [{ transform: 'scale(.55) rotate(-4deg)', opacity: 0 }, { opacity: 1, offset: .25 }, { transform: 'none' }] : [{ transform: 'translateX(-26px)', opacity: 0 }, { opacity: 1, offset: .5 }, { transform: 'none' }], { duration: w ? 380 : 260, delay: i++ * 34, easing: w ? 'steps(7)' : 'steps(5)', fill: 'backwards' }); }
    app.querySelectorAll('.menu button').forEach((c, k) => c.animate([{ transform: 'translateX(-60px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, delay: 40 + k * 55, easing: 'steps(5)', fill: 'backwards' }));
    app.querySelectorAll('.votes>.top .n,.votes>div .n').forEach(n => { const v = +n.textContent; if (!v) return; const t0 = performance.now(); (function f(t) { const q = Math.min(1, (t - t0) / 700); n.textContent = Math.round(v * q); if (q < 1 && n.isConnected) requestAnimationFrame(f); })(t0); });
  }
  function shout(t, who) { const d = document.createElement('div'); d.className = 'grito'; const a = document.createElement('b'), b = document.createElement('span'); a.textContent = t; b.textContent = who; d.append(a, b); document.body.append(d); setTimeout(() => d.remove(), 1500); shakeIt(.6); }
  function shakeIt(p = 1) { if (calm) return; const k = []; for (let i = 0; i < 11; i++) { const s = (1 - i / 10) * 13 * p; k.push({ transform: `translate(${(Math.random() - .5) * 2 * s}px,${(Math.random() - .5) * 2 * s}px) rotate(${(Math.random() - .5) * s * .12}deg)` }); } $('app').animate(k, { duration: 480 }); }
  function event(e, V, tv) {
    const mine = !tv && !V.hot;
    if (e.t === 'game') toss(e.k);
    if (e.t === 'carta' && !calm) { const t = document.querySelector('.pila .top'), f = document.querySelector(`.ops [data-pid="${e.by}"]`) || document.querySelector('.mano') || null; if (t) { const a = center(t), b = f ? center(f) : { x: a.x, y: innerHeight }; t.animate([{ transform: `translate(${b.x - a.x}px,${b.y - a.y}px) rotate(-340deg) scale(.5)` }, { transform: 'translate(0,-22px) rotate(8deg) scale(1.16)', offset: .72 }, { transform: getComputedStyle(t).transform }], { duration: 420, easing: 'cubic-bezier(.2,.8,.3,1)' }); if (e.v === '+4' || e.v === 'bala') setTimeout(() => shakeIt(.8), 300); } }
    if (e.t === 'roba' && !calm) { const m = document.querySelector('.mazo'), f = document.querySelector(`.ops [data-pid="${e.pid}"]`) || document.querySelector('.mano'); if (m && f) { const a = center(m), b = center(f); for (let i = 0; i < Math.min(6, e.n); i++) { const d = document.createElement('div'); d.className = 'vuela'; d.innerHTML = Art.card('x', 'x'); document.body.append(d); d.animate([{ transform: `translate(${a.x}px,${a.y}px) translate(-50%,-50%)` }, { transform: `translate(${b.x}px,${b.y}px) translate(-50%,-50%) rotate(200deg) scale(.6)` }], { duration: 380, delay: i * 90, easing: 'cubic-bezier(.3,.1,.3,1)', fill: 'backwards' }).onfinish = () => d.remove(); } } }
    if (e.t === 'boom') { shakeIt(1.6); const b = document.createElement('div'); b.className = 'blast'; document.body.append(b); b.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 650, easing: 'ease-out' }).onfinish = () => b.remove(); burst(innerWidth / 2, innerHeight * .42, 90, '#ff7a2f', 900); caps(46, { x: innerWidth / 2, y: innerHeight * .42 }); }
    if (e.t === 'bang' && e.live && !tv && (e.to === V.me)) shakeIt(1.2);
    if (e.t === 'win') { if (V.game !== 'ruleta' || !mine || e.pid === V.me) { caps(70); setTimeout(() => caps(50), 500); } }
    if (e.t === 'hit') { const w = document.querySelector('#app .cover,#app .time'); if (w) { const c = center(w); burst(c.x, c.y, 26, '#e0a83a', 520); } }
    if (e.t === 'reveal') setTimeout(() => { const w = document.querySelector('#app .word'); if (w) { const c = center(w); burst(c.x, c.y, 34, '#e0a83a', 560); if (V.game === 'impostor' && V.g && V.g.res && V.g.res.caught) caps(40); } }, 80);
  }
  // chispas que consumen la mecha
  let fuseT = 0;
  function fuse() { const f = document.querySelector('[data-fuse]'); if (f && !calm) { const r = f.getBoundingClientRect(), n = performance.now(); if (n - fuseT > 45 && r.width) { fuseT = n; burst(r.left + r.width * .76, r.top + r.height * .13, 2, '#ffb347', 170); } requestAnimationFrame(fuse); } else setTimeout(fuse, 250); }
  setTimeout(fuse, 500);
  globalThis.FX = { shout, boot, ready, loader, loaded, event, enter, caps, burst, toss, shake: shakeIt };
})();

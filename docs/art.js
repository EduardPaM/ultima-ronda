// Iconos en píxel, sacados de los mismos modelos 3D del juego (carpeta icons/).
(function () {
  const COLORS = ['#e0a83a','#dd3b2a','#6cb9c9','#ef9fb0','#f6ecd2','#7fb84e','#f07f2f','#a78bd8','#3f86d6','#c9d64b','#c26a3f','#4fc3a1','#d64f8c','#b9b2a0','#8c5a3c','#f3d36b'];
  const img = (n, cls) => `<img src="icons/${n}.png" class="${cls}" alt="" draggable="false">`;
  // vida = caballito en píxel, lleno o vacío
  const shot = full => `<svg class="shot" viewBox="0 0 7 9" shape-rendering="crispEdges" aria-hidden="true">${full ? '<path fill="#dba32e" d="M1 2h5v5H1z"/><path fill="#fff3cf" d="M1 2h5v1H1z"/>' : ''}<path fill="currentColor"${full ? '' : ' opacity=".4"'} d="M0 0h1v7H0zM6 0h1v7H6zM1 7h5v2H1z"/></svg>`;
  const shell = (kind, cls = '') => kind === true || kind === false ? img('s_' + +kind, 'shell ' + cls) : `<span class="shell unk ${cls}">?</span>`;
  // ---------- cartas: se pintan a 64x94 píxeles y se agrandan sin suavizar ----------
  const CC = { r: '#b3241a', a: '#d2951f', z: '#2b7898', v: '#4c7d31', n: '#171812' }, CW = 64, CH = 94, pics = {}, cache = {};
  const PIC = { salta: 'o_esposas', reversa: 'o_reversa', brindis: 'g_nunca', trago: 'o_cerveza', veneno: 'k_botella', bala: 'k_gatillo', cambio: 'o_inversor', compadre: 'o_compadre' };
  let ready = false;
  const cardsReady = Promise.all([document.fonts.load('40px Jersey').catch(() => {}), ...[...new Set([...Object.values(PIC), 's_1', 'g_impostor'])].map(n => new Promise(ok => { const i = pics[n] = new Image(); i.onload = i.onerror = ok; i.src = `icons/${n}.png`; }))]).then(() => { ready = true; });
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  function type(x, t, cx, cy, size, col, sh) { // letra con bordes duros
    const c = mk(CW, CH), g = c.getContext('2d'); g.font = size + 'px Jersey, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, cx, cy); const d = g.getImageData(0, 0, CW, CH); for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 110 ? 255 : 0; g.putImageData(d, 0, 0);
    const ink = k => { g.globalCompositeOperation = 'source-in'; g.fillStyle = k; g.fillRect(0, 0, CW, CH); }; if (sh) { ink(sh); x.drawImage(c, 2, 2); } ink(col); x.drawImage(c, 0, 0);
  }
  // forma por color, para quien no los distingue: cuadro, triángulo, círculo y cruz
  function pip(x, c, px, py, col) { x.fillStyle = col; if (c === 'r') x.fillRect(px, py, 7, 7); else if (c === 'a') for (let i = 0; i < 4; i++) x.fillRect(px + 3 - i, py + i * 2, 1 + i * 2, 2); else if (c === 'z') { x.fillRect(px + 2, py, 3, 7); x.fillRect(px, py + 2, 7, 3); x.fillRect(px + 1, py + 1, 5, 5); } else if (c === 'v') { x.fillRect(px + 2, py, 3, 7); x.fillRect(px, py + 2, 7, 3); } }
  function cardCanvas(c, v) {
    const k = c + v; if (cache[k]) return cache[k].cv; const cv = mk(CW, CH), x = cv.getContext('2d'), back = c === 'x', B = '#e9e0c7', I = '#0e0f0b'; x.imageSmoothingEnabled = false;
    x.fillStyle = I; x.fillRect(2, 0, CW - 4, CH); x.fillRect(0, 2, CW, CH - 4); x.fillStyle = B; x.fillRect(2, 2, CW - 4, CH - 4); x.fillStyle = back ? '#4e0f0a' : CC[c]; x.fillRect(6, 6, CW - 12, CH - 12);
    if (back) { x.fillStyle = '#7d1a11'; for (let y = 6; y < CH - 6; y += 6) for (let q = 6 + (y / 6 % 2) * 3; q < CW - 7; q += 6) x.fillRect(q, y, 3, 3); x.fillStyle = I; x.fillRect(12, 22, 40, 50); if (pics.g_impostor.naturalWidth) x.drawImage(pics.g_impostor, 13, 27, 38, 38); }
    else {
      if (c === 'n') { [['r', 10, 20], ['a', 32, 20], ['z', 10, 47], ['v', 32, 47]].forEach(([q, a, b]) => { x.fillStyle = CC[q]; x.fillRect(a, b, 22, 27); }); x.fillStyle = I; x.fillRect(31, 20, 2, 54); x.fillRect(10, 46, 44, 2); }
      else { x.fillStyle = 'rgba(0,0,0,.28)'; for (let y = 0; y < 56; y++) { const w = Math.round(21 * Math.sqrt(1 - ((y - 28) / 28) ** 2)); x.fillRect(32 - w, 19 + y, w * 2, 1); } }
      const p = PIC[v], num = !p && v !== 'color'; if (p && pics[p].naturalWidth) { if (c === 'n') { x.fillStyle = I; x.fillRect(11, 26, 42, 42); } x.drawImage(pics[p], 12, 27, 40, 40); }
      if (num) type(x, v, 32, 48, v.length > 1 ? 40 : 54, B, I);
      const s = { salta: 'S', reversa: 'R', color: '', brindis: '1', trago: '2', veneno: '2', bala: '!', cambio: 'X', compadre: '&' }[v] ?? v; type(x, s, 14, 14, 17, B, 0); type(x, s, 50, 81, 17, B, 0); pip(x, c, 48, 10, B); pip(x, c, 9, 77, B);
    }
    let r = k.length * 97 + k.charCodeAt(0) * 31 + k.charCodeAt(1) * 7; const R = () => (r = r * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(${R() < .7 ? '12,8,4' : '240,228,196'},${.1 + R() * .22})`; x.fillRect(R() * CW | 0, R() * CH | 0, 1 + (R() < .12 ? R() * 7 : 0), 1); }
    if (ready) cache[k] = { cv, url: cv.toDataURL() }; return cv;
  }
  const card = (c, v, cls = '', extra = '') => { const cv = cardCanvas(c, v); return `<img class="carta ${cls}" ${extra} alt="" draggable="false" src="${cache[c + v] ? cache[c + v].url : cv.toDataURL()}">`; };
  const turn = k => `<i class="giro" style="background-image:url(icons/t_${k}.png)"></i>`;
  globalThis.Art = { card, cardCanvas, cardsReady, CC, turn, COLORS, icon: k => img('o_' + k, 'ic'), shot, shell, avatar: p => img('a_' + p.c % 16, 'av'), game: k => img('g_' + k, 'cap'), img };
})();

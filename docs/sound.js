// Sonido: grabaciones CC0 con eco de cantina. Ver CREDITOS.txt.
(function () {
  const FILES = ['bang', 'bang2', 'click', 'rack', 'shell', 'casing', 'heart', 'hurt', 'fall', 'chair', 'item', 'lupa', 'cerveza', 'cigarro', 'esposas', 'sierra', 'ganzua', 'compadre', 'drink', 'tick', 'boom', 'hit', 'pass', 'flip', 'reveal', 'win', 'turn', 'bell', 'cap', 'fw1', 'fw2', 'fw3'];
  // volumen y cuánto eco lleva cada uno
  const MIX = { bang: [1, .5], bang2: [1, .5], boom: [1, .45], click: [.9, .25], rack: [.8, .2], fall: [.8, .25], bell: [.9, .7], win: [.7, .15], reveal: [.7, .2], heart: [.9, 0], tick: [.5, .05], shell: [.6, .2], casing: [.5, .3] };
  let ac, dry, wet, on = true, loading = null; const buf = {}, raw = {};
  try { on = localStorage.getItem('ur-sonido') !== '0'; } catch (e) {}
  function fetchAll() { return loading || (loading = Promise.all(FILES.map(f => fetch('audio/' + f + '.mp3').then(r => r.arrayBuffer()).then(b => { raw[f] = b; if (ac) decode(f); }).catch(() => {})))); }
  function decode(f) { const b = raw[f]; if (!b) return; delete raw[f]; ac.decodeAudioData(b, x => { buf[f] = x; }, () => {}); }
  function boot() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ac = new AC();
      const out = ac.createDynamicsCompressor(); out.threshold.value = -10; out.ratio.value = 6; out.connect(ac.destination); dry = ac.createGain(); dry.connect(out);
      const ir = ac.createBuffer(2, ac.sampleRate * 1.7, ac.sampleRate); // sala de madera sintetizada
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / ac.sampleRate; lp += ((Math.random() * 2 - 1) - lp) * (.55 * Math.exp(-t * 1.8) + .06); d[i] = lp * Math.exp(-t * 4.2) * (t < .012 ? .2 : 1); } }
      const cv = ac.createConvolver(); cv.buffer = ir; wet = ac.createGain(); wet.gain.value = 1.4; wet.connect(cv).connect(out); Object.keys(raw).forEach(decode); fetchAll();
    }
    if (ac.state === 'suspended') ac.resume();
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(e => addEventListener(e, boot, { passive: true }));
  function play(k, delay = 0, o = {}) {
    if (!on || !ac || ac.state !== 'running') return; if (k === 'bang' && Math.random() < .5) k = 'bang2'; if (k === 'firework') { k = 'fw' + (1 + (Math.random() * 3 | 0)); }
    const b = buf[k]; if (!b) return; const s = ac.createBufferSource(), g = ac.createGain(), m = MIX[k] || [.75, .12], t = ac.currentTime + delay; s.buffer = b; s.playbackRate.value = (o.rate || 1) * (['bell', 'win', 'reveal'].includes(k) ? 1 : .96 + Math.random() * .08); g.gain.value = m[0] * (o.vol || 1); s.connect(g).connect(dry);
    if (m[1]) { const w = ac.createGain(); w.gain.value = m[1]; g.connect(w).connect(wet); } s.start(t);
  }
  globalThis.Sound = { play, load: fetchAll, get on() { return on; }, toggle() { on = !on; try { localStorage.setItem('ur-sonido', on ? '1' : '0'); } catch (e) {} boot(); return on; } };
})();

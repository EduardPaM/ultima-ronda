// Retratos en píxel y vista previa del vestidor. Un solo lienzo 3D pequeño para todo.
import * as T from './lib/three.module.min.js';
import { kit, preload, dress } from './props.js';
let R = null, scene, cam, key, rim; const buf = document.createElement('canvas'), bx = buf.getContext('2d', { willReadFrequently: true });
async function init() {
  await preload(); if (R) return; R = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); R.toneMapping = T.ACESFilmicToneMapping; R.setClearColor(0, 0); R.setPixelRatio(1); R.setSize(300, 380, false); // tamaño fijo: cambiarlo en cada retrato era lento
  scene = new T.Scene(); scene.environment = kit.hdr; scene.environmentIntensity = 1.1; key = new T.DirectionalLight('#ffe2b8', 3.2); key.position.set(-1.5, 2.6, 2.4); rim = new T.DirectionalLight('#ff4a3a', 2.4); rim.position.set(2.5, .8, -1.6); scene.add(key, rim); cam = new T.PerspectiveCamera(22, 1, .05, 40);
}
function pose(o, clip, t) { const m = new T.AnimationMixer(o); for (const l of ['lo', 'up']) m.clipAction(kit.clips[clip][l]).play(); m.setTime(t); o.updateMatrixWorld(true); return m; }
const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function pixel(w, h, line) { // pocos colores, tramado y contorno, igual que los demás iconos
  const im = bx.getImageData(0, 0, w, h), p = im.data; for (let i = 0; i < w * h; i++) { const t = (B[i % w % 4 + (i / w | 0) % 4 * 4] / 16 - .5) * 20, a = p[i * 4 + 3]; for (let q = 0; q < 3; q++) { let v = p[i * 4 + q] / Math.max(.3, a / 255); v = (v - 18) * 1.2; p[i * 4 + q] = Math.max(0, Math.min(255, Math.round((v + t) / 22) * 22)); } p[i * 4 + 3] = a > 110 ? 255 : 0; }
  if (line) { const s = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) s[i] = p[i * 4 + 3] ? 1 : 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (s[i]) continue; if ((x && s[i - 1]) || (x < w - 1 && s[i + 1]) || (y && s[i - w]) || (y < h - 1 && s[i + w])) { p[i * 4] = 10; p[i * 4 + 1] = 9; p[i * 4 + 2] = 7; p[i * 4 + 3] = 255; } } }
  bx.putImageData(im, 0, 0);
}
function shoot(o, w, h, line) { scene.add(o); const W = w * 2, H = h * 2; R.setViewport(0, 380 - H, W, H); cam.aspect = w / h; cam.updateProjectionMatrix(); R.render(scene, cam); o.removeFromParent(); buf.width = w; buf.height = h; bx.imageSmoothingEnabled = true; bx.imageSmoothingQuality = 'high'; bx.clearRect(0, 0, w, h); bx.drawImage(R.domElement, 0, 0, W, H, 0, 0, w, h); if (line) pixel(w, h, line); }
// encuadres: busto para avatares; cuerpo entero para ropa y capa
export async function portrait(a, size = 48, view = 'busto') {
  await init(); const o = dress(a); pose(o, 'Idle', .3); const full = view !== 'busto', back = view === 'espalda';
  const cy = full ? 1.18 : 1.86, d = full ? 7.4 : 4.9, r = back ? 2.6 : .34; cam.position.set(Math.sin(r) * d, cy + .25, Math.cos(r) * d); cam.lookAt(0, cy, 0); rim.intensity = back ? 0 : 2.4; key.position.z = back ? -2.4 : 2.4; shoot(o, size, size, true); rim.intensity = 2.4; key.position.z = 2.4; o.userData.dispose(); return buf.toDataURL();
}
// vista previa giratoria dentro de un <canvas> 2D
export async function preview(canvas, get, back) {
  await init(); let o = null, mix = null, was = '', raf = 0, last = 0, yaw = .35, spin = 0, drag = null, dead = false, sway = 0, side = back(), rest = 0; const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const down = e => { drag = e.clientX; canvas.setPointerCapture(e.pointerId); }, move = e => { if (drag === null) return; yaw += (e.clientX - drag) * .012; spin = (e.clientX - drag) * .25; drag = e.clientX; }, up = () => { drag = null; };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  (function frame(t) {
    if (dead) return; raf = requestAnimationFrame(frame); if (t - last < 30) return; const dt = Math.min(.1, (t - last) / 1000); last = t; const s = get(), k = Looks.str(s);
    if (k !== was) { if (o) o.userData.dispose(); o = dress(s); mix = new T.AnimationMixer(o); for (const l of ['lo', 'up']) { mix.clipAction(kit.clips.Idle[l]).play(); } if (was && !calm) { for (const l of ['lo', 'up']) { const c = mix.clipAction(kit.clips.Cheer[l]); c.setLoop(T.LoopOnce); c.timeScale = 1.5; c.play(); } sway = 1; } was = k; }
    mix.update(dt); sway *= .88; if (back() !== side || sway > .8) { side = back(); rest = 0; spin = 0; }
    if (drag !== null) rest = 3; else if (rest > 0) { rest -= dt; yaw += spin * dt; spin *= .93; } // tras soltarlo se queda un momento donde lo dejaste
    else { const goal = (side ? 2.65 : .3) + (calm ? 0 : Math.sin(t / 1300) * .32); let d = (goal - yaw) % 6.2832; d = d > 3.1416 ? d - 6.2832 : d < -3.1416 ? d + 6.2832 : d; yaw += d * Math.min(1, dt * 5); }
    const w = 150, h = 190; cam.position.set(0, 1.55, 8.2); cam.lookAt(0, 1.3, 0); o.rotation.y = yaw; o.scale.set(1 - sway * .06, 1 + sway * .08, 1 - sway * .06); shoot(o, w, h, false); if (canvas.width !== w) { canvas.width = w; canvas.height = h; } const x = canvas.getContext('2d'); x.clearRect(0, 0, w, h); x.drawImage(buf, 0, 0);
  })(performance.now());
  return () => { dead = true; cancelAnimationFrame(raf); if (o) o.userData.dispose(); canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move); };
}

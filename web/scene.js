// La cantina de la ruleta: luz, sombras, reflejos, animación y cámara.
import * as T from './lib/three.module.min.js';
import { EffectComposer } from './lib/EffectComposer.js';
import { RenderPass } from './lib/RenderPass.js';
import { ShaderPass } from './lib/ShaderPass.js';
import { UnrealBloomPass } from './lib/UnrealBloomPass.js';
import { OutputPass } from './lib/OutputPass.js';
import { kit, preload, actor, dress, shotgun, shellMesh, itemMesh, mugMesh, hat } from './props.js';
export { kit, preload };

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), PI = Math.PI;
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); return o; };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), damp = (k, dt) => 1 - Math.exp(-k * dt);
const io = t => { t = clamp(t); return t * t * (3 - 2 * t); }, back = t => { t = clamp(t) - 1; return 1 + 2.7 * t * t * t + 1.7 * t * t; };
const FLOOR = -1.02; // la mesa está en y = 0

// calidad inicial: la que ya se aprendió en este equipo, o una según lo que declara
function auto() { let s; try { s = localStorage.getItem('ur-q'); } catch (e) {} if (s !== null && /^[0-3]$/.test(s || '')) return +s; if (innerWidth > 1000) return 3; return (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3 ? 1 : 2; }
export async function createScene(canvas, tags, flashEl, isTv) {
  await preload(); try { await document.fonts.load('60px Shrikhand'); } catch (e) {}
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pref = (() => { const q = /[?&]q=(\d)/.exec(location.search); if (q) return { q: +q[1], fix: true }; let g; try { g = localStorage.getItem('ur-graf'); } catch (e) {} return g === 'alto' ? { q: 3, fix: true } : g === 'bajo' ? { q: 1, fix: true } : { q: auto(), fix: false }; })();
  let Q = pref.q;
  const R = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(40, 1, .05, 60); cam.layers.enable(1); // capa 1: lo que no sale en el reflejo de los celulares
  scene.environment = scene.background = kit.hdr; scene.environmentIntensity = .85; scene.backgroundIntensity = .5; scene.backgroundBlurriness = .055;
  scene.environmentRotation.y = scene.backgroundRotation.y = isTv ? 2.75 : 1.1; scene.fog = new T.Fog('#0d0603', 9, 19);

  // ---------- luces ----------
  const lamp = new T.SpotLight('#ffd3a1', 58, 16, .82, .55, 1.8); lamp.castShadow = true; lamp.shadow.mapSize.setScalar(Q > 2 ? 2048 : 1024); lamp.shadow.bias = -.0004; lamp.shadow.normalBias = .025; lamp.shadow.radius = 3.5; lamp.shadow.camera.near = .4; scene.add(lamp, lamp.target);
  const rimA = new T.PointLight('#ff3d62', 14, 13, 1.7), rimB = new T.PointLight('#29c7ff', 14, 13, 1.7), muzzleL = new T.PointLight('#ffb050', 0, 16, 1.5); rimA.position.set(-6, 1, -4.6); rimB.position.set(6, .9, 4.2); scene.add(rimA, rimB, muzzleL);
  const lampG = new T.Group(); { const m = kit.g.lamp.scene.clone(true); m.scale.setScalar(1.75); m.traverse(o => { if (o.isMesh && o.material.emissive) { o.material.emissiveIntensity = 3; } }); lampG.add(m); } scene.add(lampG);
  const swing = { a: 0, v: 0, b: 0, w: 0 }, HANG = 5.7;

  // ---------- piso ----------
  const t = kit.t, floorTex = n => { const x = t['old_wood_floor_' + n]; x.repeat.set(7, 7); return x; };
  const floor = mesh(new T.CircleGeometry(12, 48), new T.MeshStandardMaterial({ map: floorTex('Diffuse'), normalMap: floorTex('nor_gl'), roughnessMap: floorTex('arm'), color: '#a5765a', roughness: .75, transparent: true })); floor.rotation.x = -PI / 2; floor.position.y = FLOOR; floor.receiveShadow = true;
  floor.material.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a = 1. - smoothstep(.27, .5, distance(vMapUv / 7., vec2(.5)));'); }; scene.add(floor);
  for (const [a, r, s] of [[.75, 6.6, 1.7], [1.02, 7.2, 1.7], [2.7, 6.9, 1.8], [4.05, 6.8, 1.7], [4.3, 7.3, 1.9], [5.6, 7, 1.7]]) { const b = kit.g.barrel.scene.clone(true); b.position.set(Math.cos(a) * r, FLOOR, Math.sin(a) * r); b.scale.setScalar(s); b.rotation.y = a * 5; b.traverse(o => o.layers.set(1)); scene.add(b); }

  // ---------- mesa laqueada con reflejo real ----------
  const rrt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 0 }), rcam = new T.PerspectiveCamera(), rmat = new T.Matrix4(), rU = { tR: { value: rrt.texture }, mR: { value: rmat }, kR: { value: 0 } };
  const wt = n => { const x = t['wood_table_001_' + n]; return x; };
  const topM = new T.MeshPhysicalMaterial({ map: wt('Diffuse'), normalMap: wt('nor_gl'), roughnessMap: wt('arm'), normalScale: new T.Vector2(.35, .35), color: '#e5a383', roughness: .8, clearcoat: .35, clearcoatRoughness: .38, envMapIntensity: .5 });
  topM.onBeforeCompile = s => {
    Object.assign(s.uniforms, rU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mR; varying vec4 vR; varying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wpR = modelMatrix * vec4(transformed,1.); vWp = wpR.xyz; vR = mR * wpR;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tR; uniform float kR; varying vec4 vR; varying vec3 vWp;')
      .replace('#include <opaque_fragment>', `if (kR > 0. && vWp.y > -.02) { vec2 ru = vR.xy / vR.w; vec2 j = (texture2D(map, vWp.xz * .9).rg - .3) * .012; vec3 rc = vec3(0.); float wS = 0.;
        for (int i = 0; i < 9; i++) { float f = float(i); vec2 o = vec2(cos(f * 2.4), sin(f * 2.4)) * sqrt(f) * .0032; vec4 c = texture2D(tR, ru + j + o); rc += min(c.rgb, vec3(6.)); wS += 1.; }
        float fr = mix(.09, .85, pow(1. - abs(dot(normalize(cameraPosition - vWp), vec3(0., 1., 0.))), 3.)); outgoingLight += rc / wS * fr * kR; }\n#include <opaque_fragment>`);
  };
  const edge = new T.MeshPhysicalMaterial({ map: t.dark_wood_Diffuse, normalMap: t.dark_wood_nor_gl, color: '#c07a55', roughness: .42, clearcoat: .7, clearcoatRoughness: .2 }), brass = new T.MeshStandardMaterial({ color: '#d9a441', metalness: 1, roughness: .2 });
  const table = new T.Group(); let tableR = 0; scene.add(table);
  function buildTable(r) {
    if (Math.abs(r - tableR) < .01) return; tableR = r; table.children.slice().forEach(c => { c.geometry.dispose(); c.removeFromParent(); });
    const top = new T.CircleGeometry(r, 96), uv = top.attributes.uv, p = top.attributes.position; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * .32, p.getY(i) * .32); top.rotateX(-PI / 2);
    const lathe = new T.LatheGeometry([[r - .001, 0], [r + .04, -.004], [r + .075, -.03], [r + .085, -.07], [r + .07, -.12], [r + .02, -.15], [r - .25, -.17], [.2, -.17]].map(a => new T.Vector2(...a)), 96), luv = lathe.attributes.uv; for (let i = 0; i < luv.count; i++) luv.setXY(i, luv.getX(i) * r * 3, luv.getY(i) * .6);
    const leg = new T.LatheGeometry([[.16, -.17], [.13, -.3], [.2, -.45], [.13, -.62], [.16, -.8], [.5, -.92], [.62, -1.02]].map(a => new T.Vector2(...a)), 40);
    const ring = new T.TorusGeometry(r - .1, .011, 8, 128).rotateX(PI / 2), ring2 = new T.TorusGeometry(Math.min(1, r * .42), .009, 8, 96).rotateX(PI / 2);
    table.add(mesh(top, topM), mesh(lathe, edge), mesh(leg, edge), mesh(ring, brass, 0, .001, 0), mesh(ring2, brass, 0, .001, 0));
    table.children.forEach((c, i) => { c.receiveShadow = true; c.castShadow = i === 1 || i === 2; });
  }
  // botellas en el centro
  const deco = new T.Group(); kit.g.bottles.scene.children.slice(0, 4).forEach((b, i) => { const c = b.clone(true); c.scale.setScalar(1.35); c.position.set(0, 0, 0); c.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); const h = new T.Group(); h.add(c); h.userData.a = [.5, .72, 3.6, 5.2][i]; deco.add(h); }); scene.add(deco);

  // ---------- atmósfera: haz de luz, polvo, neón, focos ----------
  const beam = mesh(new T.CylinderGeometry(.18, 2.5, 4.1, 40, 1, true), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { k: { value: 1 } }, vertexShader: 'varying vec3 n,v; varying float h; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); n=normalize(normalMatrix*normal); v=normalize(-p.xyz); h=uv.y; gl_Position=projectionMatrix*p; }', fragmentShader: 'varying vec3 n,v; varying float h; uniform float k; void main(){ float e=pow(abs(dot(normalize(n),normalize(v))),2.2); gl_FragColor=vec4(vec3(1.,.72,.42)*e*h*h*.055*k,1.); }' })); beam.position.y = -2.05; const beamG = new T.Group(); beamG.add(beam); scene.add(beamG);
  const dn = 170, dp = new Float32Array(dn * 3), ds = new Float32Array(dn); for (let i = 0; i < dn; i++) { const a = Math.random() * 7, r = Math.sqrt(Math.random()) * 2.3; dp.set([Math.cos(a) * r, Math.random() * 3.6, Math.sin(a) * r], i * 3); ds[i] = Math.random() * 100; }
  const dustG = new T.BufferGeometry(); dustG.setAttribute('position', new T.BufferAttribute(dp, 3)); dustG.setAttribute('s', new T.BufferAttribute(ds, 1));
  const dust = new T.Points(dustG, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: { value: 0 }, z: { value: 1 } }, vertexShader: 'attribute float s; uniform float t,z; varying float a; void main(){ vec3 p=position; p.x+=sin(t*.21+s)*.4; p.z+=cos(t*.17+s*2.)*.4; p.y=mod(p.y+t*.03+sin(t*.3+s)*.1,3.6); a=(.35+.65*sin(t*.8+s))*smoothstep(0.,.4,p.y)*smoothstep(3.6,2.6,p.y); vec4 q=modelViewMatrix*vec4(p,1.); gl_PointSize=z*(1.+fract(s))*.011/-q.z; gl_Position=projectionMatrix*q; }', fragmentShader: 'varying float a; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(vec3(1.,.8,.55)*smoothstep(.5,.05,d)*a*.55,1.); }' })); dust.frustumCulled = false; scene.add(dust);
  function neon(txt, color, w) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 300; const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '150px Shrikhand, serif'; x.lineJoin = 'round';
    x.shadowColor = color; x.strokeStyle = color; for (const [b, l] of [[60, 5], [26, 6]]) { x.shadowBlur = b; x.lineWidth = l; x.strokeText(txt, 512, 150); } x.shadowBlur = 6; x.strokeStyle = '#fff'; x.lineWidth = 2.5; x.strokeText(txt, 512, 150);
    const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; return mesh(new T.PlaneGeometry(w, w * 300 / 1024), new T.MeshBasicMaterial({ map: tx, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide, color: new T.Color(2.4, 2.4, 2.4) }));
  }
  const signs = [neon('Última Ronda', '#ff2f6d', 6.4), neon('Salud', '#22c8ff', 5), neon('Última Ronda', '#ff2f6d', 6.4)]; signs.forEach((s, i) => { const a = -PI / 2 + i * PI * 2 / 3; s.position.set(Math.cos(a) * 7.8, 2.1, Math.sin(a) * 7.8); s.lookAt(0, 1.6, 0); scene.add(s); });
  { const n = 54, b = new T.InstancedMesh(new T.SphereGeometry(.055, 10, 8), new T.MeshBasicMaterial({ fog: false }), n), m = new T.Matrix4(), c = new T.Color(); for (let i = 0; i < n; i++) { const a = i / n * PI * 2; b.setMatrixAt(i, m.makeTranslation(Math.cos(a) * 7.6, 3.9 + Math.cos(i / n * PI * 18) * .22, Math.sin(a) * 7.6)); b.setColorAt(i, c.set(['#ffc24d', '#ff5a3c', '#5fe0ff', '#ff7fb5'][i % 4]).multiplyScalar(2.6)); } b.frustumCulled = false; scene.add(b); }

  // ---------- partículas ----------
  const soft = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
  let bits = []; const bitG = new T.BoxGeometry(1, 1, 1), confM = Art.COLORS.slice(0, 9).map(c => new T.MeshStandardMaterial({ color: c, metalness: .4, roughness: .35, side: T.DoubleSide })), sparkM = new T.MeshBasicMaterial({ color: new T.Color(6, 3.2, 1) });
  const drop = b => { b.o.removeFromParent(); if (b.o.isSprite) b.o.material.dispose(); };
  function bit(o, p, v, life, k = {}) { o.position.copy(p); const b = { o, v, t: 0, life, ...k }; bits.push(b); scene.add(o); if (bits.length > 260) drop(bits.shift()); return b; }
  function smoke(p, d, n, size = .3, op = .3, c = '#c9b8a4') { if (Q < 1) n = Math.ceil(n / 2); for (let i = 0; i < n; i++) { const s = new T.Sprite(new T.SpriteMaterial({ map: soft, color: c, transparent: true, depthWrite: false, opacity: 0 })); bit(s, p, d.clone().multiplyScalar(.4 + Math.random() * 1.6).add(V(Math.random() - .5, Math.random() * .6, Math.random() - .5).multiplyScalar(.5)), 1.1 + Math.random() * 1.1, { smoke: size * (.7 + Math.random() * .7), op, drag: 2.2, g: -.25 }); } }
  function sparks(p, d, n, sp = 5) { if (calm) n = n / 4 | 0; for (let i = 0; i < n; i++) { const o = new T.Mesh(bitG, sparkM); o.scale.set(.008, .008, .06); bit(o, p, d.clone().multiplyScalar(sp * (.4 + Math.random())).add(V(Math.random() - .5, Math.random() - .3, Math.random() - .5).multiplyScalar(sp * .6)), .35 + Math.random() * .4, { g: 7, line: true }); } }
  function confetti(p, n) { if (calm) return; for (let i = 0; i < n; i++) { const o = new T.Mesh(bitG, confM[i % 9]); o.scale.set(.05, .003, .08); const a = Math.random() * 7, s = 1 + Math.random() * 2.4; bit(o, p, V(Math.cos(a) * s, 3 + Math.random() * 3, Math.sin(a) * s), 3.2, { g: 4.2, drag: 1.5, spin: V(Math.random() * 12, Math.random() * 12, Math.random() * 9), floor: FLOOR + .02 }); } }

  // ---------- escopeta y cartuchos ----------
  const gun = shotgun(), gd = gun.userData; scene.add(gun);
  const starM = new T.SpriteMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.translate(128, 128); for (let i = 0; i < 18; i++) { x.rotate(PI * 2 / 18 + (i % 3) * .05); const l = 60 + (i * 37 % 64), g = x.createLinearGradient(0, 0, l, 0); g.addColorStop(0, '#fff'); g.addColorStop(.3, '#ffd27a'); g.addColorStop(1, 'rgba(255,90,10,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(0, -9); x.lineTo(l, 0); x.lineTo(0, 9); x.fill(); } const g = x.createRadialGradient(0, 0, 0, 0, 0, 60); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,170,60,0)'); x.fillStyle = g; x.fillRect(-128, -128, 256, 256); const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; return tx; })(), blending: T.AdditiveBlending, depthWrite: false, transparent: true, color: new T.Color(4, 3, 2) }), star = new T.Sprite(starM); star.visible = false; scene.add(star);
  const shells = [shellMesh(false), shellMesh(true)]; let rack = [], heroes = [], timers = [];
  const after = (s, f) => timers.push({ t: clock + s, f });

  // ---------- jugadores ----------
  const figs = new Map(), stoolSrc = kit.g.stool.scene;
  function makeFig(p) {
    const g = new T.Group(), look = Looks.of(p), body = dress(look), UD = body.userData; body.position.y = 0; g.add(body); scene.add(g);
    const bone = UD.bones;
    const stool = stoolSrc.clone(true); stool.scale.set(1.75, 1.35, 1.75); stool.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    const pad = mesh(new T.CylinderGeometry(.36, .37, .07, 32), new T.MeshPhysicalMaterial({ color: Art.COLORS[p.c], roughness: .45, clearcoat: .4 }), 0, .61, 0); pad.castShadow = pad.receiveShadow = true; const seatG = new T.Group(); seatG.add(stool, pad); seatG.traverse(o => o.layers.set(1)); scene.add(seatG);
    const mix = new T.AnimationMixer(body), f = { g, body, traje: Looks.str(look), show: UD.show, free: UD.dispose, seen: true, bone, mix, seatG, id: p.id, c: p.c, act: {}, cur: {}, yaw: 0, yawT: 0, look: 0, tilt: 0, vel: 0, alive: true, shock: 0, slide: 0 };
    const cuffs = itemMesh('esposas'); cuffs.scale.setScalar(1.5); cuffs.visible = false; scene.add(cuffs); f.cuffs = cuffs;
    const mug = mugMesh(); scene.add(mug); f.mug = mug;
    f.play = (name, o = {}) => { for (const layer of o.layer ? [o.layer] : ['lo', 'up']) { const key = name + layer, c = f.act[key] || (f.act[key] = mix.clipAction(kit.clips[name][layer])), old = f.cur[layer]; if (old === c && !o.once) continue; c.reset(); c.setLoop(o.once ? T.LoopOnce : T.LoopRepeat, Infinity); c.clampWhenFinished = true; c.timeScale = o.speed || 1; if (o.at) c.time = o.at; c.setEffectiveWeight(1).play(); if (old && old !== c) c.crossFadeFrom(old, o.fade ?? .22, false); f.cur[layer] = c; } };
    f.sit = (fade = .3, at) => f.play('Sit_Chair_Idle', { fade, at }); f.gesture = (n, sp = 1, layer = 'up') => { if (!f.alive || f.up) return; const id = f.gid = Math.random(); f.play(n, { layer, once: true, speed: sp, fade: .16 }); after(kit.clips[n].d / sp - .18, () => { if (f.gid === id && f.alive && !f.up) f.play('Sit_Chair_Idle', { layer, fade: .28 }); }); };
    if (!isTv) UD.extras.forEach(e => e.traverse(o => { o.castShadow = false; }));
    f.sit(0, Math.random() * 3); mix.update(.01);
    const tag = document.createElement('div'); tag.className = 'tag'; tags.append(tag); f.tag = tag; return f;
  }
  function killFig(f) { [f.g, f.seatG, f.cuffs, f.mug].forEach(o => o.removeFromParent()); f.tag.remove(); f.mix.stopAllAction(); f.free(); figs.delete(f.id); }

  // ---------- objetos sobre la mesa ----------
  const MAXI = 96, piles = {}; for (const k in kit.items) piles[k] = kit.items[k].map(p => { const m = new T.InstancedMesh(p.g, p.m, MAXI); m.count = 0; m.castShadow = isTv; m.receiveShadow = true; m.layers.set(1); m.frustumCulled = false; scene.add(m); return m; });
  const born = new Map(); let layT = 0; // cuándo cae cada objeto sobre la mesa
  const slots = new Map(), Mx = new T.Matrix4(), Qx = new T.Quaternion(), Ex = new T.Euler();
  const slotPos = (f, i) => { const side = V(-f.pos.z, 0, f.pos.x).normalize(), out = f.pos.clone().normalize(), row = i / 3 | 0, r = tableR - .26 - row * .34; return out.multiplyScalar(r).addScaledVector(side, (i % 3 - 1) * (row ? .33 : .36) + (f.isMe ? 0 : .02)); };
  function layItems() {
    const n = {}; slots.clear(); for (const k in piles) n[k] = 0;
    view.g.order.forEach(id => { const f = figs.get(id); if (!f) return; view.g.st[id].items.forEach((k, i) => { if (n[k] >= MAXI) return; const p = slotPos(f, i), b = born.get(id + i), q = b === undefined ? 9 : clock - b; if (q < 0) return; if (q < .7) p.y = q < .3 ? 1.5 * (1 - (q / .3) ** 2) : Math.abs(Math.sin((q - .3) * 11)) * .12 * Math.exp(-(q - .3) * 8); slots.set(id + i, p); Qx.setFromEuler(Ex.set(0, Math.atan2(f.pos.x, f.pos.z) + ((i * 7 + f.c) % 5 - 2) * .14, 0)); Mx.compose(p, Qx, V(1, 1, 1)); piles[k].forEach(m => m.setMatrixAt(n[k], Mx)); n[k]++; }); });
    for (const k in piles) piles[k].forEach(m => { m.count = n[k]; m.instanceMatrix.needsUpdate = true; });
  }

  // ---------- estado ----------
  let view = null, me = null, tv = isTv, N = 1, RS = 2.4, clock = 0, last = 0, run = false, raf = 0, act = null, boom = 0, shake = 0, hurt = 0, slow = 0, mood = 0, moodT = 0, loadAt = -99, drops = 0, winAt = -1, died = -1, loaded = '';
  const camP = V(0, 3, 6), camL = V(), P = V(), L = V(); let fov = 40, cut = true, orbit = .6, hot = null;
  const seat = i => { const a = PI / 2 + i / N * PI * 2; return V(Math.cos(a) * RS, 0, Math.sin(a) * RS); };
  const headOf = f => f.bone.head.getWorldPosition(V()).add(V(0, .34, 0));

  function update(v) {
    const prev = view; view = v; const o = v.g.order, pl = Object.fromEntries(v.players.map(p => [p.id, p])), mine = o.indexOf(v.me);
    if (me !== v.me) { me = v.me; if (v.hot) cut = true; }
    const lob = v.g.phase === 'lobby', was = prev && prev.g.phase === 'lobby';
    if (lob && was) { if (o.length !== N) { N = Math.max(1, o.length); RS = Math.max(2.25, .225 * N + .62); buildTable(RS - .52); } }
    else if (!prev || lob !== was || prev.g.order.join() !== o.join() || v.g.loads < prev.g.loads || v.g.key !== prev.g.key) { born.clear(); cardsOff(); N = o.length; RS = Math.max(2.25, .225 * N + .62); buildTable(RS - .52); cut = true; act = null; winAt = died = -1; [...figs.values()].forEach(killFig); deco.children.forEach(h => { const r = Math.min(tableR * .34, .85); h.position.set(Math.cos(h.userData.a) * r, 0, Math.sin(h.userData.a) * r); h.visible = N > 3; }); }
    for (const f of [...figs.values()]) if (!pl[f.id] || pl[f.id].c !== f.c || Looks.str(Looks.of(pl[f.id])) !== f.traje) killFig(f);
    o.forEach((id, i) => {
      const p = pl[id]; if (!p) return; if (!figs.has(id)) figs.set(id, makeFig(p)); const f = figs.get(id), s = v.g.st[id];
      f.pos = seat(i - Math.max(0, mine)); f.g.position.set(f.pos.x, FLOOR, f.pos.z); f.seatG.position.copy(f.g.position); f.face = Math.atan2(-f.pos.x, -f.pos.z); f.seatG.rotation.y = f.face;
      f.isMe = !tv && id === me; f.cuffed = s.cuff; if (s.hp <= 0 && f.alive && !(act && act.to === id)) fall(f, true); f.hp = s.hp;
      f.mug.position.copy(f.pos).normalize().multiplyScalar(tableR - .3).add(V(-f.pos.z, 0, f.pos.x).normalize().multiplyScalar(-.62)); if (N > 9) f.mug.position.setLength(tableR - .75);
      const b = document.createElement('b'); b.textContent = p.name; f.tag.replaceChildren(b); f.tw = 0;
      if (v.g.cards) { const s = document.createElement('span'), c = v.g.cards.cnt[id]; s.textContent = c + (c === 1 ? ' carta' : ' cartas'); f.tag.append(s); }
      else if (lob) { if (p.score || p.sips) { const s = document.createElement('span'); s.textContent = `${p.score} pts, ${p.sips} tragos`; f.tag.append(s); } }
      else if (tv) f.tag.insertAdjacentHTML('beforeend', '<span>' + Array.from({ length: v.g.max }, (_, k) => Art.shot(k < s.hp)).join('') + '</span>');
      f.tag.classList.toggle('now', v.g.turn === id && v.g.phase !== 'end'); f.tag.classList.toggle('out', s.hp <= 0); f.tag.hidden = f.isMe;
    });
    if (v.g.phase === 'load') o.forEach((id, k) => { const n = v.g.st[id].items.length, a = prev && prev.g.st[id] && prev.g.phase !== 'load' && born.size ? prev.g.st[id].items.length : prev && prev.g.phase === 'load' ? n : 0; for (let i = a; i < n; i++) born.set(id + i, clock + .9 + k * .09 + (i - a) * .16); if (a < n) layT = clock + 3.5; });
    cardsOn(v.g.cards);
    if (!act) gd.saw(v.g.saw); layItems(); if (v.g.phase !== 'load' && rack.length) { rack.forEach(s => s.removeFromParent()); rack = []; }
  }
  function fall(f, instant) { f.alive = false; f.up = false; f.gid = 0; f.play('Death_A', { once: true, fade: instant ? 0 : .1, at: instant ? .79 : 0 }); f.slideT = 1.15; if (instant) f.slide = 1.15; f.mug.visible = false; if (f.isMe && !instant) died = clock; }

  function event(e) {
    if (cst) cardEvent(e);
    const by = figs.get(e.by), to = figs.get(e.to);
    if (e.t === 'load') {
      rack.forEach(s => s.removeFromParent()); rack = []; loadAt = clock; act = null; const n = e.live + e.blank;
      for (let i = 0; i < n; i++) { const s = shells[+(i < e.live)].clone(true); s.position.set((i - (n - 1) / 2) * .2, 3, .5); s.scale.setScalar(1.35); rack.push(s); scene.add(s); }
    } else if (e.t === 'aim' && by && to) {
      act = { by: e.by, to: e.to, t: clock, saw: e.saw, a: by, b: to, self: e.by === e.to }; moodT = 1;
      if (!act.self) { by.up = true; by.play('Sit_Chair_StandUp', { once: true, speed: 1.7, fade: .12 }); const A = act; after(.42, () => { if (act === A) by.play('2H_Ranged_Aiming', { fade: .25 }); }); }
      else { by.up = true; by.play('2H_Ranged_Aiming', { layer: 'up', fade: .35 }); }
    } else if (e.t === 'bang' && to) {
      if (!act) act = { by: e.by, to: e.to, t: clock - 2.3, a: by || to, b: to, self: e.by === e.to }; const A = act; A.fired = clock; A.live = e.live; A.dead = e.dead;
      const m = gun.localToWorld(gd.muzzle()), d = gun.getWorldDirection(V());
      if (e.live) {
        boom = 1; shake = calm ? 0 : 1; slow = calm || to.isMe ? 0 : .5; if (!to.isMe) smoke(m, d.clone().multiplyScalar(2.2), 12, .34, .34); sparks(m, d, 26, 6); swing.v += (Math.random() < .5 ? -1 : 1) * 1.5; swing.w += .9;
        if (to.isMe) hurt = 1; if (!calm) { flashEl.classList.remove('on'); void flashEl.offsetWidth; flashEl.classList.add('on'); }
        const hp = headOf(to); if (!to.isMe) smoke(hp, V(0, .4, 0), 5, .25, .25, '#e8d6b8'); if (e.dead) fall(to); else { to.shock = 1; to.gesture('Hit_B'); }
        const cap = figs.get(e.to); if (cap && e.dead) after(.05, () => sparks(hp, V(0, 1, 0), 14, 3));
      } else { to.shock = .3; smoke(m, d.clone().multiplyScalar(.3), 2, .1, .16); if (!A.self) after(.35, () => to.gesture('Cheer', 1.2)); }
      if (by && by.alive) by.play('2H_Ranged_Shoot', { once: true, fade: .04, layer: A.self ? 'up' : undefined });
      after(.72, () => eject(e.live)); after(1.05, () => { moodT = 0; });
      after(1.35, () => { if (act !== A) return; act = null; gd.saw(view.g.saw); if (by && by.alive) { by.up = false; if (!A.self) { by.play('Sit_Chair_Down', { once: true, speed: 1.5, fade: .15 }); after(.5, () => { if (by.alive && !by.up) by.sit(.2); }); } else by.sit(.35); } });
    } else if (e.t === 'item' && by) hero(e, by, to);
    else if (e.t === 'win') { winAt = clock; const f = figs.get(e.pid); if (f) { f.up = true; f.play('Cheer', { fade: .3 }); for (let i = 0; i < 6; i++) after(i * .5, () => confetti(f.pos.clone().multiplyScalar(.7).setY(1.4), Q > 1 ? 34 : 14)); } moodT = 0; }
    else if (e.t === 'turn') { orbit += .2; }
    else if (e.t === 'join') after(.5, () => { const f = figs.get(e.pid); if (f) f.gesture('Cheer'); });
    else if (e.t === 'sip') { const f = figs.get(e.pid); if (f && !act) f.drink = clock; }
  }
  function eject(live) { const s = shells[+live].clone(true); s.scale.setScalar(1.25); const d = gun.getWorldDirection(V()), r = V(d.z, 0, -d.x); bit(s, gun.position.clone().add(V(0, .06, 0)), r.multiplyScalar(-1.2).add(V(0, 2.6, 0)), 1.9, { g: 9, spin: V(9, 3, 14), bounce: .42 }); smoke(gun.position, V(0, .5, 0), 2, .1, .2); }
  function hero(e, by, to) {
    const o = itemMesh(e.k), src = by.pos.clone().normalize().multiplyScalar(tableR - .3), face = by.isMe ? V(0, .75, by.pos.z - 1.05) : by.pos.clone().multiplyScalar(.72).setY(.95); let dst = face, tgt = null;
    if (e.k === 'esposas' && to) tgt = to.pos.clone().multiplyScalar(.8).setY(.2); if ((e.k === 'ganzua' || e.k === 'compadre') && to) tgt = to.pos.clone().multiplyScalar(.75).setY(.8);
    if (e.k === 'sierra') tgt = gun.position.clone().add(V(0, .16, 0)); if (e.k === 'cerveza') tgt = headOf(by).add(by.pos.clone().multiplyScalar(-.14)).add(V(0, -.2, 0)); scene.add(o); heroes.push({ o, t: 0, src, dst, tgt, k: e.k, by, to });
    by.gesture(e.k === 'cerveza' || e.k === 'cigarro' ? 'Use_Item' : e.k === 'compadre' ? 'Cheer' : e.k === 'ganzua' || e.k === 'esposas' ? 'Throw' : 'Use_Item', 1.15);
    if (e.k === 'cigarro') after(.7, () => { for (let i = 0; i < 4; i++) after(i * .16, () => smoke(headOf(by).add(by.pos.clone().multiplyScalar(-.15)), by.pos.clone().multiplyScalar(-.12), 3, .28, .3, '#d8d4cc')); });
    if (e.k === 'sierra') for (let i = 0; i < 5; i++) after(.55 + i * .14, () => sparks(gun.position.clone().add(V(0, .08, 0)), V(0, .6, 0), 7, 2)); if (e.k === 'cerveza') after(.95, () => eject(e.live)); if (e.k === 'inversor') after(.6, () => { muzzleL.color.set('#46d0ff'); muzzleL.position.copy(face); muzzleL.intensity = 30; });
    if (e.k === 'ganzua' && e.stole && to) after(.75, () => { const s = itemMesh(e.stole); scene.add(s); heroes.push({ o: s, t: 0, src: to.pos.clone().multiplyScalar(.7).setY(0), dst: V(0, .8, 0), tgt: src, k: 'robo', by, to }); });
  }

  // ---------- última carta en la mesa ----------
  const cG = new T.Group(), cardBox = new T.BoxGeometry(.5, .007, .735), bone = new T.MeshStandardMaterial({ color: '#8f8870', roughness: .9 }), cTex = {}; scene.add(cG); let heap = [], flyers = [], cst = null;
  const cMat = (c, v) => cTex[c + v] || (cTex[c + v] = (() => { const t = new T.CanvasTexture(Art.cardCanvas(c, v)); t.colorSpace = T.SRGBColorSpace; t.magFilter = T.NearestFilter; t.anisotropy = 8; return new T.MeshStandardMaterial({ map: t, color: '#b9b2a4', roughness: .85, envMapIntensity: .5 }); })());
  const cMesh = (c, v) => { const m = new T.Mesh(cardBox, [bone, bone, cMat(c, v), cMat('x', 'x'), bone, bone]); m.castShadow = m.receiveShadow = true; return m; };
  const backM = cMat('x', 'x'), hands = new T.InstancedMesh(new T.PlaneGeometry(.25, .367), new T.MeshStandardMaterial({ map: backM.map, roughness: .6, side: T.DoubleSide }), 320); hands.count = 0; hands.castShadow = true; hands.frustumCulled = false; cG.add(hands);
  const mazo = new T.Mesh(new T.BoxGeometry(.5, 1, .735), [bone, bone, backM, backM, bone, bone]); mazo.castShadow = mazo.receiveShadow = true; mazo.position.set(-.78, 0, 0); cG.add(mazo);
  const halo = new T.Mesh(new T.TorusGeometry(.66, .014, 8, 80).rotateX(PI / 2), new T.MeshBasicMaterial({ color: '#fff' })); halo.position.y = .006; cG.add(halo); const haloL = new T.PointLight('#fff', 0, 3.2, 1.6); haloL.position.y = .5; scene.add(haloL); cG.visible = false;
  function cardsOff() { heap.forEach(m => m.removeFromParent()); flyers.forEach(f => f.o.removeFromParent()); heap = []; flyers = []; cst = null; hands.count = 0; cG.visible = false; haloL.intensity = 0; }
  const rest = (m, k) => { m.position.set(((k * 37) % 11 - 5) * .012, .006 + heap.length * .0075, ((k * 53) % 9 - 4) * .012); m.rotation.set(0, ((k * 71) % 60 - 30) / 60, 0); };
  function cardsOn(c) {
    cG.visible = !!c; if (!c) { haloL.intensity = 0; return; } const first = !cst; cst = c;
    if (first) c.pile.forEach((q, i) => { const m = cMesh(q.c, q.v); rest(m, i); cG.add(m); heap.push(m); });
    mazo.scale.y = Math.max(.02, c.left * .0035); mazo.position.y = mazo.scale.y / 2; const col = new T.Color(Art.CC[c.color]); halo.material.color.copy(col).multiplyScalar(2.6); haloL.color.copy(col); haloL.intensity = .7;
    let n = 0; view.g.order.forEach(id => { const f = figs.get(id); if (!f) return; const k = Math.min(20, c.cnt[id] || 0), out = f.pos.clone().normalize(), sd = V(-out.z, 0, out.x), gap = Math.min(.085, .75 / k); for (let i = 0; i < k && n < 320; i++) { const q = i - (k - 1) / 2; Mx.compose(out.clone().multiplyScalar(tableR - .2 - i * .004).addScaledVector(sd, q * gap).setY(.2 - Math.abs(q) ** 1.6 * .004), Qx.setFromEuler(Ex.set(.3, Math.atan2(-out.x, -out.z), q * -.07, 'YXZ')), V(1, 1, 1)); hands.setMatrixAt(n++, Mx); } }); hands.count = n; hands.instanceMatrix.needsUpdate = true;
  }
  function cardEvent(e) {
    if (e.t === 'carta') { const f = figs.get(e.by), m = cMesh(e.c, e.v); cG.add(m); rest(m, clock * 97 | 0); const to = m.position.clone(), ry = m.rotation.y; heap.push(m); if (heap.length > 16) { heap.shift().removeFromParent(); heap.forEach((h, i) => { if (h !== m) h.position.y = .006 + i * .0075; }); } if (f) { flyers.push({ o: m, t: 0, a: f.pos.clone().normalize().multiplyScalar(tableR - .2).setY(.35), b: to, ry, keep: true }); f.gesture('Throw', 1.5); } }
    else if (e.t === 'roba') { const f = figs.get(e.pid); if (f) for (let i = 0; i < Math.min(8, e.n); i++) after(i * .1, () => { const m = cMesh('x', 'x'); cG.add(m); flyers.push({ o: m, t: 0, a: mazo.position.clone().setY(mazo.scale.y + .02), b: f.pos.clone().normalize().multiplyScalar(tableR - .2).setY(.2), ry: 0, k: .5 }); }); }
    else if (e.t === 'ultima') { const f = figs.get(e.pid); if (f) f.gesture('Cheer', 1.2); } else if (e.t === 'cacha') { const f = figs.get(e.pid); if (f) { f.shock = .8; f.gesture('Hit_B'); } }
  }
  function cardsTick(dt) { flyers = flyers.filter(f => { f.t += dt; const q = io(f.t / .5), o = f.o; o.position.copy(f.a).lerp(f.b, q); o.position.y += Math.sin(q * PI) * .55; o.rotation.set((1 - q) * PI * 2, f.ry + (1 - q) * 3, 0); if (f.k) o.scale.setScalar(1 - q * f.k); if (f.t < .5) return true; if (!f.keep) o.removeFromParent(); else { o.rotation.set(0, f.ry, 0); o.scale.setScalar(1); } return false; }); deco.visible = !cst; gun.visible = !cst || !!act; }

  // ---------- posproceso ----------
  const rtC = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: Q > 2 ? 4 : 2 }), comp = new EffectComposer(R, rtC), bloom = new UnrealBloomPass(new T.Vector2(4, 4), .42, .55, 1);
  const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, t: { value: 0 }, hurt: { value: 0 }, ca: { value: 0 }, mood: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float t,hurt,ca,mood; varying vec2 u; float h(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.54); }
      void main(){ vec2 q=u-.5; float d=dot(q,q); vec2 o=q*(ca*.05+d*.006); vec3 c=vec3(texture2D(tDiffuse,u+o).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u-o).b);
      float l=dot(c,vec3(.3,.59,.11)); c=mix(c,vec3(l)*vec3(.92,1.,1.06),mood*.32); c*=mix(vec3(.93,1.,1.03),vec3(1.06,1.,.93),smoothstep(.1,.7,l));
      c*=1.-smoothstep(.12,.62,d)*(.55+mood*.25); c=mix(c*vec3(.86,1.,.88),c,smoothstep(.0,.42,l)); c=(c-.5)*1.1+.49; c=mix(c,vec3(c.r*.9+.22,c.g*.22,c.b*.2),hurt*(.35+d*1.6)); c+=(h(u*917.+t)-.5)*.05; vec2 g=mod(floor(gl_FragCoord.xy),4.); float b=mod(g.x*2.+g.y*3.+floor(g.x/2.)*g.y+floor(g.y/2.)*5.,16.)/16.-.47; c=floor(c*22.+b+.5)/22.; gl_FragColor=vec4(c,1.); }` });
  comp.addPass(new RenderPass(scene, cam)); comp.addPass(bloom); comp.addPass(new OutputPass()); comp.addPass(grade);

  // reflejo plano: la escena vista desde debajo de la mesa
  const plane = new T.Plane(), nrm = V(0, 1, 0), clip = new T.Vector4(), qv = new T.Vector4(), hidden = [table, floor, dust, beamG, ...signs.slice(0, 0)];
  function reflect() {
    const e = cam.matrixWorld.elements; rcam.position.set(cam.position.x, -cam.position.y, cam.position.z); rcam.up.set(e[4], -e[5], e[6]); rcam.lookAt(cam.position.x - e[8], -(cam.position.y - e[9]), cam.position.z - e[10]); rcam.updateMatrixWorld(); rcam.projectionMatrix.copy(cam.projectionMatrix);
    rmat.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(rcam.projectionMatrix).multiply(rcam.matrixWorldInverse);
    plane.setFromNormalAndCoplanarPoint(nrm, V()).applyMatrix4(rcam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const p = rcam.projectionMatrix.elements;
    qv.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); clip.multiplyScalar(2 / clip.dot(qv)); p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1 - .002; p[14] = clip.w;
    const bg = scene.background; scene.background = null; hidden.forEach(o => o.visible = false); const au = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; const tm = R.toneMapping; R.toneMapping = T.NoToneMapping; R.setRenderTarget(rrt); R.setClearColor(0, 0); R.clear(); R.render(scene, rcam); R.setRenderTarget(null); R.toneMapping = tm; R.shadowMap.autoUpdate = au; hidden.forEach(o => o.visible = true); scene.background = bg;
  }

  // ---------- cámara ----------
  function direct(dt) {
    let k = 2.6, f = 40; const g = view.g, inside = !tv && figs.get(me), wide = RS * 2 + 1.35;
    if (tv && g.phase === 'lobby') { if (!calm) orbit += dt * .07; const w = wide * 1.06; P.set(Math.sin(orbit) * w, 3.1 + Math.sin(clock * .15) * .5, Math.cos(orbit) * w); L.set(-Math.cos(orbit) * RS * .62, .3, Math.sin(orbit) * RS * .62); f = 40; k = 1.6; }
    else if (tv) {
      const T0 = act ? clock - act.t : 0, cur = figs.get(g.turn);
      if (act) {
        const a = act.a.pos, b = act.b.pos, phase = act.fired ? (clock - act.fired < .95 ? 2 : 3) : act.self ? 2 : T0 < 1.05 ? 1 : 2; if (act.ph !== phase) { act.ph = phase; if (phase !== 3) cut = true; }
        if (phase === 1) { const s = V(-a.z, 0, a.x).normalize(); if (s.dot(b) > 0) s.negate(); P.copy(a).multiplyScalar(1 + 1.9 / a.length()).addScaledVector(s, 1.35).setY(1.95 - T0 * .15); L.copy(b).lerp(a, .3).setY(.62); f = 40; k = 9; }
        else if (phase === 2) { const s = V(-b.z, 0, b.x).normalize(), dl = act.fired ? 0 : Math.max(0, T0 - 1) * .16; if (act.self) dl; if (act.self) P.copy(b).multiplyScalar(-.12).addScaledVector(s, .75 - dl).setY(1.02 - dl * .3); else { if (cut || !act.cm) { act.cm = gun.localToWorld(V(-.66, .4, .1)); } P.copy(act.cm).addScaledVector(tmp.copy(b).sub(act.cm).setY(0).normalize(), dl * 1.5); } L.copy(b).multiplyScalar(.98).setY(.72); f = 36 - dl * 14; k = 9; }
        else { P.set(Math.sin(orbit) * wide, 3.5, Math.cos(orbit) * wide); L.set(0, .1, 0); k = 1.8; }
        hot = null;
      } else if (heroes.length && heroes[0].k !== 'robo') { // primer plano del objeto
        const h = heroes[0], b = h.by.pos; if (hot !== h) { hot = h; cut = true; } const s = tmp.set(-b.z, 0, b.x).normalize(); P.copy(b).multiplyScalar(-.18).addScaledVector(s, .7 - h.t * .22).setY(1.12); L.copy(b).multiplyScalar(.8).setY(.72); f = 42; k = 9;
      } else if (hot) { hot = null; cut = true; P.set(Math.sin(orbit) * wide, 3.1, Math.cos(orbit) * wide); L.set(0, .12, 0);
      } else if (g.phase === 'load' && clock - loadAt < 4.4) { const q = clock - loadAt; P.set(Math.sin(.35 - q * .05) * 2.3, 1.55 - q * .06, .5 + Math.cos(.35) * 1.75); L.set(0, .12, .4); f = 40; k = 3.5; }
      else if (winAt >= 0 && figs.get(g.winner)) { const w = figs.get(g.winner), q = (clock - winAt) * .35 + w.face; P.copy(w.pos).add(V(Math.sin(q) * 2.9, .75, Math.cos(q) * 2.9)); L.copy(w.pos).setY(.85); f = 42; k = 2; }
      else { if (!calm) orbit += dt * .055; if (cur) { const want = cur.face + .55; let d = (want - orbit) % (PI * 2); d = d > PI ? d - PI * 2 : d < -PI ? d + PI * 2 : d; orbit += d * damp(.35, dt); } const w = cst ? wide * .84 : wide; P.set(Math.sin(orbit) * w, 3.15 + Math.sin(clock * .13) * .6, Math.cos(orbit) * w); L.set(0, .12, 0); f = 38; k = 1.7; }
    } else {
      f = 44; const z = RS * 1.62 + .75;
      if (inside && died >= 0) { const q = clock - died; if (q < 2.2) { P.set(.3, FLOOR + .4, RS + 1.5); L.set(.6 - io(q) * .4, 1.1, 0); k = 7; } else { P.set(0, 3.6, z + .3); L.set(0, .1, 0); k = 1.6; } }
      else if (g.phase === 'load' && clock - loadAt < 3.6) { P.set(0, 1.75, RS * .8 + 1.1); L.set(0, .05, .35); }
      else { P.set(Math.sin(clock * .25) * .07, 2.55 + N * .035, z); L.set(0, .16, 0); if (act) { P.y -= .55; P.z -= .5; if (!act.b.isMe) L.lerp(act.b.pos.clone().setY(.5), .35); else L.y = .5; k = 3.4; } }
      if (cam.aspect < 1.3) f *= 1.3 / Math.max(.8, cam.aspect) * .96;
    }
    if (tv && cam.aspect < 1.5) f *= 1.15;
    const c = cut ? 1 : damp(k, dt); camP.lerp(P, c); camL.lerp(L, c); fov += (f - fov) * c; cut = false; cam.position.copy(camP);
    if (!calm) { cam.position.x += Math.sin(clock * .7) * .012; cam.position.y += Math.sin(clock * .9) * .01; }
    if (shake > 0) { const s = shake * shake * .13; cam.position.add(V((Math.random() - .5) * s, (Math.random() - .5) * s, (Math.random() - .5) * s)); }
    cam.lookAt(camL); if (inside && died >= 0) cam.rotateZ(io((clock - died) * 2) * .5 * (1 - io((clock - died - 2) * 1.2))); if (inside && act && act.b.isMe && act.fired && act.live) cam.rotateX(Math.exp(-(clock - act.fired) * 4) * .22);
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }

  // ---------- cuadro ----------
  const a_x = A => A.a.pos.x < 0 ? -1 : 1;
  let calmT = 1.5, cad = 0; const tq = new T.Quaternion(), helper = new T.Object3D(), gp = V(), tmp = V(); let ft = 0, fn = 0, skip = 0;
  function frame(now) {
    if (!run) return; raf = requestAnimationFrame(frame); let real = Math.min(.3, (now - last) / 1000); const busy = act || bits.length || heroes.length || rack.length || tv || (view && view.g.turn === me);
    if (real < (busy && Q > 1 ? .012 : .028)) return; last = now; if (view) tick(real, busy, true);
  }
  function tick(real, busy, draw) {
    if (!pref.fix && !document.hidden && busy && clock > calmT && real < .28) { // baja la calidad enseguida si va lento, y la recuerda
      ft += real; if (++fn >= 20) { const m = ft / fn; ft = fn = 0; const d = m > .055 ? 2 : m > (Q > 1 ? .03 : .042) ? (++skip >= 2 ? 1 : 0) : (skip = 0); if (d && Q > 0) { Q = Math.max(0, Q - d); skip = 0; calmT = clock + 1.5; setQ(); try { localStorage.setItem('ur-q', Q); } catch (e) {} } }
    }
    slow = Math.max(0, slow - real); const dt = real * (slow > 0 ? .28 : 1); clock += dt;
    timers = timers.filter(x => clock < x.t || (x.f(), false));
    const g = view.g; mood += (moodT - mood) * damp(3, dt);
    // lámpara que se mece
    for (let r = dt; r > 0; r -= .02) { const h = Math.min(.02, r); swing.v += (-swing.a * 5.5 - swing.v * .42) * h; swing.a += swing.v * h; swing.w += (-swing.b * 5.5 - swing.w * .42) * h; swing.b += swing.w * h; }
    const idle = calm ? 0 : .018, sa = swing.a * .32 + Math.sin(clock * .8) * idle, sb = swing.b * .32 + Math.cos(clock * .63) * idle; lampG.position.set(0, HANG, 0); lampG.rotation.set(sb, 0, sa); lamp.position.copy(tmp.set(0, -2.15, 0).applyEuler(lampG.rotation)).add(lampG.position); beamG.position.copy(lamp.position); beamG.rotation.copy(lampG.rotation);
    const foc = act ? act.b.pos : null; lamp.target.position.lerp(foc ? tmp.copy(foc).multiplyScalar(.8) : tmp.set(sa * 2.5, 0, -sb * 2.5), damp(3, dt)); const wideA = Math.min(1.02, Math.atan((RS + .75) / 4.4)); lamp.angle += ((foc ? .36 + RS * .02 : wideA) - lamp.angle) * damp(3.2, dt);
    const flick = calm ? 1 : .985 + .015 * Math.sin(clock * 31) * Math.sin(clock * 7.3); lamp.intensity = 80 * (RS / 2.4) * flick * (1 - mood * .22); beam.scale.set(lamp.angle / .52, 1, lamp.angle / .52); beam.material.uniforms.k.value = 1 + mood * .8; scene.environmentIntensity = .85 - mood * .4; scene.backgroundIntensity = .5 - mood * .2; rimA.intensity = 14 * (1 - mood * .55); rimB.intensity = 14 * (1 - mood * .4);
    signs.forEach((s, i) => s.material.color.setScalar(2.4 * (1 - mood * .55) * (!calm && Math.sin(clock * 1.7 + i * 9) > .988 || boom > .2 ? .35 : 1)));
    dust.material.uniforms.t.value = clock;

    // personajes
    for (const f of figs.values()) {
      f.mix.update(dt); f.slide += ((f.slideT || 0) - f.slide) * damp(5, dt); f.g.position.set(f.pos.x, FLOOR, f.pos.z).addScaledVector(tmp.copy(f.pos).normalize(), f.slide);
      let look = null; if (f.alive) { if (act) look = act.b === f ? (act.self ? null : act.a) : act.b; else look = figs.get(g.turn); if (look === f || winAt >= 0) look = null; } const ang = look ? Math.atan2(look.pos.x - f.pos.x, look.pos.z - f.pos.z) - f.face : 0, wrap = Math.atan2(Math.sin(ang), Math.cos(ang));
      const aiming = act && act.a === f && !act.self && f.alive; f.yaw += ((aiming ? wrap : 0) - f.yaw) * damp(7, dt); f.g.rotation.y = f.face + f.yaw; f.look += ((aiming || !look ? 0 : clamp(wrap, -.95, .95)) - f.look) * damp(4, dt);
      f.vel += (-f.tilt * 70 - f.vel * 8) * Math.min(dt, .03); if (f.shock) { f.vel -= f.shock * 3.6; f.shock = 0; } f.tilt += f.vel * Math.min(dt, .03);
      if (f.alive) { f.bone.head.rotateY(f.look * .75); f.bone.chest.rotateY(f.look * .2); f.bone.chest.rotateX(f.tilt); if (act && act.b === f && !act.fired && !act.self) f.bone.head.rotateX(-.16 * io((clock - act.t) * 1.2)); }
      const vis = !f.isMe || died >= 0 && clock - died > 2.4 || winAt >= 0; if (vis !== f.seen) f.show(f.seen = vis); f.seatG.visible = !f.isMe || winAt >= 0;
      if (f.cuffs.visible = !!f.cuffed && f.alive) { f.g.updateMatrixWorld(true); const a = f.bone.handslotr.getWorldPosition(V()), b = f.bone.handslotl.getWorldPosition(V()); if (f.isMe) f.cuffs.position.set(0, .02, tableR - .25); else f.cuffs.position.copy(a.lerp(b, .5)).add(V(0, .03, 0)); f.cuffs.rotation.y = f.face; }
    }
    // escopeta
    let gk = damp(9, dt);
    if (act) {
      const a = act.a, b = act.b, tr = clock - act.t; a.g.updateMatrixWorld(true); b.g.updateMatrixWorld(true); const hd = headOf(b).add(V(0, -.05, 0));
      if (b.isMe) { cam.updateMatrixWorld(); gp.set(act.self ? .1 : (a.pos.x < 0 ? -1 : 1) * .42, -.4, -2.35).applyMatrix4(cam.matrixWorld); helper.position.copy(gp); helper.lookAt(tmp.set((a.pos.x < 0 ? 1 : -1) * .1, .02, 0).applyMatrix4(cam.matrixWorld)); gk = damp(6, dt); }
      else if (act.self) { const h1 = a.bone.handslotr.getWorldPosition(V()).lerp(a.bone.handslotl.getWorldPosition(V()), .5), out = tmp.copy(a.pos).setY(0).normalize(); gp.copy(a.pos).addScaledVector(out, -1.78).setY(.18); gp.lerp(h1, .12); helper.position.copy(gp); helper.lookAt(hd); }
      else if (a.isMe) { gp.set(.34, camP.y - .52, camP.z - 1.15); helper.position.copy(gp); helper.lookAt(hd); }
      else { a.bone.handslotr.getWorldPosition(gp); helper.position.copy(gp); helper.lookAt(hd); if (tr < .5) gk = damp(5 + tr * 14, dt); else gk = 1; }
      tq.copy(helper.quaternion); if (!act.fired && tr > .9) gp.add(tmp.set(Math.sin(clock * 37), Math.cos(clock * 31), Math.sin(clock * 29)).multiplyScalar(.0035 * Math.min(1.6, tr - .8)));
    } else { const f = figs.get(g.turn), y = f ? Math.atan2(f.pos.x, f.pos.z) + PI / 2 : 0; gp.set(0, .075, g.phase === 'load' ? -.62 : 0).add(tmp.set(-Math.sin(y) * .35, 0, -Math.cos(y) * .35)); helper.rotation.set(0, y, PI / 2, 'YXZ'); tq.copy(helper.quaternion); gk = damp(5, dt); }
    gun.position.lerp(gp, gk); gun.quaternion.slerp(tq, gk); const fs = act && act.fired ? clock - act.fired : 9; if (fs < .5 && act.live) { const r = Math.exp(-fs * 11); gun.translateZ(-r * .2); gun.rotateX(-r * .28); }
    gd.pump.position.z = .74 - (fs > .5 && fs < 1 ? Math.sin((fs - .5) * 2 * PI) * .16 : 0); gd.trig.rotation.x = .3 + (fs < .12 ? .5 : 0);
    boom = Math.max(0, boom - real * 8); star.visible = boom > .02; if (star.visible) { star.position.copy(gun.localToWorld(gd.muzzle())); star.scale.setScalar(1.1 + boom * .9); starM.rotation += 2; muzzleL.color.set('#ffb050'); muzzleL.position.copy(star.position); muzzleL.intensity = boom * 55; } else if (act && act.b.isMe && !act.fired) { muzzleL.color.set('#ffdcae'); muzzleL.position.set(a_x(act) * -.5, .6, -1).applyMatrix4(cam.matrixWorld); muzzleL.intensity = 5 * mood; } else muzzleL.intensity *= Math.exp(-dt * 7);
    if (clock < layT) layItems();
    cardsTick(dt);
    // cartuchos: caen, posan y entran
    rack.forEach((s, i) => { const q = clock - loadAt - .15 - i * .09, u = clock - loadAt - 2.75 - i * .16; if (u > 0) { const e = io(u * 3.2); s.position.y = Math.sin(e * PI) * .5; s.position.z = .5 - e * .95; s.position.x += (0 - s.position.x) * e * .25; s.rotation.x = -e * PI / 2; s.scale.setScalar(1.35 * (1 - e * e * .98)); } else { const h = q < 0 ? 3 : q < .36 ? 2.4 * (1 - (q / .36) ** 2) : Math.abs(Math.sin((q - .36) * 13)) * .16 * Math.exp(-(q - .36) * 7); s.position.y = h; s.rotation.y = q * 1.2; } });
    // objetos en uso
    heroes = heroes.filter(h => {
      h.t += dt; const q = h.t, o = h.o; if (q > 1.5) { o.removeFromParent(); return false; } const A = io(q / .42), B = h.tgt ? io((q - .55) / .4) : 0; o.position.copy(h.src).lerp(h.dst, A); o.position.y += Math.sin(A * PI) * .25; if (h.tgt) o.position.lerp(h.tgt, B); o.rotation.set(h.k === 'cerveza' ? -B * .9 : .5 * A, q * (h.k === 'cerveza' ? .4 : 3.4) + h.by.face, 0); if (h.k === 'sierra' && B > .5) { o.position.x += Math.sin(q * 26) * .13; o.rotation.set(PI / 2, h.by.face, 0); }
      o.scale.setScalar((1 + back(q / .3) * .75) * (1 - io((q - 1.18) / .3))); return true;
    });
    // tragos
    for (const f of figs.values()) { const q = f.drink === undefined ? 9 : clock - f.drink; f.mug.visible = f.alive && (N < 13 || tv); if (q < 1.5 && f.alive && !f.isMe) { if (!f.base) f.base = f.mug.position.clone(); const e = io(q / .4) * (1 - io((q - 1.05) / .4)); f.mug.position.copy(f.base).lerp(headOf(f).addScaledVector(tmp.copy(f.pos).normalize(), -.42).add(V(0, -.25, 0)), e); f.mug.rotation.set(0, f.face + PI, 0); f.mug.rotateX(-e * io((q - .35) / .3) * .9); } else if (f.base) { f.mug.position.copy(f.base); f.mug.rotation.set(0, 0, 0); f.base = null; f.drink = undefined; } }
    // partículas
    bits = bits.filter(b => {
      b.t += dt; if (b.t > b.life) { drop(b); return false; } const o = b.o; b.v.y -= (b.g || 0) * dt; if (b.drag) b.v.multiplyScalar(Math.exp(-b.drag * dt)); o.position.addScaledVector(b.v, dt);
      if (b.bounce && o.position.y < .04 && b.v.y < 0 && Math.hypot(o.position.x, o.position.z) < tableR) { o.position.y = .04; b.v.multiplyScalar(.6); b.v.y *= -b.bounce / .6; b.spin.multiplyScalar(.6); } if (b.floor !== undefined && o.position.y < b.floor) { o.position.y = b.floor; b.v.set(0, 0, 0); b.spin = null; }
      if (b.spin) { o.rotation.x += b.spin.x * dt; o.rotation.y += b.spin.y * dt; o.rotation.z += b.spin.z * dt; } if (b.line) o.lookAt(tmp.copy(o.position).add(b.v)); if (b.smoke) { const q = b.t / b.life; o.scale.setScalar(b.smoke * (1 + q * 3.2)); o.material.opacity = b.op * Math.min(1, b.t * 9) * (1 - q); } return true;
    });
    shake = Math.max(0, shake - dt * 1.9); hurt = Math.max(0, hurt - dt * .95); direct(dt);
    if (!draw || !canvas.width || !canvas.clientHeight) return; cam.updateMatrixWorld();
    cad++; const every = [6, 3, 2, 1][Q]; R.shadowMap.autoUpdate = cad % every === 0 || !lamp.shadow.map; // sombras y reflejo no hacen falta en cada cuadro
    if (Q >= 2) { if (Q > 2 || cad % 2 === 1) reflect(); rU.kR.value = 1; } else rU.kR.value = 0;
    const u = grade.uniforms; u.t.value = clock % 10; u.hurt.value = hurt; u.ca.value = Math.max(boom, hurt * .7); u.mood.value = mood; bloom.enabled = Q >= 2; comp.render(dt); // siempre por el mismo camino: cambiar de calidad no recompila nada
    const W = canvas.clientWidth, H = canvas.clientHeight;
    const laid = [];
    for (const f of figs.values()) { if (f.tag.hidden) continue; tmp.copy(headOf(f)).add(V(0, f.alive ? .8 : .45, 0)).project(cam); const gone = tmp.z >= 1 || Math.abs(tmp.x) > (tv ? .97 : N > 7 ? .96 : 1.12) || (tv && (act || heroes.length || winAt >= 0 || g.phase === 'load')) || (tv && tmp.y < -.75), half = (f.tw || (f.th = f.tag.offsetHeight, f.tw = f.tag.offsetWidth)) / 2 + 2; f.tag.style.visibility = gone ? 'hidden' : ''; if (gone) continue; const x = clamp((tmp.x + 1) / 2 * W, half, W - half), th = f.th; let y = Math.max(tv ? 60 + th : 20, (1 - tmp.y) / 2 * H); for (const l of laid) if (Math.abs(l.x - x) < l.w + half - 2 && Math.abs(l.y - y) < th) y = l.y + th + 2; laid.push({ x, y, w: half }); f.tag.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; }
  }
  function setQ() { const s = [512, 768, 1024, 2048][Q]; if (Q > 2) rcam.layers.enable(1); else rcam.layers.disable(1); if (lamp.shadow.mapSize.x !== s) { lamp.shadow.mapSize.setScalar(s); if (lamp.shadow.map) { lamp.shadow.map.dispose(); lamp.shadow.map = null; } } beamG.visible = Q > 0; resize(); }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; const budget = [3.2e5, 5e5, 9e5, 2.3e6][Q], pr = Math.min(devicePixelRatio || 1, Math.sqrt(budget / (w * h)), isTv ? 560 / h : 1.15); // píxel grueso a propósito: más sucio y más liviano
    R.setPixelRatio(pr); R.setSize(w, h, false); comp.setPixelRatio(pr); comp.setSize(w, h); const k = Q > 2 ? .6 : .45; rrt.setSize(w * pr * k | 0, h * pr * k | 0); dust.material.uniforms.z.value = h * pr; cam.aspect = w / h; cam.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas); setQ();
  { // sube texturas y compila todo ahora, por partes: así nada se traba la primera vez que aparece
    const nap = () => new Promise(r => setTimeout(r)); for (const k in kit.t) { R.initTexture(kit.t[k]); await nap(); }
    const tmpG = new T.Group(); tmpG.add(actor(0), actor(2), hat('#e0a83a', 0), hat('#e0a83a', 2), shells[0].clone(true), shells[1].clone(true), cMesh('r', '7'), cMesh('x', 'x')); await nap(); for (const k in kit.items) { tmpG.add(itemMesh(k)); }
    tmpG.add(new T.Sprite(new T.SpriteMaterial({ map: soft, transparent: true, depthWrite: false, opacity: .3 })), new T.Mesh(bitG, sparkM), ...confM.map(m => new T.Mesh(bitG, m))); star.visible = true; cG.visible = true; scene.add(tmpG); buildTable(1.8);
    cam.position.set(0, 3, 6); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); R.setRenderTarget(rtC);
    try { await R.compileAsync(scene, cam); await nap(); R.render(scene, cam); R.setRenderTarget(null); await nap(); comp.render(0); } catch (e) {} R.setRenderTarget(null); star.visible = false; cG.visible = false; tmpG.removeFromParent(); cut = true; R.shadowMap.needsUpdate = true; // la sombra guardada es la del calentamiento: hay que rehacerla
  }
  return {
    update, event, step(s, draw) { for (let i = 0; i < Math.round(s * 30); i++) tick(1 / 30, true, false); if (draw) tick(.001, true, true); }, get q() { return Q; }, get clock() { return clock; }, debug: { scene, cam, figs, R, gun },
    start() { if (!run) { run = true; cut = true; last = performance.now(); resize(); raf = requestAnimationFrame(frame); } },
    stop() { run = false; cancelAnimationFrame(raf); act = null; view = null; me = null; moodT = mood = 0; winAt = died = -1; timers = []; cardsOff(); [...figs.values()].forEach(killFig); [...rack, ...heroes.map(h => h.o), ...bits.map(b => b.o)].forEach(o => o.removeFromParent()); rack = []; heroes = []; bits = []; }
  };
}

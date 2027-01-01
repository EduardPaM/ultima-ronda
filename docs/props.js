// Modelos: carga, personajes unidos en una sola malla, escopeta y objetos.
import * as T from './lib/three.module.min.js';
import { GLTFLoader } from './lib/GLTFLoader.js';
import { HDRLoader } from './lib/HDRLoader.js';
import { mergeGeometries } from './lib/BufferGeometryUtils.js';
import { clone as cloneSkinned } from './lib/SkeletonUtils.js';

export const CAST = ['Barbarian', 'Rogue_Hooded', 'Skeleton_Minion', 'Mage', 'Knight', 'Skeleton_Rogue', 'Rogue', 'Skeleton_Mage', 'Skeleton_Warrior'];
const ITEM_FILES = ['lupa', 'cerveza', 'cigarro', 'sierra', 'ganzua'];
const LOWER = /^(root|hips|upperleg|lowerleg|foot|toes)/;
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); return o; };

// ---------- carga con avance ----------
export const kit = { ready: null, progress: 0 };
export function preload() {
  if (kit.ready) return kit.ready;
  const gl = new GLTFLoader(), tl = new T.TextureLoader();
  gl.register(p => { p.textureLoader = new T.TextureLoader(p.options.manager); return { name: 'texturas-img' }; }); // sin fetch de blob:, que algunos visores bloquean
  const names = [...CAST.map(c => 'c_' + c), 'anims', ...ITEM_FILES.map(i => 'i_' + i), 'bottles', 'lamp', 'stool', 'barrel'];
  const tex = ['wood_table_001', 'old_wood_floor', 'dark_wood'].flatMap(t => ['Diffuse', 'nor_gl', 'arm'].map(m => [t, m]));
  let done = 0; const total = names.length + tex.length + 1, step = x => { kit.progress = ++done / total; return x; };
  kit.g = {}; kit.t = {}; const fonts = Promise.all(["40px 'Rubik Dirt'", '30px Jersey', '40px Shrikhand'].map(f => document.fonts.load(f).catch(() => {})));
  return kit.ready = Promise.all([
    fonts,
    ...names.map(n => gl.loadAsync(`models/${n}.glb`).then(g => { kit.g[n] = g; step(); })),
    ...tex.map(([t, m]) => tl.loadAsync(`tex/${t}_${m}.jpg`).then(x => { x.wrapS = x.wrapT = T.RepeatWrapping; x.anisotropy = 4; if (m === 'Diffuse') x.colorSpace = T.SRGBColorSpace; kit.t[t + '_' + m] = x; step(); })),
    new HDRLoader().loadAsync('tex/bar.hdr').then(x => { const d = x.image.data, top = T.DataUtils.toHalfFloat(9); for (let i = 0; i < d.length; i++) if (d[i] > top && i % 4 < 3) d[i] = top; // sin puntos que quemen el reflejo
      x.mapping = T.EquirectangularReflectionMapping; kit.hdr = x; step(); })
  ]).then(async () => {
    await library();
    kit.clips = {};
    for (const a of kit.g.anims.animations) {
      const n = a.name, lo = a.tracks.filter(t => LOWER.test(t.name)), up = a.tracks.filter(t => !LOWER.test(t.name));
      kit.clips[n] = { lo: new T.AnimationClip(n + '_lo', a.duration, lo), up: new T.AnimationClip(n + '_up', a.duration, up), d: a.duration };
    }
    kit.items = makeItems(); kit.mug = kit.g.i_cerveza.scene;
    return kit;
  }).catch(e => { kit.ready = null; throw e; });
}

// ---------- vestidor: cabezas, ropa, capas y sombreros intercambiables sobre el mismo esqueleto ----------
const TELA = { Barbarian: '01 11', Knight: '30 70', Mage: '01 71', Rogue: '01 11', Rogue_Hooded: '01 11', Skeleton_Minion: '70 50', Skeleton_Mage: '22 70', Skeleton_Rogue: '70 22', Skeleton_Warrior: '30 70' };
const HATS = { 5: ['Barbarian', /_Hat$/], 6: ['Mage', /_Hat$/], 7: ['Knight', /_Helmet$/], 8: ['Skeleton_Mage', /_Hat$/], 9: ['Skeleton_Warrior', /_Helmet$/], 10: ['Skeleton_Rogue', /_Hood$/] };
const CAPES = [null, 'Barbarian', 'Knight', 'Mage', 'Rogue', 'Skeleton_Rogue', 'Skeleton_Warrior', 'Skeleton_Minion'];
let lib = null; const nap = () => new Promise(r => setTimeout(r)); // reparte el trabajo para no congelar la pantalla
async function library() {
  if (lib) return;
  const out = { head: [], body: [], cape: [null], hat: {}, tex: {} }; let master = null;
  for (const name of CAST) {
    const root = kit.g['c_' + name].scene, sk = [], rigid = []; root.updateMatrixWorld(true); root.traverse(o => { if (o.isSkinnedMesh) sk.push(o); else if (o.isMesh) rigid.push(o); });
    const S = sk[0].skeleton; if (!master) master = S; const idx = new Map(master.bones.map((b, i) => [b.name, i])), own = new Map(S.bones.map((b, i) => [b.name, i])), skel = name.startsWith('Skeleton'), tela = TELA[name].split(' ');
    const lum = m => { const t = m.map; if (!t) return null; if (t.userData.lum) return t.userData.lum; const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(t.image, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data, L = []; for (let r = 0; r < 4; r++) for (let q = 0; q < 8; q++) { let a = 0; for (let y = 1; y < 15; y++) for (let z = 1; z < 7; z++) { const o = ((r * 16 + y) * 64 + q * 8 + z) * 4, f = v => (v / 255) ** 2.2; a += f(d[o]) * .2126 + f(d[o + 1]) * .7152 + f(d[o + 2]) * .0722; } L[r * 8 + q] = a / 84; } return t.userData.lum = L; };
    // pinta: 1 piel, 2 pelo, 3 ropa, 4 capa, 5 sombrero
    const kind = (what, cell) => what === 'cape' ? 4 : what === 'hat' ? (/^(70|11|30|22|40)$/.test(cell) ? 5 : 0) : cell === (skel ? '11' : '00') || (name === 'Mage' && cell === '72') ? 1 : what === 'head' && !skel && cell === '10' ? 2 : tela.includes(cell) ? 3 : 0;
    const KIND = {}; for (const w of ['head', 'body', 'cape', 'hat']) KIND[w] = Array.from({ length: 32 }, (_, i) => kind(w, '' + i % 8 + (i >> 3)));
    const bake = async (list, what, toHead) => {
      await nap(); const tb = KIND[what];
      const by = new Map(); let eye = [0, 0, 0, 0], top = 0; const hi = idx.get('head'), inv = master.boneInverses[hi];
      for (const m of list) {
        const eyes = /_Eyes$/.test(m.name), g = m.geometry, p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, c = p.count, L = lum(m.material), A = { position: new Float32Array(c * 3), normal: new Float32Array(c * 3), uv: new Float32Array(c * 2), tinte: new Float32Array(c * 2), skinIndex: new Uint16Array(c * 4), skinWeight: new Float32Array(c * 4) }, v = new T.Vector3();
        let mat = new T.Matrix4(), bone = -1; if (!m.isSkinnedMesh) { let b = m.parent; while (b && !own.has(b.name)) b = b.parent; const bi = own.get(b.name); bone = idx.get(b.name); mat = toHead ? b.matrixWorld.clone().invert().multiply(m.matrixWorld) : S.boneInverses[bi].clone().invert().multiply(b.matrixWorld.clone().invert()).multiply(m.matrixWorld); }
        const nm = new T.Matrix3().getNormalMatrix(mat);
        for (let i = 0; i < c; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(mat).toArray(A.position, i * 3); const u = uv ? uv.getX(i) : 0, w = uv ? uv.getY(i) : 0, cell = Math.min(3, w * 4 | 0) * 8 + Math.min(7, u * 8 | 0); if (uv) { A.uv[i * 2] = u; A.uv[i * 2 + 1] = w; } if (L) { A.tinte[i * 2] = tb[cell]; A.tinte[i * 2 + 1] = L[cell] || .5; }
          if (what === 'head') { v.applyMatrix4(inv); top = Math.max(top, v.y); if (eyes || (!skel && cell === 2)) { eye[0] += Math.abs(v.x); eye[1] += v.y; eye[2] = Math.max(eye[2], v.z); eye[3]++; } }
          v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray(A.normal, i * 3);
          for (let k = 0; k < 4; k++) if (bone >= 0) { A.skinIndex[i * 4 + k] = bone; A.skinWeight[i * 4 + k] = k ? 0 : 1; } else { A.skinIndex[i * 4 + k] = idx.get(S.bones[g.attributes.skinIndex.getComponent(i, k)].name) ?? 0; A.skinWeight[i * 4 + k] = g.attributes.skinWeight.getComponent(i, k); }
        }
        const o = new T.BufferGeometry(); for (const k in A) if (!toHead || !k.startsWith('skin')) o.setAttribute(k, new T.BufferAttribute(A[k], { position: 3, normal: 3, uv: 2, tinte: 2, skinIndex: 4, skinWeight: 4 }[k])); o.setIndex(g.index ? Array.from(g.index.array) : Array.from({ length: c }, (_, i) => i));
        const key = m.material.name; if (!by.has(key)) by.set(key, { m: m.material, g: [] }); by.get(key).g.push(o);
      }
      const P = [...by.values()]; if (!P.length) return null; return { geo: mergeGeometries(P.map(q => mergeGeometries(q.g)), true), mats: P.map(q => q.m), top, eye: eye[3] ? { x: eye[0] / eye[3], y: eye[1] / eye[3], z: eye[2] } : null };
    };
    const all = [...sk, ...rigid], f = r => all.filter(m => r.test(m.name));
    out.head.push(await bake(f(/_(Head|Head_Hooded|Skull|Jaw|Eyes)$/), 'head')); out.body.push(await bake(f(/_(Body|ArmLeft|ArmRight|LegLeft|LegRight)$/), 'body'));
    const ci = CAPES.indexOf(name); if (ci > 0) out.cape[ci] = await bake(f(/_(Cape|Cloak)$/), 'cape');
    for (const k in HATS) if (HATS[k][0] === name) out.hat[k] = await bake(f(HATS[k][1]), 'hat', true);
  }
  // esqueleto limpio para clonar
  const root = kit.g.c_Barbarian.scene, del = []; out.rig = cloneSkinned(root); out.rig.traverse(o => { if (o.isMesh) del.push(o); }); del.forEach(o => o.removeFromParent()); out.names = master.bones.map(b => b.name); out.inv = master.boneInverses; lib = out;
}
function paint(src, tint) { // materiales con cinco tintes independientes
  return src.map(m0 => {
    const m = m0.clone(); m.metalness = 0; m.roughness = .62; m.side = T.DoubleSide; if (/glow/i.test(m0.name)) { m.emissive = new T.Color('#7fe9ff'); m.emissiveIntensity = 2.2; return m; }
    m.onBeforeCompile = s => { s.uniforms.uT = { value: tint }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 tinte; varying vec2 vT;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvT = tinte;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vT; uniform vec4 uT[6];').replace('#include <map_fragment>', '#include <map_fragment>\n{ int k = int(vT.x + .5); if (k > 0) { vec4 c = uT[k]; if (c.a > .5) diffuseColor.rgb = c.rgb * clamp(dot(diffuseColor.rgb, vec3(.2126, .7152, .0722)) / max(.02, vT.y), .3, 2.); } }'); };
    m.customProgramCacheKey = () => 'vestidor'; return m;
  });
}
export function dress(a) { // a = aspecto ya validado; devuelve el personaje completo
  const P = Looks.PARTS, root = cloneSkinned(lib.rig), bones = {}, mats = [], skins = [], extras = []; root.traverse(o => { if (o.isBone) bones[o.name] = o; });
  const col = (i, k) => { const h = P[i].h[a[k ?? i]]; if (!h) return new T.Vector4(0, 0, 0, 0); const c = new T.Color(h); return new T.Vector4(c.r, c.g, c.b, 1); }, tint = [new T.Vector4(), col(3), col(4), col(5), col(6), col(8)];
  const S = new T.Skeleton(lib.names.map(n => bones[n]), lib.inv), rig = bones[lib.names[0]].parent;
  for (const q of [lib.head[a[0]], lib.body[a[1]], lib.cape[a[2]]]) { if (!q) continue; const ms = paint(q.mats, tint), m = new T.SkinnedMesh(q.geo, ms); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; rig.add(m); m.bind(S, new T.Matrix4()); mats.push(...ms); skins.push(m); }
  const H = lib.head[a[0]], eye = H.eye || { x: .2, y: .45, z: .5 }, hc = P[8].h[a[8]], put = (b, o) => { o.traverse(x => { if (x.isMesh) x.castShadow = true; }); b.add(o); extras.push(o); return o; };
  if (a[7] >= 1 && a[7] <= 4) { const o = put(bones.head, weld(hat(hc || Art.COLORS[(a[0] * 5 + a[7]) % 9], a[7] - 1))); o.position.y = H.top - .1; o.rotation.set(-.08, 0, .09); }
  else if (lib.hat[a[7]]) { const q = lib.hat[a[7]], ms = paint(q.mats, tint), o = put(bones.head, new T.Mesh(q.geo, ms)); mats.push(...ms); }
  else if (a[7] > 10) { const o = put(bones.head, gear('hat', a[7], hc)); o.position.y = H.top - .1; }
  if (a[9]) put(bones.head, gear('cara', a[9], null, eye));
  if (a[10]) { const g = gear('extra', a[10]), w = new T.Group(), hw = new T.Vector3().setFromMatrixPosition(lib.inv[lib.names.indexOf('head')].clone().invert()); g.position.copy(hw); w.add(g); w.applyMatrix4(lib.inv[lib.names.indexOf('chest')]); put(bones.chest, w); }
  root.userData = { bones, skins, extras, show(v) { skins.forEach(o => o.visible = v); extras.forEach(o => o.visible = v); }, dispose() { mats.forEach(m => m.dispose()); extras.forEach(e => e.traverse(o => { if (o.isMesh && !Object.values(lib.hat).some(h => h && h.geo === o.geometry)) o.geometry.dispose(); })); S.dispose(); } }; return root;
}
export const actor = i => { const a = Looks.base(i); a[7] = 0; return dress(a); };
// une las piezas que comparten material: un collar de 18 flores pasa de 18 dibujos a 4
const gearMat = new Map();
function weld(g) {
  const by = new Map(), out = new T.Group(); g.updateMatrixWorld(true); g.traverse(o => { if (!o.isMesh) return; const x = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal') x.deleteAttribute(k); x.applyMatrix4(o.matrixWorld); if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(x); o.geometry.dispose(); });
  for (const [m, l] of by) out.add(new T.Mesh(l.length > 1 ? mergeGeometries(l) : l[0], m)); return out;
}
// accesorios modelados en código
function gear(kind, k, c, e) {
  const g = new T.Group(), M = (col, o) => { const k = col + JSON.stringify(o || {}); if (!gearMat.has(k)) gearMat.set(k, new T.MeshPhysicalMaterial({ color: col, roughness: .45, ...o })); return gearMat.get(k); }, ink = M('#14110f', { roughness: .3, clearcoat: .8 }), gold = M('#e8b23c', { metalness: 1, roughness: .2 }), add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = mesh(geo, m, x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  if (kind === 'hat') {
    const cl = M(c || '#8a5a2c', { roughness: .8 });
    if (k === 11) { add(new T.LatheGeometry([[0, .5], [.1, .5], [.2, .4], [.27, .1], [.3, .04], [.55, .0], [.84, .1], [.92, .2], [.94, .19], [.85, .06], [.55, -.04], [0, -.04]].map(p => new T.Vector2(...p)), 40), cl); add(new T.TorusGeometry(.275, .03, 8, 36), gold, 0, .09, 0, Math.PI / 2); add(new T.TorusGeometry(.91, .022, 8, 48), gold, 0, .18, 0, Math.PI / 2); }
    else if (k === 12) for (const s of [-1, 1]) { const cu = new T.QuadraticBezierCurve3(new T.Vector3(s * .22, -.12, .1), new T.Vector3(s * .42, .12, .1), new T.Vector3(s * .3, .36, .14)); for (let i = 0; i < 9; i++) { const p = cu.getPoint(i / 8); add(new T.SphereGeometry(.085 * (1 - i / 10), 12, 10), M(c || '#b8261a', { clearcoat: .6 }), p.x, p.y, p.z); } }
    else if (k === 13) { add(new T.TorusGeometry(.33, .035, 10, 44), new T.MeshStandardMaterial({ color: c || '#ffdf7a', emissive: c || '#ffc94a', emissiveIntensity: 1.6 }), 0, .32, 0, Math.PI / 2 - .12); }
    else for (const s of [-1, 1]) { const o = add(new T.CapsuleGeometry(.1, .42, 6, 16), M(c || '#f2ead8', { roughness: .9 }), s * .17, .24, 0, 0, 0, s * -.16); o.scale.z = .5; const q = add(new T.CapsuleGeometry(.055, .34, 6, 14), M('#e58aa0', { roughness: .9 }), s * .17, .24, .035, 0, 0, s * -.16); q.scale.z = .5; }
  } else if (kind === 'cara') {
    const { x, y, z } = e, arms = m => { for (const s of [-1, 1]) add(new T.BoxGeometry(.02, .03, .5), m, s * (x + .2), y + .02, z - .24); };
    if (k === 1) { for (const s of [-1, 1]) { const o = add(new T.BoxGeometry(.28, .17, .04), ink, s * x, y, z + .035); o.rotation.z = s * -.05; } add(new T.BoxGeometry(x * 2, .035, .03), ink, 0, y + .06, z + .04); arms(ink); }
    else if (k === 2) { for (const s of [-1, 1]) { add(new T.TorusGeometry(.135, .016, 10, 32), gold, s * x, y, z + .04); add(new T.CircleGeometry(.125, 28), new T.MeshPhysicalMaterial({ color: '#bfe8ff', transparent: true, opacity: .22, roughness: .05 }), s * x, y, z + .038); } add(new T.TorusGeometry(.06, .012, 8, 14, Math.PI), gold, 0, y, z + .04); arms(gold); }
    else if (k === 3) { add(new T.CylinderGeometry(.145, .15, .03, 24), ink, x, y, z + .03, Math.PI / 2); const t = add(new T.TorusGeometry(.52, .016, 6, 48), ink, 0, y + .06, z - .5, Math.PI / 2, 0, 0); t.rotation.set(Math.PI / 2, .2, 0); t.scale.set(1, .99, 1); }
    else if (k === 4) for (const s of [-1, 1]) { const cu = new T.QuadraticBezierCurve3(new T.Vector3(s * .015, y - .17, z + .08), new T.Vector3(s * .17, y - .3, z + .09), new T.Vector3(s * .33, y - .1, z + .02)); for (let i = 0; i < 12; i++) { const p = cu.getPoint(i / 11); add(new T.SphereGeometry(.072 * (1 - (i / 11) ** 2 * .72), 10, 8), M('#2b1a10', { roughness: .8 }), p.x, p.y, p.z); } }
    else if (k === 5) add(new T.SphereGeometry(.1, 20, 16), M('#d8261a', { clearcoat: 1, roughness: .2 }), 0, y - .1, z + .05);
    else if (k === 6) { const q = new T.Group(); q.position.set(.1, y - .25, z + .02); q.rotation.set(1.25, 0, -.85); g.add(q); q.add(mesh(new T.CylinderGeometry(.042, .046, .36, 14), M('#6a3f22', { roughness: .9 }), 0, .18, 0), mesh(new T.CylinderGeometry(.047, .047, .04, 14), M('#dba32e'), 0, .09, 0), mesh(new T.CylinderGeometry(.044, .044, .045, 14), new T.MeshStandardMaterial({ color: '#331100', emissive: '#ff5a1c', emissiveIntensity: 2.4 }), 0, .375, 0)); }
    else if (k === 7) { for (const s of [-1, 1]) { const o = add(new T.TorusGeometry(.13, .05, 8, 28), ink, s * x, y, z + .015); o.scale.set(1.15, .85, .45); } add(new T.BoxGeometry(.14, .08, .04), ink, 0, y + .01, z + .015); const t = add(new T.TorusGeometry(.52, .022, 6, 48), ink, 0, y, z - .5); t.rotation.x = Math.PI / 2; }
    else { const h = new T.Shape(); h.moveTo(0, -.13); h.bezierCurveTo(-.2, .0, -.14, .15, 0, .06); h.bezierCurveTo(.14, .15, .2, .0, 0, -.13); const q = new T.ExtrudeGeometry(h, { depth: .02, bevelEnabled: true, bevelSize: .012, bevelThickness: .01 }); for (const s of [-1, 1]) add(q, M('#e0407e', { clearcoat: 1, roughness: .2 }), s * x, y, z + .03); arms(M('#e0407e')); }
  } else {
    if (k === 1) { add(new T.TorusGeometry(.37, .036, 10, 44), gold, 0, -.17, .1, Math.PI / 2 - .5); add(new T.CylinderGeometry(.1, .1, .035, 24), gold, 0, -.41, .45, Math.PI / 2 - .2); }
    else if (k === 2) { for (const s of [-1, 1]) { const o = add(new T.ConeGeometry(.085, .17, 4), M('#b8261a', { roughness: .5 }), s * .09, -.1, .37, 0, 0, s * Math.PI / 2); o.scale.z = .5; } add(new T.SphereGeometry(.042, 12, 10), M('#7a140c'), 0, -.1, .38); }
    else if (k === 3) { const w = M('#b8261a', { roughness: 1 }); add(new T.TorusGeometry(.27, .085, 12, 36), w, 0, -.05, .03, Math.PI / 2); add(new T.BoxGeometry(.15, .42, .06), w, .14, -.28, .33, -.12, 0, .1); add(new T.BoxGeometry(.155, .05, .065), M('#e9e0c7', { roughness: 1 }), .16, -.42, .35, -.12, 0, .1); }
    else for (let i = 0; i < 18; i++) { const t = i / 18 * Math.PI * 2; add(new T.IcosahedronGeometry(.085, 0), M(['#e0407e', '#f2c230', '#f2ead8', '#e06a24'][i % 4], { roughness: .9 }), Math.cos(t) * .38, -.15 - Math.sin(t) * .17, .09 + Math.sin(t) * .35, i, i * 2); }
  }
  return weld(g);
}

// ---------- escopeta: apunta a +Z, el origen está en la empuñadura ----------
export function shotgun() {
  const g = new T.Group(), t = kit.t;
  const steel = new T.MeshStandardMaterial({ color: '#6b747b', metalness: .92, roughness: .34, envMapIntensity: 1.8 }), dark = new T.MeshStandardMaterial({ color: '#2a2e33', metalness: .85, roughness: .45, envMapIntensity: 1.5 }), brass = new T.MeshStandardMaterial({ color: '#d9a441', metalness: 1, roughness: .22 });
  const wt = n => { const x = t['dark_wood_' + n].clone(); x.repeat.set(1.6, 1.6); x.needsUpdate = true; return x; };
  const wood = new T.MeshPhysicalMaterial({ map: wt('Diffuse'), color: '#d89a70', normalMap: wt('nor_gl'), roughness: .5, clearcoat: .8, clearcoatRoughness: .18 });
  const tube = (r, l, m, y, z, s = 16) => { const c = mesh(new T.CylinderGeometry(r, r, l, s), m, 0, y, z); c.rotation.x = Math.PI / 2; g.add(c); return c; };
  const side = (pts, w, m, bev = .02) => { const sh = new T.Shape(); pts.forEach((p, i) => p.length === 2 ? (i ? sh.lineTo(...p) : sh.moveTo(...p)) : sh.quadraticCurveTo(...p)); const e = new T.ExtrudeGeometry(sh, { depth: w - bev * 2, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 3, curveSegments: 10 }); e.translate(0, 0, -(w - bev * 2) / 2); e.rotateY(-Math.PI / 2); const o = mesh(e, m); g.add(o); return o; };
  // perfil lateral: x = hacia el cañón, y = arriba
  side([[-.16, -.085], [.36, -.085], [.36, .06], [.3, .092], [-.1, .092], [-.16, .05]], .13, steel, .014);
  side([[-.13, .05], [-.13, -.08], [-.2, -.2, -.33, -.2], [-.44, -.17], [-.92, -.31], [-.95, -.29], [-.93, -.02], [-.9, .0], [-.42, -.0], [-.28, -.005, -.13, .05]], .115, wood, .03);
  side([[-.955, -.315], [-.985, -.31], [-.965, .0], [-.935, .01]], .11, dark, .012);
  const port = mesh(new T.BoxGeometry(.012, .06, .2), dark, .068, .03, .08); g.add(port);
  const near = tube(.047, .55, steel, .045, .63), far = tube(.047, .75, steel, .045, 1.28); far.name = 'cañón';
  tube(.036, .95, steel, -.05, .83); tube(.042, .05, dark, -.05, 1.32);
  const rib = mesh(new T.BoxGeometry(.018, .012, .72), dark, 0, .098, 1.28), bead = mesh(new T.SphereGeometry(.014, 10, 8), brass, 0, .112, 1.63), bore = mesh(new T.CircleGeometry(.036, 20), new T.MeshBasicMaterial({ color: '#000' }), 0, .045, 1.6565), ringM = mesh(new T.TorusGeometry(.043, .008, 8, 24), steel, 0, .045, 1.655);
  const tip = new T.Group(); tip.add(rib, bead, ringM, far); g.add(tip, bore);
  const guard = mesh(new T.TorusGeometry(.062, .011, 8, 20, Math.PI * 1.15), dark, 0, -.09, .03); guard.rotation.set(0, Math.PI / 2, 0); guard.rotation.order = 'YXZ'; guard.rotation.z = Math.PI * .92; g.add(guard);
  const trig = mesh(new T.BoxGeometry(.012, .06, .016), brass, 0, -.115, .03); trig.rotation.x = .3; g.add(trig);
  const pr = []; for (let i = 0; i <= 28; i++) { const z = i / 28; pr.push(new T.Vector2(.066 + .008 * Math.cos(z * 28 * 1.6) * (z > .08 && z < .92 ? 1 : 0) - .012 * (z < .04 || z > .96 ? 1 : 0), (z - .5) * .4)); }
  const pump = mesh(new T.LatheGeometry(pr, 18), wood, 0, -.045, .74); pump.rotation.x = Math.PI / 2; g.add(pump);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData = { pump, trig, bore, tip, saw(on) { tip.visible = !on; bore.position.z = on ? .906 : 1.6565; }, muzzle: () => new T.Vector3(0, .045, tip.visible ? 1.68 : .93) };
  return g;
}
const profile = a => a.map(p => new T.Vector2(...p));
const hullTex = {};
function hullMap(c) { if (hullTex[c]) return hullTex[c]; const k = document.createElement('canvas'); k.width = 256; k.height = 128; const x = k.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 256, 128); for (let i = 0; i < 256; i += 8) { x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(i, 0, 2, 128); x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(i + 3, 0, 2, 128); } x.fillStyle = 'rgba(245,232,200,.85)'; x.font = '30px Jersey, sans-serif'; for (const o of [20, 148]) { x.fillText('CAL. 12', o, 74); } for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(15,8,4,${(i * 7 % 10) / 28})`; x.fillRect(i * 89 % 256, i * 53 % 128, 1 + i % 5, 1 + i % 3); } const t = new T.CanvasTexture(k); t.colorSpace = T.SRGBColorSpace; return hullTex[c] = t; }
export function shellMesh(live) {
  const g = new T.Group(), c = live ? '#c3261a' : '#3c86a8';
  const hull = new T.MeshPhysicalMaterial({ map: hullMap(c), roughness: .5, clearcoat: .25, emissive: c, emissiveIntensity: .1 }), brass = new T.MeshStandardMaterial({ color: '#e0ac4a', metalness: 1, roughness: .2 });
  g.add(mesh(new T.LatheGeometry(profile([[0, .06], [.05, .06], [.05, .2], [.046, .212], [.02, .205], [0, .198]]), 20), hull), mesh(new T.LatheGeometry(profile([[0, 0], [.058, 0], [.058, .01], [.052, .014], [.052, .075], [.05, .08]]), 20), brass));
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
}

// ---------- objetos ----------
function makeItems() {
  const out = {}, metal = new T.MeshStandardMaterial({ color: '#c9d0d4', metalness: 1, roughness: .25 }), brass = new T.MeshStandardMaterial({ color: '#dba545', metalness: 1, roughness: .22 }), black = new T.MeshStandardMaterial({ color: '#202428', roughness: .5 });
  const lit = (c, k = 2) => new T.MeshStandardMaterial({ color: '#111', emissive: c, emissiveIntensity: k });
  const bake = (root, fit, rx = 0, rz = 0) => { // orienta, apoya en la mesa y escala a "fit"
    const h = new T.Group(); h.add(root); root.rotation.set(rx, 0, rz); h.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(h), s = b.getSize(new T.Vector3()), k = fit / Math.max(s.x, s.y, s.z), c = b.getCenter(new T.Vector3()), m = new T.Matrix4().makeScale(k, k, k).multiply(new T.Matrix4().makeTranslation(-c.x, -b.min.y, -c.z)), parts = [];
    h.traverse(o => { if (o.isMesh) { const g = o.geometry.clone(); g.applyMatrix4(m.clone().multiply(o.matrixWorld)); for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); parts.push({ g, m: o.material }); } });
    const by = new Map(); parts.forEach(p => by.has(p.m) ? by.get(p.m).push(p.g) : by.set(p.m, [p.g]));
    return [...by].map(([m, gs]) => ({ m, g: gs.length > 1 ? mergeGeometries(gs.map(x => x.index ? x.toNonIndexed() : x)) : gs[0] }));
  };
  const G = (...o) => { const g = new T.Group(); g.add(...o); return g; }, glb = n => kit.g['i_' + n].scene.clone(true);
  // texturas pintadas a mano en canvas, con mugre
  const paint = (w, h, f, grime = .5) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); f(x, w, h); let r = 7; const R = () => (r = r * 16807 % 2147483647) / 2147483647; for (let i = 0; i < w * h / 90 * grime; i++) { x.fillStyle = `rgba(${R() < .7 ? '18,12,6' : '220,205,170'},${R() * .3})`; const k = R() * 3 + .5; x.fillRect(R() * w, R() * h, k * (R() < .2 ? 7 : 1), k); } const g = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .3, w / 2, h / 2, Math.max(w, h) * .7); g.addColorStop(0, 'rgba(20,10,0,0)'); g.addColorStop(1, `rgba(20,10,0,${.55 * grime})`); x.fillStyle = g; x.fillRect(0, 0, w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
  const box = (w, h, d, m, r = .012) => { const s = new T.Shape(), a = w / 2 - r, b = h / 2 - r; s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); const e = new T.ExtrudeGeometry(s, { depth: Math.max(.001, d - r * 2), bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 3 }); e.translate(0, 0, -(d - r * 2) / 2); return new T.Mesh(e, m); };
  const at = (o, x, y, z, rx = 0, ry = 0, rz = 0) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };
  const face = (w, h, t, z, o = {}) => at(new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: t, roughness: .55, ...o })), 0, 0, z);
  const grit = paint(128, 128, (x, w, h) => { x.fillStyle = '#a9a9a9'; x.fillRect(0, 0, w, h); for (let i = 0; i < 70; i++) { x.strokeStyle = `rgba(${i % 2 ? 255 : 60},${i % 2 ? 255 : 60},${i % 2 ? 255 : 60},.22)`; x.beginPath(); const a = i * 53 % w, b = i * 97 % h; x.moveTo(a, b); x.lineTo(a + 30 - i % 60, b + i % 17); x.stroke(); } }, 1); grit.colorSpace = T.NoColorSpace; grit.wrapS = grit.wrapT = T.RepeatWrapping;
  const worn = new T.MeshStandardMaterial({ color: '#b9c0c2', metalness: .95, roughness: .62, roughnessMap: grit, map: null }), gunm = new T.MeshStandardMaterial({ color: '#4b5154', metalness: .8, roughness: .75, roughnessMap: grit }), screw = (x, y, z) => { const s = at(mesh(new T.CylinderGeometry(.008, .008, .006, 10), worn), x, y, z, Math.PI / 2); return s; };
  out.lupa = bake(glb('lupa'), .32, -Math.PI / 2); out.cigarro = bake(glb('cigarro'), .21, -Math.PI / 2 + .02); out.sierra = bake(glb('sierra'), .4, Math.PI / 2); out.ganzua = bake(glb('ganzua'), .38, Math.PI / 2, .4);
  { // lata de cerveza
    const lab = paint(512, 256, (x, w, h) => { x.fillStyle = '#2f7350'; x.fillRect(0, 0, w, h); x.fillStyle = '#d8caa0'; x.fillRect(0, 18, w, 10); x.fillRect(0, h - 28, w, 10); for (const o of [0, 256]) { x.fillStyle = '#b32a1e'; x.beginPath(); x.ellipse(o + 128, 128, 104, 66, 0, 0, 7); x.fill(); x.strokeStyle = '#d8caa0'; x.lineWidth = 7; x.stroke(); x.fillStyle = '#efe4c4'; x.font = "84px 'Rubik Dirt', Jersey, sans-serif"; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('ÚLTIMA', o + 128, 122, 178); x.font = '30px Jersey, sans-serif'; x.fillText('CHELA 5 %', o + 128, 168); } }, .8);
    const can = new T.Mesh(new T.CylinderGeometry(.066, .066, .19, 36, 1, true), new T.MeshStandardMaterial({ map: lab, metalness: .55, roughness: .42, roughnessMap: grit })), lip = pts => new T.Mesh(new T.LatheGeometry(pts.map(p => new T.Vector2(...p)), 36), worn), top = lip([[.066, .095], [.056, .118], [.057, .124], [.053, .124], [.05, .114], [0, .114]]), bot = lip([[0, -.108], [.046, -.108], [.05, -.116], [.056, -.112], [.066, -.095]]);
    can.rotation.y = -Math.PI / 2; const tab = new T.Mesh(new T.TorusGeometry(.014, .0045, 8, 18).scale(1, 1.5, 1), worn); out.cerveza = bake(G(can, top, bot, at(tab, 0, .119, .006, -Math.PI / 2)), .29); }
  { // esposas con trinquete y cerradura
    const cuff = (x, r) => { const c = new T.Group(), arc = new T.Mesh(new T.TorusGeometry(.066, .011, 10, 40, Math.PI * 1.45), worn), arm = new T.Mesh(new T.TorusGeometry(.066, .0075, 8, 24, Math.PI * .9), metal), body = box(.05, .04, .03, worn, .008), hole = at(new T.Mesh(new T.CircleGeometry(.006, 12), new T.MeshBasicMaterial({ color: '#000' })), .062, .012, .0165); arc.rotation.z = .4; arm.rotation.z = -1.5; at(body, .062, .01, 0); c.add(arc, arm, body, hole); for (let i = 0; i < 11; i++) { const a = -1.3 + i * .12, t = new T.Mesh(new T.BoxGeometry(.006, .009, .012), metal); at(t, Math.cos(a) * .078, Math.sin(a) * .078, 0, 0, 0, a + Math.PI / 2); c.add(t); } c.position.x = x; c.rotation.set(0, x > 0 ? Math.PI : 0, r); return c; };
    const link = (x, i) => at(new T.Mesh(new T.TorusGeometry(.013, .0042, 8, 16).scale(1.35, 1, 1), worn), x, .008, 0, i % 2 ? Math.PI / 2 : 0); out.esposas = bake(G(cuff(-.125, 0), cuff(.125, .25), ...[-.036, -.013, .01, .033].map(link)), .36, -Math.PI / 2); }
  { // celular de tapita, abierto
    const scr = paint(160, 128, (x, w, h) => { x.fillStyle = '#7fc46a'; x.fillRect(0, 0, w, h); x.fillStyle = '#12300f'; x.font = '34px Jersey, monospace'; x.fillText('LLAMADA', 20, 42); x.fillText('ANÓNIMA', 20, 78); x.fillRect(20, 98, 74, 10); }, .2), pad = paint(160, 192, (x, w, h) => { x.fillStyle = '#23272b'; x.fillRect(0, 0, w, h); x.font = '26px Jersey, monospace'; x.textAlign = 'center'; '123456789*0#'.split('').forEach((k, i) => { const X = 12 + i % 3 * 48, Y = 58 + (i / 3 | 0) * 33; x.fillStyle = '#5c646a'; x.fillRect(X, Y, 40, 25); x.fillStyle = '#e9e2c8'; x.fillText(k, X + 20, Y + 20); }); x.fillStyle = '#4c9a3e'; x.fillRect(12, 16, 40, 28); x.fillStyle = '#b32a1e'; x.fillRect(108, 16, 40, 28); x.fillStyle = '#9aa2a6'; x.beginPath(); x.arc(80, 30, 17, 0, 7); x.fill(); }, .6);
    const shellM = new T.MeshStandardMaterial({ color: '#3c4348', metalness: .35, roughness: .55, roughnessMap: grit }), low = new T.Group(), up = new T.Group(); low.add(box(.1, .15, .026, shellM), face(.084, .13, pad, .0136)); const sm = new T.MeshStandardMaterial({ map: scr, emissive: '#a8ff8a', emissiveMap: scr, emissiveIntensity: .9, roughness: .3 }); up.add(box(.1, .13, .02, shellM), at(new T.Mesh(new T.PlaneGeometry(.078, .062), sm), 0, .012, .0106), at(box(.03, .005, .004, black, .001), 0, .053, .0105), at(mesh(new T.CylinderGeometry(.006, .008, .05, 10), black), .036, .088, 0)); low.position.y = -.08; at(up, 0, .058, .018, .42); const hinge = at(mesh(new T.CylinderGeometry(.014, .014, .1, 14), gunm), 0, -.002, .004, 0, 0, Math.PI / 2); out.telefono = bake(G(low, up, hinge), .34, -Math.PI / 2 + .02); }
  { // caja inversora con palanca
    const p = paint(256, 192, (x, w, h) => { x.fillStyle = '#c9a227'; x.fillRect(0, 0, w, h); x.fillStyle = '#17150f'; for (let i = -6; i < 20; i++) { x.beginPath(); x.moveTo(i * 28, 0); x.lineTo(i * 28 + 14, 0); x.lineTo(i * 28 - 12, 30); x.lineTo(i * 28 - 26, 30); x.fill(); } x.fillStyle = '#2b2d29'; x.fillRect(12, 40, 232, 140); x.fillStyle = '#d3281c'; x.fillRect(26, 120, 66, 46); x.fillStyle = '#3fa6c8'; x.fillRect(164, 120, 66, 46); x.fillStyle = '#efe4c4'; x.font = '30px Jersey, sans-serif'; x.textAlign = 'center'; x.fillText('VIVA', 59, 152); x.fillText('SALVA', 197, 152, 60); }, 1), m = new T.MeshStandardMaterial({ color: '#8a7a2c', metalness: .5, roughness: .7, roughnessMap: grit });
    const lev = new T.Group(); lev.add(at(mesh(new T.CylinderGeometry(.007, .009, .07, 12), worn), 0, .035, 0), at(mesh(new T.SphereGeometry(.018, 18, 12), new T.MeshStandardMaterial({ color: '#b32a1e', roughness: .3 })), 0, .078, 0)); out.inversor = bake(G(box(.22, .165, .07, m, .008), face(.205, .152, p, .0352), at(mesh(new T.CylinderGeometry(.024, .028, .012, 20), gunm), 0, .006, .04, Math.PI / 2), at(lev, 0, .006, .044, Math.PI / 2 - .2, 0, -.55), at(mesh(new T.SphereGeometry(.012, 14, 10), lit('#ff3a22', 2.4)), -.066, .034, .037), at(mesh(new T.SphereGeometry(.012, 14, 10), lit('#36c8f0', 1.6)), .066, .034, .037), ...[[-.095, .068], [.095, .068], [-.095, -.068], [.095, -.068]].map(q => screw(q[0], q[1], .037))), .3, -Math.PI / 2); }
  { // señal de tránsito arrancada
    const p = paint(256, 256, (x, w, h) => { x.fillStyle = '#d6a51e'; x.fillRect(0, 0, w, h); x.strokeStyle = '#17150f'; x.lineWidth = 9; x.strokeRect(12, 12, w - 24, h - 24); x.translate(128, 128); x.rotate(-Math.PI / 4); x.lineWidth = 25; x.beginPath(); x.moveTo(44, 70); x.lineTo(44, -14); x.arc(4, -14, 40, 0, Math.PI, true); x.lineTo(-36, 22); x.stroke(); x.fillStyle = '#17150f'; x.beginPath(); x.moveTo(-76, 18); x.lineTo(4, 18); x.lineTo(-36, 76); x.fill(); x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#3a2a14'; for (const [a, b] of [[60, 70], [190, 176], [176, 52]]) { x.beginPath(); x.arc(a, b, 8, 0, 7); x.fill(); x.strokeStyle = '#8a6a1a'; x.lineWidth = 4; x.stroke(); } }, 1.1);
    const pl = new T.PlaneGeometry(.22, .22, 10, 10), q = pl.attributes.position; for (let i = 0; i < q.count; i++) q.setZ(i, .012 * Math.sin(q.getX(i) * 16 + 1) * Math.cos(q.getY(i) * 11)); pl.computeVertexNormals(); const a = new T.Mesh(pl, new T.MeshStandardMaterial({ map: p, metalness: .4, roughness: .6, roughnessMap: grit })), b = new T.Mesh(pl.clone(), new T.MeshStandardMaterial({ color: '#7c817f', metalness: .8, roughness: .6, side: T.BackSide })); b.position.z = -.004; const d = G(a, b); d.rotation.z = Math.PI / 4; out.reversa = bake(G(d), .36, -Math.PI / 2); }
  { // dos caballitos servidos
    const gl = new T.MeshPhysicalMaterial({ color: '#dfeaea', transparent: true, opacity: .32, roughness: .06, metalness: 0, clearcoat: 1, side: T.DoubleSide, depthWrite: false }), liq = new T.MeshPhysicalMaterial({ color: '#c9711a', roughness: .12, clearcoat: 1, emissive: '#6a2c02', emissiveIntensity: .5 });
    const sh = x => G(new T.Mesh(new T.LatheGeometry([[0, 0], [.036, 0], [.038, .006], [.05, .1], [.046, .1], [.034, .022], [0, .02]].map(v => new T.Vector2(...v)), 28), gl), at(mesh(new T.CylinderGeometry(.0425, .034, .056, 28), liq), 0, .051, 0)), a = sh(), b = sh(); a.position.x = -.053; b.position.set(.053, 0, .02); out.compadre = bake(G(a, b), .24); }
  return out;
}
export const itemMesh = k => { const g = new T.Group(); for (const p of kit.items[k]) { const o = new T.Mesh(p.g, p.m); o.castShadow = true; g.add(o); } return g; };

// ---------- gorros de fiesta ----------
export function hat(c, kind) {
  const g = new T.Group(), foil = new T.MeshPhysicalMaterial({ color: c, metalness: .55, roughness: .28, clearcoat: .6 }), gold = new T.MeshStandardMaterial({ color: '#f0b94a', metalness: 1, roughness: .22 }), white = new T.MeshStandardMaterial({ color: '#fff4dc', roughness: .8 }), ink = new T.MeshStandardMaterial({ color: '#17130f', roughness: .6 });
  if (kind === 0) { g.add(mesh(new T.ConeGeometry(.3, .72, 28), foil, 0, .34, 0), mesh(new T.IcosahedronGeometry(.1, 2), white, 0, .72, 0)); for (let i = 0; i < 3; i++) { const b = mesh(new T.TorusGeometry(.29 - i * .085, .018, 8, 32), gold, 0, .02 + i * .2, 0); b.rotation.x = Math.PI / 2; g.add(b); } }
  else if (kind === 1) g.add(mesh(new T.LatheGeometry(profile([[0, .5], [.3, .5], [.325, .47], [.29, .05], [.3, .03], [.52, .03], [.54, .05], [.52, .0], [.28, 0]]), 36), foil), mesh(new T.CylinderGeometry(.302, .297, .1, 36, 1, true), ink, 0, .11, 0));
  else if (kind === 2) { const s = new T.CylinderGeometry(.36, .33, .3, 40, 1, true), p = s.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, .02 + .2 * Math.abs(Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 2.5))); s.computeVertexNormals(); const m = gold.clone(); m.side = T.DoubleSide; g.add(mesh(s, m, 0, .13, 0)); for (let i = 0; i < 5; i++) { const a = (i + .5) / 5 * Math.PI * 2; g.add(mesh(new T.SphereGeometry(.045, 12, 10), foil, Math.cos(a) * .36, .3, Math.sin(a) * .36)); } }
  else g.add(mesh(new T.SphereGeometry(.42, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), foil, 0, -.04, 0), mesh(new T.TorusGeometry(.41, .06, 10, 36).rotateX(Math.PI / 2), white, 0, -.02, 0), mesh(new T.IcosahedronGeometry(.11, 2), white, 0, .42, 0));
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
}
export function mugMesh() { const g = new T.Group(), m = kit.mug.clone(true), b = new T.Box3().setFromObject(m), s = .28 / (b.max.y - b.min.y); m.scale.setScalar(s); m.position.set(0, -b.min.y * s, 0); m.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.add(m); return g; }
// bomba de dibujo animado, para el icono del juego
export function bombMesh() { const g = new T.Group(), b = new T.MeshPhysicalMaterial({ color: '#191b1a', roughness: .38, metalness: .5, clearcoat: .4 }); g.add(mesh(new T.SphereGeometry(.3, 36, 24), b), mesh(new T.CylinderGeometry(.09, .1, .1, 24), b, 0, .31, 0)); const c = new T.CatmullRomCurve3([[0, .34, 0], [.03, .44, 0], [.12, .5, .03], [.21, .47, .05]].map(v => new T.Vector3(...v))); g.add(new T.Mesh(new T.TubeGeometry(c, 20, .018, 8), new T.MeshStandardMaterial({ color: '#b99a62', roughness: .9 })), mesh(new T.IcosahedronGeometry(.055, 0), new T.MeshBasicMaterial({ color: '#ffb52e' }), .23, .47, .05)); return g; }

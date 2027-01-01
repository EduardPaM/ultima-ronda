// Catálogo del vestidor. Un aspecto es una lista de 11 números: "cabeza.ropa.capa.piel.pelo.colorRopa.colorCapa.sombrero.colorSombrero.cara.extra"
(function () {
  const HUES = ['', '#e9e0c7', '#9aa0a0', '#34383a', '#7a3a22', '#b8261a', '#e06a24', '#dba32e', '#8fae3a', '#2f7d46', '#2a9a92', '#3a7fc0', '#3a3f8f', '#7a4aa8', '#c8447e', '#f0a0b4'];
  const PARTS = [
    { k: 'cabeza', n: 'Personaje', o: ['Gruñón', 'Encapuchada', 'Huesos', 'Morocho', 'Rubio', 'Calaca', 'Colorina', 'Calavera', 'Cráneo'] },
    { k: 'ropa', n: 'Ropa', o: ['Bárbaro', 'Pícara', 'Huesos', 'Mago', 'Armadura', 'Bandido', 'Aventurera', 'Brujo', 'Guerrero'], c: 5 },
    { k: 'capa', n: 'Capa', o: ['Sin capa', 'Piel de oso', 'De caballero', 'De mago', 'De pícara', 'De bandido', 'De guerrero', 'Harapo'], c: 6 },
    { k: 'piel', n: 'Piel', h: ['', '#ffe0c8', '#f5c49c', '#dba074', '#b9774a', '#8a5230', '#5a3420', '#7fae52', '#5b9ac0', '#a884c8', '#c0392b', '#b9b4a4'] },
    { k: 'pelo', n: 'Pelo', h: ['', '#1c1817', '#4a2c1c', '#8a5430', '#d9a648', '#f2e3b0', '#b8401e', '#a8a8a4', '#d84f8c', '#3a9ac0', '#4fa858', '#7a4ab0'] },
    { k: 'tela', h: HUES }, { k: 'telacapa', h: HUES },
    { k: 'sombrero', n: 'Sombrero', o: ['Nada', 'Cono de fiesta', 'De copa', 'Corona', 'Gorro', 'Oso', 'De mago', 'Yelmo', 'De brujo', 'Casco', 'Capucha', 'Charro', 'Cuernos', 'Aureola', 'Conejo'], c: 8 },
    { k: 'telasombrero', h: HUES },
    { k: 'cara', n: 'Cara', o: ['Nada', 'Lentes negros', 'Lentes redondos', 'Parche', 'Bigote', 'Nariz de payaso', 'Puro', 'Antifaz', 'Corazones'] },
    { k: 'extra', n: 'Extra', o: ['Nada', 'Cadena de oro', 'Corbatín', 'Bufanda', 'Collar hawaiano'] }
  ];
  const size = i => (PARTS[i].o || PARTS[i].h).length, CAPE = [1, 4, 7, 3, 2, 5, 4, 0, 6]; // capa original de cada personaje
  const parse = s => { const a = String(s || '').split('.').map(Number); return a.length === 11 && a.every((v, i) => Number.isInteger(v) && v >= 0 && v < size(i)) ? a : null; };
  const base = c => [c % 9, c % 9, CAPE[c % 9], 0, 0, 0, 0, 1 + c % 4, 0, 0, 0]; // como se veía cada color antes del vestidor
  const of = p => parse(p.look) || base(p.c), str = a => a.join('.');
  const rnd = n => Math.random() * n | 0, maybe = (q, n) => Math.random() < q ? 1 + rnd(n - 1) : 0;
  const random = () => { const o = rnd(9); return [rnd(9), o, maybe(.6, 8), maybe(.7, 7), maybe(.6, 12), maybe(.75, 16), maybe(.75, 16), maybe(.85, 15), maybe(.8, 16), maybe(.6, 9), maybe(.5, 5)]; };
  globalThis.Looks = { PARTS, HUES, parse, base, of, str, random, isBase: p => !parse(p.look) };
})();

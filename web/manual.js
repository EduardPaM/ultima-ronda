// Manual ilustrado: objetos de la ruleta y cartas especiales, con una demostración animada de cada uno.
(function () {
  const a = (n, c = '') => Art.img('a_' + n, 'av ' + c), sh = (k, c = '') => Art.shell(k, c), o = (k, c = '') => Art.img('o_' + k, c), g = f => Art.shot(f);
  const OBJ = [
    { k: 'lupa', t: 'Úsala antes de decidir. Si es viva, apunta a alguien. Si es de salva, dispárate y juegas otra vez.', d: `<span class="swap">${sh(null)}${sh(true)}</span>${o('lupa', 'lens')}` },
    { k: 'cerveza', t: 'Sirve para botar una bala viva que no quieres, o para acercarte a la que ya conoces.', d: `<span class="row">${sh(false, 'eject')}<span class="row slide">${sh(null)}${sh(null)}</span></span>` },
    { k: 'cigarro', t: 'No sirve con las vidas llenas. Guárdalo para cuando te den.', d: `${o('cigarro', 'puff')}<span class="row big">${g(true)}${g(true)}<span class="swap">${g(false)}${g(true)}</span></span>` },
    { k: 'esposas', t: 'Ponlas antes de dispararte o de pasar el turno a alguien peligroso. No se acumulan.', d: `<span class="row hop">${a(0)}<span class="has">${a(1)}${o('esposas', 'drop')}</span>${a(2)}<i class="mk"></i></span>` },
    { k: 'sierra', t: 'Combínala con la lupa: primero confirma que es viva. Si fallas, la sierra se pierde.', d: `<span class="has">${Art.img('gun', 'gunx')}${o('sierra', 'sawx')}</span><span class="swap num"><b>1</b><b>2</b></span>` },
    { k: 'telefono', t: 'Te habla de un cartucho más adelante, no del actual. Cuenta los disparos hasta llegar.', d: `${o('telefono', 'ring')}<span class="row">${sh(null, 'cur')}${sh(null)}<span class="swap">${sh(null)}${sh(true)}</span>${sh(null)}</span>` },
    { k: 'inversor', t: 'Con la lupa es mortal: convierte una salva en viva y dispara. O al revés, y dispárate tranquilo.', d: `<span class="flipx">${sh(true)}${sh(false)}</span>` },
    { k: 'ganzua', t: 'Mira qué tienen los demás debajo de su nombre. Roba justo lo que te falta para tu jugada.', d: `<span class="row wide">${a(3)}${o('cerveza', 'steal')}${a(6)}</span>` },
    { k: 'reversa', t: 'Úsala si la siguiente persona te la tiene jurada. Solo aparece con tres o más en juego.', d: `<span class="row back">${a(0)}${a(1)}${a(2)}${a(3)}<i class="mk"></i></span>` },
    { k: 'compadre', t: 'Elige a quien menos haya bebido. Dura hasta la próxima recarga.', d: `<span class="row wide">${a(4)}<span class="sip">${g(true)}</span><b>y</b><span class="sip">${g(true)}</span>${a(7)}</span>` }
  ];
  const CAR = ['brindis', 'trago', 'veneno', 'bala', 'cambio', 'compadre', 'salta', 'reversa', '+2', 'color', '+4'];
  const c = (q, v, k = '', e = '') => `<span class="k ${k}" ${e}>${Art.card(q, v)}</span>`;
  const REG = [
    { t: 'Objetivo', d: 'Quédate sin cartas antes que los demás. Todos empiezan con 7 y se juega por turnos.', x: 'Quien gana reparte 5 tragos. Los demás beben 1 por cada 3 cartas que les quedaron, máximo 3.', m: () => `<span class="abanico">${c('r', '5', 'e1')}${c('z', '2', 'e2')}${c('v', '8', 'e3')}${c('a', '1', 'e4')}</span>` },
    { t: 'Tu turno', d: 'Echa una carta que tenga el mismo color, el mismo número o el mismo símbolo que la de la mesa.', x: 'Las que puedes echar se ven encendidas. Tócala una vez para verla y otra para echarla.', m: () => `${c('z', '7')}<span class="swap2">${c('z', '3')}${c('r', '7')}</span><span class="swap2 oks"><b>Mismo color</b><b>Mismo número</b></span>` },
    { t: 'Si no tienes', d: 'Toca el mazo o "Robar una". Si la que sale sirve, puedes echarla ahí mismo o pasar.', x: 'Puedes robar aunque tengas una que sirva, si la quieres guardar.', m: () => `<span class="has">${c('x', 'x')}${c('x', 'x', 'roba')}</span>${c('v', '4', 'dim')}${c('a', '9', 'dim')}` },
    { t: 'Salta y Reversa', d: 'Salta: la siguiente persona pierde su turno. Reversa: el juego gira en el otro sentido.', x: 'Si solo juegan dos, con cualquiera de las dos vuelves a jugar tú.', m: () => `${c('a', 'salta')}<span class="row hop">${a(0)}${a(1)}${a(2)}<i class="mk"></i></span>${c('z', 'reversa')}` },
    { t: 'Comodín', d: 'Se echa sobre cualquier carta y eliges el color que sigue.', x: 'Guárdalo para el final: con él nunca te quedas sin jugada.', m: () => `${c('n', 'color')}<span class="cua"><i data-c="r"></i><i data-c="a"></i><i data-c="z"></i><i data-c="v"></i></span>` },
    { t: '+2 y +4', d: 'La siguiente persona elige: robar todas, o beber y robar solo la mitad.', x: 'Si tienes otro +2 o un +4, échalo encima: se suman y le toca a quien sigue.', m: () => `${c('r', '+2')}<b>y</b>${c('v', '+2')}<span class="swap2 num"><b>Roba 4</b><b>Bebe 2, roba 2</b></span>` },
    { t: '¡Última!', d: 'Cuando vayas a quedarte con una sola carta, toca el botón ¡Última!', x: 'Si se te olvida, cualquiera puede tocar ¡Atrapar! antes de la siguiente jugada: robas 2 y bebes 1.', m: () => `${c('r', '6')}<span class="grita"><b>¡Última!</b></span>` },
    { t: 'Corte', d: 'Opcional. Si tienes exactamente la misma carta que la mesa, color y número, échala aunque no sea tu turno.', x: 'El turno sigue desde ti. Se activa antes de empezar y solo con cada quien en su teléfono.', m: () => `${c('v', '5')}${c('v', '5', 'corta')}` },
    { t: 'Cartas para beber', d: 'Hay seis cartas nuevas: Brindis, Te lo mando, Veneno, Gatillo, Cambiazo y Compadre.', x: 'Mira qué hace cada una en la pestaña Cartas. Si prefieres el juego normal, elige Clásico antes de empezar.', m: () => `<span class="desfile">${['brindis', 'trago', 'veneno'].map((v, i) => c('arv'[i], v)).join('')}${['bala', 'cambio', 'compadre'].map(v => c('n', v)).join('')}</span>` }
  ];
  const colOf = v => ['brindis', 'salta'].includes(v) ? 'a' : ['trago', '+2'].includes(v) ? 'r' : v === 'veneno' ? 'v' : v === 'reversa' ? 'z' : 'n';
  const tabs = (k, T) => `<div class="seg"><button aria-pressed="${k === 'reglas'}" ${T('ui:manual', 'reglas')}>Cómo se juega</button><button aria-pressed="${k === 'cartas'}" ${T('ui:manual', 'cartas')}>Cartas</button></div>`;
  function html(kind, i, T, btn) {
    if (kind === 'reglas') {
      const n = REG.length, r = REG[i = (i % n + n) % n];
      return `<div class="man reg"><h2>Última carta</h2>${tabs(kind, T)}<div class="demo regla" data-k="${i}">${r.m()}</div><div class="txt"><h3>${r.t}</h3><p>${r.d}</p></div><p class="tip">${r.x}</p><div class="pasos">${REG.map((y, j) => `<button aria-label="${y.t}" aria-pressed="${i === j}" ${T('ui:man', j)}></button>`).join('')}</div><div class="two">${btn('Anterior', 'ui:man', i - 1, 'ghost')}${btn(i === n - 1 ? 'Ver las cartas' : 'Siguiente', i === n - 1 ? 'ui:manual' : 'ui:man', i === n - 1 ? 'cartas' : i + 1, 'ghost')}</div></div>`;
    }
    const obj = kind === 'objetos', L = obj ? OBJ : CAR, n = L.length, x = L[i = (i % n + n) % n], info = obj ? Engine.ITEMS[x.k] : Engine.CARTAS[x];
    const pick = L.map((y, j) => `<button aria-label="${(obj ? Engine.ITEMS[y.k] : Engine.CARTAS[y]).n}" aria-pressed="${i === j}" ${T('ui:man', j)}>${obj ? Art.icon(y.k) : Art.card(colOf(y), y)}</button>`).join('');
    return `<div class="man ${obj ? 'obj' : 'car'}"><h2>${obj ? 'Manual de objetos' : 'Última carta'}</h2>${obj ? '' : tabs(kind, T)}<div class="pick">${pick}</div>
      <div class="show" data-k="${obj ? x.k : x}"><div class="ped">${obj ? Art.turn(x.k) : `<span class="vuelta">${Art.card(colOf(x), x)}${Art.card('x', 'x')}</span>`}</div><div class="txt"><h3>${info.n}${info.nueva ? ' <span class="tagx">Nueva</span>' : ''}</h3><p>${info.d}</p></div></div>
      ${obj ? `<div class="demo d-${x.k}">${x.d}</div><p class="tip"><b>Truco.</b> ${x.t}</p>` : ''}
      <div class="two">${btn('Anterior', 'ui:man', i - 1, 'ghost')}${btn('Siguiente', 'ui:man', i + 1, 'ghost')}</div></div>`;
  }
  globalThis.Manual = { html };
})();

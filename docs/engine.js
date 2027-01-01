// Motor del juego: reglas y estado, sin red ni pantalla.
// Lo ejecuta el servidor (dentro del binario de Go) y también el navegador en modo "un solo celular".
(function () {
  'use strict';
  var C = globalThis.CONTENT;

  var ITEMS = {
    lupa:      { n: 'Lupa',      d: 'Mira en secreto el cartucho que está en la recámara.' },
    cerveza:   { n: 'Chela',     d: 'Bebe 1 y expulsa el cartucho actual sin disparar.' },
    cigarro:   { n: 'Cigarro',   d: 'Recupera una vida.' },
    esposas:   { n: 'Esposas',   d: 'Elige a alguien: pierde su próximo turno.', target: true },
    sierra:    { n: 'Sierra',    d: 'Recorta el cañón: tu próximo disparo quita 2 vidas.' },
    telefono:  { n: 'Teléfono',  d: 'Una voz te dice, en secreto, cómo es un cartucho más adelante.' },
    inversor:  { n: 'Inversor',  d: 'Cambia el cartucho actual: viva pasa a salva y salva a viva.' },
    ganzua:    { n: 'Ganzúa',    d: 'Róbale un objeto a otra persona.', target: true },
    reversa:   { n: 'Reversa',   d: 'Los turnos giran en el otro sentido.' },
    compadre:  { n: 'Compadre',  d: 'Elige a alguien: hasta la próxima recarga, bebe 1 cada vez que tú bebas.', target: true }
  };
  var ITEM_KEYS = Object.keys(ITEMS);
  var MAX_ITEMS = 6;
  var T = { load: 4600, aim: 2300, after: 2700, item: 1500, turn: 60000, away: 12000 };
  var MIAS = 'Mis palabras';
  var MODOS = {
    mimica:    'Solo gestos. Nada de sonidos ni letras.',
    describir: 'Habla todo lo que quieras, pero sin decir la palabra ni traducirla.',
    palabra:   'Una sola palabra como pista. Elígela bien.'
  };

  function Room(rng) {
    var rand = rng || Math.random;
    var S = {
      players: [], host: null, game: null, g: null, evId: 0, ev: [], next: 1, decks: {}, ban: {},
      cfg: { suave: false, picante: false },
      opt: {
        ruleta: { hp: 3, items: 2, ayuda: true },
        charadas: { secs: 60, modo: 'mimica', vueltas: 1, cats: Object.keys(C.charadas), propias: [] },
        impostor: { imps: 1 },
        cartas: { mano: 7, acum: true, corte: false, nuevas: true }
      }
    };
    var hot = false; // modo un solo celular

    // ---------- utilidades ----------
    function int(a, b) { return a + Math.floor(rand() * (b - a + 1)); }
    function pick(a) { return a[int(0, a.length - 1)]; }
    function shuffle(a) {
      a = a.slice();
      for (var i = a.length - 1; i > 0; i--) { var j = int(0, i), t = a[i]; a[i] = a[j]; a[j] = t; }
      return a;
    }
    function P(id) { for (var i = 0; i < S.players.length; i++) if (S.players[i].id === id) return S.players[i]; return null; }
    function byKey(k) { for (var i = 0; i < S.players.length; i++) if (S.players[i].key === k) return S.players[i]; return null; }
    function online() { return S.players.filter(function (p) { return p.on; }); }
    function ids(a) { return a.map(function (p) { return p.id; }); }
    function ev(o) { o.id = ++S.evId; S.ev.push(o); if (S.ev.length > 24) S.ev.shift(); }
    function sip(pid, n, why) {
      var p = P(pid); if (!p || n <= 0) return;
      if (S.cfg.suave) n = Math.ceil(n / 2);
      var before = p.sips; p.sips += n;
      ev({ t: 'sip', pid: pid, n: n, why: why });
      if (Math.floor(before / 10) !== Math.floor(p.sips / 10)) ev({ t: 'agua', pid: pid });
    }
    function draw(name, list) {
      var d = S.decks[name];
      if (!d || !d.length) d = S.decks[name] = shuffle(list);
      return d.pop();
    }

    // ---------- jugadores ----------
    function join(key, name, alc) {
      name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 14);
      var p = byKey(key);
      if (p) { p.on = true; if (name) p.name = name; if (alc !== undefined) p.alc = !!alc; fixHost(); return p.id; }
      if (!name || S.players.length >= 16 || (S.ban[key] || 0) > Date.now()) return null;
      var used = S.players.map(function (q) { return q.c; }), c = 0;
      while (used.indexOf(c) >= 0) c++;
      p = { id: 'p' + S.next++, key: key, name: name, c: c, on: true, alc: alc !== false, sips: 0, score: 0 };
      S.players.push(p); fixHost();
      ev({ t: 'join', pid: p.id });
      return p.id;
    }
    function fixHost() {
      var h = P(S.host);
      if (h && h.on) return;
      var o = online(); if (o.length) S.host = o[0].id;
    }
    function leave(key) { var p = byKey(key); if (p) p.on = false; } // el anfitrión se reasigna en tick
    function kick(pid, now) {
      var p = P(pid); if (!p) return;
      S.players = S.players.filter(function (q) { return q !== p; });
      if (!hot) S.ban[p.key] = now + 120000; // puede volver a pedir entrada en dos minutos
      if (S.host === pid) { S.host = null; fixHost(); }
      if (S.game && G[S.game].kick) G[S.game].kick(pid, now);
    }

    var G = {};

    // =====================================================
    // RULETA: escopeta, cartuchos y objetos
    // =====================================================
    G.ruleta = {
      min: 2,
      start: function (now) {
        var order = shuffle(ids(online())), st = {};
        var hp = S.opt.ruleta.hp;
        order.forEach(function (id) { st[id] = { hp: hp, items: [], cuff: false, buddy: [] }; });
        S.g = { phase: 'load', order: order, st: st, turn: order[0], dir: 1, shells: [], fired: [], saw: false,
          known: {}, bets: {}, lost: {}, max: hp, loads: 0, give: 0, winner: null, out: [] };
        load(now);
      },
      tick: function (now) {
        var g = S.g;
        if (g.phase === 'load' && now >= g.until) toTurn(now);
        else if (g.phase === 'shot' && now >= g.until) resolve(now);
        else if (g.phase === 'after' && now >= g.until) proceed(now);
        else if (g.phase === 'item' && now >= g.until) { if (!g.shells.length) load(now); else toTurn(now, true); }
        else if (g.phase === 'turn' && !hot) {
          var p = P(g.turn);
          if (p && !p.on && g.turnEnds > now + T.away) g.turnEnds = now + T.away;
          if (now >= g.turnEnds) {
            ev({ t: 'dormido', pid: g.turn });
            if (p && p.on) sip(g.turn, 1, 'Se te pasó el turno');
            advance(); toTurn(now);
          }
        }
      },
      msg: function (p, t, d, now) {
        var g = S.g, me = g.st[p.id];
        if (g.phase === 'end') {
          if (t === 'give' && p.id === g.winner && g.give > 0 && P(d.to) && d.to !== p.id) {
            g.give--; sip(d.to, 1, p.name + ' te invita');
          }
          return;
        }
        if (t === 'bet' && g.phase === 'turn' && (!me || me.hp <= 0)) { g.bets[p.id] = !!d.v; return; }
        if (g.phase !== 'turn' || g.turn !== p.id) return;
        if (t === 'shoot') {
          var s = g.st[d.to]; if (!s || s.hp <= 0) return;
          g.phase = 'shot'; g.until = now + T.aim;
          g.shot = { by: p.id, to: d.to, dmg: g.saw ? 2 : 1 };
          ev({ t: 'aim', by: p.id, to: d.to, saw: g.saw });
        } else if (t === 'use') use(p, me, d, now);
      },
      kick: function (pid, now) {
        var g = S.g; if (!g.st[pid]) return;
        var was = g.turn === pid;
        g.st[pid].hp = 0;
        if (g.phase === 'end') return;
        if (alive().length <= 1) return finish();
        if (was) { advance(); toTurn(now); }
      },
      view: function (pid) {
        var g = S.g, live = g.shells.filter(Boolean).length;
        var v = { phase: g.phase, order: g.order, st: g.st, turn: g.turn, dir: g.dir, saw: g.saw, max: g.max,
          until: g.until, turnEnds: hot ? 0 : g.turnEnds, left: g.shells.length, fired: g.fired, shot: g.shot, give: g.give,
          winner: g.winner, loads: g.loads, ayuda: S.opt.ruleta.ayuda,
          bets: Object.keys(g.bets).length, bet: pid in g.bets ? g.bets[pid] : null,
          known: (g.known[pid] || []).map(function (i) { return { i: i, live: g.shells[i] }; }) };
        if (g.phase === 'load') v.shells = g.shown;
        if (g.phase === 'load' || S.opt.ruleta.ayuda) v.count = [live, g.shells.length - live];
        return v;
      },
      actor: function () { var g = S.g; return g.phase === 'end' ? g.winner : g.turn; }
    };
    function alive() { var g = S.g; return g.order.filter(function (id) { return g.st[id].hp > 0; }); }
    function load(now) {
      var g = S.g, a = alive().length;
      var total = Math.min(8, Math.max(2, int(2, 5) + Math.floor(a / 3)));
      if (g.loads === 0) total = Math.min(total, 5);
      var live = Math.min(total - 1, Math.max(1, Math.round(total * (0.35 + rand() * 0.25))));
      var sh = []; for (var i = 0; i < total; i++) sh.push(i < live);
      g.shown = sh.slice(); g.shells = shuffle(sh); g.fired = []; g.known = {}; g.bets = {}; g.saw = false; g.loads++;
      alive().forEach(function (id) {
        var s = g.st[id]; s.buddy = [];
        for (var k = 0; k < S.opt.ruleta.items && s.items.length < MAX_ITEMS; k++)
          s.items.push(pick(ITEM_KEYS.filter(function (x) { return x !== 'reversa' || a > 2; })));
      });
      g.phase = 'load'; g.until = now + T.load;
      ev({ t: 'load', live: live, blank: total - live });
    }
    function toTurn(now, keep) {
      var g = S.g; g.phase = 'turn';
      if (!keep) { g.turnEnds = now + T.turn; ev({ t: 'turn', pid: g.turn }); }
      else g.turnEnds = Math.max(g.turnEnds || 0, now + 25000);
    }
    function advance() {
      var g = S.g, n = g.order.length, i = g.order.indexOf(g.turn);
      g.saw = false;
      for (var k = 0; k < n * 2; k++) {
        i = (i + g.dir + n) % n;
        var s = g.st[g.order[i]];
        if (s.hp <= 0) continue;
        if (s.cuff) { s.cuff = false; ev({ t: 'skip', pid: g.order[i] }); continue; }
        g.turn = g.order[i]; return;
      }
    }
    function shiftShell() {
      var g = S.g, live = g.shells.shift();
      g.fired.push(live); g.bets = {};
      Object.keys(g.known).forEach(function (k) {
        g.known[k] = g.known[k].filter(function (i) { return i > 0; }).map(function (i) { return i - 1; });
      });
      return live;
    }
    function drink(pid, n, why) { // con compadres
      var g = S.g; sip(pid, n, why);
      (g.st[pid] ? g.st[pid].buddy : []).forEach(function (b) { var p = P(pid); if (P(b)) sip(b, 1, 'Por compadre de ' + (p ? p.name : '')); });
    }
    function resolve(now) {
      var g = S.g, s = g.shot, bets = g.bets, live = shiftShell(), t = g.st[s.to];
      s.live = live; g.saw = false;
      var by = P(s.by), to = P(s.to);
      if (live) {
        t.hp = Math.max(0, t.hp - s.dmg);
        s.dead = t.hp === 0;
        if (s.dead) { g.out.push(s.to); t.items = []; t.cuff = false; }
      }
      ev({ t: 'bang', by: s.by, to: s.to, live: live, dmg: s.dmg, dead: !!s.dead });
      if (live) drink(s.to, s.dmg + 1, s.dead ? 'Quedaste fuera' : 'Te dieron');
      else if (s.to !== s.by) drink(s.by, 1, 'Era de salva');
      if (live && s.dead && s.to !== s.by && by) by.score++;
      Object.keys(bets).forEach(function (b) {
        var p = P(b); if (!p) return;
        if (bets[b] === live) p.score++;
        else if ((g.lost[b] = (g.lost[b] || 0) + 1) % 2 === 0) sip(b, 1, 'Dos apuestas perdidas');
      });
      if (!to) { /* expulsado a mitad del disparo */ }
      g.phase = 'after'; g.until = now + T.after;
    }
    function proceed(now) {
      var g = S.g, s = g.shot;
      if (alive().length <= 1) return finish();
      var again = !s.live && s.by === s.to && g.st[s.by].hp > 0;
      g.shot = null;
      if (!again) advance();
      if (!g.shells.length) load(now); else toTurn(now);
    }
    function finish() {
      var g = S.g, a = alive();
      g.phase = 'end'; g.shot = null; g.winner = a[0] || null; g.give = g.winner ? 5 : 0;
      var w = P(g.winner); if (w) w.score += 5;
      ev({ t: 'win', pid: g.winner });
    }
    function use(p, me, d, now) {
      var g = S.g, k = me.items[d.i], it = ITEMS[k]; if (!it) return;
      var tgt = it.target ? g.st[d.to] : null;
      if (it.target && (!tgt || tgt.hp <= 0 || d.to === p.id)) return;
      var e = { t: 'item', by: p.id, k: k, to: it.target ? d.to : null };
      if (k === 'cigarro' && me.hp >= g.max) return;
      if (k === 'sierra' && g.saw) return;
      if (k === 'esposas' && tgt.cuff) return;
      if (k === 'compadre' && me.buddy.indexOf(d.to) >= 0) return;
      if (k === 'telefono' && g.shells.length < 2) return;
      if (k === 'ganzua' && !(tgt.items[d.j])) return;
      me.items.splice(d.i, 1);
      var kn = g.known[p.id] || (g.known[p.id] = []);
      if (k === 'lupa') { if (kn.indexOf(0) < 0) kn.push(0); }
      else if (k === 'telefono') {
        var opts = []; for (var i = 1; i < g.shells.length; i++) if (kn.indexOf(i) < 0) opts.push(i);
        if (opts.length) kn.push(pick(opts));
      }
      else if (k === 'cigarro') me.hp++;
      else if (k === 'sierra') g.saw = true;
      else if (k === 'inversor') g.shells[0] = !g.shells[0];
      else if (k === 'esposas') tgt.cuff = true;
      else if (k === 'reversa') g.dir = -g.dir;
      else if (k === 'compadre') me.buddy.push(d.to);
      else if (k === 'ganzua') { e.stole = tgt.items.splice(d.j, 1)[0]; me.items.push(e.stole); }
      else if (k === 'cerveza') { e.live = shiftShell(); drink(p.id, 1, 'Te tomaste la chela'); }
      ev(e);
      g.phase = 'item'; g.until = now + T.item;
    }

    // =====================================================
    // CHARADAS por equipos
    // =====================================================
    G.charadas = {
      min: 2,
      start: function () {
        var pl = shuffle(ids(online())), n = pl.length >= 9 ? 3 : 2, teams = [];
        for (var i = 0; i < n; i++) teams.push({ m: [], score: 0 });
        pl.forEach(function (id, k) { teams[k % n].m.push(id); });
        S.g = { phase: 'setup', teams: teams, turn: 0, total: 0, hits: [], miss: [] };
      },
      tick: function (now) {
        var g = S.g;
        if (g.phase === 'act' && now >= g.until) chEnd();
      },
      msg: function (p, t, d, now, boss) {
        var g = S.g, isActor = p.id === g.actor;
        if (g.phase === 'setup') {
          if (t === 'team') {
            var who = boss && d.pid ? d.pid : p.id, cur = -1;
            g.teams.forEach(function (x, i) { var k = x.m.indexOf(who); if (k >= 0) { cur = i; x.m.splice(k, 1); } });
            if (P(who)) g.teams[(cur + 1) % g.teams.length].m.push(who);
          } else if (t === 'mix' && boss) G.charadas.start();
          else if (t === 'go' && boss && g.teams.every(function (x) { return x.m.length; })) {
            var mx = Math.max.apply(null, g.teams.map(function (x) { return x.m.length; }));
            g.total = mx * g.teams.length * S.opt.charadas.vueltas; g.turn = -1; chNext();
          }
        } else if (g.phase === 'ready' && t === 'go' && (isActor || boss)) {
          g.phase = 'act'; g.until = now + S.opt.charadas.secs * 1000; g.secs = S.opt.charadas.secs;
          g.hits = []; g.miss = []; g.word = chWord(); ev({ t: 'go' });
        } else if (g.phase === 'ready' && t === 'skip' && boss) chNext();
        else if (g.phase === 'act' && isActor) {
          if (t === 'hit') { g.hits.push(g.word[0]); g.teams[g.team].score++; p.score++; g.word = chWord(); ev({ t: 'hit' }); }
          else if (t === 'pass' && g.miss.length < 3) { g.miss.push(g.word[0]); g.word = chWord(); ev({ t: 'pass' }); }
        } else if (g.phase === 'sum' && t === 'go' && (isActor || boss)) chNext();
      },
      kick: function (pid) {
        var g = S.g;
        g.teams.forEach(function (x) { x.m = x.m.filter(function (i) { return i !== pid; }); });
        if (g.phase !== 'setup' && g.phase !== 'end' && g.actor === pid) chNext();
      },
      view: function (pid) {
        var g = S.g, v = { phase: g.phase, teams: g.teams, team: g.team, actor: g.actor, turn: g.turn, total: g.total,
          until: g.until, secs: g.secs, hits: g.hits.length, miss: g.miss.length, modo: S.opt.charadas.modo, regla: MODOS[S.opt.charadas.modo], win: g.win };
        if (g.phase === 'act') { v.cat = g.word[1]; if (pid === g.actor) v.word = g.word[0]; }
        if (g.phase === 'sum') { v.hitW = g.hits; v.missW = g.miss; v.sum = g.sum; }
        return v;
      },
      actor: function () { var p = S.g.phase; return p === 'setup' || p === 'end' ? null : S.g.actor; }
    };
    function chWord() {
      var own = S.opt.charadas.propias;
      var cats = S.opt.charadas.cats.filter(function (c) { return C.charadas[c] || (c === MIAS && own.length); });
      if (!cats.length) cats = Object.keys(C.charadas);
      var c = pick(cats); return [draw('ch' + c, c === MIAS ? own : C.charadas[c]), c];
    }
    function chNext() {
      var g = S.g; g.turn++;
      if (g.turn >= g.total || g.teams.filter(function (x) { return x.m.length; }).length < 2) return chFinal();
      g.team = g.turn % g.teams.length;
      var m = g.teams[g.team].m;
      if (!m.length) return chNext();
      g.actor = m[Math.floor(g.turn / g.teams.length) % m.length];
      if (!hot && P(g.actor) && !P(g.actor).on) { // si se desconectó, actúa otro de su equipo
        var on = m.filter(function (i) { return P(i) && P(i).on; }); if (on.length) g.actor = pick(on);
      }
      g.phase = 'ready'; g.hits = []; g.miss = []; ev({ t: 'actor', pid: g.actor });
    }
    function chEnd() {
      var g = S.g, h = g.hits.length;
      g.phase = 'sum';
      if (h === 0) { g.sum = 'Ni una. Todo el equipo bebe.'; g.teams[g.team].m.forEach(function (i) { sip(i, 2, 'Cero aciertos'); }); }
      else if (h < 3) { g.sum = 'Pocas. Bebe quien actuó.'; sip(g.actor, 1, 'Menos de 3 aciertos'); }
      else { g.sum = 'Buen turno. Beben los rivales.'; g.teams.forEach(function (x, k) { if (k !== g.team) x.m.forEach(function (i) { sip(i, 1, 'El otro equipo la rompió'); }); }); }
      ev({ t: 'ring' });
    }
    function chFinal() {
      var g = S.g, mx = Math.max.apply(null, g.teams.map(function (x) { return x.score; }));
      g.phase = 'end'; g.win = [];
      g.teams.forEach(function (x, i) { if (x.score === mx) { g.win.push(i); x.m.forEach(function (id) { if (P(id)) P(id).score += 2; }); } });
      g.teams.forEach(function (x, i) { if (g.win.indexOf(i) < 0) x.m.forEach(function (id) { sip(id, 2, 'Perdieron en charadas'); }); });
      if (g.win.length === g.teams.length) g.teams.forEach(function (x) { x.m.forEach(function (id) { sip(id, 1, 'Empate: beben todos'); }); });
      ev({ t: 'win' });
    }

    // =====================================================
    // votaciones: base común
    // =====================================================
    function voters() { var g = S.g; return g.who.filter(function (id) { var p = P(id); return p && (p.on || hot); }); }
    function allVoted() { var g = S.g, v = voters(); return v.length > 0 && v.every(function (id) { return id in g.votes; }); }
    function tally() {
      var g = S.g, c = {};
      Object.keys(g.votes).forEach(function (k) { var to = g.votes[k]; c[to] = (c[to] || 0) + 1; });
      var mx = 0; Object.keys(c).forEach(function (k) { mx = Math.max(mx, c[k]); });
      return { c: c, max: mx, top: Object.keys(c).filter(function (k) { return c[k] === mx; }) };
    }
    function voteView(pid) {
      var g = S.g, v = { phase: g.phase, who: g.who, text: g.text, n: g.n, voted: Object.keys(g.votes), my: pid in g.votes ? g.votes[pid] : null };
      if (g.phase === 'res') { v.votes = g.votes; v.res = g.res; }
      return v;
    }
    function firstPending() { var g = S.g, v = voters(); for (var i = 0; i < v.length; i++) if (!(v[i] in g.votes)) return v[i]; return null; }
    function voteGame(min, begin, valid, reveal) {
      return {
        min: min,
        start: function (now) { S.g = { n: 0 }; begin(now); },
        tick: function () { if (S.g.phase === 'vote' && allVoted()) reveal(); },
        msg: function (p, t, d, now, boss) {
          var g = S.g;
          if (g.phase === 'vote' && t === 'vote' && g.who.indexOf(p.id) >= 0 && valid(p, d.v)) g.votes[p.id] = d.v;
          else if (g.phase === 'vote' && t === 'force' && boss && Object.keys(g.votes).length) reveal();
          else if (t === 'next' && boss && (g.phase === 'res' || (g.phase === 'vote' && !Object.keys(g.votes).length))) begin(now);
        },
        kick: function (pid) {
          var g = S.g; g.who = g.who.filter(function (i) { return i !== pid; }); delete g.votes[pid];
          Object.keys(g.votes).forEach(function (k) { if (g.votes[k] === pid) delete g.votes[k]; });
        },
        view: voteView,
        actor: function () { return S.g.phase === 'vote' ? firstPending() : null; }
      };
    }
    function round(text) { S.g = { phase: 'vote', n: S.g.n + 1, who: ids(online()), votes: {}, text: text }; }

    G.nunca = voteGame(2,
      function () { round(draw('nu' + S.cfg.picante, S.cfg.picante ? C.nunca.concat(C.nuncaPicante, C.nuncaPicante) : C.nunca)); },
      function (p, v) { return v === true || v === false; },
      function () {
        var g = S.g, y = Object.keys(g.votes).filter(function (k) { return g.votes[k]; });
        g.phase = 'res'; g.res = { yes: y };
        y.forEach(function (id) { sip(id, y.length === 1 ? 2 : 1, y.length === 1 ? 'Solo tú: doble' : 'Tú sí lo has hecho'); });
        if (!y.length) Object.keys(g.votes).forEach(function (id) { sip(id, 1, 'Nadie confesó: beben todos'); });
        ev({ t: 'reveal' });
      });

    G.probable = voteGame(3,
      function () { round(draw('pr' + S.cfg.picante, S.cfg.picante ? C.probable.concat(C.probablePicante, C.probablePicante) : C.probable)); },
      function (p, v) { return !!P(v); },
      function () {
        var g = S.g, t = tally(); g.phase = 'res'; g.res = t;
        t.top.forEach(function (id) { sip(id, Math.min(3, t.max), t.max === 1 ? 'Un voto en contra' : t.max + ' votos en contra'); });
        ev({ t: 'reveal' });
      });

    // =====================================================
    // IMPOSTOR
    // =====================================================
    G.impostor = {
      min: 3,
      start: function () {
        var who = ids(online()), cat = pick(Object.keys(C.impostor)), n = Math.min(S.opt.impostor.imps, Math.floor((who.length - 1) / 2));
        S.g = { phase: 'see', who: who, cat: cat, word: draw('im' + cat, C.impostor[cat]), imps: shuffle(who).slice(0, n),
          votes: {}, seen: {}, first: pick(who), n: (S.g && S.g.n || 0) + 1 };
      },
      tick: function () {
        var g = S.g;
        if (g.phase === 'see' && voters().every(function (i) { return g.seen[i]; })) { g.phase = 'talk'; ev({ t: 'go' }); }
        else if (g.phase === 'vote' && allVoted()) impEnd();
      },
      msg: function (p, t, d, now, boss) {
        var g = S.g;
        if (g.phase === 'see' && t === 'seen') g.seen[p.id] = true;
        else if (g.phase === 'see' && t === 'force' && boss) g.phase = 'talk';
        else if (g.phase === 'talk' && t === 'tovote' && boss) { g.phase = 'vote'; g.votes = {}; }
        else if (g.phase === 'vote' && t === 'vote' && g.who.indexOf(p.id) >= 0 && g.who.indexOf(d.v) >= 0 && d.v !== p.id) g.votes[p.id] = d.v;
        else if (g.phase === 'vote' && t === 'force' && boss && Object.keys(g.votes).length) impEnd();
        else if (g.phase === 'res' && t === 'next' && boss && online().length >= 3) G.impostor.start(now);
      },
      kick: function (pid) {
        var g = S.g; if (g.phase === 'res') return;
        g.who = g.who.filter(function (i) { return i !== pid; }); delete g.votes[pid];
        Object.keys(g.votes).forEach(function (k) { if (g.votes[k] === pid) delete g.votes[k]; });
        g.imps = g.imps.filter(function (i) { return i !== pid; });
        if (g.first === pid) g.first = g.who[0];
        if (!g.imps.length || g.who.length < 3) { if (online().length >= 3) G.impostor.start(); else { S.game = null; S.g = null; } }
      },
      view: function (pid) {
        var g = S.g, v = voteView(pid);
        v.cat = g.cat; v.first = g.first; v.nimps = g.imps.length; v.seen = Object.keys(g.seen); v.inGame = g.who.indexOf(pid) >= 0;
        if (g.phase === 'res') { v.word = g.word; v.imps = g.imps; }
        else if (v.inGame) { v.imp = g.imps.indexOf(pid) >= 0; if (!v.imp) v.word = g.word; }
        return v;
      },
      actor: function () {
        var g = S.g;
        if (g.phase === 'see') { var v = voters(); for (var i = 0; i < v.length; i++) if (!g.seen[v[i]]) return v[i]; }
        return g.phase === 'vote' ? firstPending() : null;
      }
    };
    function impEnd() {
      var g = S.g, t = tally(), caught = t.top.length === 1 && g.imps.indexOf(t.top[0]) >= 0;
      g.phase = 'res'; g.res = { c: t.c, top: t.top, caught: caught };
      g.who.forEach(function (id) {
        var imp = g.imps.indexOf(id) >= 0, p = P(id); if (!p) return;
        if (imp) { if (caught) sip(id, 3, 'Te descubrieron'); else p.score += 3; }
        else if (!caught) sip(id, 2, 'El impostor los engañó');
        else if (g.imps.indexOf(g.votes[id]) >= 0) p.score++;
      });
      ev({ t: 'reveal' });
    }

    // =====================================================
    // LA BOMBA
    // =====================================================
    G.bomba = {
      min: 2,
      start: function () { S.g = { phase: 'ready', n: 1, holder: pick(ids(online())), text: draw('bo', C.bomba), passes: 0 }; },
      tick: function (now) {
        var g = S.g; if (g.phase !== 'tick') return;
        if (now >= g.boom) {
          g.phase = 'boom'; ev({ t: 'boom', pid: g.holder }); sip(g.holder, 3, 'Te explotó la bomba');
          return;
        }
        var p = P(g.holder); if (!hot && (!p || !p.on)) bombPass(now);
      },
      msg: function (p, t, d, now, boss) {
        var g = S.g, mine = p.id === g.holder;
        if (g.phase === 'ready' && t === 'go' && (mine || boss)) { g.phase = 'tick'; g.t0 = now; g.boom = now + int(18000, 50000); g.since = now; g.passes = 0; }
        else if (g.phase === 'ready' && t === 'other' && (mine || boss)) g.text = draw('bo', C.bomba);
        else if (g.phase === 'tick' && t === 'pass' && mine && now - g.since > 600) bombPass(now);
        else if (g.phase === 'boom' && t === 'next' && (mine || boss)) {
          g.phase = 'ready'; g.n++; g.text = draw('bo', C.bomba);
          if (!P(g.holder) || (!hot && !P(g.holder).on)) g.holder = pick(ids(online()));
        }
      },
      kick: function (pid, now) { if (S.g.holder === pid) { if (online().length) bombPass(now); else { S.game = null; S.g = null; } } },
      view: function (pid, now) {
        var g = S.g;
        // "hot" sube de 0 a 1 para acelerar el tictac, sin delatar el momento exacto
        return { phase: g.phase, n: g.n, text: g.text, holder: g.holder, passes: g.passes, t0: g.t0 };
      },
      actor: function () { return S.g.holder; }
    };
    function bombPass(now) {
      var g = S.g, o = ids(online()).filter(function (i) { return i !== g.holder && i !== g.prev; });
      if (!o.length) o = ids(online()).filter(function (i) { return i !== g.holder; });
      g.prev = g.holder; if (o.length) g.holder = pick(o);
      g.since = now; g.passes++; ev({ t: 'paso', pid: g.holder });
    }

    // =====================================================
    // ÚLTIMA CARTA: descarte por color o número, con cartas para beber
    // =====================================================
    var COL = ['r', 'a', 'z', 'v'];
    var TGT = { trago: 1, cambio: 1, compadre: 1 };
    function deck(n) {
      var d = [], id = 0, o = S.opt.cartas;
      function add(c, v, k) { for (var i = 0; i < k; i++) d.push({ i: 'c' + (id++), c: c, v: v }); }
      for (var q = 0; q < (n > 7 ? 2 : 1); q++) {
        COL.forEach(function (c) {
          add(c, '0', 1); for (var v = 1; v < 10; v++) add(c, '' + v, 2);
          add(c, 'salta', 2); add(c, 'reversa', 2); add(c, '+2', 2);
          if (o.nuevas) { add(c, 'brindis', 1); add(c, 'trago', 1); add(c, 'veneno', 1); }
        });
        add('n', 'color', 4); add('n', '+4', 4);
        if (o.nuevas) { add('n', 'bala', 3); add('n', 'cambio', 2); add('n', 'compadre', 2); }
      }
      return shuffle(d);
    }
    function top() { return S.g.pile[S.g.pile.length - 1]; }
    function can(c) {
      var g = S.g; if (g.pend) return false;
      if (g.pen) return S.opt.cartas.acum && (c.v === '+4' || (c.v === '+2' && top().v === '+2'));
      if (g.drew && g.drew !== c.i) return false;
      return c.c === 'n' || c.c === g.color || (top().c !== 'n' && c.v === top().v);
    }
    function take(pid, n) {
      var g = S.g, got = 0;
      for (var i = 0; i < n; i++) {
        if (!g.draw.length) { var t = g.pile.pop(); g.draw = shuffle(g.pile); g.pile = [t]; if (!g.draw.length) break; }
        g.hands[pid].push(g.draw.pop()); got++;
      }
      if (g.hands[pid].length > 1) { delete g.said[pid]; if (g.vuln === pid) g.vuln = null; }
      if (got) ev({ t: 'roba', pid: pid, n: got }); return got;
    }
    function cdrink(pid, n, why) {
      sip(pid, n, why); var p = P(pid);
      (S.g.buddy[pid] || []).forEach(function (b) { if (P(b)) sip(b, 1, 'Por compadre de ' + (p ? p.name : '')); });
    }
    function cstep(now, k) {
      var g = S.g, n = g.order.length, i = g.order.indexOf(g.turn);
      g.turn = g.order[((i + g.dir * (k || 1)) % n + n * 2) % n]; g.drew = null; g.phase = 'turn'; g.turnEnds = now + 45000; ev({ t: 'turn', pid: g.turn });
    }
    function cfinish(w) {
      var g = S.g; g.phase = 'end'; g.winner = w; g.give = 5; g.vuln = null; g.pen = 0; g.pend = null;
      if (P(w)) P(w).score += 5;
      g.order.forEach(function (id) { if (id !== w) cdrink(id, Math.min(3, Math.ceil(g.hands[id].length / 3)), 'Te quedaste con ' + g.hands[id].length + (g.hands[id].length === 1 ? ' carta' : ' cartas')); });
      ev({ t: 'win', pid: w });
    }
    G.cartas = {
      min: 2,
      start: function (now) {
        var order = shuffle(ids(online())), d = deck(order.length), hands = {}, m = order.length > 10 ? Math.min(5, S.opt.cartas.mano) : S.opt.cartas.mano;
        order.forEach(function (id) { hands[id] = d.splice(0, m); });
        var k = 0; while (!/^[0-9]$/.test(d[k].v)) k++;
        var t = d.splice(k, 1)[0];
        S.g = { phase: 'turn', order: order, turn: order[0], dir: 1, hands: hands, draw: d, pile: [t], color: t.c, pen: 0, pend: null, drew: null,
          said: {}, vuln: null, buddy: {}, give: 0, winner: null, n: now, turnEnds: now + 50000, last: null };
        ev({ t: 'reparte' }); ev({ t: 'turn', pid: order[0] });
      },
      tick: function (now) {
        var g = S.g;
        if (g.phase === 'shell' && now >= g.until) {
          var s = g.shot; s.live = s.secret; g.phase = 'bang'; g.until = now + 2600;
          ev({ t: 'bang', by: s.by, to: s.to, live: s.live, dmg: 1, dead: false });
          if (s.live) { cdrink(s.to, 3, 'La bala era viva'); take(s.to, 2); } else cdrink(s.by, 1, 'La bala era de salva');
        } else if (g.phase === 'bang' && now >= g.until) { g.shot = null; g.phase = 'turn'; g.turnEnds = now + 45000; ev({ t: 'turn', pid: g.turn }); }
        else if (g.phase === 'turn' && !hot) {
          var p = P(g.turn);
          if (p && !p.on && g.turnEnds > now + T.away) g.turnEnds = now + T.away;
          if (now >= g.turnEnds) {
            ev({ t: 'dormido', pid: g.turn });
            take(g.turn, g.pen || (g.pend ? 3 : g.drew ? 0 : 1)); if (p && p.on) sip(g.turn, 1, 'Se te pasó el turno');
            g.pen = 0; g.pend = null; cstep(now);
          }
        }
      },
      msg: function (p, t, d, now) {
        var g = S.g, h = g.hands[p.id], mine = g.phase === 'turn' && g.turn === p.id;
        if (g.phase === 'end') { if (t === 'give' && p.id === g.winner && g.give > 0 && P(d.to) && d.to !== p.id) { g.give--; sip(d.to, 1, p.name + ' te invita'); } return; }
        if (!h && !(hot && t === 'cacha')) return;
        if (t === 'ultima') { if (h.length <= 2) { if (!g.said[p.id]) ev({ t: 'ultima', pid: p.id }); g.said[p.id] = true; if (g.vuln === p.id) g.vuln = null; } return; }
        if (t === 'cacha' && g.vuln && (hot || g.vuln !== p.id)) { var v = g.vuln; g.vuln = null; ev({ t: 'cacha', by: p.id, pid: v }); take(v, 2); cdrink(v, 1, 'No dijiste ¡última!'); return; }
        if (t === 'play') {
          var i = -1; h.forEach(function (c, k) { if (c.i === d.i) i = k; }); if (i < 0) return;
          var c = h[i];
          if (!mine) { // corte: misma carta exacta, fuera de turno
            if (!S.opt.cartas.corte || g.phase !== 'turn' || g.pen || g.pend || g.drew || !/^[0-9]$/.test(c.v) || c.v !== top().v || c.c !== top().c) return;
            g.turn = p.id; ev({ t: 'corte', pid: p.id });
          } else if (!can(c)) return;
          if (c.c === 'n' && COL.indexOf(d.c) < 0) return;
          if (TGT[c.v] && (!g.hands[d.to] || d.to === p.id)) return;
          if (c.v === 'compadre' && (g.buddy[p.id] || []).indexOf(d.to) >= 0) return;
          h.splice(i, 1); g.pile.push(c); g.color = c.c === 'n' ? d.c : c.c; g.drew = null;
          if (g.vuln && g.vuln !== p.id) g.vuln = null; // se salvó: ya jugó alguien más
          g.last = { by: p.id, c: c.c, v: c.v, k: g.color, to: TGT[c.v] ? d.to : null };
          ev({ t: 'carta', by: p.id, c: c.c, v: c.v, k: g.color, to: g.last.to });
          if (!h.length) return cfinish(p.id);
          if (h.length === 1 && !g.said[p.id]) g.vuln = p.id;
          var two = g.order.length === 2;
          if (c.v === 'salta') { ev({ t: 'skip', pid: g.order[((g.order.indexOf(p.id) + g.dir) % g.order.length + g.order.length) % g.order.length], carta: true }); cstep(now, 2); }
          else if (c.v === 'reversa') { g.dir = -g.dir; cstep(now, two ? 2 : 1); }
          else if (c.v === '+2' || c.v === '+4') { g.pen += +c.v; cstep(now); }
          else if (c.v === 'brindis') { g.order.forEach(function (id) { sip(id, 1, 'Brindis de ' + p.name); }); cstep(now); }
          else if (c.v === 'trago') { cdrink(d.to, 2, p.name + ' te mandó un trago'); cstep(now); }
          else if (c.v === 'veneno') { g.pend = 'veneno'; cstep(now); }
          else if (c.v === 'compadre') { (g.buddy[p.id] = g.buddy[p.id] || []).push(d.to); cstep(now); }
          else if (c.v === 'cambio') {
            var a = g.hands[p.id]; g.hands[p.id] = g.hands[d.to]; g.hands[d.to] = a; g.said = {}; g.vuln = null; cstep(now);
          } else if (c.v === 'bala') { cstep(now); S.ev.pop(); g.phase = 'shell'; g.until = now + T.aim; g.shot = { by: p.id, to: g.turn, secret: rand() < .4 }; ev({ t: 'aim', by: p.id, to: g.turn }); }
          else cstep(now);
          return;
        }
        if (!mine) return;
        if (t === 'draw') {
          if (g.pen) { take(p.id, g.pen); g.pen = 0; cstep(now); }
          else if (g.pend) { g.pend = null; take(p.id, 3); cstep(now); }
          else if (!g.drew) { if (take(p.id, 1)) { var n = h[h.length - 1]; g.drew = n.i; if (can(n)) { g.turnEnds = Math.max(g.turnEnds, now + 15000); return; } } cstep(now); }
        } else if (t === 'drink') {
          if (g.pen) { var k = g.pen / 2; g.pen = 0; cdrink(p.id, k, 'Bebiste para robar la mitad'); take(p.id, k); cstep(now); }
          else if (g.pend) { g.pend = null; cdrink(p.id, 2, 'Elegiste el veneno'); cstep(now); }
        } else if (t === 'pass' && g.drew) cstep(now);
      },
      kick: function (pid, now) {
        var g = S.g, i = g.order.indexOf(pid); if (i < 0) return;
        g.draw = g.hands[pid].concat(g.draw); delete g.hands[pid]; if (g.vuln === pid) g.vuln = null;
        if (g.phase === 'end') { g.order.splice(i, 1); return; }
        if (g.order.length <= 2) { g.order.splice(i, 1); return cfinish(g.order[0]); }
        if (g.turn === pid || (g.shot && (g.shot.by === pid || g.shot.to === pid))) { g.shot = null; g.pen = 0; g.pend = null; cstep(now); if (g.turn === pid) cstep(now); }
        g.order.splice(g.order.indexOf(pid), 1);
      },
      view: function (pid) {
        var g = S.g, h = g.hands[pid], my = g.phase === 'turn' && g.turn === pid, o = S.opt.cartas, n = {}, tp = top();
        g.order.forEach(function (id) { n[id] = g.hands[id].length; });
        return { phase: g.phase, order: g.order, turn: g.turn, dir: g.dir, n: g.n, cnt: n, left: g.draw.length, pile: g.pile.slice(-6), color: g.color, pen: g.pen, pend: g.pend, drew: my ? g.drew : null,
          hand: h ? h.map(function (c) { return { i: c.i, c: c.c, v: c.v, ok: my ? can(c) : !!(o.corte && !hot && g.phase === 'turn' && !g.pen && !g.pend && !g.drew && /^[0-9]$/.test(c.v) && c.v === tp.v && c.c === tp.c) }; }) : null,
          said: !!g.said[pid], vuln: g.vuln, buddy: g.buddy, turnEnds: hot ? 0 : g.turnEnds, until: g.until, give: g.give, winner: g.winner, last: g.last,
          shot: g.shot ? { by: g.shot.by, to: g.shot.to, live: g.shot.live } : null };
      },
      actor: function () { var g = S.g; return g.phase === 'end' ? g.winner : g.turn; }
    };

    // ---------- mensajes generales ----------
    function msg(key, t, d, now) {
      d = d || {};
      var tv = key === 'tv', p = tv ? { id: 'tv', name: 'La mesa', score: 0 } : byKey(key);
      if (!p) return;
      var boss = tv || hot || p.id === S.host;
      if (t === 'me') { if (typeof d.alc === 'boolean') p.alc = d.alc; return; }
      if (t === 'look') { // aspecto del personaje: 11 números
        var w = hot && d.pid ? P(d.pid) : tv ? null : p;
        if (w && typeof d.look === 'string' && /^\d{1,2}(\.\d{1,2}){10}$/.test(d.look)) w.look = d.look;
        return;
      }
      if (t.indexOf('room:') === 0) {
        if (!boss) return;
        if (t === 'room:start' && G[d.game] && online().length >= G[d.game].min) {
          S.game = d.game; S.g = null; ev({ t: 'game', k: d.game }); G[d.game].start(now);
        } else if (t === 'room:menu') { S.game = null; S.g = null; }
        else if (t === 'room:kick') kick(d.pid, now);
        else if (t === 'room:host' && P(d.pid)) S.host = d.pid;
        else if (t === 'room:reset') S.players.forEach(function (q) { q.sips = 0; q.score = 0; });
        else if (t === 'room:cfg') { if (typeof d.suave === 'boolean') S.cfg.suave = d.suave; if (typeof d.picante === 'boolean') S.cfg.picante = d.picante; }
        else if (t === 'room:opt') setOpt(d);
        return;
      }
      if (S.game) G[S.game].msg(p, t, d, now, boss);
    }
    function setOpt(d) {
      var r = S.opt.ruleta, c = S.opt.charadas, i = S.opt.impostor;
      function rng(v, a, b) { return typeof v === 'number' && v >= a && v <= b && v % 1 === 0; }
      if (rng(d.hp, 1, 5)) r.hp = d.hp;
      if (rng(d.items, 0, 4)) r.items = d.items;
      if (typeof d.ayuda === 'boolean') r.ayuda = d.ayuda;
      if (rng(d.secs, 20, 180)) c.secs = d.secs;
      if (rng(d.vueltas, 1, 3)) c.vueltas = d.vueltas;
      if (MODOS[d.modo]) c.modo = d.modo;
      if (Array.isArray(d.propias)) { // de 5 a 15 palabras, sin repetir
        var seen = {}, w = [];
        d.propias.forEach(function (x) { x = String(x).replace(/\s+/g, ' ').trim().slice(0, 40); var k = x.toLowerCase(); if (x && !seen[k]) { seen[k] = 1; w.push(x); } });
        var had = c.propias.length; c.propias = w.length >= 5 ? w.slice(0, 15) : []; delete S.decks['ch' + MIAS];
        var at = c.cats.indexOf(MIAS);
        if (c.propias.length && !had && at < 0) c.cats.push(MIAS);
        if (!c.propias.length && at >= 0) { c.cats.splice(at, 1); if (!c.cats.length) c.cats = Object.keys(C.charadas); }
      }
      if (d.solo === MIAS && c.propias.length) c.cats = [MIAS];
      if (typeof d.cat === 'string' && (C.charadas[d.cat] || (d.cat === MIAS && c.propias.length))) {
        var k = c.cats.indexOf(d.cat); if (k < 0) c.cats.push(d.cat); else if (c.cats.length > 1) c.cats.splice(k, 1);
      }
      if (rng(d.imps, 1, 2)) i.imps = d.imps;
      var k2 = S.opt.cartas; if (rng(d.mano, 3, 9)) k2.mano = d.mano;
      ['acum', 'corte', 'nuevas'].forEach(function (x) { if (typeof d[x] === 'boolean') k2[x] = d[x]; });
    }
    var hostGone = 0;
    function tick(now) {
      var h = P(S.host);
      if (h && !h.on) { if (!hostGone) hostGone = now; else if (now - hostGone > 20000) { hostGone = 0; fixHost(); } } else hostGone = 0;
      if (S.game) G[S.game].tick(now);
    }
    function actor() { return S.game ? G[S.game].actor() : null; }
    function view(key, now) {
      var oc = S.opt.charadas, op = {}; Object.keys(S.opt).forEach(function (k) { op[k] = S.opt[k]; });
      op.charadas = { secs: oc.secs, modo: oc.modo, vueltas: oc.vueltas, cats: oc.cats, nprop: oc.propias.length }; // las palabras propias no se mandan a nadie
      var tv = key === 'tv', p = byKey(key), pid = tv ? 'tv' : p ? p.id : null;
      return {
        now: now, me: pid, host: S.host, boss: tv || hot || (!!p && pid === S.host), hot: hot, actor: actor(),
        players: S.players.map(function (q) { return { id: q.id, name: q.name, c: q.c, look: q.look || '', on: q.on, alc: q.alc, sips: q.sips, score: q.score }; }),
        cfg: S.cfg, opt: op, ban: p ? 0 : S.ban[key] || 0, game: S.game, g: S.game && pid ? G[S.game].view(pid, now) : null, ev: S.ev
      };
    }
    return {
      join: join, leave: leave, msg: msg, tick: tick, view: view, actor: actor, kick: kick,
      setHot: function (v) { hot = !!v; },
      keyOf: function (pid) { var p = P(pid); return p ? p.key : null; },
      stamp: function () { return JSON.stringify([S.players, S.host, S.game, S.g, S.cfg, S.opt, S.evId]); },
      save: function () { return JSON.stringify(S); },
      load: function (t) { var o = JSON.parse(t); Object.keys(S).forEach(function (k) { if (k in o) S[k] = o[k]; }); },
      _S: S
    };
  }

  var CARTAS = {
    salta: { n: 'Salta', d: 'La siguiente persona pierde su turno.' },
    reversa: { n: 'Reversa', d: 'El juego gira en el otro sentido. Si son dos, juegas otra vez.' },
    '+2': { n: 'Más dos', d: 'La siguiente persona roba 2, o bebe 1 y roba solo 1. Puede echar otro +2 o un +4 y pasar la cuenta.' },
    color: { n: 'Comodín', d: 'Elige el color que sigue.' },
    '+4': { n: 'Más cuatro', d: 'Elige el color. La siguiente persona roba 4, o bebe 2 y roba solo 2.' },
    brindis: { n: 'Brindis', d: 'Todos en la mesa beben 1. Tú también.', nueva: true },
    trago: { n: 'Te lo mando', d: 'Elige a alguien: bebe 2.', nueva: true, target: true },
    veneno: { n: 'Veneno', d: 'La siguiente persona elige: bebe 2 o roba 3.', nueva: true },
    bala: { n: 'Gatillo', d: 'Elige el color y apunta a la siguiente persona. Si la bala es viva, bebe 3 y roba 2. Si es de salva, bebes 1 tú.', nueva: true },
    cambio: { n: 'Cambiazo', d: 'Elige el color y cambia toda tu mano con la de otra persona.', nueva: true, target: true },
    compadre: { n: 'Compadre', d: 'Elige el color y a alguien: hasta el final de la partida, bebe 1 cada vez que tú bebas.', nueva: true, target: true }
  };
  globalThis.Engine = {
    MIAS: MIAS,
    Room: Room, ITEMS: ITEMS, CARTAS: CARTAS, MODOS: MODOS,
    // Puente de texto para el servidor
    bridge: function () {
      var R = Room(), last = '';
      return {
        join: function (k, n, a) { return R.join(k, n, a) || ''; },
        leave: function (k) { R.leave(k); },
        msg: function (k, s, now) { var m = JSON.parse(s); if (typeof m.t === 'string') R.msg(k, m.t, m.d, now); },
        tick: function (now) { R.tick(now); var s = R.stamp(); if (s === last) return false; last = s; return true; },
        view: function (k, now) { return JSON.stringify(R.view(k, now)); }
      };
    }
  };
})();

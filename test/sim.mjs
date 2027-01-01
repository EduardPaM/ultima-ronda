// Simula decenas de partidas con jugadores al azar.
// Todos los juegos: node test/sim.mjs   Uno solo: node test/sim.mjs ruleta   Con ajustes por defecto: node test/sim.mjs ruleta base
import fs from 'node:fs'; import vm from 'node:vm'; import assert from 'node:assert';
for (const f of ['content.js','engine.js']) vm.runInThisContext(fs.readFileSync(new URL('../web/'+f, import.meta.url),'utf8'),{filename:f});
const rnd=a=>a[Math.floor(Math.random()*a.length)];
let stats={};
function view(R,k,now){ const v=JSON.parse(JSON.stringify(R.view(k,now))); return v }
const why={}, base=process.argv[3]==='base';
for (const game of process.argv[2]?[process.argv[2]]:['ruleta','charadas','impostor','bomba','nunca','probable','cartas']) {
  let ended=0, times=[], sips=[], waits=[];
  for (let s=0;s<80;s++){
    const R=Engine.Room(); let now=1e6; const n=3+Math.floor(Math.random()*10), hot=s%5===0; R.setHot(hot);
    const keys=[...Array(n)].map((_,i)=>'k'+i); keys.forEach((k,i)=>R.join(k,'J'+i));
    if (!base) R.msg('k0','room:opt',{hp:1+s%4,items:s%5,imps:1+s%2,ayuda:s%2===0,acum:s%3>0,corte:s%4===0,nuevas:s%7>0,mano:5+s%3},now);
    R.msg('k0','room:start',{game},now); assert.equal(R._S.game,game);
    const t0=now; let done=false;
    for (let step=0; step<4000 && !done; step++){
      now+=700; R.tick(now);
      if (Math.random()<.004) R.leave(rnd(keys)); if (Math.random()<.02) R.join(rnd(keys),'');
      if (Math.random()<.0008 && R._S.players.length>4) R.kick(rnd(R._S.players).id,now);
      for (const e of R._S.ev) if (e.t==='sip' && e.id>(R.seen||0)) { why[e.why.replace(/(compadre de|^J\d+ ).*/,'$1')]=(why[e.why.replace(/(compadre de|^J\d+ ).*/,'$1')]||0)+e.n; } R.seen=R._S.evId;
      if (!R._S.game) break;
      const g=R._S.g, act=R.actor(), ps=R._S.players;
      if (hot) assert.ok(act===null||act===undefined||ps.some(p=>p.id===act)||g.phase==='end',game+' '+g.phase+' '+act);
      for (const p of ps) { const v=view(R,p.key,now), G=v.g;
        if (game==='ruleta') {
          if (G.phase==='shot') assert.equal(G.shot.live,undefined);
          for (const id of G.order) assert.ok(G.st[id].hp<=G.max && G.st[id].items.length<=6);
          if (G.phase==='turn'){ assert.ok(G.left>0); assert.ok(G.st[G.turn].hp>0); assert.ok(ps.some(q=>q.id===G.turn));
            if (G.st[p.id]?.hp>0===false) R.msg(p.key,'bet',{v:Math.random()<.5},now);
            if (G.turn===p.id && Math.random()<.4){ const al=G.order.filter(i=>G.st[i].hp>0);
              if (Math.random()<.5) R.msg(p.key,'use',{i:Math.floor(Math.random()*6),to:rnd(al),j:0},now); else R.msg(p.key,'shoot',{to:rnd(al)},now);} }
          if (G.phase==='end'){ done=true; for(let i=0;i<9;i++) R.msg(p.key,'give',{to:rnd(ps).id},now); break }
        } else if (game==='charadas') {
          if (G.phase==='act' && p.id!==G.actor) assert.equal(G.word,undefined);
          R.msg(p.key,rnd(['go','go','hit','pass']),{},now); if (G.phase==='end'){done=true;break}
        } else if (game==='impostor') {
          if (G.phase!=='res'&&G.imp) assert.equal(G.word,undefined);
          assert.equal(G.imps===undefined, G.phase!=='res');
          R.msg(p.key,rnd(['seen','tovote','vote']),{v:rnd(ps).id},now); if (G.phase==='res'&&p.key==='k0'){ if(G.n>3)done=true; R.msg(p.key,'next',{},now);} 
        } else if (game==='cartas') {
          assert.equal(G.phase==='shell' && G.shot.live!==undefined, false); assert.ok(!JSON.stringify(G).includes('secret'));
          const E=R._S.g, all=[...E.draw,...E.pile,...Object.values(E.hands).flat()]; if (!R.total) R.total=all.length; assert.equal(all.length,R.total,'cartas perdidas'); assert.equal(new Set(all.map(c=>c.i)).size,R.total);
          if (G.hand) assert.equal(G.hand.length,G.cnt[p.id]); if (p.id!==G.turn && G.phase==='turn' && G.hand) { if (Math.random()<.1) R.msg(p.key,'cacha',{},now); const j=G.hand.find(c=>c.ok); if (j) R.msg(p.key,'play',{i:j.i},now) }
          if (G.phase==='turn'&&G.turn===p.id&&Math.random()<.5) { assert.ok(G.hand.length>0); const ok=G.hand.filter(c=>c.ok), c=rnd(ok), ot=G.order.filter(i=>i!==p.id); if (G.hand.length<=2&&Math.random()<.6) R.msg(p.key,'ultima',{},now);
            if (c) { why[c.v]=(why[c.v]||0); R.msg(p.key,'play',{i:c.i,c:rnd(['r','a','z','v']),to:rnd(ot)},now); if (R._S.g.pile.at(-1).i!==c.i && G.drew) R.msg(p.key,'pass',{},now); } else R.msg(p.key,rnd(['draw','drink','draw']),{},now); }
          if (G.phase==='end'){ assert.ok(G.winner); done=true; break }
        } else if (game==='bomba') { R.msg(p.key,rnd(['go','pass','pass','next']),{},now); if (G.n>4) done=true }
        else { if(G.phase==='vote') assert.equal(G.votes,undefined); R.msg(p.key,rnd(['vote','next']),{v:game==='nunca'?Math.random()<.5:rnd(ps).id},now); if (G.n>15) done=true }
        if (!R._S.game) break;
      }
    }
    view(R,'tv',now);
    if (done){ended++; times.push((now-t0)/6e4); sips.push(R._S.players.reduce((a,p)=>a+p.sips,0)/R._S.players.length)}
  }
  const avg=a=>(a.reduce((x,y)=>x+y,0)/a.length).toFixed(1);
  console.log(game.padEnd(9),'terminadas',ended+'/80','min',avg(times),'tragos/jugador',avg(sips),'máx',Math.max(...sips).toFixed(1));
}

if (base) console.log(why);

// Comprobaciones puntuales: node test/reglas.mjs
import fs from 'node:fs'; import vm from 'node:vm'; import assert from 'node:assert';
for (const f of ['content.js','engine.js']) vm.runInThisContext(fs.readFileSync(new URL('../web/'+f, import.meta.url),'utf8'));
const R=Engine.Room(); let now=Date.now(); for (const [i,n] of ['Ana','Beto','Caro','Dani'].entries()) R.join('k'+i,n);
const id=k=>R._S.players.find(p=>p.key===k)?.id, opt=d=>R.msg('k0','room:opt',d,now);
// palabras propias
opt({propias:['a','b','c','d']}); assert.equal(R._S.opt.charadas.propias.length,0,'menos de 5 no vale');
opt({propias:['uno','dos','tres','cuatro','Uno','cinco','  ']}); assert.deepEqual(R._S.opt.charadas.propias,['uno','dos','tres','cuatro','cinco']); assert.ok(R._S.opt.charadas.cats.includes(Engine.MIAS));
opt({propias:Array.from({length:30},(_,i)=>'zz'+i)}); assert.equal(R._S.opt.charadas.propias.length,15,'máximo 15');
R.msg('k1','room:opt',{propias:[]},now); assert.equal(R._S.opt.charadas.propias.length,15,'solo el anfitrión');
assert.ok(!JSON.stringify(R.view('k0',now)).includes('zz3') && !JSON.stringify(R.view('k2',now)).includes('zz3'),'no se filtran');
opt({solo:Engine.MIAS}); R.msg('k0','room:start',{game:'charadas'},now); R.msg('k0','go',{},now); R.msg('k0','go',{},now);
const seen=new Set(); for(let i=0;i<15;i++){const a=R.keyOf(R._S.g.actor); const w=R.view(a,now).g.word; assert.ok(/^zz\d+$/.test(w)); seen.add(w); R.msg(a,'hit',{},now)} assert.equal(seen.size,15,'salen todas antes de repetir');
R.msg('k0','room:menu',{},now); opt({propias:[]}); assert.ok(R._S.opt.charadas.cats.length>1);
// expulsar
R.msg('k1','room:kick',{pid:id('k2')},now); assert.ok(id('k2'),'un jugador normal no expulsa');
R.msg('k0','room:kick',{pid:id('k2')},now); assert.ok(!id('k2')); assert.equal(R.join('k2','Caro'),null,'no vuelve enseguida'); assert.ok(R.view('k2',now).ban>now);
R._S.ban.k2=1; assert.ok(R.join('k2','Caro'),'vuelve pasado el tiempo');
// guardar y seguir
R.msg('k0','room:start',{game:'cartas'},now); const t=R.save(), Q=Engine.Room(); Q.load(t); assert.equal(JSON.stringify(Q.view('k1',now)),JSON.stringify(R.view('k1',now)));
for (const g of ['ruleta','cartas','charadas','impostor','bomba','nunca','probable']) { R.msg('k0','room:menu',{},now); R.msg('k0','room:start',{game:g},now); R.msg('k0','room:kick',{pid:id('k3')},now); R.tick(now); R.view('k0',now); R._S.ban={}; R.join('k3','Dani'); }
console.log('reglas bien');

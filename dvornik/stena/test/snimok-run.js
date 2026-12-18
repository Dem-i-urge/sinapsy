/* Дворник · проверка снимка и журнала-файла · v0.1 · 15.12.2026
   node test/snimok-run.js [бэкап карты.json] — туда и обратно без потерь; каждый подброшенный дефект ловится. */
const fs=require("fs"),os=require("os"),path=require("path"),cp=require("child_process");
const N=require("../../../snimok.js"), S=require("../stena-io.js"), io=path.join(__dirname,"../stena-io.js"), nf=path.join(__dirname,"../../../snimok.js");
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"dvornik-sn-")), P=(...a)=>path.join(tmp,...a), rows=[];
const ok=(n,p,g="")=>rows.push({n,p:!!p,g}), J=f=>JSON.parse(fs.readFileSync(f,"utf8")), W=(f,x)=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,JSON.stringify(x))};
const bad=f=>{try{f();return false}catch(e){return e.message}};
const run=(f,...a)=>{const r=cp.spawnSync(process.execPath,[f,...a],{encoding:"utf8"});return {code:r.status,out:r.stdout.trim(),err:r.stderr.trim()}};
(async()=>{
  const log={}; for(let i=0;i<600;i++){const t=String(i).padStart(32,"0");log[t+"-20261106-d"]={task:t,date:"2026-11-06",field:"Плановая дата",proposed:null,answer:i%3?"без даты":null,mode:"разбор",act:"бэклог «ёж» & <b> 🧱"}}
  const p=await N.pack("stena",{log,meta:{params:{capFactor:.6},razbor:{finished:true}}},"2026-12-14T16:40:00.000Z");
  fs.writeFileSync(P("s.png"),p.bytes);
  const u=run(nf,"unpack",P("s.png"),P("snap"),p.sum); fs.writeFileSync(P("s.json"),u.out);
  ok("снимок туда и обратно",u.code===0&&fs.readdirSync(P("snap/log")).length===600&&Object.keys(log).every(id=>JSON.stringify(J(P("snap/log",id+".json")))===JSON.stringify(log[id])),`${p.bytes.length} Б`);
  const b=Buffer.from(p.bytes); b[b.length>>1]^=1; ok("битый байт → ловится",bad(()=>N.unpack(b)),bad(()=>N.unpack(b)));
  ok("чужой снимок → ловится",run(nf,"unpack",P("s.png"),P("x"),"0".repeat(64)).code===2);
  // прогон 1: файла журнала нет
  ok("db без файла журнала",run(io,"db",P("snap"),"-",P("db0")).out.includes('"total":600'));
  ok("режим не уходит в разбор",S.mode(P("db0"),{today:"2026-12-21",tasks:[]}).mode==="понедельник");
  const T="f".repeat(32), pos={mode:"понедельник",today:"2026-12-21",info:[],items:[{n:1,task:T,title:"а",field:"Плановая дата",was:null,proposed:"2026-12-22",act:"предложение"},{n:2,task:T,title:"а",field:"Трудоёмкость, ч",was:null,proposed:null,act:"предложение"}]};
  S.entries(pos,P("out/log"),{2:1.5});
  ok("журнал-файл: две строки",run(io,"journal","-",P("out/log/writes.json"),P("pub/log.json")).out==='{"rows":2,"added":2,"answered":0}');
  run(io,"db",P("snap"),P("pub/log.json"),P("db1"));
  ok("verify-log сходится",run(io,"verify-log",P("db0"),P("db1"),P("out/log/writes.json")).code===0);
  const L=J(P("pub/log.json")); W(P("cut.json"),L.slice(1)); run(io,"db",P("snap"),P("cut.json"),P("db2"));
  ok("недописанная строка → ловится",run(io,"verify-log",P("db0"),P("db2"),P("out/log/writes.json")).code===1);
  ok("второй прогон за день → отказ",run(io,"journal",P("pub/log.json"),P("out/log/writes.json"),P("z.json")).code===2);
  // режим: не понедельник — журнал закрыт, пока нет слова «живой»
  S.entries({...pos,today:"2026-12-16"},P("wed/log"),{}); const wed=run(io,"journal","-",P("wed/log/writes.json"),P("w.json"));
  ok("не понедельник → журнал не пишется",wed.code===2&&!fs.existsSync(P("w.json")),wed.err);
  ok("не понедельник + «живой» → пишется",run(io,"journal","-",P("wed/log/writes.json"),P("w.json"),"живой").code===0);
  // ответы
  const r=S.apply(J(P("out/log/positions.json")),{default:"принял"},"2026-12-21",null); W(P("v/log-writes.json"),r.logWrites);
  ok("ответы легли в файл",run(io,"journal",P("pub/log.json"),P("v/log-writes.json"),P("v/log.json")).out==='{"rows":2,"added":0,"answered":2}'&&J(P("v/log.json")).every(x=>x.answer==="принял"));
  ok("второй ответ на ту же строку → отказ",run(io,"journal",P("v/log.json"),P("v/log-writes.json"),P("z.json")).code===2);
  // прогон 2 видит строки прогона 1
  run(io,"db",P("snap"),P("v/log.json"),P("db3")); ok("следующий прогон читает ответы и часы",S.stenaIn(P("db3")).estimates[T].hours===1.5&&S.stenaIn(P("db3")).log.length===602);
  const D=(a,b)=>run(io,"svezhest",P("s.json"),a,b).out;
  ok("свежий снимок",D("605","0").endsWith("свежий"),D("605","0")); ok("правка после снимка → видна",D("605","3").includes("изменено после него 3")); ok("удалённая точка → видна",D("604","0").includes("расходится на 1"));
  if(process.argv[2]){const m=J(process.argv[2]), nodes=Array.isArray(m.nodes)?Object.fromEntries(m.nodes.map(({id,...d})=>[id,d])):m.nodes;
    const q=await N.pack("karta",{nodes},"2026-10-27T11:00:00Z"); const s=N.unpack(Buffer.from(q.bytes)); ok("живой бэкап карты без потерь",Object.keys(nodes).every(i=>JSON.stringify(s.docs.nodes[i])===JSON.stringify(nodes[i])),`${s.n} точек, ${q.bytes.length} Б`)}
  let f=0; for(const x of rows){if(!x.p)f++;console.log((x.p?"да  ":"НЕТ ")+x.n+(x.g?" · "+x.g:""))} console.log(f?`не сошлось: ${f} из ${rows.length}`:`все ${rows.length} проверок — да`);
  fs.rmSync(tmp,{recursive:true,force:true}); process.exit(f?1:0);
})();

/* Дворник · повторы без ответа и блок «висят» · v0.1 · 07.12.2026
   node test/repeat-run.js — счёт недель, порядок блоков, текст треда, ответ «оставить». Выход 0 — все «да». */
const path=require("path");
const G=require(path.join(__dirname,"../../../graph.js"));
const E=require(path.join(__dirname,"../engine.js"));
const S=require(path.join(__dirname,"../stena-io.js"));
const {input}=require("./fixture.js");
const inp=JSON.parse(JSON.stringify(input));
const plan=E.plan(inp,G);
const target=plan.proposals.top.find(p=>p.field==="Плановая дата"&&p.act!=="дедлайн прошёл");
const other=plan.proposals.top.find(p=>p.field==="Плановая дата"&&p.act!=="дедлайн прошёл"&&p.task!==target.task);
const L=(task,date,answer)=>({id:task+date,task,date,field:"Плановая дата",answer});
// target: три прошлых прогона без ответа → блок «висят», 4-я неделя; other: ответ две недели назад, потом один пропуск → 2-я неделя
inp.log=[L(target.task,"2026-10-12",null),L(target.task,"2026-10-19",null),L(target.task,"2026-10-26",null),
  L(other.task,"2026-10-19","отклонил"),L(other.task,"2026-10-26",null)];
const pos=S.positions(inp,plan), txt=S.show(pos,inp);
const rows=[]; const ok=(n,c,g)=>rows.push({n,c:!!c,g});
const t=pos.items.find(i=>i.task===target.task&&i.field==="Плановая дата"), o=pos.items.find(i=>i.task===other.task&&i.field==="Плановая дата");
ok("4-я неделя и блок «висят»",t.weeks===4&&t.stale,`weeks ${t.weeks}, stale ${t.stale}`);
ok("ответ обрывает счёт",o.weeks===2&&!o.stale,`weeks ${o.weeks}`);
const lapsedN=pos.items.filter(i=>i.act==="дедлайн прошёл").map(i=>i.n);
ok("прошедшие дедлайны первыми, «висят» следом",lapsedN.every(n=>n<t.n)&&pos.items.filter(i=>!i.stale&&i.act!=="дедлайн прошёл").every(i=>i.n>t.n),`висит №${t.n}, дедлайны ${lapsedN}`);
ok("номера подряд с 1",pos.items.every((i,k)=>i.n===k+1),"");
ok("текст треда: блок и метка",txt.includes("Висят без ответа")&&txt.includes("4-я неделя без ответа")&&txt.includes("2-я неделя без ответа"),txt.split("\n").filter(s=>/неделя|Висят/.test(s)).join(" / "));
const ap=S.apply(pos.items.length?{...pos,items:pos.items.map(i=>({...i,id:"x"+i.n}))}:pos,{default:null,items:{[t.n]:"оставить"}},"2026-11-02");
ok("«оставить» — без правки Notion, с записью в журнал",ap.bad.length===0&&ap.changes.length===0&&ap.logWrites.length===1&&ap.logWrites[0].data.answer==="оставить",JSON.stringify(ap.logWrites[0].data));
for(const r of rows)console.log(`${r.c?"да ":"НЕТ"}  ${r.n} · ${r.g}`);
const bad=rows.filter(r=>!r.c).length; console.log(bad?`провалено: ${bad}`:`все ${rows.length} проверок — да`); process.exit(bad?1:0);

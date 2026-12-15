/* Синапсы · snimok.js v0.1-draft · 15.12.2026
   Снимок хранилища артефакта файлом. Зачем: в облачной сессии хранилище отдаётся только текстом в контекст,
   а ассеты-картинки — файлом, байт в байт. Страница пакует документы в PNG и кладёт ассетом своего артефакта,
   задача «Дворник» скачивает его (read_asset) и распаковывает. Руками никто ничего не переписывает.
   Один файл на две страницы (карта, стена) и на node; дом — Dem-i-urge/sinapsy/snimok.js, рядом со страницами — проекции.

   Внутри PNG: пиксели RGB без фильтра = 4 байта длины + JSON {format,src,at,n,sum,docs}; docs — {коллекция:{id:документ}},
   n — число документов, sum — SHA-256 строки docs. Указатель на последний снимок — документ meta/snimok того же хранилища.

   node snimok.js unpack <снимок.png> <папка> [ожидаемый sum] → <папка>/<коллекция>/<id>.json, печатает {src,at,n,sum,collections}
   Код выхода: 0 — счёт и сумма сошлись; 2 — снимок битый или не тот. */
(function(root,factory){ if(typeof module==="object"&&module.exports)module.exports=factory(); else root.SinapsySnimok=factory(); })(typeof self!=="undefined"?self:this,function(){
  "use strict";
  const FORMAT="snimok/1", W=512, SIG=[137,80,78,71,13,10,26,10];
  let T=null; const crc=b=>{ if(!T){T=new Uint32Array(256);for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;T[i]=c>>>0}}
    let c=0xFFFFFFFF; for(let i=0;i<b.length;i++)c=T[(c^b[i])&255]^(c>>>8); return (c^0xFFFFFFFF)>>>0 };
  const u32=n=>new Uint8Array([n>>>24,n>>>16&255,n>>>8&255,n&255]);
  const cat=a=>{const o=new Uint8Array(a.reduce((s,x)=>s+x.length,0));let p=0;for(const x of a){o.set(x,p);p+=x.length}return o};
  const chunk=(t,d)=>{const b=cat([new TextEncoder().encode(t),d]);return cat([u32(d.length),b,u32(crc(b))])};
  const count=docs=>Object.values(docs).reduce((s,c)=>s+Object.keys(c).length,0);
  const ordered=docs=>{const o={};for(const c of Object.keys(docs).sort()){o[c]={};for(const id of Object.keys(docs[c]).sort())o[c][id]=docs[c][id]}return o};
  const sha=async s=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,"0")).join("");

  /* документы → PNG (браузер и node ≥ 18) */
  async function pack(src,docs,at){
    const d=ordered(docs), sum=await sha(JSON.stringify(d)), n=count(d);
    const body=new TextEncoder().encode(JSON.stringify({format:FORMAT,src,at,n,sum,docs:d}));
    const row=W*3, pay=cat([u32(body.length),body]), h=Math.ceil(pay.length/row), raw=new Uint8Array(h*(row+1));
    for(let y=0;y<h;y++)raw.set(pay.subarray(y*row,(y+1)*row),y*(row+1)+1);       // нулевой байт строки — «без фильтра»
    const z=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
    return {sum,n,bytes:cat([new Uint8Array(SIG),chunk("IHDR",cat([u32(W),u32(h),new Uint8Array([8,2,0,0,0])])),chunk("IDAT",z),chunk("IEND",new Uint8Array(0))])};
  }

  /* Хранитель снимка на странице: touch() — данные изменились; снимок уходит через минуту покоя или когда вкладку прячут.
     collect() → {docs, at} либо null, если данные ещё не пришли; at — момент, на который данные верны.
     Сумма та же — новый ассет не создаётся. Ошибка страницу не ломает: уходит в onState. */
  function keeper({db,assets,src,collect,onState,wait=60000}){
    let timer=null, busy=false, again=false, last=null;
    const say=s=>{try{onState&&onState(s)}catch(e){}};
    async function now(){
      clearTimeout(timer); timer=null; if(busy){again=true;return} busy=true;
      try{ const c=await collect(); if(c){
          if(last===null){const s=await db.doc("meta/snimok").get();last=s.exists?s.data():{}}
          const p=await pack(src,c.docs,c.at);
          if(p.sum!==last.sum){ const a=await assets.upload(new Blob([p.bytes],{type:"image/png"}));
            const ptr={asset:a.id,at:c.at,sum:p.sum,n:p.n,src,size:p.bytes.length}; await db.doc("meta/snimok").set(ptr); last=ptr }
          say({ok:true,at:last.at,n:last.n}) } }
      catch(e){ say({ok:false,code:(e&&(e.code||e.message))||"ошибка"}) }
      busy=false; if(again){again=false;touch()}
    }
    function touch(ms){ clearTimeout(timer); timer=setTimeout(now,ms!=null?ms:last===null?5000:wait) }   // первый снимок после открытия — сразу
    if(typeof document!=="undefined")document.addEventListener("visibilitychange",()=>{if(document.hidden&&timer)now()});
    return {touch,now};
  }

  /* PNG → документы (node) */
  function unpack(buf,expect){
    const zlib=require("zlib"), crypto=require("crypto");
    if(SIG.some((x,i)=>buf[i]!==x))throw new Error("это не PNG");
    let p=8,w=0,h=0; const idat=[];
    while(p<buf.length){const len=buf.readUInt32BE(p),t=buf.toString("latin1",p+4,p+8),d=buf.subarray(p+8,p+8+len);
      if(d.length!==len||crc(buf.subarray(p+4,p+8+len))!==buf.readUInt32BE(p+8+len))throw new Error("PNG повреждён: "+t);
      if(t==="IHDR"){w=d.readUInt32BE(0);h=d.readUInt32BE(4);if(d[8]!==8||d[9]!==2)throw new Error("PNG не в формате снимка: картинку перекодировали")}
      if(t==="IDAT")idat.push(d); p+=12+len; if(t==="IEND")break}
    const raw=zlib.inflateSync(Buffer.concat(idat)), row=w*3, out=Buffer.alloc(row*h);
    for(let y=0;y<h;y++){if(raw[y*(row+1)]!==0)throw new Error("PNG не в формате снимка: картинку перекодировали");raw.copy(out,y*row,y*(row+1)+1,(y+1)*(row+1))}
    const s=JSON.parse(out.toString("utf8",4,4+out.readUInt32BE(0)));
    if(s.format!==FORMAT)throw new Error("формат снимка «"+s.format+"», нужен "+FORMAT);
    const sum=crypto.createHash("sha256").update(JSON.stringify(s.docs)).digest("hex");
    if(sum!==s.sum||count(s.docs)!==s.n)throw new Error("снимок не сошёлся: сумма или число документов");
    if(expect&&expect!==s.sum)throw new Error("скачан не тот снимок: сумма не совпала с meta/snimok");
    return s;
  }
  if(typeof module==="object"&&module.exports&&typeof require==="function"&&require.main===module){
    const fs=require("fs"), path=require("path"), [cmd,png,dir,expect]=process.argv.slice(2);
    try{ if(cmd!=="unpack"||!png||!dir)throw new Error("node snimok.js unpack <снимок.png> <папка> [sum]");
      const s=unpack(fs.readFileSync(png),expect), by={};
      for(const c in s.docs){fs.rmSync(path.join(dir,c),{recursive:true,force:true});fs.mkdirSync(path.join(dir,c),{recursive:true});by[c]=0;
        for(const id in s.docs[c]){if(!/^[\w.-]+$/.test(id))throw new Error("недопустимый id документа: "+id);
          fs.writeFileSync(path.join(dir,c,id+".json"),JSON.stringify(s.docs[c][id]));by[c]++}}
      console.log(JSON.stringify({src:s.src,at:s.at,n:s.n,sum:s.sum,collections:by}));
    }catch(e){console.error("snimok: "+e.message);process.exit(2)}
  }
  return {FORMAT,pack,unpack,keeper};
});

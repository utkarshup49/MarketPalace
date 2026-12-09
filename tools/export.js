const fs=require('fs'),vm=require('vm'),path=require('path');
const root=process.argv[2];
const ctx={console};ctx.window=ctx;vm.createContext(ctx);
for(const f of ['js/gen.js','js/indicators.js','js/chart.js','js/content/scene.js','js/content/candles-single.js','js/content/candles-multi.js','js/content/candles-more.js'])
  vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),ctx);
const out=[];
for(const t of ctx.MP.topics) for(const d of [...(t.diagrams||[]).map(x=>({...x,kind:'main'})),...(t.variants||[])]){
  const s=d.spec(); const h=s.highlight[0];
  out.push({topic:t.id,title:d.title,kind:d.kind,start:h[0],end:h[1],candles:s.candles});
}
fs.writeFileSync(process.argv[3],JSON.stringify(out));

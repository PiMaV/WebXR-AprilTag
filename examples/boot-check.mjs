const out=document.getElementById('out');
const resources=[];
const obs=new PerformanceObserver((list)=>{
  for(const entry of list.getEntries())resources.push(entry.name);
});
try{obs.observe({type:'resource',buffered:true});}catch{/* older observers */}

const rigUrl=new URL('../rigs/ms-qr-main-l.json',import.meta.url);
const rig=await fetch(rigUrl).then((r)=>{
  if(!r.ok)throw new Error(`rig HTTP ${r.status}`);
  return r.json();
});
const rigIds=rig.tools[0].tags.map((t)=>t.id);

const workerUrl=new URL('../src/detector-worker.js',import.meta.url);
const worker=new Worker(workerUrl);
const ready=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('worker timeout')),15000);
  worker.onerror=(event)=>{clearTimeout(timer);reject(new Error(event.message||'worker error'));};
  worker.onmessage=({data})=>{
    if(data.type==='ready'){clearTimeout(timer);resolve(true);}
    else if(data.type==='error'){clearTimeout(timer);reject(new Error(data.message||'worker error'));}
  };
});
worker.terminate();

const names=performance.getEntriesByType('resource').map((e)=>e.name).concat(resources);
const bad=names.filter((name)=>name.includes('Quest3-WebXR-AprilTag')||name.includes('/WebXR-Spatial-Toolbox/'));
const report={
  ok:ready&&rigIds.join(',')==='350,351,352'&&bad.length===0,
  workerReady:ready,
  rigIds,
  rigUrl:rigUrl.href,
  workerUrl:workerUrl.href,
  bad,
};
out.textContent=JSON.stringify(report);
document.documentElement.dataset.boot=report.ok?'ok':'fail';

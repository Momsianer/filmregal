// Verbindet die Oberfläche mit dem eigenen Server statt mit Claude.
{
const H={'X-Regal':'1'};
async function api(m,u,b,h={}){let r;try{r=await fetch(u,{method:m,headers:{...H,...(b&&!(b instanceof Blob)?{'Content-Type':'application/json'}:{}),...h},body:b instanceof Blob?b:b?JSON.stringify(b):undefined})}catch{throw{code:'unavailable',msg:'Der Server ist nicht erreichbar.'}}
 const j=await r.json().catch(()=>({}));if(!r.ok)throw{code:r.status>=500?'unavailable':'invalid_argument',msg:j.fehler,stop:!!j.stop};return j}
const subs=new Set();let run=null,again=false;
const pull=()=>{if(run){again=true;return run}return run=(async()=>{try{do{again=false;const j=await api('GET','/api/items'),docs=Object.entries(j).map(([id,b])=>({id,exists:true,data:()=>b}));subs.forEach(f=>f({docs,metadata:{fromCache:false}}))}while(again)}catch{setTimeout(pull,5000)}finally{run=null}})()};
const db={doc:p=>{const u='/api/items/'+encodeURIComponent(p.split('/')[1]);return{set:b=>api('PUT',u,b),delete:()=>api('DELETE',u)}},collection:()=>({onSnapshot(f){subs.add(f);pull();const es=new EventSource('/api/events');es.onmessage=pull;es.onopen=pull;document.addEventListener('visibilitychange',()=>document.hidden||pull());return()=>{subs.delete(f);es.close()}}})};
const assets={upload:b=>api('POST','/api/cover',b,{'Content-Type':b.type})};
const downloads={async save({filename,data}){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}};
const finder={info:()=>api('GET','/api/info'),key:tmdb=>api('PUT','/api/key',{tmdb}),search:(art,q)=>api('GET','/api/search?'+new URLSearchParams({art,q})),get:({quelle,typ,id})=>api('GET','/api/details?'+new URLSearchParams({quelle,typ,id})),auto:(art,q,jahr,fest)=>api('GET','/api/auto?'+new URLSearchParams({art,q,jahr:jahr||'',fest:fest?1:''})).then(j=>j.titel?j:null)};
window.claude={use:async n=>({db,assets,downloads,finder})[n]||null};
}

// Verbindet die Oberfläche mit dem eigenen Server statt mit Claude.
{
const H={'X-Regal':'1'};
async function api(m,u,b,h={}){let r;try{r=await fetch(u,{method:m,headers:{...H,...(b&&!(b instanceof Blob)?{'Content-Type':'application/json'}:{}),...h},body:b instanceof Blob?b:b?JSON.stringify(b):undefined})}catch{throw{code:'unavailable',msg:'Der Server ist nicht erreichbar.'}}
 const j=await r.json().catch(()=>({}));if(!r.ok)throw{code:r.status>=500?'unavailable':'invalid_argument',msg:j.fehler,stop:!!j.stop};return j}
// "profile" ist die Liste der Profile, "items" die Titel vom ersten Profil, "items_ID" die der anderen
const base=c=>c==='profile'?['/api/profile','']:['/api/items','?p='+encodeURIComponent(c==='items'?'1':c.slice(6))];
const docs=j=>({docs:Object.entries(j).map(([id,b])=>({id,exists:true,data:()=>b})),metadata:{fromCache:false}});
function watch(c,f){const[u,q]=base(c);let run=false,again=false,dead=false,t;
 const pull=async()=>{if(dead)return;if(run){again=true;return}run=true;clearTimeout(t);try{do{again=false;const j=await api('GET',u+q);if(!dead)f(docs(j))}while(again&&!dead)}catch{t=setTimeout(pull,5000)}finally{run=false}};
 const v=()=>document.hidden||pull(),es=new EventSource('/api/events'+(q||'?p=profile'));es.onmessage=es.onopen=pull;document.addEventListener('visibilitychange',v);pull();
 return()=>{dead=true;clearTimeout(t);es.close();document.removeEventListener('visibilitychange',v)}}
const db={ganz:true,doc(p){const[c,id]=p.split('/'),[u,q]=base(c),w=u+'/'+encodeURIComponent(id)+q;return{set:b=>api('PUT',w,b),delete:()=>api('DELETE',w)}},collection:c=>({onSnapshot:f=>watch(c,f),get:async()=>docs(await api('GET',base(c).join('')))})};
const assets={upload:b=>api('POST','/api/cover',b,{'Content-Type':b.type})};
const downloads={async save({filename,data}){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}};
const finder={info:()=>api('GET','/api/info'),key:tmdb=>api('PUT','/api/key',{tmdb}),search:(art,q,schnell)=>api('GET','/api/search?'+new URLSearchParams({art,q,schnell:schnell?1:''})),get:({quelle,typ,id})=>api('GET','/api/details?'+new URLSearchParams({quelle,typ,id})),auto:(art,q,jahr,fest)=>api('GET','/api/auto?'+new URLSearchParams({art,q,jahr:jahr||'',fest:fest?1:''})).then(j=>j.titel?j:null)};
window.claude={use:async n=>({db,assets,downloads,finder})[n]||null};
}

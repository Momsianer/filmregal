'use strict';
// Filmregal Server. Braucht nur Node ab Version 18, keine weiteren Pakete.
const http=require('http'),fs=require('fs'),fsp=fs.promises,path=require('path'),crypto=require('crypto');
const PORT=+process.env.PORT||8080,DATA=process.env.DATA||path.join(__dirname,'data'),PUB=path.join(__dirname,'public');
const TMDB=process.env.TMDB_URL||'https://api.themoviedb.org',TIMG=process.env.TMDB_IMG||'https://image.tmdb.org',ANI=process.env.ANI_URL||'https://graphql.anilist.co',MAZE=process.env.MAZE_URL||'https://api.tvmaze.com';
const COV=path.join(DATA,'cover'),BAK=path.join(DATA,'sicherungen'),FI=path.join(DATA,'items.json'),FK=path.join(DATA,'schluessel.json'),FP=path.join(DATA,'profile.json');
// Titel vom ersten Profil liegen wie immer in items.json, die der anderen in items_ID.json
const PI=/^[a-z0-9]{1,20}$/,fileOf=p=>p==='1'?FI:path.join(DATA,`items_${p}.json`),leer=o=>Object.assign(Object.create(null),o);
const VERSION=(()=>{try{return fs.readFileSync(path.join(__dirname,'VERSION'),'utf8').trim()}catch{return''}})();
fs.mkdirSync(COV,{recursive:true});fs.mkdirSync(BAK,{recursive:true});
const load=(f,d)=>{if(!fs.existsSync(f))return d;try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch(e){console.error(`${f} ist beschädigt. Der Server startet nicht, damit nichts überschrieben wird. Sicherungen liegen in ${BAK}`);process.exit(1)}};
let profs=leer({1:{name:'',c:3},...load(FP,{})});const libs=new Map(Object.keys(profs).filter(p=>PI.test(p)).map(p=>[p,leer(load(fileOf(p),{}))]));let key=load(FK,{}).tmdb||'';
class Fehler extends Error{constructor(s,m,stop){super(m);this.status=s;this.stop=stop}}
async function write(f,t,mode=0o600){const h=await fsp.open(f+'.neu','w',mode);try{await h.writeFile(t);await h.sync()}finally{await h.close()}await fsp.rename(f+'.neu',f)}
let q=Promise.resolve();
const lock=fn=>{const p=q.then(fn);q=p.catch(()=>{});return p};
const tell=p=>{for(const r of live)if(r.profil===p)r.write('data: 1\n\n')};
const lib=p=>{const l=libs.get(p);if(!l)throw new Fehler(404,'Dieses Profil gibt es nicht.');return l};
// Einmal am Tag den alten Stand aufheben, je Profil die letzten 30
async function keep(p){const f=fileOf(p),e=p==='1'?'':'_'+p,b=path.join(BAK,new Date().toISOString().slice(0,10)+e+'.json');if(fs.existsSync(b)||!fs.existsSync(f))return;await fsp.copyFile(f,b);const l=(await fsp.readdir(BAK)).filter(x=>/^\d{4}-\d\d-\d\d/.test(x)&&x.slice(10)===e+'.json').sort();for(const x of l.slice(0,-30))await fsp.unlink(path.join(BAK,x))}
const change=(p,fn)=>lock(async()=>{const n=leer(lib(p));fn(n);await keep(p);await write(fileOf(p),JSON.stringify(n));libs.set(p,n);tell(p)});
const setProf=(id,b)=>lock(async()=>{const name=String(b.name||'').trim().slice(0,30);if(!name)throw new Fehler(400,'Der Name fehlt.');if(!profs[id]&&libs.size>=20)throw new Fehler(400,'Mehr als 20 Profile gehen nicht.');const n=leer(profs);n[id]={name,c:Math.max(0,Math.min(50,Math.floor(+b.c||0)))};await write(FP,JSON.stringify(n));profs=n;if(!libs.has(id))libs.set(id,leer(load(fileOf(id),{})));tell('profile')});
// Gelöschte Profile bleiben als Datei im Ordner sicherungen
const delProf=id=>lock(async()=>{if(id==='1')throw new Fehler(400,'Das erste Profil kann nicht gelöscht werden.');lib(id);const n=leer(profs);delete n[id];await write(FP,JSON.stringify(n));profs=n;libs.delete(id);if(fs.existsSync(fileOf(id)))await fsp.rename(fileOf(id),path.join(BAK,`geloescht_${id}_${Date.now()}.json`));tell('profile')});
const live=new Set();setInterval(()=>{for(const r of live)r.write(': da\n\n')},25000).unref();
const TY={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const FILES=new Map();(function walk(d,u){for(const e of fs.readdirSync(d,{withFileTypes:true}))e.isDirectory()?walk(path.join(d,e.name),u+e.name+'/'):FILES.set(u+e.name,path.join(d,e.name))})(PUB,'/');
const bodyOf=(r,max)=>new Promise((ok,no)=>{const c=[];let n=0;r.on('data',x=>{n+=x.length;if(n>max){no(new Fehler(413,'Das ist zu groß.'));r.destroy()}else c.push(x)});r.on('end',()=>ok(Buffer.concat(c)));r.on('error',no)});
const json=async(r,m)=>{let j;try{j=JSON.parse((await bodyOf(r,m)).toString('utf8'))}catch(e){throw e instanceof Fehler?e:new Fehler(400,'Ungültige Daten.')}if(!j||typeof j!=='object'||Array.isArray(j))throw new Fehler(400,'Ungültige Daten.');return j};
const kind=b=>b[0]===0xff&&b[1]===0xd8?'jpg':b.toString('latin1',1,4)==='PNG'?'png':b.toString('latin1',0,4)==='RIFF'&&b.toString('latin1',8,12)==='WEBP'?'webp':'';
async function cover(b){const k=kind(b);if(!k)throw new Fehler(415,'Dieses Bildformat geht nicht.');const id=crypto.createHash('sha256').update(b).digest('hex').slice(0,32)+'.'+k;await write(path.join(COV,id),b);return id}
// Cover, die kein Titel mehr nutzt, nach 60 Tagen entfernen
async function clean(){const u=new Set([...libs.values()].flatMap(l=>Object.values(l).map(i=>i.c)));for(const f of await fsp.readdir(COV)){const p=path.join(COV,f);if(!u.has(f)&&Date.now()-(await fsp.stat(p)).mtimeMs>60*864e5)await fsp.unlink(p)}}
setInterval(()=>clean().catch(e=>console.error(e.message)),864e5).unref();

const G={'action & adventure':['Action','Abenteuer'],'sci-fi & fantasy':['Science Fiction','Fantasy'],'war & politics':['Krieg'],liebesfilm:['Romanze'],kriegsfilm:['Krieg'],dokumentarfilm:['Dokumentation'],kriminalfilm:['Krimi'],adventure:['Abenteuer'],comedy:['Komödie'],mystery:['Mystery'],romance:['Romanze'],'sci-fi':['Science Fiction'],'science-fiction':['Science Fiction'],'slice of life':['Alltag'],sports:['Sport'],supernatural:['Übernatürlich'],psychological:['Psycho'],music:['Musik'],war:['Krieg'],crime:['Krimi'],family:['Familie'],espionage:['Agenten'],medical:['Medizin'],history:['Historie'],legal:['Justiz'],anime:[],ecchi:[],hentai:[],children:['Familie'],kids:['Familie'],'mahou shoujo':['Magical Girl'],western:['Western']};
const gen=(l,ani)=>{const r=[...new Set((l||[]).flatMap(g=>G[String(g).toLowerCase()]||[String(g)]))];return(ani?r.filter(x=>x!=='Animation'):r).slice(0,4)};
const year=s=>+String(s||'').slice(0,4)||0;
async function get(u,o={}){let r;try{r=await fetch(u,{...o,signal:AbortSignal.timeout(12000)})}catch{throw new Fehler(502,'Die Filmdatenbank ist nicht erreichbar. Hat der Container Internet?')}return r}
async function tm(p,a={},k=key){const u=new URL(TMDB+'/3'+p);u.searchParams.set('language','de-DE');for(const x in a)u.searchParams.set(x,a[x]);const h={accept:'application/json'};if(k.includes('.'))h.authorization='Bearer '+k;else u.searchParams.set('api_key',k);
 for(let n=0;;n++){const r=await get(u,{headers:h});if(r.status===429&&n<2){await new Promise(z=>setTimeout(z,2000));continue}if(r.status===401)throw new Fehler(400,'TMDB lehnt den Schlüssel ab. Prüfe ihn unter Statistik.',true);if(!r.ok)throw new Fehler(502,'TMDB antwortet gerade nicht.');return r.json()}}
// AniList erlaubt derzeit nur 30 Anfragen pro Minute, deshalb Abstand halten
let aq=Promise.resolve(),al=0;
const ani=(query,variables)=>{const p=aq.then(async()=>{for(let n=0;;n++){const w=al+2100-Date.now();if(w>0&&!process.env.ANI_URL)await new Promise(z=>setTimeout(z,w));al=Date.now();const r=await get(ANI,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({query,variables})});if(r.status===429&&n<1){await new Promise(z=>setTimeout(z,Math.min(65,+r.headers.get('retry-after')||60)*1000));continue}if(!r.ok)throw new Fehler(502,'AniList antwortet gerade nicht.');return(await r.json()).data}});aq=p.catch(()=>{});return p};
const isAni=x=>x.original_language==='ja'&&(x.genre_ids||[]).includes(16);
// Gleiche Suchen 10 Minuten merken, das spart Anfragen beim Tippen
const merk=new Map();
async function search(art,s,schnell){const k=[art,!!schnell&&art==='Anime',s.toLowerCase().replace(/\s+/g,' ').trim()].join('|'),m=merk.get(k);if(m&&Date.now()-m.z<6e5)return m.w;const w=await suche(art,s,schnell);merk.delete(k);merk.set(k,{z:Date.now(),w});if(merk.size>300)merk.delete(merk.keys().next().value);return w}
async function suche(art,s,schnell){const out=[],err=[];const add=async f=>{try{out.push(...await f())}catch(e){err.push(e)}};const jobs=[];
 if(key&&art!=='Manga'){const m=t=>async()=>(await tm('/search/'+t,{query:s,include_adult:'false'})).results.filter(x=>art!=='Anime'||isAni(x)).slice(0,8).map(x=>({quelle:'TMDB',typ:t,id:x.id,titel:x.title||x.name,original:x.original_title||x.original_name||'',jahr:year(x.release_date||x.first_air_date),info:t==='tv'?(isAni(x)?'Anime':'Serie'):'Film',anime:isAni(x),beliebt:x.popularity||0,bild:x.poster_path?TIMG+'/t/p/w185'+x.poster_path:''}));
  if(art!=='Serie')jobs.push(m('movie'));if(art!=='Film')jobs.push(m('tv'))}
 else if(art==='Serie')jobs.push(async()=>{const r=await get(MAZE+'/search/shows?q='+encodeURIComponent(s));if(!r.ok)throw new Fehler(502,'TVmaze antwortet gerade nicht.');return(await r.json()).slice(0,8).map(({show:x})=>({quelle:'TVmaze',typ:'tv',id:x.id,titel:x.name,jahr:year(x.premiered),info:'Serie',bild:x.image?.medium||''}))});
 if(art==='Anime'&&!(schnell&&key))jobs.push(async()=>(await ani('query($s:String){Page(perPage:8){media(search:$s,type:ANIME,isAdult:false){id title{romaji english}seasonYear startDate{year}episodes format coverImage{medium}}}}',{s})).Page.media.map(x=>({quelle:'AniList',typ:'anime',id:x.id,titel:x.title.english||x.title.romaji,original:x.title.romaji,jahr:x.seasonYear||x.startDate?.year||0,info:x.format==='MOVIE'?'Film':x.episodes?x.episodes+' Folgen':'Anime',bild:x.coverImage?.medium||''})));
 if(art==='Manga')jobs.push(async()=>(await ani('query($s:String){Page(perPage:12){media(search:$s,type:MANGA,isAdult:false){id title{romaji english}startDate{year}volumes format coverImage{medium}}}}',{s})).Page.media.filter(x=>x.format!=='NOVEL').slice(0,8).map(x=>({quelle:'AniList',typ:'manga',id:x.id,titel:x.title.english||x.title.romaji,original:x.title.romaji,jahr:x.startDate?.year||0,info:x.volumes?x.volumes+(x.volumes===1?' Band':' Bände'):'Manga',bild:x.coverImage?.medium||''})));
 if(!jobs.length)throw new Fehler(400,'Für Filme brauchst du einen TMDB Schlüssel. Trag ihn unter Statistik ein.',true);
 await Promise.all(jobs.map(add));if(err.length===jobs.length)throw err[0];out.sort((a,b)=>(b.quelle==='TMDB')-(a.quelle==='TMDB')||(b.beliebt||0)-(a.beliebt||0));return{treffer:out,hinweis:!key&&art==='Serie'?'Mit TMDB Schlüssel bekommst du deutsche Titel und Texte.':''}}
const IMG=/(^|\.)(tmdb\.org|anilist\.co|tvmaze\.com)$/;
async function pic(u){if(!u)return'';try{const x=new URL(u);if(!process.env.TMDB_IMG&&(x.protocol!=='https:'||!IMG.test(x.hostname)))return'';const r=await get(x);if(!r.ok||+r.headers.get('content-length')>8e6)return'';const b=Buffer.from(await r.arrayBuffer());return b.length>8e6?'':await cover(b)}catch{return''}}
const heute=()=>new Date().toISOString().slice(0,10);
async function details(src,typ,id){id=Number(id);if(!Number.isInteger(id)||id<1)throw new Fehler(400,'Ungültiger Treffer.');let o,u='';
 if(src==='TMDB'&&(typ==='movie'||typ==='tv')){if(!key)throw new Fehler(400,'Es fehlt der TMDB Schlüssel.',true);const x=await tm(`/${typ}/${id}`),an=x.original_language==='ja'&&(x.genres||[]).some(g=>g.id===16);const ss=typ==='tv'?(x.seasons||[]).filter(s=>s.season_number>0&&s.episode_count>0):[],st=[];
  // Bis zu 20 Staffeln passen in eine Anfrage. Noch nicht ausgestrahlte Folgen bleiben weg.
  for(let n=0;n<ss.length;n+=20){const c=ss.slice(n,n+20),a=await tm(`/tv/${id}`,{append_to_response:c.map(s=>'season/'+s.season_number).join(',')});for(const s of c){const l=a['season/'+s.season_number]?.episodes;st.push(l?l.filter(e=>!e.air_date||e.air_date<=heute()).map(e=>e.name||''):Array(s.episode_count).fill(''))}}
  while(st.length&&!st[st.length-1].length)st.pop();const na=st.map(l=>l.length?l:['']),fo=na.map(l=>l.length);
  o={titel:x.title||x.name,art:an?'Anime':typ==='tv'?'Serie':'Film',jahr:year(x.release_date||x.first_air_date),minuten:x.runtime||(x.episode_run_time||[])[0]||x.last_episode_to_air?.runtime||0,genres:gen((x.genres||[]).map(g=>g.name),an),folgen:fo,namen:na,reihe:(x.belongs_to_collection?.name||'').replace(/\s*[-–]?\s*\(?(Filmreihe|Reihe|Collection|Sammlung)\)?$/i,''),beschreibung:x.overview||''};if(x.poster_path)u=TIMG+'/t/p/w500'+x.poster_path}
 else if(src==='AniList'&&typ==='manga'){const x=(await ani('query($id:Int){Media(id:$id,type:MANGA,isAdult:false){title{romaji english}startDate{year}volumes genres coverImage{extraLarge large}}}',{id})).Media;o={titel:x.title.english||x.title.romaji,art:'Manga',jahr:x.startDate?.year||0,minuten:0,genres:gen(x.genres,true),folgen:x.volumes?[x.volumes]:[],beschreibung:''};u=x.coverImage?.extraLarge||x.coverImage?.large}
 else if(src==='AniList'){const x=(await ani('query($id:Int){Media(id:$id,type:ANIME,isAdult:false){title{romaji english}seasonYear startDate{year}episodes duration format genres coverImage{extraLarge large}}}',{id})).Media;o={titel:x.title.english||x.title.romaji,art:'Anime',jahr:x.seasonYear||x.startDate?.year||0,minuten:x.duration||0,genres:gen(x.genres,true),folgen:x.format==='MOVIE'||!x.episodes?[]:[x.episodes],beschreibung:''};u=x.coverImage?.extraLarge||x.coverImage?.large}
 else if(src==='TVmaze'){const r=await get(`${MAZE}/shows/${id}?embed=episodes`);if(!r.ok)throw new Fehler(502,'TVmaze antwortet gerade nicht.');const x=await r.json(),n=[];for(const e of x._embedded?.episodes||[])if(e.season>0&&e.season<1000&&e.number&&(!e.airdate||e.airdate<=heute()))(n[e.season-1]||=[]).push(e.name||'');const na=Array.from(n,v=>v||[]).filter(l=>l.length);o={titel:x.name,art:'Serie',jahr:year(x.premiered),minuten:x.averageRuntime||x.runtime||0,genres:gen(x.genres),folgen:na.map(l=>l.length),namen:na,beschreibung:''};u=x.image?.original||x.image?.medium}
 else throw new Fehler(400,'Unbekannte Quelle.');
 o.cover=await pic(u);return o}
const nm=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu,'');
async function auto(art,s,jahr,fest){const best=l=>{const y=x=>!jahr||Math.abs(x.jahr-jahr)<=1;return l.find(x=>(nm(x.titel)===nm(s)||nm(x.original)===nm(s))&&y(x))||l.find(y)};
 const h=(await search(art,s)).treffer;let x=best(h);
 // Beim Eintragen einer gemischten Liste: Passt der Titel in der anderen Art genau, nimm diese.
 if(!fest&&key&&art!=='Manga'&&(!x||(nm(x.titel)!==nm(s)&&nm(x.original)!==nm(s)))){const o=art==='Film'?'Serie':'Film',z=(await search(o,s)).treffer,e=z.find(v=>nm(v.titel)===nm(s)||nm(v.original)===nm(s));x=e||x||z[0]}
 return x?details(x.quelle,x.typ,x.id):{}}

const send=(r,s,b,h={})=>{r.writeHead(s,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...h});r.end(typeof b==='string'||Buffer.isBuffer(b)?b:JSON.stringify(b))};
async function handle(req,res){const u=new URL(req.url,'http://x'),p=u.pathname,m=req.method,g=k=>(u.searchParams.get(k)||'').slice(0,200),P=g('p')||'1';
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
 if(m!=='GET'&&m!=='HEAD'&&req.headers['x-regal']!=='1')throw new Fehler(403,'Nicht erlaubt.');
 if(m==='GET'||m==='HEAD'){const f=FILES.get(p==='/'?'/index.html':p);if(f){const b=await fsp.readFile(f);return send(res,200,m==='HEAD'?'':b,{'Content-Type':TY[path.extname(f)]||'application/octet-stream','Cache-Control':f.endsWith('.woff2')?'max-age=31536000':'no-cache'})}
  const c=p.match(/^\/_blob\/([0-9a-f]{32}\.(jpg|png|webp))$/);if(c){try{return send(res,200,await fsp.readFile(path.join(COV,c[1])),{'Content-Type':c[2]==='jpg'?'image/jpeg':'image/'+c[2],'Cache-Control':'max-age=31536000, immutable'})}catch{throw new Fehler(404,'Nicht gefunden.')}}
  if(p==='/api/items')return send(res,200,lib(P));if(p==='/api/profile')return send(res,200,profs);if(p==='/api/info')return send(res,200,{tmdb:!!key,version:VERSION,titel:[...libs.values()].reduce((n,l)=>n+Object.keys(l).length,0)});
  if(p==='/api/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});res.write(': da\n\n');res.profil=P;live.add(res);res.on('close',()=>live.delete(res));return}
  if(p.startsWith('/api/')&&req.headers['x-regal']!=='1')throw new Fehler(403,'Nicht erlaubt.');
  const art=['Film','Serie','Anime','Manga'].includes(g('art'))?g('art'):'Film';
  if(p==='/api/search'&&g('q'))return send(res,200,await search(art,g('q'),!!g('schnell')));if(p==='/api/details')return send(res,200,await details(g('quelle'),g('typ'),g('id')));if(p==='/api/auto'&&g('q'))return send(res,200,await auto(art,g('q'),+g('jahr')||0,!!g('fest')))}
 const i=p.match(/^\/api\/items\/([\w.-]{1,60})$/);
 if(i&&m==='PUT'){const b=await json(req,262144);await change(P,n=>{n[i[1]]=b});return send(res,200,{})}
 if(i&&m==='DELETE'){await change(P,n=>{delete n[i[1]]});return send(res,200,{})}
 const pr=p.match(/^\/api\/profile\/([a-z0-9]{1,20})$/);
 if(pr&&m==='PUT'){await setProf(pr[1],await json(req,4096));return send(res,200,{})}
 if(pr&&m==='DELETE'){await delProf(pr[1]);return send(res,200,{})}
 if(p==='/api/cover'&&m==='POST')return send(res,200,{id:await cover(await bodyOf(req,8e6))});
 if(p==='/api/key'&&m==='PUT'){const k=String((await json(req,4096)).tmdb||'').trim();if(!/^[\w.-]{20,600}$/.test(k))throw new Fehler(400,'Das sieht nicht wie ein TMDB Schlüssel aus.');await tm('/configuration',{},k);await write(FK,JSON.stringify({tmdb:k}));key=k;merk.clear();return send(res,200,{})}
 throw new Fehler(404,'Nicht gefunden.')}
http.createServer((q,r)=>handle(q,r).catch(e=>{if(!(e instanceof Fehler))console.error(e);if(!r.headersSent)send(r,e.status||500,{fehler:e instanceof Fehler?e.message:'Fehler auf dem Server.',stop:!!e.stop});else r.end()})).listen(PORT,()=>console.log('Filmregal läuft auf Port '+PORT));

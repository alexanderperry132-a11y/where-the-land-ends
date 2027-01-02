// Where the Land Ends V2.1 — only cache the exact versioned public app shell.
// Never intercept public reader, external live services, or private network API requests.
const VERSION='2.1',MARKER='<meta name="wtle-build" content="2.1">';
const BASE=new URL('./',self.location.href),INDEX=new URL('index.html',BASE).href;
const CACHE_PREFIX='wtle-shell:'+BASE.pathname+':',CACHE=CACHE_PREFIX+'v21';
const SHELL=['index.html','manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png'].map(x=>new URL(x,BASE).href);
async function cacheShell(){
 // Fetch without stale HTTP cache, validate the build before committing the new shell.
 const fetched=await Promise.all(SHELL.map(async url=>{
  let res=await fetch(url,{cache:'reload',credentials:'same-origin',redirect:'error'});
  if(!res.ok)throw Error('Required shell asset unavailable: '+url);
  if(url===INDEX&&!(await res.clone().text()).includes(MARKER))throw Error('App HTML does not match worker build '+VERSION);
  return [url,res];
 }));
 let cache=await caches.open(CACHE);
 await Promise.all(fetched.map(([url,res])=>cache.put(url,res)));
}
async function installShell(){await cacheShell();await self.skipWaiting()}
self.addEventListener('install',e=>e.waitUntil(installShell()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 // Activation happens only after complete install. Do not remove unrelated caches.
 await Promise.all((await caches.keys()).filter(k=>k.startsWith(CACHE_PREFIX)&&k!==CACHE).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));
async function appShell(){
 let cached=await caches.match(INDEX,{cacheName:CACHE});
 if(cached?.ok&&(await cached.clone().text()).includes(MARKER))return cached;
 // A browser may evict storage. Never substitute old/mismatched app HTML.
 let res=await fetch(INDEX,{cache:'reload',credentials:'same-origin',redirect:'error'});
 if(!res.ok||!(await res.clone().text()).includes(MARKER))return new Response('The installed app shell is unavailable or needs an update. Reopen online after the new worker is installed.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
 try{await (await caches.open(CACHE)).put(INDEX,res.clone())}catch(e){}
 return res;
}
self.addEventListener('fetch',e=>{
 let u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==BASE.origin)return;
 if(e.request.mode==='navigate'&&(u.pathname===BASE.pathname||u.pathname===new URL(INDEX).pathname)){
  e.respondWith(appShell().catch(()=>new Response('Offline app shell unavailable. Reconnect and reopen the app.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})));return;
 }
 if(SHELL.includes(u.href)&&u.href!==INDEX)e.respondWith(caches.match(u.href,{cacheName:CACHE}).then(r=>r||fetch(e.request)));
 // No handler for journal.html, explorers.html, other navigations or cross-origin fetches.
});
self.addEventListener('message',e=>{
 if(!['WTLE_SHELL_STATUS','WTLE_REPAIR_SHELL'].includes(e.data?.type)||!e.ports?.[0])return;
 let port=e.ports[0];
 e.waitUntil((async()=>{
  let missing=[],verified=false,repairFailed=false;
  if(e.data.type==='WTLE_REPAIR_SHELL')try{await cacheShell()}catch(error){repairFailed=true}
  try{
   for(let url of SHELL){let res=await caches.match(url,{cacheName:CACHE});if(!res||!res.ok){missing.push(new URL(url).pathname.split('/').pop());continue}if(url===INDEX)verified=(await res.clone().text()).includes(MARKER)}
  }catch(error){verified=false;missing=['cache unavailable']}
  port.postMessage({type:'WTLE_SHELL_STATUS',version:VERSION,verified,missing,repairFailed});
 })());
});

// Lets the game open without internet after the first visit. The page itself is always fetched fresh when online,
// so a new upload shows up right away. Songs are saved the first time they play.
const C='botg-10',CORE=['./','three.min.js','manifest.webmanifest','icon-192.png'];
addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(CORE)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('botg-')&&n!==C).map(n=>caches.delete(n)))).then(()=>clients.claim())));
const keep=(q,r)=>{if(r.ok||r.type==='opaque'){const k=r.clone();caches.open(C).then(c=>c.put(q,k)).catch(()=>{})}return r};
addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!=='GET')return;
  if(q.mode==='navigate')return e.respondWith(fetch(q,{cache:'no-cache'}).then(r=>keep(u.pathname.endsWith('/guide.html')?q:'./',r)).catch(()=>caches.match(q).then(r=>r||caches.match('./'))));
  if(u.origin===location.origin||/^fonts\.g/.test(u.hostname))e.respondWith(caches.match(q).then(r=>r||fetch(q).then(r=>keep(q,r))))});

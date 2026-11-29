const cacheName='nestshift-field-v1';
const shell=['/','/app.js','/icon.png','/nestshift.webp'];
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(shell)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('nestshift-field-')&&k!==cacheName).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==location.origin||!shell.includes(url.pathname))return;
 event.respondWith(fetch(event.request).then(async r=>{if(r.ok&&!r.redirected){const c=await caches.open(cacheName);await c.put(url.pathname,r.clone())}return r}).catch(()=>caches.match(url.pathname)));
});

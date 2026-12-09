const V = 'cs-v3';
const FILES = ['./','index.html','style.css','app.js','manifest.webmanifest','lib/chess.js','lib/stockfish.js','lib/stockfish.wasm',
  'icons/icon-180.png','icons/icon-192.png','icons/icon-512.png',
  ...['wP','wN','wB','wR','wQ','wK','bP','bN','bB','bR','bQ','bK'].map(p => 'pieces/' + p + '.svg')];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, {ignoreSearch: true}).then(r => r || fetch(e.request)));
});

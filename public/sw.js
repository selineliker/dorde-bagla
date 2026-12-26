// Dosyalar telefonda saklanır: sunucu uyurken bile kendi açılış ekranımız görünür.
// public içindeki bir dosyayı değiştirince bu sürüm numarasını artır.
const CACHE_NAME = 'dorde-bagla-v3';
const FILES = ['/', '/style.css', '/game.js', '/socket.io/socket.io.js', '/icon-512.png', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(FILES.map(async (url) => {
      const res = await fetch(url, { cache: 'reload' });
      // Render'ın "uyanıyor" sayfasını yanlışlıkla saklama
      const isHtml = (res.headers.get('content-type') || '').includes('text/html');
      const ok = res.ok && (url === '/' ? (await res.clone().text()).includes('boot-screen') : !isHtml);
      if (!ok) throw new Error('Saklanamadı: ' + url);
      await cache.put(url, res);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const path = url.pathname === '/index.html' ? '/' : url.pathname;
  if (event.request.method !== 'GET' || url.origin !== location.origin || !FILES.includes(path)) return;

  event.respondWith(
    caches.open(CACHE_NAME)
      .then((cache) => cache.match(path))
      .then((cached) => cached || fetch(event.request))
  );
});

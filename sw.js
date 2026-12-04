importScripts('./cache-data.js');

const scope = new URL(self.registration.scope);
const scoped = path => new URL(path.slice(1), scope).href;

const CORE_CACHE = 'rd-pages-core-' + RELEASE;
const AUDIO_CACHE = 'rd-pages-audio-' + RELEASE;
const packPath = number => '/audio/' + number + '.bin';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CORE_CACHE).then(async cache => {
    await Promise.all(CORE.map(async path => {
      const response = await fetch(scoped(path), { cache: 'reload', redirect: 'error' });
      if (!response.ok) throw new Error('Could not cache ' + path);
      if ((path === '/' || path === '/index.html') && !(await response.clone().text()).includes('id="rd-shell"')) {
        throw new Error('RD returned an unexpected HTML page.');
      }
      await cache.put(scoped(path), response);
    }));
    await self.skipWaiting();
  }));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => /^rd-pages-(core|audio)-/.test(key) &&
      key !== CORE_CACHE && key !== AUDIO_CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function getPack(number) {
  const path = packPath(number);
  const cache = await caches.open(AUDIO_CACHE);
  const previous = await cache.match(scoped(path));
  if (previous) return previous;
  const response = await fetch(scoped(path), { redirect: 'error' });
  if (!response.ok) throw new Error('Cannot download audio.');
  await cache.put(scoped(path), response.clone());
  return response;
}

async function audioResponse(request, index) {
  const [pack, offset, length] = AUDIO_INDEX[index];
  const audio = await (await getPack(pack)).arrayBuffer();
  const range = request.headers.get('range');
  let start = 0;
  let end = length - 1;
  const headers = { 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes' };
  if (range) {
    const pieces = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (pieces && (pieces[1] || pieces[2])) {
      if (pieces[1]) {
        start = Number(pieces[1]);
        if (pieces[2]) end = Math.min(end, Number(pieces[2]));
      } else {
        start = Math.max(0, length - Number(pieces[2]));
      }
    } else {
      start = length;
    }
    if (start > end || start >= length) {
      return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + length } });
    }
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + length;
  }
  headers['Content-Length'] = String(end - start + 1);
  return new Response(audio.slice(offset + start, offset + end + 1), { status: range ? 206 : 200, headers });
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname) || event.request.method !== 'GET') return;
  const path = url.pathname.slice(scope.pathname.length - 1);
  const wave = /^\/D\/audio\/(\d+)\.wav$/.exec(path);
  if (wave && AUDIO_INDEX[Number(wave[1])]) {
    event.respondWith(audioResponse(event.request, Number(wave[1])).catch(() => new Response(null, { status: 503 })));
    return;
  }
  if (CORE.includes(path)) {
    event.respondWith(caches.open(CORE_CACHE).then(async cache => await cache.match(scoped(path)) || fetch(event.request)));
  }
});

self.addEventListener('message', event => {
  const port = event.ports[0];
  if (!port || !['status', 'download-audio'].includes(event.data)) return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(AUDIO_CACHE);
      const keys = await cache.keys();
      port.postMessage({ count: keys.length, total: PACK_COUNT });
      if (event.data === 'download-audio') {
        for (let i = 0; i < PACK_COUNT; i++) {
          if (!await cache.match(scoped(packPath(i)))) await getPack(i);
          port.postMessage({ count: i + 1, total: PACK_COUNT });
        }
      }
    } catch {
      port.postMessage({ error: true });
    }
  })());
});

import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const dir = new URL('../dist/', import.meta.url);
const assets = (await readdir(new URL('assets/', dir))).sort().map(name => './assets/' + name);
const manifest = ['./index.html', ...assets];
const version = createHash('sha256').update(await readFile(new URL('index.html', dir))).update(assets.join('|')).digest('hex').slice(0, 16);
const worker = `
const prefix = 'blockgrid-shell:' + self.registration.scope + ':';
const cacheName = prefix + '${version}';
const files = ${JSON.stringify(manifest)}.map(path => new URL(path, self.registration.scope).href);
self.addEventListener('install', e => e.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files))));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  const root = new URL(self.registration.scope);
  const shell = e.request.mode === 'navigate' && [root.pathname, root.pathname + 'index.html'].includes(url.pathname);
  if (!shell && !files.includes(url.href)) return;
  e.respondWith(caches.open(cacheName).then(async cache => (await cache.match(shell ? files[0] : url.href)) || fetch(e.request)));
});
`;
await writeFile(new URL('offline.js', dir), worker);

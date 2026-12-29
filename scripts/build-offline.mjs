import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const dir = new URL('../dist/', import.meta.url);
const assets = (await readdir(new URL('assets/', dir))).sort().map(name => './assets/' + name);
const manifest = ['./index.html', ...assets];
const version = createHash('sha256').update(await readFile(new URL('index.html', dir))).update(assets.join('|')).digest('hex').slice(0, 16);
const worker = `
const scope = self.registration.scope;
const prefix = 'blockgrid-shell:' + scope + ':';
const cacheName = prefix + '${version}';
const root = new URL(scope);
const assetsPath = new URL('assets/', scope).pathname;
const files = ${JSON.stringify(manifest)}.map(path => new URL(path, scope).href);
const shellHref = files[0];
const NAV_TIMEOUT = 2500;

// Precache the fresh shell + hashed assets (cache:'reload' bypasses the HTTP cache),
// and only take over once the fill succeeds so a half-written version never activates.
self.addEventListener('install', e => e.waitUntil((async () => {
  const existed = await caches.has(cacheName);
  const cache = await caches.open(cacheName);
  try {
    await cache.addAll(files.map(href => new Request(href, { cache: 'reload' })));
  } catch (error) {
    // A failed first fill must not become the next release's predecessor.
    if (!existed) await caches.delete(cacheName);
    throw error;
  }
  await self.skipWaiting();
})()));

// Keep the current and immediately previous scoped caches (insertion order — never
// sorted by the opaque hash) so a still-open old tab can still lazy-load its assets.
// Claim controlled tabs but never force-reload the app.
self.addEventListener('activate', e => e.waitUntil((async () => {
  const scoped = (await caches.keys()).filter(key => key.startsWith(prefix));
  const prior = scoped.slice(0, Math.max(0, scoped.indexOf(cacheName)));
  let retainedPredecessor = false;
  for (const key of prior.reverse()) {
    // Earlier workers might have left an empty cache after a failed install.
    if (!retainedPredecessor && await caches.match(shellHref, { cacheName: key })) {
      retainedPredecessor = true;
    } else {
      await caches.delete(key);
    }
  }
  await self.clients.claim();
})()));

// Look only inside this scope's caches: current first, then its single predecessor.
async function matchScoped(href) {
  const current = await caches.match(href, { cacheName });
  if (current) return current;
  const scoped = (await caches.keys()).filter(key => key.startsWith(prefix));
  const predecessor = scoped[scoped.indexOf(cacheName) - 1];
  if (predecessor) return caches.match(href, { cacheName: predecessor });
}

// Navigations: network-first (no-cache + short timeout), version-cache fallback.
async function freshShell(request) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), NAV_TIMEOUT);
  let response, error;
  try { response = await fetch(request.url, { cache: 'no-cache', signal: abort.signal }); }
  catch (e) { error = e; }
  finally { clearTimeout(timer); }
  if (response && response.ok) return response;
  const cached = await matchScoped(shellHref);
  if (cached) return cached;      // offline/failure → version-cached shell
  if (response) return response;  // real HTTP failure, nothing cached to mask it
  throw error;                    // genuine network error with no cached shell
}

self.addEventListener('fetch', e => {
  const request = e.request;
  const url = new URL(request.url);
  // Leave POSTs, cross-origin and out-of-scope requests untouched.
  if (request.method !== 'GET' || !url.href.startsWith(scope)) return;
  const isShell = request.mode === 'navigate'
    && [root.pathname, root.pathname + 'index.html'].includes(url.pathname);
  const isAsset = url.pathname.startsWith(assetsPath);
  if (!isShell && !isAsset) return;
  // Shell → network-first (keeps ?preview=… client-side); hashed assets → cache-first.
  e.respondWith(isShell ? freshShell(request) : matchScoped(url.href).then(hit => hit || fetch(request)));
});
`;
await writeFile(new URL('offline.js', dir), worker);

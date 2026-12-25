// The app that was at this address works offline: its worker would go on showing it from its own store. This one
// comes in its place, clears that store and goes, and the windows that are open load the page that is here now.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(leave()));

async function leave() {
  // other pages of the same origin keep theirs
  const own = (await caches.keys()).filter((name) => name.endsWith(self.registration.scope));
  await Promise.all(own.map((name) => caches.delete(name)));
  await self.registration.unregister();
  for (const window of await self.clients.matchAll({ type: 'window' })) await window.navigate(window.url).catch(() => undefined);
}

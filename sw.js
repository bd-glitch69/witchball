// Witchball offline: this build's files, kept on the device (tools/phone_build.ts)
const CACHE = "witchball-c2abb2d85f25";
const FILES = ["./","./assets/CanvasPool-C8TL04p2.js","./assets/RenderTargetSystem-Dvyqi79B.js","./assets/browserAll-BsJIPXh4.js","./assets/canvasUtils-30AujGy8.js","./assets/gate.worker-DH62cgOJ.js","./assets/getTexelRangeRects-j-NjzLRM.js","./assets/getTextureBatchBindGroup-DAd8pHX4.js","./assets/hub-Be1NQcYB.css","./assets/hub-C0UbhlKk.js","./assets/init-YdmFdr6D.js","./assets/main-CHAFZ81z.js","./assets/main-vCbDsRYU.css","./assets/rolldown-runtime-XKyaHtl9.js","./assets/season.worker-CK00MbiZ.js","./assets/splash-CZvwqYZg.css","./assets/splash-D_QP3JJm.js","./assets/swm-sim-1.4.0-COSIaGZH.js","./assets/swm-sim-1.5.0-yVJTRcYn.js","./assets/swm-sim-1.6.0-DbaL9Ss7.js","./assets/swm-sim-1.7.0-pKpBBOFG.js","./assets/swm-sim-1.8.0-kvbU6N2g.js","./assets/swm-sim-1.8.1-BSWytDHG.js","./assets/webworkerAll-DRS7virA.js","./french_terry/French-Terry-complete.png","./french_terry/French-Terry-frame-map.json","./french_terry/emotes.json","./french_terry/emotes.png","./ghost/ghost-frame-map.json","./ghost/ghost.png","./hub.html","./icon-180.png","./icon-192.png","./icon-512.png","./index.html","./manifest.webmanifest","./review.html","./splash/witchball.webp","./witch/witch-frame-map.json","./witch/witch.png"];
// every file is asked of the server afresh ("reload" goes past the browser's own cache: Pages lets a page be reused for
// ten minutes, and a page of the build before, kept here, would ask for scripts this build no longer has). All or
// nothing: one file that fails fails the install, and the build before stays in charge with its own files
// a new build takes over as soon as it is downloaded, when one page at most is open (2 December 2026: waiting for the old
// pages to close left a phone on the old build). The page that is open goes on with its own build's files, kept for it;
// the next page it opens is the new build's. With more pages open it waits until they close, or Update is pressed
const windows = async () => (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).filter((c) => c.url.startsWith(self.registration.scope));
self.addEventListener("install", (e) => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })));
  if ((await windows()).length <= 1) await self.skipWaiting();
})()));
// the build before keeps its files, for the page still open on it; those before that go (a download that failed leaves an empty one)
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  const old = (await caches.keys()).filter((k) => k.startsWith("witchball-") && k !== CACHE);
  let keep = null;
  for (const k of old.slice().reverse()) if (!keep && (await (await caches.open(k)).keys()).length) keep = k;
  await Promise.all(old.filter((k) => k !== keep).map((k) => caches.delete(k)));
})()));
// the hub's Update (apps/viewer/src/update.ts): which build this is, and a waiting build told to take over now. It refuses
// while another page of the game is open, whose own build's files would go from under it
self.addEventListener("message", (e) => {
  const port = e.ports[0];
  if (!port) return;
  if (e.data === "version") port.postMessage({ version: "c2abb2d85f25" });
  if (e.data === "take over") e.waitUntil((async () => {
    if ((await windows()).length > 1) return port.postMessage({ ok: false });
    port.postMessage({ ok: true });
    await self.skipWaiting();
  })());
});
// cache first (a watched game's address carries its game in the query: the page is the same file; the scripts are
// asked for with an Origin header the cached requests lacked, so a server's Vary must not split them)
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  const how = { ignoreSearch: true, ignoreVary: true };
  // this build's own first; then the one before (its page still open)
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, how)).then((hit) => hit || caches.match(e.request, how)).then((hit) => hit || fetch(e.request)));
});

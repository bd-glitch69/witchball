// Witchball offline: this build's files, kept on the device (tools/phone_build.ts)
const CACHE = "witchball-4c394c92bd4f";
const FILES = ["./","./assets/CanvasPool-C8TL04p2.js","./assets/RenderTargetSystem-Dvyqi79B.js","./assets/boxbat-BKZLbRuH.js","./assets/browserAll-D7pxx7NJ.js","./assets/canvasUtils-30AujGy8.js","./assets/gate.worker-DH62cgOJ.js","./assets/getTexelRangeRects-j-NjzLRM.js","./assets/getTextureBatchBindGroup-DAd8pHX4.js","./assets/hub-Be1NQcYB.css","./assets/hub-UsCmJ0Dx.js","./assets/init-BLWezhCL.js","./assets/main-Bc9uIc0l.css","./assets/main-CYbvH21J.js","./assets/rolldown-runtime-XKyaHtl9.js","./assets/season.worker-CK00MbiZ.js","./assets/swm-sim-1.4.0-COSIaGZH.js","./assets/swm-sim-1.5.0-yVJTRcYn.js","./assets/swm-sim-1.6.0-DbaL9Ss7.js","./assets/swm-sim-1.7.0-pKpBBOFG.js","./assets/swm-sim-1.8.0-kvbU6N2g.js","./assets/swm-sim-1.8.1-BSWytDHG.js","./assets/webworkerAll-Cqcxechz.js","./french_terry/French-Terry-complete.png","./french_terry/French-Terry-frame-map.json","./french_terry/emotes.json","./french_terry/emotes.png","./ghost/ghost-frame-map.json","./ghost/ghost.png","./hub.html","./icon-180.png","./icon-192.png","./icon-512.png","./index.html","./manifest.webmanifest","./review.html","./witch/witch-frame-map.json","./witch/witch.png"];
// every file is asked of the server afresh ("reload" goes past the browser's own cache: Pages lets a page be reused for
// ten minutes, and a page of the build before, kept here, would ask for scripts this build no longer has). All or
// nothing: one file that fails fails the install, and the build before stays in charge with its own files
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))));
// a new build takes over once every page of the old one is closed; then the old files go
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("witchball-") && k !== CACHE).map((k) => caches.delete(k))))));
// cache first (a watched game's address carries its game in the query: the page is the same file; the scripts are
// asked for with an Origin header the cached requests lacked, so a server's Vary must not split them)
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(e.request)));
});

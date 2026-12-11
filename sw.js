// Witchball offline: this build's files, kept on the device (tools/phone_build.ts)
const CACHE = "witchball-864a78122c9f";
const FILES = ["./","./art-source/README.md","./art-source/reference-three-species.png","./assets/CanvasPool-C8TL04p2.js","./assets/RenderTargetSystem-Dvyqi79B.js","./assets/basin-_fg0hM1C.js","./assets/basin.worker-CcTqTVKW.js","./assets/basin.worker-D6uBvosK.js","./assets/basinui-DS960S8Q.js","./assets/browserAll-Bqf3ceAp.js","./assets/canvasUtils-30AujGy8.js","./assets/employment-Q3_luS6t.js","./assets/evenhub-C4BxlaVc.js","./assets/evenlife-CphO3zRH.js","./assets/gate.worker-DH62cgOJ.js","./assets/getTexelRangeRects-j-NjzLRM.js","./assets/getTextureBatchBindGroup-DAd8pHX4.js","./assets/hub-DIA7VG_s.js","./assets/hub-j9tg4U8Z.css","./assets/init-KAmUjUEo.js","./assets/kinds-BHR5ZcTK.js","./assets/libraryui-CODz5nRA.js","./assets/lifeplaces-dliZ1isS.js","./assets/lifesky-CDH2qUfd.js","./assets/lifeui-CvyOa2lW.js","./assets/main-BdznVtgS.js","./assets/main-CvfUMAif.css","./assets/rolldown-runtime-XKyaHtl9.js","./assets/season.worker-DtvxlVeS.js","./assets/skyband-B95ow_Vt.js","./assets/src-B4Eg2bzc.js","./assets/src-DtyB47gZ.js","./assets/stable-B978L5pi.js","./assets/storm-Bg_xVc6b.css","./assets/storm-CU2Vel4L.js","./assets/swm-sim-1.4.0-COSIaGZH.js","./assets/swm-sim-1.5.0-yVJTRcYn.js","./assets/swm-sim-1.6.0-DbaL9Ss7.js","./assets/swm-sim-1.7.0-pKpBBOFG.js","./assets/swm-sim-1.8.0-kvbU6N2g.js","./assets/swm-sim-1.8.1-BSWytDHG.js","./assets/tankstage-C-mhsAf3.js","./assets/units-BeuB9wvU.js","./assets/view-DEiggFKm.js","./assets/visit-bnxKF1OQ.js","./assets/webworkerAll-DGHTEqjj.js","./french_terry/French-Terry-complete.png","./french_terry/French-Terry-frame-map.json","./french_terry/emotes.json","./french_terry/emotes.png","./ghost/ghost-frame-map.json","./ghost/ghost.png","./hub.html","./icon-180.png","./icon-192.png","./icon-512.png","./index.html","./library/sunday.2e74cd0459.json","./manifest.webmanifest","./review.html","./shrimp/art-source/README.md","./shrimp/art-source/reference-three-species.png","./shrimp/index.html","./shrimp/src/ai.js","./shrimp/src/art/animate.js","./shrimp/src/art/appearance.js","./shrimp/src/art/cutout.js","./shrimp/src/art/define.js","./shrimp/src/art/rig.js","./shrimp/src/art/species.js","./shrimp/src/commentary.js","./shrimp/src/dmath.js","./shrimp/src/fighters.js","./shrimp/src/fnames.js","./shrimp/src/main.js","./shrimp/src/params.js","./shrimp/src/portrait.js","./shrimp/src/render.js","./shrimp/src/rng.js","./shrimp/src/sim.js","./shrimp/src/util.js","./shrimp/src/weekend.js","./shrimp/src/world.js","./shrimp/style.css","./splash/cowboy.webp","./splash/intro.mp3","./splash/witchball.webp","./visit.html","./witch/witch-frame-map.json","./witch/witch.png"];
// the Library's books: kept as they are opened, whichever build opened them (a book's name changes with its text), and a
// build that no longer has one lets it go
const LIBRARY = "library-books";
const BOOKS = ["./library/books/capital-outlay.0a2ccaf072.json","./library/books/forgotten-claw.4c243e16e7.json","./library/books/inevitability.7758d274ea.json","./library/books/not-offered.3a1d97aaaf.json","./library/books/one-buck-velvet.fbade2b684.json","./library/books/plough-and-net.be30b95f68.json"];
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
  const shelf = await caches.open(LIBRARY), mine = new Set(BOOKS.map((f) => new URL(f, self.registration.scope).href));
  await Promise.all((await shelf.keys()).filter((r) => !mine.has(r.url)).map((r) => shelf.delete(r)));
})()));
// the hub's Update (apps/viewer/src/update.ts): which build this is, and a waiting build told to take over now. It refuses
// while another page of the game is open, whose own build's files would go from under it
self.addEventListener("message", (e) => {
  const port = e.ports[0];
  if (!port) return;
  if (e.data === "version") port.postMessage({ version: "864a78122c9f" });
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
  if (e.request.url.includes("/library/books/")) {
    e.respondWith(caches.open(LIBRARY).then(async (c) => {
      const hit = await c.match(e.request, how);
      if (hit) return hit;
      const got = await fetch(e.request);
      if (got.ok) e.waitUntil(c.put(e.request, got.clone()).catch(() => { /* no room: read while online */ }));
      return got;
    }));
    return;
  }
  // this build's own first; then the one before (its page still open)
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, how)).then((hit) => hit || caches.match(e.request, how)).then((hit) => hit || fetch(e.request)));
});

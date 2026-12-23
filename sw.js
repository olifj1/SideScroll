// Keep this name unless every cached file must be thrown away: changing it
// deletes all cached art on players' devices and forces a full re-download.
// Changed art gets a new version in asset-paths.js instead.
const CACHE = "sidescroll-runtime-v138";
const CORE_SHELL = [
  "./",
  "./index.html",
  "./play.html",
  "./walk-lab.html",
  "./asset-lab.html",
  "./light-lab.html",
  "./light-lab.css",
  "./light-lab.js",
  "./lights3d.js",
  "./light-shadow.js",
  "./light-bake.js",
  "./light-lab-bake.js",
  "./light-lab-casters.js",
  "./puzzle-lab.html",
  "./puzzle-lab.css",
  "./puzzle-lab.js",
  "./design-lab.html",
  "./concept-lab.html",
  "./concept-lab-data.json",
  "./world-lab.html",
  "./publish-lab.html",
  "./publish-lab.js",
  "./character-packages.js",
  "./project-snapshot.html",
  "./project-snapshot.js",
  "./project-restore.js",
  "./lab-data.js",
  "./world-lab.css",
  "./world-lab.js",
  "./design-lab.css",
  "./design-lab.js",
  "./design-doc.json",
  "./manifest.json",
  "./asset-paths.js",
  "./projects.js",
  "./wardrobe.js",
  "./dressing-screen.js",
  "./shapes3d.js",
  "./shapes3d-gl.js",
  "./models3d.js",
  "./objects3d.js",
  "./shadow3d.js",
  "./shadow-panel.js",
  "./body3d-game.js",
  "./line-gaps.js",
  "./anim-lab-body3d.js",
  "./anim-lab-wardrobe.js",
  "./project-store.js",
  "./project-picker.js",
  "./start-screen.js",
  "./project-style.js",
  "./projects/published.json",
  "./projects/list.json",
  "./saved-data-migrations.js",
  "./project-defaults.js",
  "./project-defaults-data.js",
  "./site-config.js",
  "./home.js",
  "./core.js",
  "./style.css",
  "./biped-rig.js",
  "./quadruped-baseline.js",
  "./quadruped-rig.js",
  "./sidescroll.js",
  "./near-rows.js",
  "./logic-core.js",
  "./sequence-data.js",
  "./character-props.js",
  "./looks.js",
  "./effects.js",
  "./character-preview.js",
  "./asset-library.js",
  "./builtin-assets.js",
  "./asset-interactions.js",
  "./interact-reach.js",
  "./multi-select.js",
  "./editor-help.js",
  "./logic-editor-kit.js",
  "./story-flow.js",
  "./sequence-editor.js",
  "./puzzle-logic.js",
  "./puzzle-legacy.js",
  "./logic-runtime.js",
  "./logic-areas.js",
  "./mechanism-paths.js",
  "./character-swap.js",
  "./puzzle-logic-editor.js",
  "./editor-layout.js",
  "./colour-picker.js",
  "./character-game-runtime.js",
  "./puzzle-groups.js",
  "./audio.js",
  "./narration.js",
  "./walk-lab.js",
  "./anim-lab-quadruped-starter.js",
  "./character-registry.js",
  "./rig-templates.js",
  "./anim-lab-rig-templates.js",
  "./animation-templates.js",
  "./action-slots.js",
  "./anim-lab-animation-templates.js",
  "./anim-lab-animation-list.js",
  "./anim-lab-animation-manager.js",
  "./character-packages.js",
  "./anim-lab-character-library.js",
  "./anim-lab-stage2.js",
  "./anim-lab-mesh.js",
  "./assets/quadruped-deform-atlas-v2.png?v=1.0.173",
  "./anim-lab-stage3.js",
  "./anim-lab-stage4.js",
  "./anim-lab-reference.js",
  "./anim-lab-rig.js",
  "./anim-lab-art-layout.js",
  "./anim-lab-play.js",
  "./anim-lab-props.js",
  "./anim-lab-scene-objects.js",
  "./anim-lab-ui.js",
  "./anim-lab-atlas.js",
  "./anim-lab-assembly.js",
  "./anim-lab-assembly-skin.js",
  "./anim-reference-packs.json",
  "./asset-lab.js",
  "./asset-lab-objects3d.js",
  "./icon-192.png",
  "./icon-512.png",
  "./assets/splash-screen.png?v=1.0.62"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Keep installation light. Large game art/audio is warmed by the splash
    // loader and cached on demand instead of being re-downloaded for every patch.
    await Promise.all(CORE_SHELL.map(async url => {
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (response && response.ok) await cache.put(url, response.clone());
      } catch (_) {}
    }));
  })());
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith("sidescroll-") && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

const isLiveProjectFile = pathname => /\.(?:html|js|css|json)$/i.test(pathname) || pathname.endsWith('/manifest.json');

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const networkFirst = request.mode === "navigate" || isLiveProjectFile(url.pathname);

    if (networkFirst) {
      try {
        // Code/design data should reflect GitHub immediately after a patch. The
        // old cache-first/ignoreSearch path could mix files from two revisions.
        const response = await fetch(request, { cache: "no-store" });
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch (_) {
        return (await cache.match(request))
          || (await cache.match(request, { ignoreSearch: true }))
          || (request.mode === "navigate" ? await cache.match("./index.html") : null)
          || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
      }
    }

    // Large immutable-ish assets stay cache-first. A changed asset should use a
    // new query/version in its referencing file; exact matching then fetches the
    // replacement once and keeps it for offline use.
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && (response.ok || response.type === "opaque")) await cache.put(request, response.clone());
      return response;
    } catch (_) {
      return (await cache.match(request, { ignoreSearch: true }))
        || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } });
    }
  })());
});

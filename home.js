(() => {
  const VERSION = '1.0.169';
  const assetPath = window.SideScrollAssetPath || (url => url);
  const projectUrl = window.SideScrollProject?.url || (url => url); // projects.js: keeps ?project= on navigation
  const ART_FILE = /\.(?:png|jpe?g|webp|m4a|mp3|wav)$/i;
  const play = document.getElementById('ss-splash-play');
  const bar = document.getElementById('ss-preload-bar');
  const label = document.getElementById('ss-preload-label');
  const percent = document.getElementById('ss-preload-percent');
  const menuButton = document.getElementById('ss-splash-menu-button');
  const menu = document.getElementById('ss-splash-menu');

  const withVersion = (path, version = VERSION) => `${path}${path.includes('?') ? '&' : '?'}v=${version}`;
  // Art/audio URLs come from asset-paths.js so they match exactly what the game
  // requests (the service worker caches by exact URL). Scripts keep VERSION.
  const GAME_PRELOAD = [
    'style.css',
    'site-config.js',
    'core.js',
    'biped-rig.js',
    'quadruped-baseline.js',
    'quadruped-rig.js',
    'puzzle-groups.js',
    'audio.js',
    'sidescroll.js',
    'sidescroll-music.m4a',
    'terrain-dirt.png',
    'sidescroll-tree-01.png',
    'sidescroll-tree-02.png',
    'sidescroll-tree-03.png',
    'sidescroll-tree-04.png',
    'sidescroll-tree-05.png',
    'sidescroll-tree-06.png',
    'sidescroll-tree-07.png',
    'sidescroll-tree-08.png',
    'sidescroll-ground-01.png',
    'sidescroll-ground-02.png',
    'sidescroll-ground-03.png',
    'sidescroll-ground-04.png',
    'sidescroll-ground-05.png',
    'sidescroll-ground-06.png',
    'sidescroll-ground-07.png',
    'sidescroll-ground-08.png',
    'sidescroll-ground-09.png',
    'sidescroll-ground-10.png',
    'sidescroll-ground-11.png',
    'sidescroll-ground-12.png',
    'walklab-rig-v4.png',
    'walklab-rig-v4-alt-b.png',
    'quadruped-parts-atlas-v3.png',
    'quadruped-deform-atlas-v2.png',
    'puzzle-log-a.png',
    'puzzle-log-b.png',
    'puzzle-log-c.png',
    'puzzle-log-d.png',
    'fallen-tree.png',
    'tree-stump.png',
    'broken-branch.png',
    'bridge-left.png',
    'bridge-right.png',
    'handcart-body.png',
    'handcart-wheel.png',
    'axle-pin.png',
    'counterweight-plank.png',
    'stone-wall.png',
    'stone-piece-a.png',
    'stone-piece-b.png',
    'stone-piece-c.png',
    'mountain-cliff-01.png',
    'mountain-cliff-02.png',
    'mountain-cliff-03.png',
    'mountain-cliff-04.png',
    'mountain-climb-rock-01.png',
    'mountain-rock-01.png',
    'mountain-rock-02.png',
    'mountain-rock-03.png',
    'mountain-rock-04.png',
    'mountain-tree-01.png',
    'mountain-tree-02.png',
    'mountain-grass-01.png',
    'mountain-grass-02.png',
    'mountain-grass-03.png',
    'settlement-house-01.png',
    'settlement-house-02.png',
    'settlement-house-03.png',
    'settlement-house-04.png',
    'settlement-house-05.png',
    'settlement-house-06.png',
    'settlement-roof-01.png',
    'settlement-roof-02.png',
    'settlement-roof-03.png',
    'settlement-roof-04.png',
    'settlement-fence-01.png',
    'settlement-fence-02.png',
    'settlement-fence-03.png',
    'settlement-wall-01.png',
    'settlement-wall-02.png',
    'settlement-wall-03.png'
  ].map(path => (ART_FILE.test(path) ? assetPath(path) : withVersion(path)));

  const setProgress = (done, total, failed = 0) => {
    const value = total ? Math.round((done / total) * 100) : 100;
    if (bar) bar.style.width = `${value}%`;
    if (percent) percent.textContent = `${value}%`;
    if (label) label.textContent = value >= 100
      ? (failed ? `Ready · ${failed} item${failed === 1 ? '' : 's'} will load on demand` : 'Ready')
      : 'Preparing world…';
  };

  const enablePlay = () => {
    if (!play) return;
    play.classList.remove('is-loading');
    play.classList.add('is-ready');
    play.setAttribute('aria-disabled', 'false');
  };

  const warmResource = async url => {
    // The service worker stores the response in its own cache on the way through;
    // a second page-side copy is not needed.
    const response = await fetch(url, { cache: 'force-cache', credentials: 'same-origin' });
    if (!response.ok) throw new Error(`${response.status} ${url}`);
    // Consume the body so progress reflects a complete download rather than headers only.
    await response.blob();
  };

  // A project whose style leaves Woodland's art out (project-style.js) preloads the code only.
  const usesWoodlandArt = () => {
    try { return JSON.parse(localStorage.getItem('sidescroll.project-style.v1') || 'null')?.woodlandArt !== false; }
    catch (_) { return true; }
  };

  const preload = async () => {
    if (!play || !bar || !label || !percent) return;
    let done = 0;
    let failed = 0;
    const files = usesWoodlandArt() ? GAME_PRELOAD : GAME_PRELOAD.filter(url => !url.startsWith('assets/'));
    setProgress(0, files.length);

    // A few parallel fetches are substantially quicker on iOS without flooding Safari.
    const queue = files.slice();
    const worker = async () => {
      while (queue.length) {
        const url = queue.shift();
        try { await warmResource(url); }
        catch (error) { failed += 1; console.warn('SideScroll preload skipped:', url, error); }
        done += 1;
        setProgress(done, files.length, failed);
      }
    };
    await Promise.all(Array.from({ length: Math.min(5, files.length) }, worker));
    enablePlay();
    sessionStorage.setItem(`sidescroll-preloaded-${VERSION}`, '1');
  };

  const loadPlayerScript = src => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    // play.html's own ?v= is used as-is so the cached copy is shared.
    script.src = src.includes('?') ? src : withVersion(src);
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.body.appendChild(script);
  });

  const enterPlayerWithoutNavigation = async () => {
    const target = projectUrl('play.html?mode=player');
    const response = await fetch(withVersion('play.html'), { cache: 'force-cache', credentials: 'same-origin' });
    if (!response.ok) throw new Error(`Player page load failed (${response.status})`);

    const markup = await response.text();
    const parsed = new DOMParser().parseFromString(markup, 'text/html');
    // The game's own script list, in play.html order. Scripts this page already
    // runs (shared ones such as core.js and audio.js) are not loaded twice.
    const fileOf = src => String(src || '').split(/[?#]/)[0].split('/').pop();
    const running = new Set([...document.querySelectorAll('script[src]')].map(node => fileOf(node.getAttribute('src'))));
    const gameScripts = [...parsed.querySelectorAll('script[src]')]
      .map(node => node.getAttribute('src'))
      .filter(src => !running.has(fileOf(src)))
      // In a project, its store swaps or skips some (Woodland's built-in content is never loaded).
      .map(src => window.SideScrollProjectStore ? window.SideScrollProjectStore.scriptSrc(src) : src)
      .filter(Boolean);
    parsed.querySelectorAll('script').forEach(node => node.remove());

    // Keep the current Window/AudioContext alive. Only the document contents and
    // page identity change, so the genuine PLAY gesture remains the audio unlock.
    history.pushState({ sidescrollPlayer: true }, '', target);
    document.documentElement.className = 'gh-game-page ss-game-page ss-player-launch';
    document.body.className = parsed.body.className || 'modular-game ss-standalone-game';
    for (const attr of Array.from(document.body.attributes)) {
      if (attr.name !== 'class') document.body.removeAttribute(attr.name);
    }
    for (const attr of Array.from(parsed.body.attributes)) {
      if (attr.name !== 'class') document.body.setAttribute(attr.name, attr.value);
    }
    document.body.innerHTML = parsed.body.innerHTML;

    // core.js stays alive across the seamless launch, but the old body (and the
    // orientation overlay inside it) has just been replaced. Recreate the guard
    // immediately so portrait protection works in the game as well as the splash.
    window.SideScrollOrientationGuard?.ensure?.();
    window.SideScrollOrientationGuard?.update?.();
    window.SideScrollProject?.badge?.(); // the new body has lost a project's badge

    const theme = document.querySelector('meta[name="theme-color"]');
    if (theme) theme.setAttribute('content', '#081015');
    document.title = 'SideScroll';

    for (const src of gameScripts) await loadPlayerScript(src);
  };

  play?.addEventListener('pointerdown', () => {
    if (play.getAttribute('aria-disabled') !== 'true') window.SideScrollAudio?.unlock?.();
  }, { passive: true });

  play?.addEventListener('click', event => {
    if (play.getAttribute('aria-disabled') === 'true') {
      event.preventDefault();
      return;
    }

    event.preventDefault();
    play.setAttribute('aria-disabled', 'true');
    play.classList.add('is-loading');

    // This call happens directly inside the genuine PLAY click. AudioContext
    // resume therefore satisfies iOS/Safari's user-activation requirement.
    window.SideScrollAudio?.unlock?.();

    enterPlayerWithoutNavigation().catch(error => {
      console.warn('SideScroll seamless launch fallback:', error);
      // Keep a conventional navigation as a safety net. Audio may then need the
      // first in-game touch, but the game itself still launches normally.
      location.href = projectUrl('play.html?mode=player');
    });
  });

  window.addEventListener('popstate', () => {
    if (document.documentElement.classList.contains('ss-game-page') && new URLSearchParams(location.search).get('mode') !== 'player') {
      location.reload();
    }
  });

  const closeMenu = () => {
    if (!menu || !menuButton) return;
    menu.hidden = true;
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.classList.remove('active');
  };
  const openMenu = () => {
    if (!menu || !menuButton) return;
    menu.hidden = false;
    menuButton.setAttribute('aria-expanded', 'true');
    menuButton.classList.add('active');
  };
  menuButton?.addEventListener('click', event => {
    event.stopPropagation();
    if (menu?.hidden) openMenu(); else closeMenu();
  });
  menu?.addEventListener('click', event => event.stopPropagation());
  document.addEventListener('pointerdown', event => {
    if (!menu?.hidden && event.target !== menuButton && !menu.contains(event.target)) closeMenu();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); });

  // The project list (start-screen.js) loads nothing of the game until a project is chosen.
  if (!window.SideScrollStartScreen?.choosing) preload();
})();

(() => {
  const installButton = document.getElementById('ss-install');
  const overlay = document.getElementById('gh-install-overlay');
  const closeButton = document.getElementById('gh-install-close');
  const doneButton = document.getElementById('gh-install-done');
  const kicker = document.getElementById('gh-install-kicker');
  const copy = document.getElementById('gh-install-copy-text');
  const steps = document.getElementById('gh-install-steps');
  if (!installButton || !overlay) return;

  let deferredPrompt = null;
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

  const setVisible = visible => { installButton.hidden = !visible; };
  const closeGuide = () => {
    overlay.classList.remove('open');
    setTimeout(() => { overlay.hidden = true; }, 150);
  };
  const openGuide = kind => {
    const ios = kind === 'ios';
    const android = kind === 'android';
    kicker.textContent = ios ? 'IPHONE / IPAD' : android ? 'ANDROID' : 'INSTALL SIDESCROLL';
    copy.textContent = ios
      ? 'Install SideScroll as a web app to remove Safari’s address and tab bars.'
      : 'Add SideScroll to your Home screen so it opens like a standalone landscape app.';
    const labels = ios
      ? ['Tap the Share button in Safari.', 'Choose Add to Home Screen.', 'Make sure Open as Web App is turned on, then tap Add.']
      : android
        ? ['Open the browser menu (⋮).', 'Choose Install app or Add to Home screen.', 'Confirm the install.']
        : ['Open your browser menu.', 'Choose Install app or Add to Home screen.', 'Confirm the install.'];
    steps.innerHTML = labels.map((item, i) => `<div class="gh-install-step"><span>${i + 1}</span><strong>${item}</strong></div>`).join('');
    overlay.hidden = false;
    requestAnimationFrame(() => overlay.classList.add('open'));
  };

  if (isStandalone()) return;
  setVisible(isIOS || isAndroid);
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    setVisible(true);
  });
  window.addEventListener('appinstalled', () => setVisible(false));
  installButton.addEventListener('click', async () => {
    if (deferredPrompt) {
      const prompt = deferredPrompt;
      deferredPrompt = null;
      try {
        await prompt.prompt();
        const choice = await prompt.userChoice;
        setVisible(choice?.outcome !== 'accepted');
      } catch (_) {
        openGuide(isAndroid ? 'android' : 'generic');
      }
      return;
    }
    openGuide(isIOS ? 'ios' : isAndroid ? 'android' : 'generic');
  });
  closeButton?.addEventListener('click', closeGuide);
  doneButton?.addEventListener('click', closeGuide);
  overlay.addEventListener('click', event => { if (event.target === overlay) closeGuide(); });
})();

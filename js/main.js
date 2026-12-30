/**
 * Main Bootstrap, Input Handling (Tap / Pan / Pinch-Zoom / Wheel), HUD & PWA Integration
 */
(function (global) {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const dugCountEl = document.getElementById('hud-dug-count');
  const totalCountEl = document.getElementById('hud-total-count');
  const queueCountEl = document.getElementById('hud-queue-count');
  const meatCountEl = document.getElementById('hud-meat-count');
  const meatMaxEl = document.getElementById('hud-meat-max');
  const modeToggleBtn = document.getElementById('btn-mode-toggle');
  const raidBanner = document.getElementById('raid-banner');
  const raidBannerText = document.getElementById('raid-banner-text');
  const soundBtn = document.getElementById('btn-sound');
  const zoomInBtn = document.getElementById('btn-zoom-in');
  const zoomOutBtn = document.getElementById('btn-zoom-out');
  const recenterBtn = document.getElementById('btn-recenter');
  const resetBtn = document.getElementById('btn-reset');
  const installBtn = document.getElementById('btn-install');
  const evoToggleBtn = document.getElementById('btn-evo-toggle');
  const evoBody = document.getElementById('evo-body');
  const sacrificePointsEl = document.getElementById('hud-sacrifice-points');
  const evolveKaiBtn = document.getElementById('btn-evolve-kai');
  const evoKaiBadge = document.getElementById('evo-kai-badge');
  const evolvePinscherBtn = document.getElementById('btn-evolve-pinscher');
  const evoPinscherBadge = document.getElementById('evo-pinscher-badge');
  const addShibaBtn = document.getElementById('btn-add-shiba');
  const addShibaLabel = document.getElementById('add-shiba-label');
  const shibaCountEl = document.getElementById('hud-shiba-count');
  const mameCountEl = document.getElementById('hud-mame-count');
  const addKaiBtn = document.getElementById('btn-add-kai');
  const addKaiLabel = document.getElementById('add-kai-label');
  const kaiCountEl = document.getElementById('hud-kai-count');
  const addPinscherBtn = document.getElementById('btn-add-pinscher');
  const addPinscherLabel = document.getElementById('add-pinscher-label');
  const pinscherCountEl = document.getElementById('hud-pinscher-count');
  const addStorageBtn = document.getElementById('btn-add-storage');
  const addStorageLabel = document.getElementById('add-storage-label');
  const storageCountEl = document.getElementById('hud-storage-count');
  const addToiletBtn = document.getElementById('btn-add-toilet');
  const addToiletLabel = document.getElementById('add-toilet-label');
  const toiletCountEl = document.getElementById('hud-toilet-count');
  const hintPill = document.getElementById('hint-pill');
  const completeBanner = document.getElementById('complete-banner');

  const sound = new SoundEngine();
  const game = new ShibaGame.Game(sound);
  const renderer = new ShibaRenderer(canvas, game);

  // Expose lightly for debugging / testing
  global.__SHIBA_GAME__ = { game, renderer, sound };

  // --- HUD updates ---
  function updateHud() {
    dugCountEl.textContent = String(game.dugCount);
    totalCountEl.textContent = `/ ${game.totalTiles}`;
    queueCountEl.textContent = String(game.digQueue.length);

    if (meatCountEl) meatCountEl.textContent = String(game.meat);
    if (meatMaxEl) meatMaxEl.textContent = `/ ${game.getMaxMeat()}`;

    if (shibaCountEl) {
      shibaCountEl.textContent = String(game.countDogsByType('shiba'));
    }

    if (mameCountEl) {
      mameCountEl.textContent = String(game.mameshibas.length);
    }

    if (kaiCountEl) {
      kaiCountEl.textContent = String(game.countDogsByType('kai'));
    }

    if (pinscherCountEl) {
      pinscherCountEl.textContent = String(game.countDogsByType('pinscher'));
    }

    if (storageCountEl) {
      storageCountEl.textContent = String(game.storageCount);
    }

    if (toiletCountEl) {
      toiletCountEl.textContent = String(game.toiletCount);
    }

    // Evolution Path corner UI
    if (sacrificePointsEl) {
      sacrificePointsEl.textContent = String(game.sacrificePoints);
    }
    if (evolveKaiBtn && evoKaiBadge) {
      const ready = !game.unlockedKai && game.sacrificePoints >= ShibaGame.EVOLUTION_SACRIFICE_COST;
      evolveKaiBtn.classList.toggle('is-unlocked', game.unlockedKai);
      evolveKaiBtn.classList.toggle('is-ready', ready);
      evolveKaiBtn.disabled = game.unlockedKai;
      evoKaiBadge.textContent = game.unlockedKai ? '解放済 ✓' : `${ShibaGame.EVOLUTION_SACRIFICE_COST} P`;
    }
    if (evolvePinscherBtn && evoPinscherBadge) {
      const ready = !game.unlockedPinscher && game.sacrificePoints >= ShibaGame.EVOLUTION_SACRIFICE_COST;
      evolvePinscherBtn.classList.toggle('is-unlocked', game.unlockedPinscher);
      evolvePinscherBtn.classList.toggle('is-ready', ready);
      evolvePinscherBtn.disabled = game.unlockedPinscher;
      evoPinscherBadge.textContent = game.unlockedPinscher ? '解放済 ✓' : `${ShibaGame.EVOLUTION_SACRIFICE_COST} P`;
    }

    const isBedMode = game.buildMode === 'bed';
    const isKaiMode = game.buildMode === 'kai';
    const isPinscherMode = game.buildMode === 'pinscher';
    const isStorageMode = game.buildMode === 'storage';
    const isToiletMode = game.buildMode === 'toilet';

    if (addShibaBtn) {
      addShibaBtn.classList.toggle('is-active', isBedMode);
      addShibaBtn.classList.toggle('is-unaffordable', game.meat < ShibaGame.SHIBA_BED_COST);
      addShibaBtn.setAttribute('aria-pressed', isBedMode ? 'true' : 'false');
    }
    if (addShibaLabel) {
      addShibaLabel.textContent = isBedMode ? '配置中（終了）' : '柴犬を増やす';
    }

    if (addKaiBtn) {
      addKaiBtn.hidden = !game.unlockedKai;
      addKaiBtn.classList.toggle('is-active', isKaiMode);
      addKaiBtn.classList.toggle('is-unaffordable', game.meat < ShibaGame.KAI_BED_COST);
      addKaiBtn.setAttribute('aria-pressed', isKaiMode ? 'true' : 'false');
    }
    if (addKaiLabel) {
      addKaiLabel.textContent = isKaiMode ? '配置中（終了）' : '甲斐犬を増やす';
    }

    if (addPinscherBtn) {
      addPinscherBtn.hidden = !game.unlockedPinscher;
      addPinscherBtn.classList.toggle('is-active', isPinscherMode);
      addPinscherBtn.classList.toggle('is-unaffordable', game.meat < ShibaGame.PINSCHER_BED_COST);
      addPinscherBtn.setAttribute('aria-pressed', isPinscherMode ? 'true' : 'false');
    }
    if (addPinscherLabel) {
      addPinscherLabel.textContent = isPinscherMode ? '配置中（終了）' : 'ピンシャーを増やす';
    }

    if (addStorageBtn) {
      addStorageBtn.classList.toggle('is-active', isStorageMode);
      addStorageBtn.classList.toggle('is-unaffordable', game.meat < ShibaGame.MEAT_STORAGE_COST);
      addStorageBtn.setAttribute('aria-pressed', isStorageMode ? 'true' : 'false');
    }
    if (addStorageLabel) {
      addStorageLabel.textContent = isStorageMode ? '配置中（終了）' : '肉貯蔵を作る';
    }

    if (addToiletBtn) {
      addToiletBtn.classList.toggle('is-active', isToiletMode);
      addToiletBtn.classList.toggle('is-unaffordable', game.meat < ShibaGame.TOILET_COST);
      addToiletBtn.setAttribute('aria-pressed', isToiletMode ? 'true' : 'false');
    }
    if (addToiletLabel) {
      addToiletLabel.textContent = isToiletMode ? '配置中（終了）' : 'トイレを作る';
    }

    // Challenge Mode ("アカヤマの襲来") toggle & countdown / 1-min warning banner
    const isChallenge = game.gameMode === 'akayama';
    if (modeToggleBtn) {
      modeToggleBtn.classList.toggle('is-challenge', isChallenge);
      modeToggleBtn.textContent = isChallenge ? '🐜 襲来中 (通常へ)' : '🐜 アカヤマの襲来';
    }
    if (raidBanner && raidBannerText) {
      raidBanner.hidden = !isChallenge;
      if (isChallenge) {
        const activeAnts = game.boars.filter((b) => b.kind === 'akayama').length;
        const sec = Math.max(0, Math.ceil(game.raidTimer));
        const mm = String(Math.floor(sec / 60)).padStart(2, '0');
        const ss = String(sec % 60).padStart(2, '0');
        const nextCount = game.raidWave * ShibaGame.AKAYAMA_WAVE_STEP;

        if (activeAnts > 0) {
          raidBanner.classList.add('is-warning');
          raidBannerText.textContent = `🚨 アカヤマアリ襲撃中！残り ${activeAnts}匹 — 倒せば仲間と肉を取り返せる！（次波 ${mm}:${ss}）`;
        } else if (sec <= ShibaGame.AKAYAMA_WARNING_LEAD) {
          raidBanner.classList.add('is-warning');
          raidBannerText.textContent = `⚠️ 襲撃予告！あと ${sec}秒 でアカヤマアリ ${nextCount}匹 が東の穴から襲来します！`;
        } else {
          raidBanner.classList.remove('is-warning');
          raidBannerText.textContent = `🐜 アカヤマの襲来 | 第${game.raidWave}波（${nextCount}匹）まで ${mm}:${ss}`;
        }
      }
    }

    if (hintPill) {
      hintPill.classList.toggle('is-build-mode', game.buildMode !== 'none');
      if (isBedMode) {
        if (game.meat < ShibaGame.SHIBA_BED_COST) {
          hintPill.textContent = `肉が足りません（${ShibaGame.SHIBA_BED_COST}肉 必要です）`;
        } else {
          hintPill.textContent = '空きマスで柴犬（50肉）、既存の柴犬の寝床を触るとマメシバ（50肉）が生まれます！';
        }
      } else if (isKaiMode) {
        const available = game.countAvailableBuildTiles();
        if (game.meat < ShibaGame.KAI_BED_COST) {
          hintPill.textContent = `肉が足りません（甲斐犬には ${ShibaGame.KAI_BED_COST}肉 必要です）`;
        } else {
          hintPill.textContent = available > 0
            ? '赤枠の掘ったマスをタップして赤黒トラ毛の甲斐犬を配置（100肉・HP150・攻20・復活15肉）'
            : 'まずは土を掘って空きマスを作ってね！（左下のボタンで戻る）';
        }
      } else if (isPinscherMode) {
        const available = game.countAvailableBuildTiles();
        if (game.meat < ShibaGame.PINSCHER_BED_COST) {
          hintPill.textContent = `肉が足りません（ピンシャーには ${ShibaGame.PINSCHER_BED_COST}肉 必要です）`;
        } else {
          hintPill.textContent = available > 0
            ? '緑枠の掘ったマスをタップしてピンシャーを配置（100肉・1寝床3匹・復活4肉）'
            : 'まずは土を掘って空きマスを作ってね！（左下のボタンで戻る）';
        }
      } else if (isStorageMode) {
        const available = game.countAvailableBuildTiles();
        if (game.meat < ShibaGame.MEAT_STORAGE_COST) {
          hintPill.textContent = `肉が足りません（肉貯蔵タイルには ${ShibaGame.MEAT_STORAGE_COST}肉 必要です）`;
        } else {
          hintPill.textContent = available > 0
            ? '枠内の掘ったマスをタップして肉貯蔵を設置（10肉 / +50容量 / 生贄P+10）'
            : 'まずは土を掘って空きマスを作ってね！（左下のボタンで戻る）';
        }
      } else if (isToiletMode) {
        const available = game.countAvailableBuildTiles();
        if (game.meat < ShibaGame.TOILET_COST) {
          hintPill.textContent = `肉が足りません（トイレタイルには ${ShibaGame.TOILET_COST}肉 必要です）`;
        } else {
          hintPill.textContent = available > 0
            ? '水色枠の掘ったマスをタップしてトイレを設置（10肉・5秒で1うんこ浄化）'
            : 'まずは土を掘って空きマスを作ってね！（左下のボタンで戻る）';
        }
      } else if (game.boars.length > 0) {
        const hasAnt = game.boars.some((b) => b.kind === 'akayama');
        const hasBear = game.boars.some((b) => b.kind === 'bear');
        if (hasAnt) {
          hintPill.textContent = '🐜 アカヤマアリ襲来中！連れ去られる前に倒せば仲間も肉も取り返せます！';
        } else if (hasBear) {
          hintPill.textContent = game.puppies.length > 0
            ? '🐻 強敵・熊出現!!（HP2000・倒すと2000肉 / 薙ぎ払いは甲斐犬ならダウンしない！）'
            : '🐻 熊が徘徊中！肉があれば寝床から自動復活します';
        } else {
          hintPill.textContent = game.puppies.length > 0
            ? '🐗 イノシシ出現！犬たちが応戦中！（倒すと400肉・復活するたび寝床に💩が1つたまります）'
            : '🐗 イノシシが徘徊中！肉があれば寝床から自動復活します';
        }
      } else {
        hintPill.textContent = '土をタップで掘削予約／ドラッグ・矢印キーでスクロール／ホイールで拡大縮小';
      }
    }

    if (completeBanner) {
      const allDug = game.dugCount >= game.totalTiles;
      completeBanner.hidden = !allDug;
    }
  }

  game.onChange(updateHud);
  updateHud();

  // --- Pointer / Touch Interaction (tap to reserve, drag to pan, pinch/wheel to zoom) ---
  const activePointers = new Map();
  let pointerDownPos = null;
  let pointerMoved = false;
  let lastPanPos = null;
  let pinchStartDist = 0;
  let pinchStartZoom = 1;

  function getCanvasPos(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  function clampCamera() {
    const maxPanX = (ShibaGame.MAP_RADIUS + 1.5) * Hex.SQRT3 * ShibaGame.HEX_SIZE;
    const maxPanY = (ShibaGame.MAP_RADIUS + 1.5) * 1.5 * ShibaGame.HEX_SIZE;
    renderer.camX = Math.max(-maxPanX, Math.min(maxPanX, renderer.camX));
    renderer.camY = Math.max(-maxPanY, Math.min(maxPanY, renderer.camY));
  }

  function zoomAroundScreenPoint(factor, sx, sy) {
    const before = renderer.screenToWorld(sx, sy);
    const nextZoom = Math.max(
      renderer.minZoom,
      Math.min(renderer.maxZoom, renderer.zoom * factor)
    );
    renderer.zoom = nextZoom;
    const after = renderer.screenToWorld(sx, sy);
    renderer.camX += before.x - after.x;
    renderer.camY += before.y - after.y;
    clampCamera();
  }

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const pos = getCanvasPos(e.clientX, e.clientY);
    activePointers.set(e.pointerId, pos);

    if (activePointers.size === 1) {
      pointerDownPos = pos;
      lastPanPos = pos;
      pointerMoved = false;
    } else if (activePointers.size === 2) {
      pointerMoved = true; // pinch cancels tap
      const pts = Array.from(activePointers.values());
      pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      pinchStartZoom = renderer.zoom;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const pos = getCanvasPos(e.clientX, e.clientY);

    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, pos);

      if (activePointers.size === 1 && lastPanPos) {
        const dxTotal = pos.x - pointerDownPos.x;
        const dyTotal = pos.y - pointerDownPos.y;
        if (Math.hypot(dxTotal, dyTotal) > 9) {
          pointerMoved = true;
        }
        if (pointerMoved) {
          const scale = renderer.getEffectiveScale();
          renderer.camX -= (pos.x - lastPanPos.x) / scale;
          renderer.camY -= (pos.y - lastPanPos.y) / scale;
          clampCamera();
        }
        lastPanPos = pos;
      } else if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        const ratio = dist / pinchStartDist;
        renderer.zoom = Math.max(
          renderer.minZoom,
          Math.min(renderer.maxZoom, pinchStartZoom * ratio)
        );
      }
    } else if (e.pointerType === 'mouse') {
      // Desktop hover highlight
      const world = renderer.screenToWorld(pos.x, pos.y);
      const axial = Hex.pixelToAxial(world.x, world.y, ShibaGame.HEX_SIZE);
      const k = Hex.key(axial.q, axial.r);
      const tile = game.tiles.get(k);
      if (game.buildMode !== 'none') {
        const canPlace = game.canPlaceStructureOnTile(tile);
        const isShibaMame = game.buildMode === 'bed' && tile && tile.hasBed && tile.bedDogType === 'shiba';
        game.hoverKey = (canPlace || isShibaMame) ? k : null;
        canvas.style.cursor = (canPlace || isShibaMame || (tile && tile.isRoyal)) ? 'pointer' : 'default';
      } else {
        game.hoverKey = tile && !tile.dug ? k : null;
        canvas.style.cursor = tile && (!tile.dug || tile.isRoyal) ? 'pointer' : 'default';
      }
    }
  });

  function finishPointer(e, allowTap) {
    const pos = getCanvasPos(e.clientX, e.clientY);
    if (allowTap && activePointers.size === 1 && !pointerMoved && pointerDownPos) {
      const world = renderer.screenToWorld(pos.x, pos.y);
      const axial = Hex.pixelToAxial(world.x, world.y, ShibaGame.HEX_SIZE);
      game.handleHexTap(axial.q, axial.r);
    }

    activePointers.delete(e.pointerId);
    if (activePointers.size === 0) {
      pointerDownPos = null;
      lastPanPos = null;
      pointerMoved = false;
    } else if (activePointers.size === 1) {
      lastPanPos = Array.from(activePointers.values())[0];
    }
  }

  canvas.addEventListener('pointerup', (e) => finishPointer(e, true));
  canvas.addEventListener('pointercancel', (e) => finishPointer(e, false));
  canvas.addEventListener('pointerleave', () => {
    game.hoverKey = null;
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const pos = getCanvasPos(e.clientX, e.clientY);
      const factor = e.deltaY < 0 ? 1.14 : 0.88;
      zoomAroundScreenPoint(factor, pos.x, pos.y);
    },
    { passive: false }
  );

  // Smooth keyboard scrolling (WASD / Arrow keys)
  const keysHeld = new Set();
  global.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && game.buildMode !== 'none') {
      game.setBuildMode('none');
      game.hoverKey = null;
      return;
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) {
      keysHeld.add(e.key.toLowerCase());
    }
  });
  global.addEventListener('keyup', (e) => {
    keysHeld.delete(e.key.toLowerCase());
  });
  global.addEventListener('blur', () => keysHeld.clear());

  // --- Controls ---
  let isMuted = false;
  try {
    isMuted = global.localStorage.getItem('shiba_muted') === '1';
  } catch (e) {}
  sound.setMuted(isMuted);

  function renderSoundButton() {
    soundBtn.textContent = isMuted ? '🔇' : '🔊';
    soundBtn.setAttribute('aria-label', isMuted ? '音声オン' : 'ミュート');
    soundBtn.title = isMuted ? '音声をオンにする' : '音声をオフにする';
  }
  renderSoundButton();

  soundBtn.addEventListener('click', () => {
    isMuted = !isMuted;
    sound.setMuted(isMuted);
    try {
      global.localStorage.setItem('shiba_muted', isMuted ? '1' : '0');
    } catch (e) {}
    renderSoundButton();
    if (!isMuted) sound.playReserve(true);
  });

  if (modeToggleBtn) {
    modeToggleBtn.addEventListener('click', () => {
      const next = game.gameMode === 'akayama' ? 'normal' : 'akayama';
      game.setGameMode(next);
      renderer.resetCamera();
    });
  }

  if (zoomInBtn) {
    zoomInBtn.addEventListener('click', () => {
      zoomAroundScreenPoint(1.25, renderer.width * 0.5, renderer.height * 0.52);
    });
  }

  if (zoomOutBtn) {
    zoomOutBtn.addEventListener('click', () => {
      zoomAroundScreenPoint(0.8, renderer.width * 0.5, renderer.height * 0.52);
    });
  }

  recenterBtn.addEventListener('click', () => {
    renderer.resetCamera();
  });

  if (evoToggleBtn && evoBody) {
    evoToggleBtn.addEventListener('click', () => {
      const collapsed = !evoBody.hidden;
      evoBody.hidden = collapsed;
      evoToggleBtn.textContent = collapsed ? '▸' : '▾';
      evoToggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    });
  }

  if (evolveKaiBtn) {
    evolveKaiBtn.addEventListener('click', () => {
      game.unlockEvolution('kai');
    });
  }

  if (evolvePinscherBtn) {
    evolvePinscherBtn.addEventListener('click', () => {
      game.unlockEvolution('pinscher');
    });
  }

  resetBtn.addEventListener('click', () => {
    const ok = global.confirm('マップを最初の状態（中央7マス）にリセットしますか？');
    if (ok) {
      game.resetGame();
      renderer.resetCamera();
    }
  });

  if (addShibaBtn) {
    addShibaBtn.addEventListener('click', () => {
      const next = game.buildMode === 'bed' ? 'none' : 'bed';
      game.setBuildMode(next);
      game.hoverKey = null;
      if (sound) sound.playReserve(next !== 'none');
    });
  }

  if (addKaiBtn) {
    addKaiBtn.addEventListener('click', () => {
      const next = game.buildMode === 'kai' ? 'none' : 'kai';
      game.setBuildMode(next);
      game.hoverKey = null;
      if (sound) sound.playReserve(next !== 'none');
    });
  }

  if (addPinscherBtn) {
    addPinscherBtn.addEventListener('click', () => {
      const next = game.buildMode === 'pinscher' ? 'none' : 'pinscher';
      game.setBuildMode(next);
      game.hoverKey = null;
      if (sound) sound.playReserve(next !== 'none');
    });
  }

  if (addStorageBtn) {
    addStorageBtn.addEventListener('click', () => {
      const next = game.buildMode === 'storage' ? 'none' : 'storage';
      game.setBuildMode(next);
      game.hoverKey = null;
      if (sound) sound.playReserve(next !== 'none');
    });
  }

  if (addToiletBtn) {
    addToiletBtn.addEventListener('click', () => {
      const next = game.buildMode === 'toilet' ? 'none' : 'toilet';
      game.setBuildMode(next);
      game.hoverKey = null;
      if (sound) sound.playReserve(next !== 'none');
    });
  }

  // --- Resize handling ---
  global.addEventListener('resize', () => renderer.resize());

  // --- Animation Loop ---
  let lastTime = performance.now();
  function tick(now) {
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    // Smooth keyboard scrolling
    if (keysHeld.size > 0) {
      const panSpeed = 520 / renderer.getEffectiveScale();
      let dx = 0;
      let dy = 0;
      if (keysHeld.has('arrowleft') || keysHeld.has('a')) dx -= 1;
      if (keysHeld.has('arrowright') || keysHeld.has('d')) dx += 1;
      if (keysHeld.has('arrowup') || keysHeld.has('w')) dy -= 1;
      if (keysHeld.has('arrowdown') || keysHeld.has('s')) dy += 1;
      if (dx !== 0 || dy !== 0) {
        const len = Math.hypot(dx, dy);
        renderer.camX += (dx / len) * panSpeed * Math.min(dt, 0.05);
        renderer.camY += (dy / len) * panSpeed * Math.min(dt, 0.05);
        clampCamera();
      }
    }

    game.update(dt);
    renderer.render();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // --- PWA Install Prompt & Service Worker ---
  let deferredInstallPrompt = null;

  global.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (installBtn) {
      installBtn.hidden = false;
    }
  });

  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      try {
        await deferredInstallPrompt.userChoice;
      } catch (err) {}
      deferredInstallPrompt = null;
      installBtn.hidden = true;
    });
  }

  global.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (installBtn) installBtn.hidden = true;
  });

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    global.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})(window);

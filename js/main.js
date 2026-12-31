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
  const enemyCountEl = document.getElementById('hud-enemy-count');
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
  const helpBtn = document.getElementById('btn-help');
  const helpNewDot = document.getElementById('help-new-dot');
  const helpPanel = document.getElementById('help-panel');
  const helpCloseBtn = document.getElementById('btn-help-close');
  const helpTabsEl = document.getElementById('help-tabs');
  const helpContentEl = document.getElementById('help-content');
  const confirmModal = document.getElementById('confirm-modal');
  const confirmModalMsg = document.getElementById('confirm-modal-msg');
  const confirmYesBtn = document.getElementById('btn-confirm-yes');
  const confirmNoBtn = document.getElementById('btn-confirm-no');
  const gameoverModal = document.getElementById('gameover-modal');
  const gameoverRetryBtn = document.getElementById('btn-gameover-retry');
  const gameclearModal = document.getElementById('gameclear-modal');
  const gameclearMsg = document.getElementById('gameclear-msg');
  const clearContinueBtn = document.getElementById('btn-clear-continue');
  const clearResetBtn = document.getElementById('btn-clear-reset');
  const hintPill = document.getElementById('hint-pill');
  const completeBanner = document.getElementById('complete-banner');

  const HELP_TOPICS = [
    {
      id: 'tiles',
      label: '🧱 タイルシステム',
      always: true,
      title: 'タイルシステムの基本',
      body: [
        '地下は六角形のタイルでできています。最初は中央の女王と周囲の寝床7マスが掘られています。',
        '掘った空きマスには「犬の寝床」「肉貯蔵」「トイレ」を自由に配置できます。',
        '赤茶色の敵タイルにはイノシシや熊が潜んでおり、タイルの下に書かれた「×1〜×10」の数だけ出現します（外側ほど増えて強敵になります！）。',
      ],
    },
    {
      id: 'meat',
      label: '🍖 肉の使い方・貯蔵',
      always: true,
      title: '肉の集め方・使い方・貯蔵の仕方',
      body: [
        'イノシシを倒すと400肉、熊を倒すと2000肉が手に入ります（左上の「🍖 肉」に表示されます）。',
        '最初は100肉までしか持てないので、左下の「🍖 肉貯蔵を作る」（コスト10肉）を空きマスに置いて上限を+50ずつ増やしましょう。',
        '貯めた肉で犬を増やせます（柴犬50肉・甲斐犬100肉・ピンシャー100肉）。戦闘で犬が倒れても、寝床から自動で肉を消費して復活します（柴犬10肉・甲斐犬15肉・ピンシャー4肉）。',
      ],
    },
    {
      id: 'dig_rally',
      label: '⛏️ 掘り方・呼び方',
      always: true,
      title: 'マスの掘り方と犬の呼び方（集合）',
      body: [
        '【掘り方】明るい茶色のフチがついた土をタップすると黄色い枠で掘削予約され、犬たちが集まって掘ります（人数が多いほど速く掘れます）。連続して予約しておくと通路がつながった順に掘ります。',
        '【呼び方（集合）】通常の掘るモードのまま「すでに掘ってあるマス」をタップすると、緑の集合マーカーが出て犬たちがそこに集まります！強敵を掘る前に全員を集結させると有利です（同じマスを再タップで解除）。',
      ],
    },
    {
      id: 'offer',
      label: '✨ ささげる肉ポイント',
      always: true,
      title: 'ささげる肉ポイントの貯め方と使い方',
      body: [
        '【貯め方】左下の「🍖 肉貯蔵を作る」を押した状態で、中央の「女王の柴犬」をタップ（かぶせるように配置）すると、10肉をささげて「ささげる肉P」が+10貯まります！',
        '【使い方】100P貯まると右上の「✨ 進化の道」から「🐺 甲斐犬」か「🐕‍🦺 ピンシャー」のどちらか片方を解放できます。',
        '解放済みのボタンをもう一度押すと、100Pを戻して選び直すこともできます（その場合、現在配置しているその犬種のタイルと個体はすべて消去されます）。',
      ],
    },
    {
      id: 'poop',
      label: '💩 うんこシステム',
      always: false,
      title: 'うんこシステムとお掃除（マメシバ＆トイレ）',
      body: [
        '犬が寝床から1回復活するたびに、その寝床にうんこ（💩）が1つたまります。',
        '2個たまると「どんよりマーク」が出て攻撃力が0.7倍に低下し、3個たまると寝床から動かなくなります（※ピンシャーだけは満タンでもHP半減で復活＆行動し続けます！）。',
        'お掃除するには、①空きマスに「🚽 トイレを作る」（10肉・1個ずつ5秒で浄化）、②「🐕 柴犬を増やす」で既存の柴犬の寝床をタップして「マメシバ」（50肉）を生み出しましょう。マメシバが自動でうんこをトイレへ運びます！',
      ],
    },
    {
      id: 'hyena',
      label: '🐾 ハイエナの襲来',
      always: false,
      title: 'チャレンジモード「ハイエナの襲来」',
      body: [
        '北側の丸い空洞にある削れない岩3個それぞれの側面に刻まれた「3か所の出入り口」から、5分ごとに3匹ずつ増えるハイエナ（HP300・攻撃30）が襲来します（1分前に上部で予告が出ます）。',
        'ハイエナは仲間を咥えて連れ去ったり、肉を40奪って最寄りの出入り口へ逃げ帰ろうとします。逃げ切られる前に倒せば仲間も肉も取り返せます！',
        '仲間が連れ去られてしまうと、その寝床は3分間復活不能（🔒ロック）になります。また犬がいなくなると女王（HP1000）が攻撃され、女王が倒れるとゲームオーバーです！',
      ],
    },
  ];

  const HELP_READ_KEY = 'shiba_help_read_v1';
  let readHelpIds = new Set();
  try {
    const savedRead = JSON.parse(global.localStorage.getItem(HELP_READ_KEY) || '[]');
    if (Array.isArray(savedRead)) savedRead.forEach((id) => readHelpIds.add(id));
  } catch (e) {}

  function markHelpRead(id) {
    if (!id || readHelpIds.has(id)) return;
    readHelpIds.add(id);
    try {
      global.localStorage.setItem(HELP_READ_KEY, JSON.stringify(Array.from(readHelpIds)));
    } catch (e) {}
  }

  let selectedHelpId = 'tiles';
  let pendingRevokeBreed = null;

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
    if (enemyCountEl) {
      const activeEnemies = game.boars.length;
      const totalLeft = game.remainingEnemyTiles + activeEnemies;
      enemyCountEl.textContent = String(totalLeft);
    }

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
      const blockedByOther = !game.unlockedKai && game.unlockedPinscher;
      const ready = !game.unlockedKai && !blockedByOther && game.sacrificePoints >= ShibaGame.EVOLUTION_SACRIFICE_COST;
      evolveKaiBtn.classList.toggle('is-unlocked', game.unlockedKai);
      evolveKaiBtn.classList.toggle('is-locked-other', blockedByOther);
      evolveKaiBtn.classList.toggle('is-ready', ready);
      evolveKaiBtn.disabled = blockedByOther;
      evoKaiBadge.textContent = game.unlockedKai
        ? '解放済 (再押で取消)'
        : blockedByOther
          ? '排他中'
          : `${ShibaGame.EVOLUTION_SACRIFICE_COST} P`;
    }
    if (evolvePinscherBtn && evoPinscherBadge) {
      const blockedByOther = !game.unlockedPinscher && game.unlockedKai;
      const ready = !game.unlockedPinscher && !blockedByOther && game.sacrificePoints >= ShibaGame.EVOLUTION_SACRIFICE_COST;
      evolvePinscherBtn.classList.toggle('is-unlocked', game.unlockedPinscher);
      evolvePinscherBtn.classList.toggle('is-locked-other', blockedByOther);
      evolvePinscherBtn.classList.toggle('is-ready', ready);
      evolvePinscherBtn.disabled = blockedByOther;
      evoPinscherBadge.textContent = game.unlockedPinscher
        ? '解放済 (再押で取消)'
        : blockedByOther
          ? '排他中'
          : `${ShibaGame.EVOLUTION_SACRIFICE_COST} P`;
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

    // Challenge Mode ("ハイエナの襲来") toggle & countdown / 1-min warning banner
    const isChallenge = game.gameMode === 'akayama';
    if (modeToggleBtn) {
      modeToggleBtn.classList.toggle('is-challenge', isChallenge);
      modeToggleBtn.textContent = isChallenge ? '🐾 ハイエナ中 (通常へ)' : '🐾 ハイエナの襲来';
    }
    if (raidBanner && raidBannerText) {
      raidBanner.hidden = !isChallenge;
      if (isChallenge) {
        const activeHyenas = game.boars.filter((b) => b.kind === 'akayama').length;
        const sec = Math.max(0, Math.ceil(game.raidTimer));
        const mm = String(Math.floor(sec / 60)).padStart(2, '0');
        const ss = String(sec % 60).padStart(2, '0');
        const nextCount = game.raidWave * ShibaGame.AKAYAMA_WAVE_STEP;

        if (activeHyenas > 0) {
          raidBanner.classList.add('is-warning');
          raidBannerText.textContent = `🚨 ハイエナ襲撃中！残り ${activeHyenas}匹 — 倒せば仲間と肉を取り返せる！（次波 ${mm}:${ss}）`;
        } else if (sec <= ShibaGame.AKAYAMA_WARNING_LEAD) {
          raidBanner.classList.add('is-warning');
          raidBannerText.textContent = `⚠️ 襲撃予告！あと ${sec}秒 でハイエナ ${nextCount}匹 が北の巣穴から襲来します！`;
        } else {
          raidBanner.classList.remove('is-warning');
          raidBannerText.textContent = `🐾 ハイエナの襲来 | 第${game.raidWave}波（${nextCount}匹）まで ${mm}:${ss}`;
        }
      }
    }

    if (gameoverModal) {
      gameoverModal.hidden = !game.gameOver;
    }

    if (gameclearModal) {
      const showClear = game.gameClear && !game.gameClearDismissed;
      gameclearModal.hidden = !showClear;
      if (showClear && gameclearMsg) {
        gameclearMsg.textContent =
          `すべての敵を撃破しました！（掘ったマス: ${game.dugCount} / 生存中の犬: ${game.puppies.length}匹）`;
      }
    }

    renderHelpGuide();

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
        if (game.meat < ShibaGame.MEAT_STORAGE_COST) {
          hintPill.textContent = `肉が足りません（${ShibaGame.MEAT_STORAGE_COST}肉 必要です）`;
        } else {
          hintPill.textContent = '空きマスで肉貯蔵（10肉/+50容量）、中央の女王に重ねると10肉→+10ささげる肉P！';
        }
      } else if (isToiletMode) {
        const available = game.countAvailableBuildTiles();
        if (game.meat < ShibaGame.TOILET_COST) {
          hintPill.textContent = `肉が足りません（トイレタイルには ${ShibaGame.TOILET_COST}肉 必要です）`;
        } else {
          hintPill.textContent = available > 0
            ? '水色枠の掘ったマスをタップしてトイレを設置（10肉・1個ずつ5秒で浄化）'
            : 'まずは土を掘って空きマスを作ってね！（左下のボタンで戻る）';
        }
      } else if (game.boars.length > 0) {
        const hasHyena = game.boars.some((b) => b.kind === 'akayama');
        const hasBear = game.boars.some((b) => b.kind === 'bear');
        if (hasHyena) {
          hintPill.textContent = '🐾 ハイエナ襲来中！逃げ切られる前に倒せば仲間も肉も取り返せます！';
        } else if (hasBear) {
          hintPill.textContent = game.puppies.length > 0
            ? '🐻 強敵・熊出現!!（HP2000・倒すと2000肉 / 薙ぎ払いは甲斐犬ならダウンしない！）'
            : '🐻 熊が女王を狙っています！肉があれば寝床から自動復活します';
        } else {
          hintPill.textContent = game.puppies.length > 0
            ? '🐗 イノシシ出現！犬たちが応戦中！（倒すと400肉・復活するたび寝床に💩が1つたまります）'
            : '🐗 イノシシが女王を狙っています！肉があれば寝床から自動復活します';
        }
      } else {
        hintPill.textContent = '土をタップで掘削／掘ったマスをタップで犬が集合／ドラッグでスクロール';
      }
    }

    if (completeBanner) {
      const allDug = game.dugCount >= game.totalTiles;
      completeBanner.hidden = !allDug;
    }
  }

  function getVisibleHelpTopics() {
    return HELP_TOPICS.filter((t) => {
      if (t.always) return true;
      if (t.id === 'poop') return !!game.hasSeenPoop;
      if (t.id === 'hyena') return !!game.hasSeenHyena;
      return false;
    });
  }

  function renderHelpGuide() {
    if (!helpTabsEl || !helpContentEl) return;
    const topics = getVisibleHelpTopics();
    if (!topics.some((t) => t.id === selectedHelpId)) {
      selectedHelpId = topics[0].id;
    }

    // If the guide box is currently open, mark the currently viewed topic as read
    if (helpPanel && !helpPanel.hidden) {
      markHelpRead(selectedHelpId);
    }

    // Show "!" badge on the "?" button whenever ANY unlocked topic is still unread!
    const hasUnread = topics.some((t) => !readHelpIds.has(t.id));
    if (helpNewDot) {
      helpNewDot.hidden = !hasUnread;
    }

    helpTabsEl.innerHTML = '';
    topics.forEach((topic) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'help-tab-btn' + (topic.id === selectedHelpId ? ' is-selected' : '');
      const isUnread = !readHelpIds.has(topic.id);
      btn.innerHTML = topic.label + (isUnread ? '<span class="help-tab-bang">!</span>' : '');
      btn.addEventListener('click', () => {
        selectedHelpId = topic.id;
        markHelpRead(topic.id);
        renderHelpGuide();
      });
      helpTabsEl.appendChild(btn);
    });

    const active = topics.find((t) => t.id === selectedHelpId) || topics[0];
    helpContentEl.innerHTML =
      `<h3>${active.title}</h3>` +
      active.body.map((p) => `<p>${p}</p>`).join('');
  }

  function openRevokeConfirm(breed) {
    pendingRevokeBreed = breed;
    if (confirmModalMsg) {
      confirmModalMsg.textContent =
        '解放を取り消した場合いま選択したピンシャーまたは甲斐犬のすべてのタイルと個体が消えますがそれでもいいですか？';
    }
    if (confirmModal) confirmModal.hidden = false;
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
        const isQueenOffer = game.buildMode === 'storage' && tile && tile.isRoyal;
        game.hoverKey = (canPlace || isShibaMame || isQueenOffer) ? k : null;
        canvas.style.cursor = (canPlace || isShibaMame || (tile && tile.isRoyal)) ? 'pointer' : 'default';
      } else {
        game.hoverKey = tile && !tile.dug && !tile.unbreakable ? k : null;
        canvas.style.cursor = tile && !tile.unbreakable ? 'pointer' : 'default';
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
      if (game.unlockedKai) {
        openRevokeConfirm('kai');
      } else {
        game.unlockEvolution('kai');
      }
    });
  }

  if (evolvePinscherBtn) {
    evolvePinscherBtn.addEventListener('click', () => {
      if (game.unlockedPinscher) {
        openRevokeConfirm('pinscher');
      } else {
        game.unlockEvolution('pinscher');
      }
    });
  }

  if (confirmYesBtn) {
    confirmYesBtn.addEventListener('click', () => {
      if (pendingRevokeBreed) {
        game.revokeEvolution(pendingRevokeBreed);
      }
      pendingRevokeBreed = null;
      if (confirmModal) confirmModal.hidden = true;
    });
  }

  if (confirmNoBtn) {
    confirmNoBtn.addEventListener('click', () => {
      pendingRevokeBreed = null;
      if (confirmModal) confirmModal.hidden = true;
    });
  }

  if (gameoverRetryBtn) {
    gameoverRetryBtn.addEventListener('click', () => {
      game.resetGame();
      renderer.resetCamera();
    });
  }

  if (clearContinueBtn) {
    clearContinueBtn.addEventListener('click', () => {
      game.gameClearDismissed = true;
      updateHud();
    });
  }

  if (clearResetBtn) {
    clearResetBtn.addEventListener('click', () => {
      game.resetGame();
      renderer.resetCamera();
    });
  }

  if (helpBtn && helpPanel) {
    helpBtn.addEventListener('click', () => {
      const opening = helpPanel.hidden;
      helpPanel.hidden = !opening;
      helpBtn.setAttribute('aria-expanded', opening ? 'true' : 'false');
      if (opening) {
        // Jump straight to the first unread topic when opening!
        const topics = getVisibleHelpTopics();
        const firstUnread = topics.find((t) => !readHelpIds.has(t.id));
        if (firstUnread) selectedHelpId = firstUnread.id;
        markHelpRead(selectedHelpId);
        renderHelpGuide();
      }
    });
  }

  if (helpCloseBtn && helpPanel) {
    helpCloseBtn.addEventListener('click', () => {
      helpPanel.hidden = true;
      if (helpBtn) helpBtn.setAttribute('aria-expanded', 'false');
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

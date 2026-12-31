/**
 * Shiba Inu Undergrowth - Core Simulation Engine
 *
 * Implements:
 * - Hex grid of radius 6 (127 tiles)
 * - Initial chamber: center (0,0) + 6 surrounding tiles (7 dug tiles)
 * - Sleeping crowned King Shiba at (0,0)
 * - 6 orange dog beds on the 6 neighbors of (0,0)
 * - 6 Shiba puppies spawning on the 6 orange beds, wandering dug corridors via BFS
 * - Digging queue: tap un-dug tiles adjacent to dug space (or plan ahead);
 *   puppies gather together to dig the first accessible queued tile (more puppies = faster)
 * - Strict no wall-clipping via walkable-only BFS pathfinding
 */
(function (global) {
  'use strict';

  const MAP_RADIUS = 19; // Regular hexagon with 20 tiles per side (1,141 hexes total)
  const STORAGE_KEY_NORMAL = 'shiba_undergrowth_v1';
  const STORAGE_KEY_AKAYAMA = 'shiba_undergrowth_akayama_v1';
  const MODE_STORAGE_KEY = 'shiba_undergrowth_mode_v1';

  // Logical world unit hex size (renderer scales camera cleanly to any screen)
  const HEX_SIZE = 44;

  // Dig speed per actively digging puppy (progress 0 -> 1)
  // 1 puppy = ~6.0s, 6 puppies together = ~1.0s
  const DIG_RATE_PER_PUPPY = 1 / 6.0;

  // Puppy movement speed in world units per second
  const PUPPY_WANDER_SPEED = 58;
  const PUPPY_DIG_RUSH_SPEED = 94;
  const PUPPY_COMBAT_SPEED = 104;

  // Combat constants
  const SHIBA_MAX_HP = 100;         // Hidden HP (not displayed)
  const SHIBA_ATTACK_DAMAGE = 10;   // 10 damage per second
  const SHIBA_ATTACK_INTERVAL = 1.0;

  const KAI_MAX_HP = 150;           // Kai Ken: HP 150 (hidden), ATK 20/s
  const KAI_ATTACK_DAMAGE = 20;
  const KAI_ATTACK_INTERVAL = 1.0;

  const PINSCHER_MAX_HP = 70;       // Pinscher: HP 70 (35 at 3 poop), ATK 10/s, 3 per bed, 4 meat revive
  const PINSCHER_ATTACK_DAMAGE = 10;
  const PINSCHER_ATTACK_INTERVAL = 1.0;
  const PINSCHER_PER_BED = 3;

  const BOAR_MAX_HP = 400;
  const BOAR_ATTACK_DAMAGE = 50;    // 50 damage once per second to a random dog
  const BOAR_ATTACK_INTERVAL = 1.0;
  const BOAR_MOVE_SPEED = 54;

  const BEAR_MAX_HP = 2000;
  const BEAR_ATTACK_DAMAGE = 100;   // 100 damage once per second to a random dog
  const BEAR_ATTACK_INTERVAL = 1.0;
  const BEAR_MOVE_SPEED = 42;
  const BEAR_MEAT_REWARD = 2000;
  const BEAR_SWEEP_CHANCE = 0.1;    // 1/10 chance on attack to trigger Sweeping Claw (薙ぎ払い)
  const BEAR_SWEEP_DAMAGE = 50;     // 50 damage to all dogs in nearby tiles
  const BEAR_SWEEP_STUN_SEC = 3.0;  // Knocks down non-Kai dogs for 3 seconds (Kai Ken resists stun!)
  const BEAR_SWEEP_RADIUS = HEX_SIZE * 2.15;

  const COMBAT_ENGAGE_DIST = HEX_SIZE * 0.96;
  const BOAR_STRIKE_RANGE = HEX_SIZE * 1.25;
  const BEAR_STRIKE_RANGE = HEX_SIZE * 1.38;

  // Meat (Food), Evolution, Dog & Sanitation Economy constants
  const INITIAL_MEAT = 60;
  const BASE_MEAT_CAPACITY = 100;
  const BOAR_MEAT_REWARD = 400;
  const SHIBA_BED_COST = 50;
  const SHIBA_REVIVE_COST = 10;
  const KAI_BED_COST = 100;
  const KAI_REVIVE_COST = 15;
  const PINSCHER_BED_COST = 100;
  const PINSCHER_REVIVE_COST = 4;
  const MAMESHIBA_COST = 50;
  const EVOLUTION_SACRIFICE_COST = 100; // Kai Ken OR Pinscher unlocks at 100 ささげる肉ポイント
  const QUEEN_OFFER_MEAT_COST = 10;     // Placing meat storage onto the Queen converts 10 meat -> +10 ささげる肉ポイント
  const QUEEN_MAX_HP = 1000;            // Queen HP: 1000 (0 = Game Over)
  const SHIBA_REVIVE_DURATION = 2.2;
  const MEAT_STORAGE_COST = 10;
  const MEAT_STORAGE_CAPACITY = 50;
  const TOILET_COST = 10;
  const TOILET_PURIFY_DURATION = 5.0;
  const MAX_BED_POOP = 3;
  const POOP_GLOOM_MULTIPLIER = 0.7; // At 2+ poop: gloom mark + 0.7x combat power
  const MAMESHIBA_SPEED = 86;

  // Challenge Mode: "ハイエナの襲来" (Hyena Raid) constants
  // Rounded northern grotto extending above the initial 7 tiles, with 3 clearly separated
  // unbreakable bedrock tiles along its West, North, and East rims — each with its own side doorway!
  const HYENA_GROTTO_DUG_KEYS = [
    '0,-2', '1,-2',
    '0,-3', '1,-3', '2,-3',
    '1,-4', '2,-4', '3,-4',
    '2,-5', '3,-5',
  ];
  const HYENA_UNBREAKABLE_KEYS = ['0,-4', '3,-6', '4,-4'];
  // 3 clearly separated doorways carved directly into the side faces of the 3 unbreakable rocks:
  const HYENA_DOORWAYS = [
    { idx: 1, rockKey: '0,-4', exitKey: '1,-4' }, // ① West rock -> East side face into (1,-4)
    { idx: 2, rockKey: '3,-6', exitKey: '3,-5' }, // ② North rock -> South-East side face into (3,-5)
    { idx: 3, rockKey: '4,-4', exitKey: '3,-4' }, // ③ East rock -> West side face into (3,-4)
  ];
  const HYENA_ENTRANCE_KEY_SET = new Set(HYENA_DOORWAYS.map((d) => d.exitKey));
  const AKAYAMA_WAVE_INTERVAL = 300;  // 5 minutes between raids
  const AKAYAMA_WARNING_LEAD = 60;    // 1 minute pre-raid warning
  const AKAYAMA_WAVE_STEP = 3;        // +3 hyenas per wave (3, 6, 9, ...)
  const AKAYAMA_MAX_HP = 300;
  const AKAYAMA_ATTACK_DAMAGE = 30;
  const AKAYAMA_ATTACK_INTERVAL = 1.0;
  const AKAYAMA_MOVE_SPEED = 62;
  const AKAYAMA_CARRY_SPEED = 42;
  const AKAYAMA_MEAT_STEAL = 40;
  const AKAYAMA_ABDUCT_LOCK_SEC = 180; // 3 minutes bed lockout if dog is carried away
  const AKAYAMA_STRIKE_RANGE = HEX_SIZE * 1.15;

  // Distance-based enemy spawn count per broken enemy tile:
  // Scales 1 -> 2 -> 4 -> 8 -> max 10 near the outer wall!
  function getBoarSpawnCount(dist) {
    if (dist <= 5) return 1;
    if (dist <= 8) return 2;
    if (dist <= 12) return 4;
    if (dist <= 15) return 8;
    return 10;
  }

  function getBearSpawnCount(dist) {
    if (dist <= 7) return 1;
    if (dist <= 11) return 2;
    if (dist <= 14) return 4;
    if (dist <= 16) return 6;
    return 8;
  }

  // Deterministic enemy tile generation across the 20-side hex map:
  // Exact 50 Wild Boar tiles & 5 Wild Bear Boss tiles (1/10 ratio!)
  function buildEnemyTileSets(radius) {
    const bearKeys = new Set([
      '2,-5',    // North mid-close Bear Boss (dist 5)
      '10,-4',   // East-Northeast Bear Boss (dist 10)
      '-11,5',   // West-Southwest Bear Boss (dist 11)
      '4,10',    // South-Southeast Bear Boss (dist 14)
      '-8,-8',   // Northwest deep Bear Boss (dist 16)
    ]);

    const boarKeys = new Set([
      // Close ring-3 Boars for early hunting
      '3,0', '-3,0', '0,3', '0,-3', '3,-3', '-3,3',
    ]);

    // Deterministically scatter remaining Boar tiles across rings 4..18 up to 50 total
    const allCoords = Hex.generateHexDisk(radius);
    const candidates = [];
    for (let i = 0; i < allCoords.length; i++) {
      const { q, r } = allCoords[i];
      const d = Hex.distance(0, 0, q, r);
      const k = Hex.key(q, r);
      if (d < 4 || d > radius - 1) continue;
      if (bearKeys.has(k) || boarKeys.has(k)) continue;
      candidates.push({ q, r, key: k, score: Hex.hashCoord(q, r, 777) });
    }
    candidates.sort((a, b) => a.score - b.score);

    const occupied = new Set([...bearKeys, ...boarKeys]);
    for (let i = 0; i < candidates.length && boarKeys.size < 50; i++) {
      const c = candidates[i];
      // Keep minimum spacing of 2 hexes from other enemy tiles so clusters feel natural
      let tooClose = false;
      occupied.forEach((ok) => {
        if (tooClose) return;
        const parts = ok.split(',');
        if (Hex.distance(c.q, c.r, Number(parts[0]), Number(parts[1])) <= 2) {
          tooClose = true;
        }
      });
      if (!tooClose) {
        boarKeys.add(c.key);
        occupied.add(c.key);
      }
    }

    return { boarKeys, bearKeys };
  }

  const { boarKeys: BOAR_TILE_KEYS, bearKeys: BEAR_TILE_KEYS } = buildEnemyTileSets(MAP_RADIUS);

  // Subtle individual Shiba puppy variations (all warm Shiba tones)
  const PUPPY_PROFILES = [
    { name: 'こまめ', coat: '#e38c3d', coatDark: '#b86220', collar: '#e85d5d' },
    { name: 'きなこ', coat: '#eb9d4d', coatDark: '#bf7028', collar: '#4ca6e8' },
    { name: 'あずき', coat: '#d67c32', coatDark: '#a65518', collar: '#5cc474' },
    { name: 'もち',   coat: '#eea75b', coatDark: '#c27a32', collar: '#f0b938' },
    { name: 'ちゃちゃ', coat: '#db8336', coatDark: '#ad5c1c', collar: '#b275e8' },
    { name: 'ぽんず', coat: '#e59243', coatDark: '#b56624', collar: '#f279a6' },
  ];

  // Red-and-Black Tiger Brindle Kai Ken profiles (赤虎甲斐犬)
  const KAI_PROFILES = [
    { name: 'あかとら', coat: '#c84824', coatDark: '#8c2b12', stripe: '#161110', collar: '#ffd54f' },
    { name: 'べにとら', coat: '#d4522a', coatDark: '#963116', stripe: '#1b1412', collar: '#4ca6e8' },
    { name: 'ひむら',   coat: '#bd3f1e', coatDark: '#7e240e', stripe: '#140f0e', collar: '#5cc474' },
    { name: 'かえで',   coat: '#cf4c26', coatDark: '#902e14', stripe: '#181210', collar: '#e066a6' },
  ];

  // Sleek Black-and-Tan Miniature Pinscher profiles
  const PINSCHER_PROFILES = [
    { name: 'ピン',   coat: '#221e20', coatDark: '#121011', tan: '#c96d2c', collar: '#26a69a' },
    { name: 'レオ',   coat: '#262123', coatDark: '#141112', tan: '#d47632', collar: '#66bb6a' },
    { name: 'ノワ',   coat: '#1e1a1c', coatDark: '#0f0d0e', tan: '#bf6324', collar: '#ffca28' },
  ];

  class Game {
    constructor(sound) {
      this.sound = sound || null;
      this.gameMode = this.loadSavedMode(); // 'normal' | 'akayama'
      this.tiles = new Map();       // key -> tile object
      this.tileList = [];           // ordered array for rendering
      this.digQueue = [];           // ordered array of hex keys
      this.puppies = [];            // Combat/worker dogs (Shiba + Kai Ken + Pinscher)
      this.mameshibas = [];         // Tiny cleaner Mameshiba dogs (carry poop to toilets)
      this.boars = [];              // Active enemies (Boar, Bear Boss, Akayama Ant)
      this.particles = [];          // dirt clods, dust, sparkles, combat hits, sleeping Zzz
      this.activeTargetKey = null;  // currently targeted accessible queued hex
      this.nextPuppyId = 0;
      this.nextMameId = 0;
      this.nextBoarId = 0;
      this.time = 0;
      this.dugCount = 0;
      this.totalTiles = 0;
      this.kingHappyTimer = 0;
      this.nextZzzTime = 1.2;
      this.hoverKey = null;
      this.buildMode = 'none'; // 'none' | 'bed' | 'kai' | 'pinscher' | 'storage' | 'toilet'
      this.meat = INITIAL_MEAT;
      this.sacrificePoints = 0;
      this.unlockedKai = false;
      this.unlockedPinscher = false;
      this.storageCount = 0;
      this.toiletCount = 0;
      this.emergencyMeatTimer = 0;
      this.queenHp = QUEEN_MAX_HP;
      this.queenMaxHp = QUEEN_MAX_HP;
      this.queenHurtTimer = 0;
      this.gameOver = false;
      this.gameClear = false;
      this.gameClearDismissed = false;
      this.remainingEnemyTiles = 0;
      this.rallyKey = null;

      // Dynamic Help Guide unlock flags
      this.hasSeenPoop = false;
      this.hasSeenHyena = this.gameMode === 'akayama';

      // Challenge mode ("ハイエナの襲来") state
      this.raidWave = 1;
      this.raidTimer = AKAYAMA_WAVE_INTERVAL;
      this.raidWarningTriggered = false;
      this._lastHudSecond = -1;

      this._onChangeCallbacks = [];

      this.initFreshState();
      this.loadState();
    }

    loadSavedMode() {
      try {
        return global.localStorage.getItem(MODE_STORAGE_KEY) === 'akayama' ? 'akayama' : 'normal';
      } catch (e) {
        return 'normal';
      }
    }

    getActiveStorageKey() {
      return this.gameMode === 'akayama' ? STORAGE_KEY_AKAYAMA : STORAGE_KEY_NORMAL;
    }

    setGameMode(mode) {
      const next = mode === 'akayama' ? 'akayama' : 'normal';
      if (this.gameMode === next) return;
      this.saveState();
      this.gameMode = next;
      if (next === 'akayama') this.hasSeenHyena = true;
      try {
        global.localStorage.setItem(MODE_STORAGE_KEY, next);
      } catch (e) {}
      this.buildMode = 'none';
      this.initFreshState();
      this.loadState();
      if (next === 'akayama') this.hasSeenHyena = true;
      this.emitChange();
    }

    onChange(fn) {
      this._onChangeCallbacks.push(fn);
    }

    emitChange() {
      for (let i = 0; i < this._onChangeCallbacks.length; i++) {
        this._onChangeCallbacks[i](this);
      }
    }

    initFreshState() {
      this.tiles.clear();
      this.tileList = [];
      this.digQueue = [];
      this.puppies = [];
      this.mameshibas = [];
      this.boars = [];
      this.particles = [];
      this.activeTargetKey = null;
      this.nextPuppyId = 0;
      this.nextMameId = 0;
      this.nextBoarId = 0;
      this.time = 0;
      this.kingHappyTimer = 0;
      this.nextZzzTime = 1.0;
      this.meat = INITIAL_MEAT;
      this.sacrificePoints = 0;
      this.unlockedKai = false;
      this.unlockedPinscher = false;
      this.storageCount = 0;
      this.toiletCount = 0;
      this.emergencyMeatTimer = 0;
      this.queenHp = QUEEN_MAX_HP;
      this.queenMaxHp = QUEEN_MAX_HP;
      this.queenHurtTimer = 0;
      this.gameOver = false;
      this.gameClear = false;
      this.gameClearDismissed = false;
      this.remainingEnemyTiles = 0;
      this.rallyKey = null;
      this.raidWave = 1;
      this.raidTimer = AKAYAMA_WAVE_INTERVAL;
      this.raidWarningTriggered = false;
      this._lastHudSecond = -1;
      if (this.gameMode === 'akayama') this.hasSeenHyena = true;

      const isChallenge = this.gameMode === 'akayama';
      const grottoSet = isChallenge ? new Set(HYENA_GROTTO_DUG_KEYS) : null;
      const rockSet = isChallenge ? new Set(HYENA_UNBREAKABLE_KEYS) : null;
      const doorwayByRock = isChallenge
        ? new Map(HYENA_DOORWAYS.map((d) => [d.rockKey, d]))
        : null;
      const doorwayByExit = isChallenge
        ? new Map(HYENA_DOORWAYS.map((d) => [d.exitKey, d.rockKey]))
        : null;

      const coords = Hex.generateHexDisk(MAP_RADIUS);
      for (let i = 0; i < coords.length; i++) {
        const { q, r } = coords[i];
        const k = Hex.key(q, r);
        const dist = Hex.distance(0, 0, q, r);
        const pos = Hex.axialToPixel(q, r, HEX_SIZE);
        const isRoyal = q === 0 && r === 0;
        const isBed = dist === 1;
        const isUnbreakable = !!(rockSet && rockSet.has(k));
        const isGrotto = !!(grottoSet && grottoSet.has(k));
        const dug = !isUnbreakable && (dist <= 1 || isGrotto);
        const hasBoar = !dug && !isUnbreakable && BOAR_TILE_KEYS.has(k);
        const hasBear = !dug && !isUnbreakable && BEAR_TILE_KEYS.has(k);
        const enemyCount = hasBear
          ? getBearSpawnCount(dist)
          : hasBoar
            ? getBoarSpawnCount(dist)
            : 0;

        const tile = {
          q,
          r,
          key: k,
          dist,
          x: pos.x,
          y: pos.y,
          dug,
          unbreakable: isUnbreakable,
          isRoyal,
          isRaidEntrance: !!(doorwayByExit && doorwayByExit.has(k)),
          raidSourceRockKey: doorwayByExit ? (doorwayByExit.get(k) || null) : null,
          rockArchExitKey: doorwayByRock && doorwayByRock.has(k) ? doorwayByRock.get(k).exitKey : null,
          rockArchIndex: doorwayByRock && doorwayByRock.has(k) ? doorwayByRock.get(k).idx : 0,
          hasBed: isBed,
          bedDogType: isBed ? 'shiba' : null, // 'shiba' | 'kai' | 'pinscher' | null
          bedSlots: isBed ? [{ status: 'alive', reviveProgress: 0, lockTimer: 0 }] : [],
          poopCount: 0,
          hasMeatStorage: false,
          hasToilet: false,
          toiletPoop: 0,
          toiletProgress: 0,
          hasBoar,
          hasBear,
          enemyCount,
          queued: false,
          progress: 0,
          adjacentToDug: false,
          digPulse: 0,
          justDugAnim: 0,
          // Precomputed deterministic soil speckle seeds
          seed1: Hex.hashCoord(q, r, 1),
          seed2: Hex.hashCoord(q, r, 2),
          seed3: Hex.hashCoord(q, r, 3),
        };
        this.tiles.set(k, tile);
        this.tileList.push(tile);
      }

      this.totalTiles = this.tileList.length;
      this.recomputeTileFlags();
      this.spawnPuppiesOnBeds();
      this.emitChange();
    }

    createPuppyOnBed(bedKey, id, dogType, slotIndex) {
      const assignedId = id !== undefined ? id : this.nextPuppyId++;
      if (assignedId >= this.nextPuppyId) this.nextPuppyId = assignedId + 1;
      const bedTile = this.tiles.get(bedKey);
      const kind = dogType || (bedTile && bedTile.bedDogType) || 'shiba';
      const isKai = kind === 'kai';
      const isPinscher = kind === 'pinscher';
      const profile = isKai
        ? KAI_PROFILES[assignedId % KAI_PROFILES.length]
        : isPinscher
          ? PINSCHER_PROFILES[assignedId % PINSCHER_PROFILES.length]
          : PUPPY_PROFILES[assignedId % PUPPY_PROFILES.length];
      const initAngle = Math.atan2(bedTile.y, bedTile.x) || 0;

      // Pinscher HP is 70 normally, or halved (35) when its bed is full of poop (3)!
      const poopCount = bedTile ? (bedTile.poopCount || 0) : 0;
      const maxHp = isKai
        ? KAI_MAX_HP
        : isPinscher
          ? (poopCount >= MAX_BED_POOP ? Math.floor(PINSCHER_MAX_HP / 2) : PINSCHER_MAX_HP)
          : SHIBA_MAX_HP;

      const sIdx = slotIndex || 0;
      // Spread 3 Pinschers gently inside their shared home bed so all 3 are clearly visible
      const spawnAngle = sIdx * ((Math.PI * 2) / 3) + 0.4;
      const spawnRad = isPinscher ? 10 : 0;
      const sx = bedTile.x + Math.cos(spawnAngle) * spawnRad;
      const sy = bedTile.y + Math.sin(spawnAngle) * spawnRad;

      return {
        id: assignedId,
        dogType: kind, // 'shiba' | 'kai' | 'pinscher'
        bedSlotIndex: sIdx,
        name: profile.name,
        coat: profile.coat,
        coatDark: profile.coatDark,
        stripe: profile.stripe || null,
        tan: profile.tan || null,
        collar: profile.collar,
        homeBedKey: bedKey,
        currentKey: bedKey,
        x: sx,
        y: sy,
        angle: initAngle,
        hp: maxHp,
        maxHp,
        baseAttack: isKai
          ? KAI_ATTACK_DAMAGE
          : isPinscher
            ? PINSCHER_ATTACK_DAMAGE
            : SHIBA_ATTACK_DAMAGE,
        attackInterval: isKai
          ? KAI_ATTACK_INTERVAL
          : isPinscher
            ? PINSCHER_ATTACK_INTERVAL
            : SHIBA_ATTACK_INTERVAL,
        state: 'idle', // 'idle' | 'walking' | 'goingToDig' | 'digging' | 'chasingBoar' | 'fightingBoar' | 'bedStuck'
        path: [],      // array of hex keys remaining to traverse
        waypointX: sx,
        waypointY: sy,
        digSlotX: sx,
        digSlotY: sy,
        digStandKey: null,
        digTargetKey: null,
        targetBoarId: null,
        combatGoalKey: null,
        attackTimer: 0.25 + Math.random() * 0.25,
        attackLunge: 0,
        hurtTimer: 0,
        stunTimer: 0,
        capturedByAntId: null,
        idleTimer: 0.45 + Math.random() * 1.4,
        walkPhase: Math.random() * Math.PI * 2,
        digPhase: Math.random() * Math.PI * 2,
        wagPhase: Math.random() * Math.PI * 2,
        scratchParticleTimer: Math.random() * 0.2,
        // Small personal offset so wandering dogs don't overlap identically
        offsetX: (Math.cos(assignedId * 1.05) * 0.14) * HEX_SIZE,
        offsetY: (Math.sin(assignedId * 1.05) * 0.14) * HEX_SIZE,
      };
    }

    createMameshiba(startKey) {
      const id = this.nextMameId++;
      const ring1 = Hex.DIRECTIONS;
      const fallback = Hex.key(ring1[id % 6].q, ring1[id % 6].r);
      const key = startKey && this.isWalkableKey(startKey) ? startKey : fallback;
      const tile = this.tiles.get(key);
      return {
        id,
        currentKey: key,
        x: tile.x,
        y: tile.y,
        angle: Math.atan2(tile.y, tile.x) || 0,
        state: 'idle', // 'idle' | 'wandering' | 'toDirtyBed' | 'toToilet'
        carryingPoop: false,
        targetBedKey: null,
        targetToiletKey: null,
        path: [],
        waypointX: tile.x,
        waypointY: tile.y,
        idleTimer: 0.3 + Math.random() * 0.6,
        walkPhase: Math.random() * Math.PI * 2,
        wagPhase: Math.random() * Math.PI * 2,
        offsetX: (Math.cos(id * 1.7) * 0.12) * HEX_SIZE,
        offsetY: (Math.sin(id * 1.7) * 0.12) * HEX_SIZE,
      };
    }

    getDogPoopCount(p) {
      const home = this.tiles.get(p.homeBedKey);
      return home && home.hasBed ? (home.poopCount || 0) : 0;
    }

    isDogStuckInBed(p) {
      // Pinschers NEVER freeze in their bed even when full of poop (their HP halves to 35 instead!)
      if (p.dogType === 'pinscher') return false;
      return this.getDogPoopCount(p) >= MAX_BED_POOP;
    }

    syncPinscherPoopHp(bedTile) {
      if (!bedTile || bedTile.bedDogType !== 'pinscher') return;
      const isFull = (bedTile.poopCount || 0) >= MAX_BED_POOP;
      const targetMax = isFull ? Math.floor(PINSCHER_MAX_HP / 2) : PINSCHER_MAX_HP;
      for (let i = 0; i < this.puppies.length; i++) {
        const p = this.puppies[i];
        if (p.homeBedKey === bedTile.key && p.dogType === 'pinscher') {
          p.maxHp = targetMax;
          if (p.hp > targetMax) p.hp = targetMax;
        }
      }
    }

    getDogAttackDamage(p) {
      const poop = this.getDogPoopCount(p);
      const mult = poop >= 2 ? POOP_GLOOM_MULTIPLIER : 1.0;
      return p.baseAttack * mult;
    }

    getBedReviveCost(tile) {
      if (!tile) return SHIBA_REVIVE_COST;
      if (tile.bedDogType === 'kai') return KAI_REVIVE_COST;
      if (tile.bedDogType === 'pinscher') return PINSCHER_REVIVE_COST;
      return SHIBA_REVIVE_COST;
    }

    countDogsByType(dogType) {
      let c = 0;
      for (let i = 0; i < this.puppies.length; i++) {
        if (this.puppies[i].dogType === dogType) c++;
      }
      return c;
    }

    spawnBoarAtTile(tile, initialHp, kind, role) {
      const enemyKind = kind === 'bear' ? 'bear' : kind === 'akayama' ? 'akayama' : 'boar';
      const isBear = enemyKind === 'bear';
      const isAnt = enemyKind === 'akayama';
      const maxHp = isBear ? BEAR_MAX_HP : isAnt ? AKAYAMA_MAX_HP : BOAR_MAX_HP;
      const boar = {
        id: this.nextBoarId++,
        kind: enemyKind, // 'boar' | 'bear' | 'akayama'
        currentKey: tile.key,
        x: tile.x,
        y: tile.y,
        angle: Math.atan2(-tile.y, -tile.x) || 0,
        hp: initialHp !== undefined ? initialHp : maxHp,
        maxHp,
        attackDamage: isBear ? BEAR_ATTACK_DAMAGE : isAnt ? AKAYAMA_ATTACK_DAMAGE : BOAR_ATTACK_DAMAGE,
        attackInterval: isBear ? BEAR_ATTACK_INTERVAL : isAnt ? AKAYAMA_ATTACK_INTERVAL : BOAR_ATTACK_INTERVAL,
        moveSpeed: isBear ? BEAR_MOVE_SPEED : isAnt ? AKAYAMA_MOVE_SPEED : BOAR_MOVE_SPEED,
        strikeRange: isBear ? BEAR_STRIKE_RANGE : isAnt ? AKAYAMA_STRIKE_RANGE : BOAR_STRIKE_RANGE,
        meatReward: isBear ? BEAR_MEAT_REWARD : isAnt ? 0 : BOAR_MEAT_REWARD,
        // Akayama Ant raid properties
        raidRole: isAnt ? (role || 'dog') : null, // 'dog' | 'meat'
        antState: isAnt ? 'raiding' : null,       // 'raiding' | 'retreating'
        grabTimer: isAnt ? 1.8 : 0,
        carriedDogId: null,
        carriedMeat: 0,
        path: [],
        goalKey: null,
        waypointX: tile.x,
        waypointY: tile.y,
        repathTimer: 0,
        attackTimer: (isBear ? BEAR_ATTACK_INTERVAL : isAnt ? AKAYAMA_ATTACK_INTERVAL : BOAR_ATTACK_INTERVAL) * 0.65,
        attackLunge: 0,
        sweepAnim: 0,
        hurtTimer: 0,
        walkPhase: 0,
      };
      this.boars.push(boar);
      return boar;
    }

    spawnAkayamaWave() {
      const count = this.raidWave * AKAYAMA_WAVE_STEP;
      let bannerX = 0;
      let bannerY = -200;

      // Distribute incoming hyenas evenly across all 3 rock side doorways!
      for (let i = 0; i < count; i++) {
        const dw = HYENA_DOORWAYS[i % HYENA_DOORWAYS.length];
        const entrance = this.tiles.get(dw.exitKey);
        const archRock = this.tiles.get(dw.rockKey);
        if (!entrance) continue;

        const ang = archRock
          ? Math.atan2(entrance.y - archRock.y, entrance.x - archRock.x)
          : 0;
        const doorX = archRock ? (archRock.x + entrance.x) * 0.5 + Math.cos(ang) * 8 : entrance.x;
        const doorY = archRock ? (archRock.y + entrance.y) * 0.5 + Math.sin(ang) * 8 : entrance.y;

        if (i === 0) {
          bannerX = doorX;
          bannerY = doorY;
        }

        const role = i % 3 === 2 ? 'meat' : 'dog';
        const ant = this.spawnBoarAtTile(entrance, AKAYAMA_MAX_HP, 'akayama', role);
        const slot = Math.floor(i / HYENA_DOORWAYS.length);
        ant.x = doorX + Math.cos(ang) * (slot * 4);
        ant.y = doorY + Math.sin(ang) * (slot * 4) + ((slot % 3) - 1) * 4;
        ant.angle = ang;

        if (i < HYENA_DOORWAYS.length) {
          this.spawnTapRingParticle(doorX, doorY, '#ff5252');
        }
      }

      this.spawnFloatingText(bannerX, bannerY - 24, `🐾 ハイエナ第${this.raidWave}波 (${count}匹) 襲来!!`, '#ff7043');
      if (this.sound) this.sound.playBoarAppear();

      this.raidWave += 1;
      this.raidTimer = AKAYAMA_WAVE_INTERVAL;
      this.raidWarningTriggered = false;
      this.activeTargetKey = null;
      this.rallyKey = null;
      this.saveState();
      this.emitChange();
    }

    spawnPuppiesOnBeds() {
      this.puppies = [];
      const ring1 = Hex.DIRECTIONS;
      for (let i = 0; i < 6; i++) {
        const d = ring1[i];
        const bedKey = Hex.key(d.q, d.r);
        this.puppies.push(this.createPuppyOnBed(bedKey, i));
      }
    }

    setBuildMode(mode) {
      const valid =
        mode === 'bed' ||
        mode === 'kai' ||
        mode === 'pinscher' ||
        mode === 'storage' ||
        mode === 'toilet';
      if (mode === 'kai' && !this.unlockedKai) return;
      if (mode === 'pinscher' && !this.unlockedPinscher) return;
      const next = valid ? mode : 'none';
      if (this.buildMode === next) return;
      this.buildMode = next;
      this.emitChange();
    }

    unlockEvolution(breed) {
      // Exclusive evolution: cannot unlock Kai Ken while Pinscher is unlocked (and vice versa)
      if (breed === 'kai') {
        if (this.unlockedKai || this.unlockedPinscher) {
          if (this.sound) this.sound.playError();
          return false;
        }
        if (this.sacrificePoints < EVOLUTION_SACRIFICE_COST) {
          if (this.sound) this.sound.playError();
          return false;
        }
        this.sacrificePoints -= EVOLUTION_SACRIFICE_COST;
        this.unlockedKai = true;
        this.spawnTapRingParticle(0, 0, '#e65100');
        this.spawnFloatingText(0, -24, '🐺 甲斐犬を解放!!', '#ffab91');
        if (this.sound) this.sound.playEvolveUnlock();
        this.saveState();
        this.emitChange();
        return true;
      }
      if (breed === 'pinscher') {
        if (this.unlockedPinscher || this.unlockedKai) {
          if (this.sound) this.sound.playError();
          return false;
        }
        if (this.sacrificePoints < EVOLUTION_SACRIFICE_COST) {
          if (this.sound) this.sound.playError();
          return false;
        }
        this.sacrificePoints -= EVOLUTION_SACRIFICE_COST;
        this.unlockedPinscher = true;
        this.spawnTapRingParticle(0, 0, '#26a69a');
        this.spawnFloatingText(0, -24, '🐕‍🦺 ピンシャーを解放!!', '#80cbc4');
        if (this.sound) this.sound.playEvolveUnlock();
        this.saveState();
        this.emitChange();
        return true;
      }
      return false;
    }

    /**
     * Revoke an unlocked evolution breed: refunds 100 ささげる肉ポイント,
     * destroys all bed tiles and individual dogs of that breed.
     */
    revokeEvolution(breed) {
      if (breed !== 'kai' && breed !== 'pinscher') return false;
      if (breed === 'kai' && !this.unlockedKai) return false;
      if (breed === 'pinscher' && !this.unlockedPinscher) return false;

      // Destroy all beds of this breed
      for (let i = 0; i < this.tileList.length; i++) {
        const t = this.tileList[i];
        if (t.hasBed && t.bedDogType === breed) {
          t.hasBed = false;
          t.bedDogType = null;
          t.bedSlots = [];
          t.poopCount = 0;
          this.spawnDigCompleteBurst(t.x, t.y);
        }
      }

      // Remove all individual dogs of this breed (and detach if carried by a hyena)
      for (let i = this.puppies.length - 1; i >= 0; i--) {
        const p = this.puppies[i];
        if (p.dogType === breed) {
          if (p.capturedByAntId !== null && p.capturedByAntId !== undefined) {
            for (let b = 0; b < this.boars.length; b++) {
              if (this.boars[b].carriedDogId === p.id) this.boars[b].carriedDogId = null;
            }
          }
          this.puppies.splice(i, 1);
        }
      }

      if (breed === 'kai') this.unlockedKai = false;
      if (breed === 'pinscher') this.unlockedPinscher = false;
      if (this.buildMode === breed) this.buildMode = 'none';

      this.sacrificePoints += EVOLUTION_SACRIFICE_COST;
      this.spawnFloatingText(0, -24, `解放取消! +${EVOLUTION_SACRIFICE_COST} ささげる肉P`, '#ffe082');
      if (this.sound) this.sound.playReserve(false);

      this.saveState();
      this.emitChange();
      return true;
    }

    /**
     * Placing a Meat Storage tile onto the Queen (0,0) converts 10 meat into +10 ささげる肉ポイント!
     */
    offerMeatStorageToQueen(queenTile) {
      if (this.meat < QUEEN_OFFER_MEAT_COST) {
        this.spawnFloatingText(queenTile.x, queenTile.y - 16, `肉が足りない (${QUEEN_OFFER_MEAT_COST}肉)`, '#ff8a80');
        if (this.sound) this.sound.playError();
        return false;
      }
      this.meat -= QUEEN_OFFER_MEAT_COST;
      this.sacrificePoints += QUEEN_OFFER_MEAT_COST;
      this.kingHappyTimer = 1.4;
      this.spawnTapRingParticle(queenTile.x, queenTile.y, '#ff7043');
      this.spawnHeartParticle(queenTile.x, queenTile.y - 14);
      this.spawnFloatingText(
        queenTile.x,
        queenTile.y - 22,
        `+${QUEEN_OFFER_MEAT_COST} ささげる肉P (-${QUEEN_OFFER_MEAT_COST}肉)`,
        '#ffab91'
      );
      if (this.sound) this.sound.playSacrifice();
      this.saveState();
      this.emitChange();
      return true;
    }

    getMaxMeat() {
      return BASE_MEAT_CAPACITY + this.storageCount * MEAT_STORAGE_CAPACITY;
    }

    addMeat(amount, popupX, popupY) {
      const max = this.getMaxMeat();
      const space = Math.max(0, max - this.meat);
      const gained = Math.min(amount, space);
      this.meat += gained;

      if (popupX !== undefined && popupY !== undefined) {
        if (gained < amount) {
          this.spawnFloatingText(popupX, popupY - 12, `+${gained} 肉 (満タン!)`, '#ffb74d');
        } else {
          this.spawnFloatingText(popupX, popupY - 12, `+${gained} 肉!`, '#ffe066');
        }
      }
      return gained;
    }

    canPlaceStructureOnTile(tile) {
      return !!(
        tile &&
        tile.dug &&
        !tile.isRoyal &&
        !tile.isRaidEntrance &&
        !tile.hasBed &&
        !tile.hasMeatStorage &&
        !tile.hasToilet
      );
    }

    countAvailableBuildTiles() {
      let count = 0;
      for (let i = 0; i < this.tileList.length; i++) {
        if (this.canPlaceStructureOnTile(this.tileList[i])) count++;
      }
      return count;
    }

    placeBedAndPuppy(tile, dogType) {
      const kind = dogType === 'kai' ? 'kai' : dogType === 'pinscher' ? 'pinscher' : 'shiba';
      if (kind === 'kai' && !this.unlockedKai) return false;
      if (kind === 'pinscher' && !this.unlockedPinscher) return false;

      const cost = kind === 'kai'
        ? KAI_BED_COST
        : kind === 'pinscher'
          ? PINSCHER_BED_COST
          : SHIBA_BED_COST;

      if (!this.canPlaceStructureOnTile(tile)) return false;
      if (this.meat < cost) {
        this.spawnFloatingText(tile.x, tile.y - 10, `肉が足りない (${cost}肉)`, '#ff8a80');
        if (this.sound) this.sound.playError();
        return false;
      }

      this.meat -= cost;
      tile.hasBed = true;
      tile.bedDogType = kind;
      tile.poopCount = 0;
      tile.justDugAnim = 1;

      const slotCount = kind === 'pinscher' ? PINSCHER_PER_BED : 1;
      tile.bedSlots = [];
      for (let s = 0; s < slotCount; s++) {
        tile.bedSlots.push({ status: 'alive', reviveProgress: 0, lockTimer: 0 });
        const puppy = this.createPuppyOnBed(tile.key, undefined, kind, s);
        this.puppies.push(puppy);
      }

      const ringColor = kind === 'kai' ? '#e65100' : kind === 'pinscher' ? '#26a69a' : '#ff9f43';
      this.spawnTapRingParticle(tile.x, tile.y, ringColor);
      this.spawnHeartParticle(tile.x, tile.y - 10);
      const label = kind === 'pinscher' ? `-${cost} 肉 (3匹誕生!)` : `-${cost} 肉`;
      this.spawnFloatingText(tile.x, tile.y - 18, label, '#ffd54f');
      this.spawnDigCompleteBurst(tile.x, tile.y);
      if (this.sound) this.sound.playSpawnPuppy();

      if (this.boars.length === 0 && this.activeTargetKey) {
        this.assignPuppiesToActiveTarget();
      }

      this.saveState();
      this.emitChange();
      return true;
    }

    spawnMameshibaAtShibaTile(tile) {
      if (!tile || !tile.hasBed || tile.bedDogType !== 'shiba') return false;
      if (this.meat < MAMESHIBA_COST) {
        this.spawnFloatingText(tile.x, tile.y - 16, `肉が足りない (${MAMESHIBA_COST}肉)`, '#ff8a80');
        if (this.sound) this.sound.playError();
        return false;
      }

      this.meat -= MAMESHIBA_COST;
      const mame = this.createMameshiba(tile.key);
      this.mameshibas.push(mame);

      this.spawnTapRingParticle(tile.x, tile.y, '#4dd0e1');
      this.spawnHeartParticle(tile.x, tile.y - 14);
      this.spawnFloatingText(tile.x, tile.y - 22, `マメシバ誕生! -${MAMESHIBA_COST}肉`, '#80deea');
      if (this.sound) this.sound.playSpawnPuppy();

      this.saveState();
      this.emitChange();
      return true;
    }

    placeMeatStorage(tile) {
      if (!this.canPlaceStructureOnTile(tile)) return false;
      if (this.meat < MEAT_STORAGE_COST) {
        this.spawnFloatingText(tile.x, tile.y - 10, `肉が足りない (${MEAT_STORAGE_COST}肉)`, '#ff8a80');
        if (this.sound) this.sound.playError();
        return false;
      }

      this.meat -= MEAT_STORAGE_COST;
      tile.hasMeatStorage = true;
      tile.justDugAnim = 1;
      this.recomputeTileFlags();

      this.spawnTapRingParticle(tile.x, tile.y, '#ff8a65');
      this.spawnFloatingText(
        tile.x,
        tile.y - 16,
        `-${MEAT_STORAGE_COST}肉 (+${MEAT_STORAGE_CAPACITY}容量)`,
        '#ffab91'
      );
      if (this.sound) this.sound.playPlaceStorage();

      this.saveState();
      this.emitChange();
      return true;
    }

    placeToilet(tile) {
      if (!this.canPlaceStructureOnTile(tile)) return false;
      if (this.meat < TOILET_COST) {
        this.spawnFloatingText(tile.x, tile.y - 10, `肉が足りない (${TOILET_COST}肉)`, '#ff8a80');
        if (this.sound) this.sound.playError();
        return false;
      }

      this.meat -= TOILET_COST;
      tile.hasToilet = true;
      tile.toiletPoop = 0;
      tile.toiletProgress = 0;
      tile.justDugAnim = 1;
      this.recomputeTileFlags();

      this.spawnTapRingParticle(tile.x, tile.y, '#4dd0e1');
      this.spawnFloatingText(tile.x, tile.y - 16, `-${TOILET_COST}肉 (トイレ設置)`, '#80deea');
      if (this.sound) this.sound.playPlaceStorage();

      this.saveState();
      this.emitChange();
      return true;
    }

    recomputeTileFlags() {
      let dugCount = 0;
      let storageCount = 0;
      let toiletCount = 0;
      let enemyTileCount = 0;
      for (let i = 0; i < this.tileList.length; i++) {
        const tile = this.tileList[i];
        if (tile.hasMeatStorage) storageCount++;
        if (tile.hasToilet) toiletCount++;
        if (!tile.dug && (tile.hasBoar || tile.hasBear)) enemyTileCount++;
        if (tile.dug || tile.unbreakable) {
          if (tile.dug) dugCount++;
          tile.adjacentToDug = false;
        } else {
          const neighbors = Hex.getNeighbors(tile.q, tile.r);
          let adj = false;
          for (let j = 0; j < neighbors.length; j++) {
            const nt = this.tiles.get(Hex.key(neighbors[j].q, neighbors[j].r));
            if (nt && nt.dug) {
              adj = true;
              break;
            }
          }
          tile.adjacentToDug = adj;
        }
      }
      this.dugCount = dugCount;
      this.storageCount = storageCount;
      this.toiletCount = toiletCount;
      this.remainingEnemyTiles = enemyTileCount;
    }

    checkGameClear() {
      if (this.gameOver || this.gameClear) return;
      if (this.remainingEnemyTiles === 0 && this.boars.length === 0) {
        this.gameClear = true;
        this.spawnDigCompleteBurst(0, 0);
        this.spawnTapRingParticle(0, 0, '#ffe066');
        this.spawnFloatingText(0, -28, '👑 GAME CLEAR!!', '#ffe066');
        if (this.sound) this.sound.playVictoryFanfare();
        this.saveState();
        this.emitChange();
      }
    }

    isWalkableKey(k) {
      const tile = this.tiles.get(k);
      return !!(tile && tile.dug && !tile.isRoyal);
    }

    getWalkableNeighborKeys(k) {
      const tile = this.tiles.get(k);
      if (!tile) return [];
      const raw = Hex.getNeighbors(tile.q, tile.r);
      const result = [];
      for (let i = 0; i < raw.length; i++) {
        const nk = Hex.key(raw[i].q, raw[i].r);
        if (this.isWalkableKey(nk)) {
          result.push(nk);
        }
      }
      return result;
    }

    getAccessibleDugNeighbors(tile) {
      if (!tile) return [];
      const raw = Hex.getNeighbors(tile.q, tile.r);
      const result = [];
      for (let i = 0; i < raw.length; i++) {
        const nk = Hex.key(raw[i].q, raw[i].r);
        if (this.isWalkableKey(nk)) {
          result.push(nk);
        }
      }
      return result;
    }

    /**
     * Returns true if a tile can be queued for digging right now:
     * - Adjacent to a dug tile (bright brown border), OR
     * - Adjacent to an already queued tile (so players can queue a connected path in advance)
     * - Or any un-dug tile (allows planning rooms/tunnels in any tap order;
     *   puppies dig queued tiles in order as soon as corridors reach them!)
     */
    canReserveTile(tile) {
      return !!(tile && !tile.dug && !tile.unbreakable);
    }

    setRallyTile(tile) {
      if (!tile || !tile.dug || tile.isRoyal) return false;
      if (this.rallyKey === tile.key) {
        // Re-tap active rally flag to cancel rally
        this.rallyKey = null;
        this.spawnFloatingText(tile.x, tile.y - 14, '集合解除', '#d9b18a');
        this.assignPuppiesToActiveTarget();
        this.emitChange();
        return true;
      }
      this.rallyKey = tile.key;
      this.spawnTapRingParticle(tile.x, tile.y, '#81c784');
      this.spawnFloatingText(tile.x, tile.y - 16, '🐾 集合!', '#a5d6a7');
      if (this.sound) this.sound.playReserve(true);
      this.dispatchDogsToRally();
      this.emitChange();
      return true;
    }

    dispatchDogsToRally() {
      if (!this.rallyKey || this.boars.length > 0) return;
      const targetTile = this.tiles.get(this.rallyKey);
      if (!targetTile || !targetTile.dug) {
        this.rallyKey = null;
        return;
      }
      const getNeighbors = (k) => this.getWalkableNeighborKeys(k);
      for (let i = 0; i < this.puppies.length; i++) {
        const p = this.puppies[i];
        if (this.isDogStuckInBed(p)) continue;
        if (p.capturedByAntId !== null && p.capturedByAntId !== undefined) continue;
        if (!this.isWalkableKey(p.currentKey)) p.currentKey = p.homeBedKey;

        const path = Hex.bfsShortestPath(p.currentKey, new Set([this.rallyKey]), getNeighbors);
        if (path && path.length > 0) {
          const curTile = this.tiles.get(p.currentKey);
          const offCenter = curTile
            ? Math.hypot(p.x - curTile.x, p.y - curTile.y) > 0.24 * HEX_SIZE
            : false;
          p.path = path.length > 1 && offCenter ? path.slice() : path.slice(1);
          p.state = 'rallying';
          this.updateNextWaypoint(p);
        }
      }
    }

    handleHexTap(q, r) {
      if (this.gameOver) return false;
      const k = Hex.key(q, r);
      const tile = this.tiles.get(k);
      if (!tile) return false;

      // Placement modes
      if (this.buildMode === 'bed') {
        if (tile.hasBed && tile.bedDogType === 'shiba') {
          // Tapping an existing Shiba bed tile in "柴犬を増やす" mode spawns a Mameshiba!
          return this.spawnMameshibaAtShibaTile(tile);
        }
        if (this.canPlaceStructureOnTile(tile)) {
          return this.placeBedAndPuppy(tile, 'shiba');
        }
        if (tile.isRoyal) {
          this.kingHappyTimer = 1.4;
          this.spawnHeartParticle(tile.x, tile.y - 12);
          if (this.sound) this.sound.playKingPat();
          return true;
        }
        return false;
      }

      if (this.buildMode === 'kai') {
        if (this.canPlaceStructureOnTile(tile)) {
          return this.placeBedAndPuppy(tile, 'kai');
        }
        if (tile.isRoyal) {
          this.kingHappyTimer = 1.4;
          this.spawnHeartParticle(tile.x, tile.y - 12);
          if (this.sound) this.sound.playKingPat();
          return true;
        }
        return false;
      }

      if (this.buildMode === 'pinscher') {
        if (this.canPlaceStructureOnTile(tile)) {
          return this.placeBedAndPuppy(tile, 'pinscher');
        }
        if (tile.isRoyal) {
          this.kingHappyTimer = 1.4;
          this.spawnHeartParticle(tile.x, tile.y - 12);
          if (this.sound) this.sound.playKingPat();
          return true;
        }
        return false;
      }

      if (this.buildMode === 'storage') {
        if (tile.isRoyal) {
          // Placing/overlaying meat storage onto the Queen converts 10 meat -> +10 ささげる肉ポイント!
          return this.offerMeatStorageToQueen(tile);
        }
        if (this.canPlaceStructureOnTile(tile)) {
          return this.placeMeatStorage(tile);
        }
        return false;
      }

      if (this.buildMode === 'toilet') {
        if (this.canPlaceStructureOnTile(tile)) {
          return this.placeToilet(tile);
        }
        if (tile.isRoyal) {
          this.kingHappyTimer = 1.4;
          this.spawnHeartParticle(tile.x, tile.y - 12);
          if (this.sound) this.sound.playKingPat();
          return true;
        }
        return false;
      }

      // Cute easter egg: tapping the sleeping King Shiba makes it give a cozy heart puff
      if (tile.isRoyal) {
        this.kingHappyTimer = 1.4;
        this.spawnHeartParticle(tile.x, tile.y - 12);
        if (this.sound) this.sound.playKingPat();
        return true;
      }

      // Unbreakable bedrock tiles in Hyena grotto cannot be dug
      if (tile.unbreakable) return false;

      // Normal dig mode: tapping an already-dug tile rallies all dogs to gather there!
      if (tile.dug) {
        return this.setRallyTile(tile);
      }

      if (tile.queued) {
        // Toggle off reservation
        tile.queued = false;
        tile.progress = 0;
        const idx = this.digQueue.indexOf(k);
        if (idx !== -1) this.digQueue.splice(idx, 1);

        if (this.activeTargetKey === k) {
          this.activeTargetKey = null;
          this.assignPuppiesToActiveTarget();
        }
        if (this.sound) this.sound.playReserve(false);
        this.saveState();
        this.emitChange();
        return true;
      }

      if (this.canReserveTile(tile)) {
        this.rallyKey = null; // Queuing a dig tile releases rally so dogs go dig
        tile.queued = true;
        this.digQueue.push(k);
        this.spawnTapRingParticle(tile.x, tile.y, '#ffd54f');
        if (this.sound) this.sound.playReserve(true);

        // If no active target yet, check if this newly queued tile is accessible
        if (!this.activeTargetKey) {
          this.assignPuppiesToActiveTarget();
        } else {
          // Check if an earlier-in-queue tile is still active; keep current active target
          // unless it somehow became invalid.
          const activeTile = this.tiles.get(this.activeTargetKey);
          if (!activeTile || activeTile.dug || !activeTile.queued) {
            this.assignPuppiesToActiveTarget();
          }
        }
        this.saveState();
        this.emitChange();
        return true;
      }

      return false;
    }

    /**
     * Find the first queued tile in FIFO order that is currently adjacent to
     * at least one walkable dug tile.
     */
    findNextAccessibleQueuedKey() {
      for (let i = 0; i < this.digQueue.length; i++) {
        const k = this.digQueue[i];
        const tile = this.tiles.get(k);
        if (!tile || tile.dug || !tile.queued) continue;
        const adj = this.getAccessibleDugNeighbors(tile);
        if (adj.length > 0) {
          return k;
        }
      }
      return null;
    }

    /**
     * Assign all 6 puppies to converge on the active dig target via BFS.
     */
    assignPuppiesToActiveTarget() {
      // Combat takes priority whenever a Wild Boar is active
      if (this.boars.length > 0) {
        this.activeTargetKey = null;
        return;
      }

      const targetKey = this.findNextAccessibleQueuedKey();
      this.activeTargetKey = targetKey;

      if (!targetKey) {
        // Release digging puppies back to relaxed wandering
        for (let i = 0; i < this.puppies.length; i++) {
          const p = this.puppies[i];
          if (p.state === 'goingToDig' || p.state === 'digging') {
            p.state = 'idle';
            p.path = [];
            p.digTargetKey = null;
            p.digStandKey = null;
            p.idleTimer = 0.25 + Math.random() * 0.9;
          }
        }
        return;
      }

      const targetTile = this.tiles.get(targetKey);
      const standKeys = this.getAccessibleDugNeighbors(targetTile);
      if (standKeys.length === 0) {
        this.activeTargetKey = null;
        return;
      }

      const getNeighbors = (k) => this.getWalkableNeighborKeys(k);
      // Track how many puppies are assigned to each stand tile so they spread around nicely
      const standBuckets = new Map();
      standKeys.forEach((sk) => standBuckets.set(sk, []));

      for (let i = 0; i < this.puppies.length; i++) {
        const p = this.puppies[i];
        // Dogs whose bed has 3 poop refuse to leave their bed
        if (this.isDogStuckInBed(p)) {
          p.state = 'bedStuck';
          p.path = [];
          continue;
        }
        // Ensure currentKey is always a valid walkable hex
        if (!this.isWalkableKey(p.currentKey)) {
          p.currentKey = p.homeBedKey;
        }

        const distMap = Hex.bfsDistances(p.currentKey, getNeighbors);

        // Pick best standKey: prioritize short distance + gentle spreading across adjacent sides
        let bestStand = null;
        let bestScore = Infinity;
        for (let j = 0; j < standKeys.length; j++) {
          const sk = standKeys[j];
          const d = distMap.get(sk);
          if (d === undefined) continue;
          const load = standBuckets.get(sk).length;
          // Small load penalty (0.65 steps per puppy) balances spreading with shortest path
          const score = d + load * 0.65;
          if (score < bestScore) {
            bestScore = score;
            bestStand = sk;
          }
        }

        if (!bestStand) continue;
        standBuckets.get(bestStand).push(p);
      }

      // Compute exact non-overlapping digging positions along the shared edge facing targetTile
      standBuckets.forEach((group, standKey) => {
        const standTile = this.tiles.get(standKey);
        const dx = targetTile.x - standTile.x;
        const dy = targetTile.y - standTile.y;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        // Perpendicular vector along the shared edge
        const px = -uy;
        const py = ux;

        const count = group.length;
        for (let idx = 0; idx < count; idx++) {
          const p = group[idx];
          // Arrange in 1 or 2 cozy rows inside standTile facing targetTile,
          // strictly within safe inner hex bounds so puppies never clip into walls.
          let forwardDist = 0.42 * HEX_SIZE;
          let lateral = 0;

          if (count === 1) {
            forwardDist = 0.44 * HEX_SIZE;
            lateral = 0;
          } else if (count <= 3) {
            const t = (idx / (count - 1)) * 2 - 1; // -1 .. +1
            forwardDist = 0.42 * HEX_SIZE;
            lateral = t * 0.28 * HEX_SIZE;
          } else if (count <= 6) {
            // 4 to 6 puppies on a single adjacent hex: 2 cozy rows (front row 3, back row rest)
            const frontCount = 3;
            if (idx < frontCount) {
              const t = (idx / (frontCount - 1)) * 2 - 1;
              forwardDist = 0.44 * HEX_SIZE;
              lateral = t * 0.30 * HEX_SIZE;
            } else {
              const backIdx = idx - frontCount;
              const backCount = count - frontCount;
              const t = backCount === 1 ? 0 : (backIdx / (backCount - 1)) * 2 - 1;
              forwardDist = 0.06 * HEX_SIZE;
              lateral = t * 0.28 * HEX_SIZE;
            }
          } else {
            // 7+ puppies sharing a single adjacent hex: front 3 + back 3 + compact inner cluster
            if (idx < 3) {
              const t = (idx / 2) * 2 - 1;
              forwardDist = 0.44 * HEX_SIZE;
              lateral = t * 0.30 * HEX_SIZE;
            } else if (idx < 6) {
              const t = ((idx - 3) / 2) * 2 - 1;
              forwardDist = 0.12 * HEX_SIZE;
              lateral = t * 0.30 * HEX_SIZE;
            } else {
              const extraIdx = idx - 6;
              const extraCount = count - 6;
              const ang = (Math.PI * 2 * extraIdx) / Math.max(1, extraCount);
              const rad = Math.min(0.26, 0.12 + extraCount * 0.02) * HEX_SIZE;
              forwardDist = -0.14 * HEX_SIZE + Math.cos(ang) * rad;
              lateral = Math.sin(ang) * rad;
            }
          }

          p.digStandKey = standKey;
          p.digTargetKey = targetKey;
          p.digSlotX = standTile.x + ux * forwardDist + px * lateral;
          p.digSlotY = standTile.y + uy * forwardDist + py * lateral;

          const path = Hex.bfsShortestPath(p.currentKey, new Set([standKey]), getNeighbors);
          if (path && path.length > 0) {
            const curTile = this.tiles.get(p.currentKey);
            const offCenter = curTile
              ? Math.hypot(p.x - curTile.x, p.y - curTile.y) > 0.24 * HEX_SIZE
              : false;
            // Route through current hex center first if off-center (e.g. turning from a digging edge)
            // so the segment never cuts across an adjacent un-dug wall corner.
            p.path = path.length > 1 && offCenter ? path.slice() : path.slice(1);
            p.state = 'goingToDig';
            this.updateNextWaypoint(p);
          }
        }
      });
    }

    updateNextWaypoint(p) {
      if (p.path.length > 0) {
        const nextTile = this.tiles.get(p.path[0]);
        if (nextTile) {
          // Keep transit waypoints close to hex center (<= 0.16 * HEX_SIZE)
          // so the straight segment between adjacent dug hexes NEVER clips a wall corner.
          p.waypointX = nextTile.x + p.offsetX;
          p.waypointY = nextTile.y + p.offsetY;
        }
      } else if (p.state === 'goingToDig') {
        p.waypointX = p.digSlotX;
        p.waypointY = p.digSlotY;
      } else if (p.state === 'rallying' && this.rallyKey) {
        const rt = this.tiles.get(this.rallyKey);
        if (rt) {
          p.waypointX = rt.x + p.offsetX;
          p.waypointY = rt.y + p.offsetY;
        }
      }
    }

    pickWanderDestination(p) {
      const getNeighbors = (k) => this.getWalkableNeighborKeys(k);
      const distMap = Hex.bfsDistances(p.currentKey, getNeighbors);
      const candidates = [];
      distMap.forEach((d, k) => {
        if (k !== p.currentKey) {
          // Slightly favor nearby tiles & home bed so movement looks lively and natural
          const weight = (k === p.homeBedKey ? 2.2 : 1.0) / (1 + d * 0.28);
          candidates.push({ key: k, weight });
        }
      });

      if (candidates.length === 0) return;
      let totalW = 0;
      for (let i = 0; i < candidates.length; i++) totalW += candidates[i].weight;
      let pick = Math.random() * totalW;
      let destKey = candidates[candidates.length - 1].key;
      for (let i = 0; i < candidates.length; i++) {
        pick -= candidates[i].weight;
        if (pick <= 0) {
          destKey = candidates[i].key;
          break;
        }
      }

      const path = Hex.bfsShortestPath(p.currentKey, new Set([destKey]), getNeighbors);
      if (path && path.length > 1) {
        const curTile = this.tiles.get(p.currentKey);
        const offCenter = curTile
          ? Math.hypot(p.x - curTile.x, p.y - curTile.y) > 0.24 * HEX_SIZE
          : false;
        p.path = offCenter ? path.slice() : path.slice(1);
        p.state = 'walking';
        this.updateNextWaypoint(p);
      }
    }

    update(dt) {
      if (this.gameOver) return;
      const clampedDt = Math.min(dt, 0.1);
      this.time += clampedDt;

      if (this.kingHappyTimer > 0) {
        this.kingHappyTimer = Math.max(0, this.kingHappyTimer - clampedDt);
      }
      if (this.queenHurtTimer > 0) {
        this.queenHurtTimer = Math.max(0, this.queenHurtTimer - clampedDt);
      }

      // Gentle sleeping Zzz above the King Shiba
      if (this.time >= this.nextZzzTime) {
        this.nextZzzTime = this.time + 2.4 + Math.random() * 1.4;
        this.spawnZzzParticle(10, -14);
      }

      // Fade newly-dug pop animation
      for (let i = 0; i < this.tileList.length; i++) {
        const t = this.tileList[i];
        if (t.justDugAnim > 0) {
          t.justDugAnim = Math.max(0, t.justDugAnim - clampedDt * 2.2);
        }
        if (t.digPulse > 0) {
          t.digPulse = Math.max(0, t.digPulse - clampedDt * 3.5);
        }
      }

      // Ensure an active target is assigned if any queued tile is accessible (and no boars/rally active)
      if (this.boars.length === 0 && !this.rallyKey && !this.activeTargetKey && this.digQueue.length > 0) {
        const nextKey = this.findNextAccessibleQueuedKey();
        if (nextKey) {
          this.assignPuppiesToActiveTarget();
        }
      }

      // Challenge Mode ("ハイエナの襲来"): 5-minute countdown + 1-minute warning + escalating waves
      if (this.gameMode === 'akayama' && !this.gameClear) {
        this.updateAkayamaRaidTimer(clampedDt);
      }

      // Update Wild Boar, Bear Boss & Akayama Ant enemies
      if (this.boars.length > 0) {
        this.updateBoars(clampedDt);
      }

      // Process dog bed revivals & 3-minute abduction lockouts
      this.updateBedRevivals(clampedDt);

      // Update Mameshiba cleaners & Toilet purification
      this.updateMameshibas(clampedDt);
      this.updateToilets(clampedDt);

      // Update puppies
      let activeDiggers = 0;
      const activeTargetTile = this.boars.length === 0 && this.activeTargetKey
        ? this.tiles.get(this.activeTargetKey)
        : null;

      for (let i = 0; i < this.puppies.length; i++) {
        const p = this.puppies[i];
        if (p.hurtTimer > 0) p.hurtTimer = Math.max(0, p.hurtTimer - clampedDt);
        if (p.attackLunge > 0) p.attackLunge = Math.max(0, p.attackLunge - clampedDt * 5.5);

        // Carried in an Akayama Ant's jaws: cannot act until rescued!
        if (p.capturedByAntId !== null && p.capturedByAntId !== undefined) {
          p.path = [];
          continue;
        }

        // Knocked down by Bear's Sweeping Claw (薙ぎ払い): immobile until stun wears off
        if (p.stunTimer > 0) {
          p.stunTimer = Math.max(0, p.stunTimer - clampedDt);
          continue;
        }

        // At 3 poop on its bed, the dog stays glued to its bed and refuses to move/dig/fight
        if (this.isDogStuckInBed(p)) {
          p.state = 'bedStuck';
          p.path = [];
          const home = this.tiles.get(p.homeBedKey);
          if (home) {
            p.x += (home.x - p.x) * Math.min(1, clampedDt * 6);
            p.y += (home.y - p.y) * Math.min(1, clampedDt * 6);
            p.currentKey = home.key;
          }
          continue;
        } else if (p.state === 'bedStuck') {
          p.state = 'idle';
          p.idleTimer = 0.2;
          if (this.boars.length === 0 && this.activeTargetKey) {
            this.assignPuppiesToActiveTarget();
          }
        }

        // Combat priority whenever any boar is active
        if (this.boars.length > 0) {
          p.wagPhase += clampedDt * 14;
          this.updatePuppyCombat(p, clampedDt);
          continue;
        }

        // Return cleanly from combat states once all boars are defeated
        if (p.state === 'chasingBoar' || p.state === 'fightingBoar') {
          p.state = 'idle';
          p.path = [];
          p.targetBoarId = null;
          p.combatGoalKey = null;
          p.idleTimer = 0.25 + Math.random() * 0.7;
        }

        p.wagPhase += clampedDt * (p.state === 'digging' ? 18 : 7.5);

        if (p.state === 'idle') {
          if (this.rallyKey && p.currentKey === this.rallyKey) {
            // Stay calmly assembled at the rally tile
            continue;
          }
          p.idleTimer -= clampedDt;
          if (p.idleTimer <= 0) {
            if (this.rallyKey) {
              this.dispatchDogsToRally();
            } else {
              this.pickWanderDestination(p);
            }
            if (p.state === 'idle') {
              p.idleTimer = 1.0 + Math.random() * 1.5;
            }
          }
        } else if (p.state === 'walking' || p.state === 'goingToDig' || p.state === 'rallying') {
          const speed = p.state === 'goingToDig' || p.state === 'rallying'
            ? PUPPY_DIG_RUSH_SPEED
            : PUPPY_WANDER_SPEED;
          const dx = p.waypointX - p.x;
          const dy = p.waypointY - p.y;
          const dist = Math.hypot(dx, dy);

          if (dist > 0.5) {
            const targetAngle = Math.atan2(dy, dx);
            p.angle = lerpAngle(p.angle, targetAngle, Math.min(1, clampedDt * 14));
          }

          const step = speed * clampedDt;
          p.walkPhase += clampedDt * (p.state === 'goingToDig' ? 16 : 11);

          if (dist <= step) {
            p.x = p.waypointX;
            p.y = p.waypointY;

            if (p.path.length > 0) {
              p.currentKey = p.path.shift();
              if (p.path.length > 0) {
                this.updateNextWaypoint(p);
              } else if (p.state === 'goingToDig') {
                // Now move to exact digging edge slot inside standTile
                p.waypointX = p.digSlotX;
                p.waypointY = p.digSlotY;
                if (Math.hypot(p.waypointX - p.x, p.waypointY - p.y) <= 2) {
                  p.state = 'digging';
                }
              } else {
                p.state = 'idle';
                p.idleTimer = 0.7 + Math.random() * 2.1;
              }
            } else if (p.state === 'goingToDig') {
              p.state = 'digging';
            } else {
              p.state = 'idle';
              p.idleTimer = 0.7 + Math.random() * 2.1;
            }
          } else {
            p.x += (dx / dist) * step;
            p.y += (dy / dist) * step;
            // Keep currentKey synced to whichever walkable hex the puppy is actually inside
            const curAxial = Hex.pixelToAxial(p.x, p.y, HEX_SIZE);
            const curKey = Hex.key(curAxial.q, curAxial.r);
            if (this.isWalkableKey(curKey)) {
              p.currentKey = curKey;
            }
          }
        } else if (p.state === 'digging') {
          if (!activeTargetTile || p.digTargetKey !== this.activeTargetKey) {
            p.state = 'idle';
            p.idleTimer = 0.2;
            continue;
          }

          activeDiggers++;
          p.digPhase += clampedDt * 18;

          // Face the dirt tile being dug
          const faceAngle = Math.atan2(activeTargetTile.y - p.y, activeTargetTile.x - p.x);
          p.angle = lerpAngle(p.angle, faceAngle, Math.min(1, clampedDt * 18));

          // Spawn cute flying soil clods while digging
          p.scratchParticleTimer -= clampedDt;
          if (p.scratchParticleTimer <= 0) {
            p.scratchParticleTimer = 0.14 + Math.random() * 0.16;
            this.spawnDirtScratchParticle(p, activeTargetTile);
            if (this.sound) this.sound.playScratch();
          }
        }
      }

      // Advance digging progress proportional to number of puppies actively digging
      if (activeTargetTile && activeDiggers > 0) {
        activeTargetTile.progress += activeDiggers * DIG_RATE_PER_PUPPY * clampedDt;
        activeTargetTile.digPulse = 1;

        if (activeTargetTile.progress >= 1) {
          this.completeDig(activeTargetTile);
        }
      }

      // Update particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.age += clampedDt;
        if (pt.age >= pt.life) {
          this.particles.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * clampedDt;
        pt.y += pt.vy * clampedDt;
        pt.vy += (pt.gravity || 0) * clampedDt;
      }
    }

    findNearestBoar(x, y) {
      let best = null;
      let bestDist = Infinity;
      for (let i = 0; i < this.boars.length; i++) {
        const b = this.boars[i];
        if (b.hp <= 0) continue;
        const d = Math.hypot(b.x - x, b.y - y);
        if (d < bestDist) {
          bestDist = d;
          best = b;
        }
      }
      return best;
    }

    updateAkayamaRaidTimer(dt) {
      this.raidTimer -= dt;

      if (!this.raidWarningTriggered && this.raidTimer <= AKAYAMA_WARNING_LEAD && this.raidTimer > 0) {
        this.raidWarningTriggered = true;
        if (this.sound) this.sound.playRaidWarning();
        this.emitChange();
      }

      if (this.raidTimer <= 0) {
        this.spawnAkayamaWave();
        return;
      }

      // Emit lightweight HUD refresh once per second for the countdown clock
      const sec = Math.ceil(this.raidTimer);
      if (sec !== this._lastHudSecond) {
        this._lastHudSecond = sec;
        this.emitChange();
      }
    }

    findDogById(id) {
      for (let i = 0; i < this.puppies.length; i++) {
        if (this.puppies[i].id === id) return this.puppies[i];
      }
      return null;
    }

    updateBoars(dt) {
      const getNeighbors = (k) => this.getWalkableNeighborKeys(k);

      for (let i = this.boars.length - 1; i >= 0; i--) {
        const b = this.boars[i];
        if (b.hp <= 0) continue;

        if (b.hurtTimer > 0) b.hurtTimer = Math.max(0, b.hurtTimer - dt);
        if (b.attackLunge > 0) b.attackLunge = Math.max(0, b.attackLunge - dt * 4.5);
        if (b.sweepAnim > 0) b.sweepAnim = Math.max(0, b.sweepAnim - dt * 2.4);

        if (b.kind === 'akayama') {
          this.updateAkayamaAnt(b, dt, getNeighbors);
          continue;
        }

        // Find all living uncaptured dogs currently within melee attack range
        const strikeRange = b.strikeRange || BOAR_STRIKE_RANGE;
        const inRange = [];
        let nearestPuppy = null;
        let nearestDist = Infinity;

        for (let j = 0; j < this.puppies.length; j++) {
          const p = this.puppies[j];
          if (p.capturedByAntId !== null && p.capturedByAntId !== undefined) continue;
          const d = Math.hypot(p.x - b.x, p.y - b.y);
          if (d < nearestDist) {
            nearestDist = d;
            nearestPuppy = p;
          }
          if (d <= strikeRange) {
            inRange.push(p);
          }
        }

        if (inRange.length > 0) {
          const faceTarget = nearestPuppy || inRange[0];
          const faceAngle = Math.atan2(faceTarget.y - b.y, faceTarget.x - b.x);
          b.angle = lerpAngle(b.angle, faceAngle, Math.min(1, dt * 12));

          b.attackTimer -= dt;
          if (b.attackTimer <= 0) {
            b.attackTimer += b.attackInterval || BOAR_ATTACK_INTERVAL;
            // Bear special skill: 1/10 chance on attack to use Sweeping Claw (薙ぎ払い)
            if (b.kind === 'bear' && Math.random() < BEAR_SWEEP_CHANCE) {
              this.executeBearSweep(b);
            } else {
              const victim = inRange[Math.floor(Math.random() * inRange.length)];
              b.angle = Math.atan2(victim.y - b.y, victim.x - b.x);
              b.attackLunge = 1;
              this.damagePuppy(victim, b.attackDamage || BOAR_ATTACK_DAMAGE);
            }
          }
        } else if (nearestPuppy) {
          // Approach nearest dog via walkable-only BFS
          b.attackTimer = Math.max(b.attackTimer, 0.25);
          b.repathTimer -= dt;

          if (b.currentKey !== nearestPuppy.currentKey) {
            if (b.repathTimer <= 0 || b.goalKey !== nearestPuppy.currentKey || b.path.length === 0) {
              const path = Hex.bfsShortestPath(
                b.currentKey,
                new Set([nearestPuppy.currentKey]),
                getNeighbors
              );
              b.repathTimer = 0.35;
              b.goalKey = nearestPuppy.currentKey;
              if (path && path.length > 1) {
                const curTile = this.tiles.get(b.currentKey);
                const offCenter = curTile
                  ? Math.hypot(b.x - curTile.x, b.y - curTile.y) > 0.24 * HEX_SIZE
                  : false;
                b.path = offCenter ? path.slice() : path.slice(1);
                const nextT = this.tiles.get(b.path[0]);
                if (nextT) {
                  b.waypointX = nextT.x;
                  b.waypointY = nextT.y;
                }
              }
            }
            this.stepBoarAlongPath(b, dt);
          } else {
            // Same hex: charge directly toward dog
            const dx = nearestPuppy.x - b.x;
            const dy = nearestPuppy.y - b.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 1) {
              b.angle = lerpAngle(b.angle, Math.atan2(dy, dx), Math.min(1, dt * 12));
              const step = Math.min(dist, (b.moveSpeed || BOAR_MOVE_SPEED) * dt);
              b.x += (dx / dist) * step;
              b.y += (dy / dist) * step;
              b.walkPhase += dt * 12;
            }
          }
        } else {
          // No free dogs left: Boar / Bear marches to Ring-1 and attacks the Queen (HP 1000)!
          this.attackQueenWithEnemy(b, dt, getNeighbors);
        }
      }
    }

    attackQueenWithEnemy(b, dt, getNeighbors) {
      const distToQueen = Math.hypot(b.x, b.y);
      const queenStrikeRange = HEX_SIZE * 1.95;

      if (distToQueen <= queenStrikeRange) {
        b.path = [];
        b.angle = lerpAngle(b.angle, Math.atan2(-b.y, -b.x), Math.min(1, dt * 12));
        b.attackTimer -= dt;
        if (b.attackTimer <= 0) {
          b.attackTimer += b.attackInterval || BOAR_ATTACK_INTERVAL;
          b.attackLunge = 1;
          this.damageQueen(b.attackDamage || BOAR_ATTACK_DAMAGE);
        }
        return;
      }

      // March via BFS toward the nearest walkable Ring-1 tile surrounding the Queen (0,0)
      const ring1Set = new Set(Hex.DIRECTIONS.map((d) => Hex.key(d.q, d.r)).filter((k) => this.isWalkableKey(k)));
      b.repathTimer -= dt;
      if (b.path.length === 0 || b.repathTimer <= 0) {
        const path = Hex.bfsShortestPath(b.currentKey, ring1Set, getNeighbors);
        b.repathTimer = 0.5;
        if (path && path.length > 1) {
          const curTile = this.tiles.get(b.currentKey);
          const offCenter = curTile
            ? Math.hypot(b.x - curTile.x, b.y - curTile.y) > 0.24 * HEX_SIZE
            : false;
          b.path = offCenter ? path.slice() : path.slice(1);
          const nextT = this.tiles.get(b.path[0]);
          if (nextT) {
            b.waypointX = nextT.x;
            b.waypointY = nextT.y;
          }
        }
      }
      if (b.path.length > 0) {
        this.stepBoarAlongPath(b, dt);
      }
    }

    damageQueen(amount) {
      if (this.gameOver) return;
      this.queenHp = Math.max(0, this.queenHp - amount);
      this.queenHurtTimer = 0.28;
      this.spawnCombatHitParticle(0, 0, '#ff5252', 9);
      this.spawnFloatingText(0, -26, `👑 -${amount}`, '#ff5252');
      if (this.sound) this.sound.playBoarHit();

      if (this.queenHp <= 0) {
        this.gameOver = true;
        this.spawnKnockoutBurst(0, 0);
        if (this.sound) this.sound.playBearRoar();
      }
      this.saveState();
      this.emitChange();
    }

    updateAkayamaAnt(ant, dt, getNeighbors) {
      // Keep carried dog positioned right in front of the hyena's jaws
      if (ant.carriedDogId !== null) {
        const carried = this.findDogById(ant.carriedDogId);
        if (carried) {
          carried.x = ant.x + Math.cos(ant.angle) * 14;
          carried.y = ant.y + Math.sin(ant.angle) * 14;
          carried.currentKey = ant.currentKey;
          carried.angle = ant.angle + Math.PI;
        } else {
          ant.carriedDogId = null;
        }
      }

      // --- RETREATING TO THE NEAREST OF THE 3 ROCK SIDE DOORWAYS ---
      if (ant.antState === 'retreating') {
        ant.moveSpeed = ant.carriedDogId !== null ? AKAYAMA_CARRY_SPEED : AKAYAMA_MOVE_SPEED * 0.85;

        const curTile = this.tiles.get(ant.currentKey);
        if (curTile && curTile.isRaidEntrance && Math.hypot(ant.x - curTile.x, ant.y - curTile.y) < 18) {
          this.completeAkayamaAbduction(ant);
          return;
        }

        ant.repathTimer -= dt;
        if (!ant.goalKey || !HYENA_ENTRANCE_KEY_SET.has(ant.goalKey) || ant.path.length === 0 || ant.repathTimer <= 0) {
          const path = Hex.bfsShortestPath(ant.currentKey, HYENA_ENTRANCE_KEY_SET, getNeighbors);
          ant.repathTimer = 0.6;
          if (path && path.length > 0) {
            ant.goalKey = path[path.length - 1];
            const offCenter = curTile
              ? Math.hypot(ant.x - curTile.x, ant.y - curTile.y) > 0.24 * HEX_SIZE
              : false;
            ant.path = path.length > 1 && offCenter ? path.slice() : path.slice(1);
            if (ant.path.length > 0) {
              const nextT = this.tiles.get(ant.path[0]);
              if (nextT) {
                ant.waypointX = nextT.x;
                ant.waypointY = nextT.y;
              }
            } else {
              const exitT = this.tiles.get(ant.goalKey);
              if (exitT) {
                ant.waypointX = exitT.x;
                ant.waypointY = exitT.y;
              }
            }
          }
        }

        if (ant.path.length > 0) {
          this.stepBoarAlongPath(ant, dt);
        } else {
          const exitT = (ant.goalKey && this.tiles.get(ant.goalKey)) || (curTile && curTile.isRaidEntrance ? curTile : null);
          if (!exitT || !exitT.isRaidEntrance) return;
          const dx = exitT.x - ant.x;
          const dy = exitT.y - ant.y;
          const dist = Math.hypot(dx, dy);
          if (dist <= 12) {
            this.completeAkayamaAbduction(ant);
          } else {
            ant.angle = lerpAngle(ant.angle, Math.atan2(dy, dx), Math.min(1, dt * 12));
            ant.x += (dx / dist) * ant.moveSpeed * dt;
            ant.y += (dy / dist) * ant.moveSpeed * dt;
            ant.walkPhase += dt * 14;
          }
        }
        return;
      }

      // --- RAIDING: march inward to steal 40 meat or kidnap a dog ---
      ant.moveSpeed = AKAYAMA_MOVE_SPEED;

      // Check nearby free dogs for combat / grabbing
      const inRange = [];
      let nearestDog = null;
      let nearestDist = Infinity;
      for (let j = 0; j < this.puppies.length; j++) {
        const p = this.puppies[j];
        if (p.capturedByAntId !== null && p.capturedByAntId !== undefined) continue;
        const d = Math.hypot(p.x - ant.x, p.y - ant.y);
        if (d < nearestDist) {
          nearestDist = d;
          nearestDog = p;
        }
        if (d <= AKAYAMA_STRIKE_RANGE) {
          inRange.push(p);
        }
      }

      // Meat Raider checks if it reached a meat storage tile or ring-1 pantry
      const wantsMeat = ant.raidRole === 'meat' && this.meat > 0;
      if (wantsMeat) {
        const curT = this.tiles.get(ant.currentKey);
        const atMeatSource = curT && (curT.hasMeatStorage || (this.storageCount === 0 && curT.dist === 1));
        if (atMeatSource && this.meat > 0) {
          const stolen = Math.min(AKAYAMA_MEAT_STEAL, this.meat);
          this.meat -= stolen;
          ant.carriedMeat = stolen;
          ant.antState = 'retreating';
          ant.path = [];
          ant.goalKey = null;
          this.spawnFloatingText(ant.x, ant.y - 18, `-${stolen}肉 奪われた!`, '#ff8a80');
          if (this.sound) this.sound.playBoarHit();
          this.saveState();
          this.emitChange();
          return;
        }
      }

      // If fighting dogs in melee range: attack for 30 damage/sec, and Dog Raiders grab a dog!
      if (inRange.length > 0 && !wantsMeat) {
        const face = nearestDog || inRange[0];
        ant.angle = lerpAngle(ant.angle, Math.atan2(face.y - ant.y, face.x - ant.x), Math.min(1, dt * 12));

        ant.grabTimer -= dt;
        // Grab a dog into mandibles once grabTimer expires (or a dog is weakened <= 50% HP)
        const weakDog = inRange.find((d) => d.hp <= d.maxHp * 0.55);
        if (ant.grabTimer <= 0 || weakDog) {
          const grabbed = weakDog || inRange[Math.floor(Math.random() * inRange.length)];
          grabbed.capturedByAntId = ant.id;
          grabbed.path = [];
          ant.carriedDogId = grabbed.id;
          ant.antState = 'retreating';
          ant.path = [];
          ant.goalKey = null;
          this.spawnFloatingText(grabbed.x, grabbed.y - 18, '仲間が連れ去られる!!', '#ff7043');
          if (this.sound) this.sound.playBoarHit();
          return;
        }

        ant.attackTimer -= dt;
        if (ant.attackTimer <= 0) {
          ant.attackTimer += AKAYAMA_ATTACK_INTERVAL;
          const victim = inRange[Math.floor(Math.random() * inRange.length)];
          ant.angle = Math.atan2(victim.y - ant.y, victim.x - ant.x);
          ant.attackLunge = 1;
          this.damagePuppy(victim, AKAYAMA_ATTACK_DAMAGE);
        }
        return;
      }

      // Meat Raider in melee still bites back while marching toward meat!
      if (inRange.length > 0 && wantsMeat) {
        ant.attackTimer -= dt;
        if (ant.attackTimer <= 0) {
          ant.attackTimer += AKAYAMA_ATTACK_INTERVAL;
          const victim = inRange[Math.floor(Math.random() * inRange.length)];
          ant.attackLunge = 1;
          this.damagePuppy(victim, AKAYAMA_ATTACK_DAMAGE);
        }
      }

      // Choose navigation goal: meat source (if meat raider) or nearest free dog (or ring 1)
      let targetKey = null;
      if (wantsMeat) {
        const distMap = Hex.bfsDistances(ant.currentKey, getNeighbors);
        let bestD = Infinity;
        for (let t = 0; t < this.tileList.length; t++) {
          const tile = this.tileList[t];
          if (this.storageCount > 0 ? tile.hasMeatStorage : tile.dist === 1 && tile.dug) {
            const d = distMap.get(tile.key);
            if (d !== undefined && d < bestD) {
              bestD = d;
              targetKey = tile.key;
            }
          }
        }
      } else if (nearestDog) {
        targetKey = nearestDog.currentKey;
      } else {
        // No free dogs left: Hyena attacks the Queen (HP 1000)!
        this.attackQueenWithEnemy(ant, dt, getNeighbors);
        return;
      }

      if (!targetKey) return;

      ant.repathTimer -= dt;
      if (ant.currentKey !== targetKey) {
        if (ant.goalKey !== targetKey || ant.path.length === 0 || ant.repathTimer <= 0) {
          const path = Hex.bfsShortestPath(ant.currentKey, new Set([targetKey]), getNeighbors);
          ant.goalKey = targetKey;
          ant.repathTimer = 0.4;
          if (path && path.length > 1) {
            const curTile = this.tiles.get(ant.currentKey);
            const offCenter = curTile
              ? Math.hypot(ant.x - curTile.x, ant.y - curTile.y) > 0.24 * HEX_SIZE
              : false;
            ant.path = offCenter ? path.slice() : path.slice(1);
            const nextT = this.tiles.get(ant.path[0]);
            if (nextT) {
              ant.waypointX = nextT.x;
              ant.waypointY = nextT.y;
            }
          }
        }
        this.stepBoarAlongPath(ant, dt);
      } else if (nearestDog && !wantsMeat) {
        const dx = nearestDog.x - ant.x;
        const dy = nearestDog.y - ant.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1) {
          ant.angle = lerpAngle(ant.angle, Math.atan2(dy, dx), Math.min(1, dt * 12));
          const step = Math.min(dist, ant.moveSpeed * dt);
          ant.x += (dx / dist) * step;
          ant.y += (dy / dist) * step;
          ant.walkPhase += dt * 14;
        }
      }
    }

    completeAkayamaAbduction(ant) {
      const idx = this.boars.indexOf(ant);
      if (idx !== -1) this.boars.splice(idx, 1);

      // If carrying a dog, abduct it and lock its home bed slot for 3 minutes (180s)!
      if (ant.carriedDogId !== null) {
        const dog = this.findDogById(ant.carriedDogId);
        if (dog) {
          const pIdx = this.puppies.indexOf(dog);
          if (pIdx !== -1) this.puppies.splice(pIdx, 1);

          const homeTile = this.tiles.get(dog.homeBedKey);
          if (homeTile && homeTile.hasBed && Array.isArray(homeTile.bedSlots)) {
            const slotIdx = Math.min(homeTile.bedSlots.length - 1, Math.max(0, dog.bedSlotIndex || 0));
            const slot = homeTile.bedSlots[slotIdx];
            if (slot) {
              slot.status = 'locked';
              slot.reviveProgress = 0;
              slot.lockTimer = AKAYAMA_ABDUCT_LOCK_SEC;
            }
            this.spawnFloatingText(homeTile.x, homeTile.y - 18, '連れ去られた… (3分間復活不能)', '#ff5252');
          }
        }
        ant.carriedDogId = null;
      }

      if (ant.carriedMeat > 0) {
        this.spawnFloatingText(ant.x, ant.y - 18, `${ant.carriedMeat}肉 持ち去られた…`, '#ff8a80');
        ant.carriedMeat = 0;
      }

      if (this.boars.length === 0) {
        this.assignPuppiesToActiveTarget();
        this.checkGameClear();
      }
      this.saveState();
      this.emitChange();
    }

    executeBearSweep(bear) {
      bear.attackLunge = 1;
      bear.sweepAnim = 1;
      this.spawnSweepWaveParticle(bear.x, bear.y);
      this.spawnFloatingText(bear.x, bear.y - 28, '薙ぎ払い!!', '#ff7043');
      if (this.sound) this.sound.playBearSweep();

      const bearTile = this.tiles.get(bear.currentKey);
      // Snapshot array since damagePuppy may splice defeated dogs
      const targets = this.puppies.slice();
      for (let i = 0; i < targets.length; i++) {
        const p = targets[i];
        if (p.capturedByAntId !== null && p.capturedByAntId !== undefined) continue;
        const dogTile = this.tiles.get(p.currentKey);
        const hexDist = bearTile && dogTile
          ? Hex.distance(bearTile.q, bearTile.r, dogTile.q, dogTile.r)
          : 99;
        const pixDist = Math.hypot(p.x - bear.x, p.y - bear.y);

        // Hits all dogs in nearby tiles (same or adjacent hex, or within sweep radius)
        if (hexDist <= 1 || pixDist <= BEAR_SWEEP_RADIUS) {
          this.damagePuppy(p, BEAR_SWEEP_DAMAGE);
          // If still alive after taking 50 damage:
          // Shiba gets knocked down for 3 seconds; Kai Ken resists knockdown!
          if (p.hp > 0) {
            if (p.dogType === 'kai') {
              this.spawnFloatingText(p.x, p.y - 14, '耐えた!', '#a8c7fa');
            } else {
              p.stunTimer = Math.max(p.stunTimer || 0, BEAR_SWEEP_STUN_SEC);
              p.path = [];
            }
          }
        }
      }
    }

    stepBoarAlongPath(b, dt) {
      if (b.path.length === 0) return;
      const dx = b.waypointX - b.x;
      const dy = b.waypointY - b.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.5) {
        b.angle = lerpAngle(b.angle, Math.atan2(dy, dx), Math.min(1, dt * 12));
      }
      const step = (b.moveSpeed || BOAR_MOVE_SPEED) * dt;
      b.walkPhase += dt * 12;
      if (dist <= step) {
        b.x = b.waypointX;
        b.y = b.waypointY;
        b.currentKey = b.path.shift();
        if (b.path.length > 0) {
          const nextT = this.tiles.get(b.path[0]);
          if (nextT) {
            b.waypointX = nextT.x;
            b.waypointY = nextT.y;
          }
        }
      } else {
        b.x += (dx / dist) * step;
        b.y += (dy / dist) * step;
        const curAxial = Hex.pixelToAxial(b.x, b.y, HEX_SIZE);
        const curKey = Hex.key(curAxial.q, curAxial.r);
        if (this.isWalkableKey(curKey)) {
          b.currentKey = curKey;
        }
      }
    }

    updatePuppyCombat(p, dt) {
      const boar = this.findNearestBoar(p.x, p.y);
      if (!boar) return;

      const dToBoar = Math.hypot(boar.x - p.x, boar.y - p.y);

      if (dToBoar <= COMBAT_ENGAGE_DIST) {
        p.state = 'fightingBoar';
        p.path = [];

        // Keep slight personal spacing around boar while staying inside walkable dug tiles
        const desiredDist = 20;
        if (dToBoar > desiredDist + 4) {
          const ang = Math.atan2(boar.y - p.y, boar.x - p.x);
          const nx = p.x + Math.cos(ang) * PUPPY_COMBAT_SPEED * 0.55 * dt;
          const ny = p.y + Math.sin(ang) * PUPPY_COMBAT_SPEED * 0.55 * dt;
          const ax = Hex.pixelToAxial(nx, ny, HEX_SIZE);
          const nk = Hex.key(ax.q, ax.r);
          if (this.isWalkableKey(nk)) {
            p.x = nx;
            p.y = ny;
            p.currentKey = nk;
          }
        }

        const faceAngle = Math.atan2(boar.y - p.y, boar.x - p.x);
        p.angle = lerpAngle(p.angle, faceAngle, Math.min(1, dt * 18));

        // Deal baseAttack * (0.7 if 2 poop on bed, else 1.0) every 1.0 second
        p.attackTimer -= dt;
        if (p.attackTimer <= 0) {
          p.attackTimer += p.attackInterval || SHIBA_ATTACK_INTERVAL;
          p.attackLunge = 1;
          this.damageBoar(boar, this.getDogAttackDamage(p), p);
        }
        return;
      }

      // Chase the boar strictly through dug hexes via BFS
      p.state = 'chasingBoar';
      const getNeighbors = (k) => this.getWalkableNeighborKeys(k);

      if (p.currentKey !== boar.currentKey) {
        if (p.targetBoarId !== boar.id || p.combatGoalKey !== boar.currentKey || p.path.length === 0) {
          const path = Hex.bfsShortestPath(p.currentKey, new Set([boar.currentKey]), getNeighbors);
          p.targetBoarId = boar.id;
          p.combatGoalKey = boar.currentKey;
          if (path && path.length > 0) {
            const curTile = this.tiles.get(p.currentKey);
            const offCenter = curTile
              ? Math.hypot(p.x - curTile.x, p.y - curTile.y) > 0.24 * HEX_SIZE
              : false;
            p.path = path.length > 1 && offCenter ? path.slice() : path.slice(1);
            this.updateNextWaypoint(p);
          }
        }

        if (p.path.length > 0) {
          const dx = p.waypointX - p.x;
          const dy = p.waypointY - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.5) {
            p.angle = lerpAngle(p.angle, Math.atan2(dy, dx), Math.min(1, dt * 15));
          }
          const step = PUPPY_COMBAT_SPEED * dt;
          p.walkPhase += dt * 17;
          if (dist <= step) {
            p.x = p.waypointX;
            p.y = p.waypointY;
            p.currentKey = p.path.shift();
            if (p.path.length > 0) {
              this.updateNextWaypoint(p);
            }
          } else {
            p.x += (dx / dist) * step;
            p.y += (dy / dist) * step;
            const curAxial = Hex.pixelToAxial(p.x, p.y, HEX_SIZE);
            const curKey = Hex.key(curAxial.q, curAxial.r);
            if (this.isWalkableKey(curKey)) {
              p.currentKey = curKey;
            }
          }
        }
      } else {
        // Same hex as boar: rush straight to engagement distance
        const dx = boar.x - p.x;
        const dy = boar.y - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        p.angle = lerpAngle(p.angle, Math.atan2(dy, dx), Math.min(1, dt * 16));
        const step = Math.min(dist, PUPPY_COMBAT_SPEED * dt);
        p.x += (dx / dist) * step;
        p.y += (dy / dist) * step;
        p.walkPhase += dt * 17;
      }
    }

    updateBedRevivals(dt) {
      let anyReviving = false;
      let anyWaiting = false;
      let minWaitCost = Infinity;
      let stateChanged = false;

      for (let i = 0; i < this.tileList.length; i++) {
        const tile = this.tileList[i];
        if (!tile.hasBed || !Array.isArray(tile.bedSlots)) continue;

        const reviveCost = this.getBedReviveCost(tile);
        const dogType = tile.bedDogType || 'shiba';

        for (let s = 0; s < tile.bedSlots.length; s++) {
          const slot = tile.bedSlots[s];
          if (slot.status === 'locked') {
            slot.lockTimer = Math.max(0, (slot.lockTimer || 0) - dt);
            if (slot.lockTimer <= 0) {
              slot.status = 'waiting';
              slot.reviveProgress = 0;
              this.spawnFloatingText(tile.x, tile.y - 16, '寝床の封鎖解除!', '#ffe082');
              stateChanged = true;
            }
            continue;
          }
          if (slot.status === 'waiting') {
            if (this.meat >= reviveCost) {
              this.meat -= reviveCost;
              slot.status = 'reviving';
              slot.reviveProgress = 0;
              this.spawnFloatingText(tile.x, tile.y - 14, `-${reviveCost} 肉`, '#ffd54f');
              anyReviving = true;
              stateChanged = true;
            } else {
              anyWaiting = true;
              if (reviveCost < minWaitCost) minWaitCost = reviveCost;
            }
          } else if (slot.status === 'reviving') {
            anyReviving = true;
            slot.reviveProgress += dt / SHIBA_REVIVE_DURATION;
            if (slot.reviveProgress >= 1) {
              slot.status = 'alive';
              slot.reviveProgress = 0;
              // Every revival adds +1 poop to that dog's bed (max 3)
              tile.poopCount = Math.min(MAX_BED_POOP, (tile.poopCount || 0) + 1);
              if (tile.poopCount > 0) this.hasSeenPoop = true;
              this.syncPinscherPoopHp(tile);

              const revived = this.createPuppyOnBed(tile.key, undefined, dogType, s);
              if (dogType !== 'pinscher' && tile.poopCount >= MAX_BED_POOP) {
                revived.state = 'bedStuck';
              }
              this.puppies.push(revived);
              this.spawnTapRingParticle(tile.x, tile.y, '#ffd54f');
              this.spawnHeartParticle(tile.x, tile.y - 10);

              let note = '復活! (+1💩)';
              if (tile.poopCount >= 3) {
                note = dogType === 'pinscher' ? '復活! (💩3 HP半減)' : '復活! (💩3 動けない)';
              } else if (tile.poopCount === 2) {
                note = '復活! (💩2 どんより)';
              }
              this.spawnFloatingText(tile.x, tile.y - 18, note, '#ffe082');
              if (this.sound) this.sound.playSpawnPuppy();
              if (this.boars.length === 0 && this.activeTargetKey) {
                this.assignPuppiesToActiveTarget();
              }
              stateChanged = true;
            }
          }
        }
      }

      // Prevent permanent soft-lock if 0 active (non-stuck) dogs remain and meat < cheapest waiting bed
      let activeDogs = 0;
      for (let i = 0; i < this.puppies.length; i++) {
        const p = this.puppies[i];
        if (p.capturedByAntId !== null && p.capturedByAntId !== undefined) continue;
        if (!this.isDogStuckInBed(p)) activeDogs++;
      }
      if (activeDogs === 0 && !anyReviving && anyWaiting && this.meat < minWaitCost) {
        this.emergencyMeatTimer += dt;
        if (this.emergencyMeatTimer >= 3.0) {
          this.emergencyMeatTimer = 0;
          this.addMeat(minWaitCost, 0, -18);
          stateChanged = true;
        }
      } else {
        this.emergencyMeatTimer = 0;
      }

      if (stateChanged) {
        this.saveState();
        this.emitChange();
      }
    }

    updateMameshibas(dt) {
      if (this.mameshibas.length === 0) return;
      const getNeighbors = (k) => this.getWalkableNeighborKeys(k);

      // Collect toilets with open capacity (STRICTLY 1 poop max per toilet until purified!)
      const freeToilets = [];
      for (let i = 0; i < this.tileList.length; i++) {
        const t = this.tileList[i];
        if (t.hasToilet && (t.toiletPoop || 0) === 0) freeToilets.push(t);
      }

      // Track beds & toilets already claimed by Mameshibas
      const claimedPerBed = new Map();
      const claimedToilets = new Set();
      for (let i = 0; i < this.mameshibas.length; i++) {
        const m = this.mameshibas[i];
        if (m.state === 'toDirtyBed' && m.targetBedKey) {
          claimedPerBed.set(m.targetBedKey, (claimedPerBed.get(m.targetBedKey) || 0) + 1);
        }
        if (m.carryingPoop && m.state === 'toToilet' && m.targetToiletKey) {
          claimedToilets.add(m.targetToiletKey);
        }
      }

      for (let i = 0; i < this.mameshibas.length; i++) {
        const m = this.mameshibas[i];
        m.wagPhase += dt * (m.carryingPoop ? 15 : 9);

        if (m.carryingPoop) {
          // Only drop into an empty toilet (toiletPoop === 0)! Wait until one finishes purifying.
          const curTarget = m.targetToiletKey ? this.tiles.get(m.targetToiletKey) : null;
          if (!curTarget || !curTarget.hasToilet || (curTarget.toiletPoop || 0) > 0) {
            m.targetToiletKey = null;
            m.state = 'idle';
            m.path = [];
          }

          if (m.state !== 'toToilet') {
            const distMap = Hex.bfsDistances(m.currentKey, getNeighbors);
            let bestToilet = null;
            let bestDist = Infinity;
            for (let t = 0; t < freeToilets.length; t++) {
              const tt = freeToilets[t];
              if (claimedToilets.has(tt.key)) continue;
              const d = distMap.get(tt.key);
              if (d !== undefined && d < bestDist) {
                bestDist = d;
                bestToilet = tt;
              }
            }
            if (bestToilet) {
              const path = Hex.bfsShortestPath(m.currentKey, new Set([bestToilet.key]), getNeighbors);
              m.targetToiletKey = bestToilet.key;
              claimedToilets.add(bestToilet.key);
              m.state = 'toToilet';
              if (path && path.length > 0) {
                const curTile = this.tiles.get(m.currentKey);
                const offCenter = curTile
                  ? Math.hypot(m.x - curTile.x, m.y - curTile.y) > 0.24 * HEX_SIZE
                  : false;
                m.path = path.length > 1 && offCenter ? path.slice() : path.slice(1);
                this.updateMameWaypoint(m);
              }
            }
          }

          if (m.state === 'toToilet') {
            const arrived = this.stepMameAlongPath(m, dt);
            if (arrived) {
              const tt = this.tiles.get(m.targetToiletKey);
              if (tt && tt.hasToilet && (tt.toiletPoop || 0) === 0) {
                tt.toiletPoop = 1;
                tt.toiletProgress = 0;
                m.carryingPoop = false;
                m.targetToiletKey = null;
                m.state = 'idle';
                m.idleTimer = 0.15;
                this.spawnTapRingParticle(tt.x, tt.y, '#4dd0e1');
                this.saveState();
                this.emitChange();
              } else {
                // Another Mameshiba filled it first: wait for next empty toilet
                m.targetToiletKey = null;
                m.state = 'idle';
              }
            }
          }
          continue;
        }

        // Not carrying poop: only clean if at least one empty toilet exists (1 poop max per toilet!)
        if (m.state === 'toDirtyBed') {
          const bt = this.tiles.get(m.targetBedKey);
          if (!bt || !bt.hasBed || bt.poopCount <= 0 || freeToilets.length === 0) {
            m.state = 'idle';
            m.targetBedKey = null;
            m.path = [];
            m.idleTimer = 0.2;
          } else {
            const arrived = this.stepMameAlongPath(m, dt);
            if (arrived) {
              if (bt.poopCount > 0) {
                bt.poopCount -= 1;
                this.syncPinscherPoopHp(bt);
                m.carryingPoop = true;
                m.targetBedKey = null;
                m.state = 'idle';
                this.spawnFloatingText(bt.x, bt.y - 14, '💩回収!', '#80deea');
                if (this.boars.length === 0 && this.activeTargetKey) {
                  this.assignPuppiesToActiveTarget();
                }
                this.saveState();
                this.emitChange();
              } else {
                m.targetBedKey = null;
                m.state = 'idle';
              }
            }
          }
          continue;
        }

        // Try to claim a dirty bed if an empty toilet is available
        if (freeToilets.length > 0) {
          const distMap = Hex.bfsDistances(m.currentKey, getNeighbors);
          let bestBed = null;
          let bestScore = Infinity;
          for (let j = 0; j < this.tileList.length; j++) {
            const bt = this.tileList[j];
            if (!bt.hasBed || bt.poopCount <= 0) continue;
            const claimed = claimedPerBed.get(bt.key) || 0;
            if (claimed >= bt.poopCount) continue;
            const d = distMap.get(bt.key);
            if (d === undefined) continue;
            // Prioritize beds with 3 poop (stuck) > 2 poop (gloom) > 1 poop
            const score = d - bt.poopCount * 6;
            if (score < bestScore) {
              bestScore = score;
              bestBed = bt;
            }
          }

          if (bestBed) {
            const path = Hex.bfsShortestPath(m.currentKey, new Set([bestBed.key]), getNeighbors);
            m.targetBedKey = bestBed.key;
            claimedPerBed.set(bestBed.key, (claimedPerBed.get(bestBed.key) || 0) + 1);
            m.state = 'toDirtyBed';
            if (path && path.length > 0) {
              const curTile = this.tiles.get(m.currentKey);
              const offCenter = curTile
                ? Math.hypot(m.x - curTile.x, m.y - curTile.y) > 0.24 * HEX_SIZE
                : false;
              m.path = path.length > 1 && offCenter ? path.slice() : path.slice(1);
              this.updateMameWaypoint(m);
            }
            continue;
          }
        }

        // Otherwise wander happily near the dug corridors
        if (m.state === 'wandering') {
          const arrived = this.stepMameAlongPath(m, dt);
          if (arrived) {
            m.state = 'idle';
            m.idleTimer = 0.7 + Math.random() * 1.6;
          }
        } else {
          m.idleTimer -= dt;
          if (m.idleTimer <= 0) {
            const distMap = Hex.bfsDistances(m.currentKey, getNeighbors);
            const keys = Array.from(distMap.keys()).filter((k) => k !== m.currentKey);
            if (keys.length > 0) {
              const dest = keys[Math.floor(Math.random() * keys.length)];
              const path = Hex.bfsShortestPath(m.currentKey, new Set([dest]), getNeighbors);
              if (path && path.length > 1) {
                m.path = path.slice(1);
                m.state = 'wandering';
                this.updateMameWaypoint(m);
              }
            }
            if (m.state === 'idle') m.idleTimer = 1.0;
          }
        }
      }
    }

    updateMameWaypoint(m) {
      if (m.path.length > 0) {
        const nt = this.tiles.get(m.path[0]);
        if (nt) {
          m.waypointX = nt.x + m.offsetX;
          m.waypointY = nt.y + m.offsetY;
        }
      } else {
        const ct = this.tiles.get(m.currentKey);
        if (ct) {
          m.waypointX = ct.x;
          m.waypointY = ct.y;
        }
      }
    }

    stepMameAlongPath(m, dt) {
      if (m.path.length === 0) {
        const dx0 = m.waypointX - m.x;
        const dy0 = m.waypointY - m.y;
        if (Math.hypot(dx0, dy0) <= 3) return true;
      }
      const dx = m.waypointX - m.x;
      const dy = m.waypointY - m.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.5) {
        m.angle = lerpAngle(m.angle, Math.atan2(dy, dx), Math.min(1, dt * 15));
      }
      const step = MAMESHIBA_SPEED * dt;
      m.walkPhase += dt * 16;
      if (dist <= step) {
        m.x = m.waypointX;
        m.y = m.waypointY;
        if (m.path.length > 0) {
          m.currentKey = m.path.shift();
          if (m.path.length > 0) {
            this.updateMameWaypoint(m);
            return false;
          }
        }
        return true;
      }
      m.x += (dx / dist) * step;
      m.y += (dy / dist) * step;
      const ax = Hex.pixelToAxial(m.x, m.y, HEX_SIZE);
      const nk = Hex.key(ax.q, ax.r);
      if (this.isWalkableKey(nk)) m.currentKey = nk;
      return false;
    }

    updateToilets(dt) {
      let changed = false;
      for (let i = 0; i < this.tileList.length; i++) {
        const tile = this.tileList[i];
        if (!tile.hasToilet) continue;
        if (tile.toiletPoop > 0) {
          tile.toiletProgress += dt / TOILET_PURIFY_DURATION;
          if (tile.toiletProgress >= 1) {
            tile.toiletProgress = 0;
            tile.toiletPoop = Math.max(0, tile.toiletPoop - 1);
            this.spawnCombatHitParticle(tile.x, tile.y, '#80deea', 8);
            this.spawnFloatingText(tile.x, tile.y - 16, '✨浄化!', '#80deea');
            if (this.sound) this.sound.playPurify();
            changed = true;
          }
        } else {
          tile.toiletProgress = 0;
        }
      }
      if (changed) {
        this.saveState();
        this.emitChange();
      }
    }

    damagePuppy(puppy, amount) {
      puppy.hp -= amount;
      puppy.hurtTimer = 0.26;
      this.spawnCombatHitParticle(puppy.x, puppy.y, '#ff5252', 7);
      if (this.sound) this.sound.playBoarHit();

      if (puppy.hp <= 0) {
        const idx = this.puppies.indexOf(puppy);
        if (idx !== -1) this.puppies.splice(idx, 1);

        // Keep the defeated dog's bed so its slot can revive (10 Shiba / 15 Kai / 4 Pinscher)
        const homeTile = this.tiles.get(puppy.homeBedKey);
        if (homeTile && homeTile.hasBed && Array.isArray(homeTile.bedSlots)) {
          const slotIdx = Math.min(homeTile.bedSlots.length - 1, Math.max(0, puppy.bedSlotIndex || 0));
          const slot = homeTile.bedSlots[slotIdx];
          if (slot) {
            const reviveCost = this.getBedReviveCost(homeTile);
            if (this.meat >= reviveCost) {
              this.meat -= reviveCost;
              slot.status = 'reviving';
              slot.reviveProgress = 0;
              this.spawnFloatingText(homeTile.x, homeTile.y - 14, `-${reviveCost} 肉 (復活中)`, '#ffd54f');
            } else {
              slot.status = 'waiting';
              slot.reviveProgress = 0;
            }
          }
        }

        this.spawnKnockoutBurst(puppy.x, puppy.y);
        this.saveState();
        this.emitChange();
      }
    }

    damageBoar(boar, amount, attacker) {
      boar.hp = Math.max(0, boar.hp - amount);
      boar.hurtTimer = 0.16;
      const mx = (boar.x + attacker.x) * 0.5;
      const my = (boar.y + attacker.y) * 0.5;
      this.spawnCombatHitParticle(mx, my, '#ffe066', 4);
      if (this.sound) this.sound.playShibaBite();

      if (boar.hp <= 0) {
        this.defeatBoar(boar);
      }
    }

    defeatBoar(boar) {
      const idx = this.boars.indexOf(boar);
      if (idx !== -1) this.boars.splice(idx, 1);

      if (boar.kind === 'akayama') {
        // Rescue any kidnapped dog carried by this Akayama Ant!
        if (boar.carriedDogId !== null) {
          const rescued = this.findDogById(boar.carriedDogId);
          if (rescued) {
            rescued.capturedByAntId = null;
            rescued.x = boar.x;
            rescued.y = boar.y;
            rescued.currentKey = boar.currentKey;
            rescued.state = 'idle';
            rescued.path = [];
            this.spawnHeartParticle(rescued.x, rescued.y - 12);
            this.spawnFloatingText(rescued.x, rescued.y - 20, '仲間を救助!!', '#80deea');
          }
          boar.carriedDogId = null;
        }
        // Recover any stolen meat!
        if (boar.carriedMeat > 0) {
          this.addMeat(boar.carriedMeat, boar.x, boar.y);
          boar.carriedMeat = 0;
        }
      } else {
        // Defeating Boar grants 400 meat; defeating Bear Boss grants 2000 meat (up to storage cap)
        const reward = boar.meatReward || BOAR_MEAT_REWARD;
        this.addMeat(reward, boar.x, boar.y);
      }

      this.spawnDigCompleteBurst(boar.x, boar.y);
      this.spawnTapRingParticle(boar.x, boar.y, '#ffe066');
      if (this.sound) this.sound.playBoarDefeat();

      if (this.boars.length === 0) {
        for (let i = 0; i < this.puppies.length; i++) {
          const p = this.puppies[i];
          if (p.state === 'chasingBoar' || p.state === 'fightingBoar') {
            p.state = 'idle';
            p.path = [];
            p.targetBoarId = null;
            p.combatGoalKey = null;
            p.idleTimer = 0.3 + Math.random() * 0.8;
          }
        }
        this.assignPuppiesToActiveTarget();
        this.checkGameClear();
      }

      this.saveState();
      this.emitChange();
    }

    completeDig(tile) {
      const hadBoar = !!tile.hasBoar;
      const hadBear = !!tile.hasBear;
      const spawnCount = Math.max(1, tile.enemyCount || 1);
      tile.progress = 1;
      tile.dug = true;
      tile.queued = false;
      tile.hasBoar = false;
      tile.hasBear = false;
      tile.enemyCount = 0;
      tile.justDugAnim = 1;

      const idx = this.digQueue.indexOf(tile.key);
      if (idx !== -1) this.digQueue.splice(idx, 1);

      this.recomputeTileFlags();
      this.spawnDigCompleteBurst(tile.x, tile.y);

      if (hadBear) {
        for (let n = 0; n < spawnCount; n++) {
          const b = this.spawnBoarAtTile(tile, undefined, 'bear');
          if (spawnCount > 1) {
            const ang = (Math.PI * 2 * n) / spawnCount;
            b.x = tile.x + Math.cos(ang) * 14;
            b.y = tile.y + Math.sin(ang) * 14;
          }
        }
        this.spawnTapRingParticle(tile.x, tile.y, '#ff5252');
        this.spawnFloatingText(tile.x, tile.y - 24, `🐻 熊 ×${spawnCount} 出現!!`, '#ff8a80');
        if (this.sound) this.sound.playBearRoar();
        this.activeTargetKey = null;
        this.rallyKey = null;
      } else if (hadBoar) {
        for (let n = 0; n < spawnCount; n++) {
          const b = this.spawnBoarAtTile(tile, undefined, 'boar');
          if (spawnCount > 1) {
            const ang = (Math.PI * 2 * n) / spawnCount;
            b.x = tile.x + Math.cos(ang) * Math.min(18, 6 + spawnCount * 1.2);
            b.y = tile.y + Math.sin(ang) * Math.min(18, 6 + spawnCount * 1.2);
          }
        }
        this.spawnTapRingParticle(tile.x, tile.y, '#ff5252');
        if (spawnCount > 1) {
          this.spawnFloatingText(tile.x, tile.y - 22, `🐗 イノシシ ×${spawnCount} 出現!`, '#ffab91');
        }
        if (this.sound) this.sound.playBoarAppear();
        this.activeTargetKey = null;
        this.rallyKey = null;
      } else {
        if (this.sound) this.sound.playDigComplete();
        this.activeTargetKey = null;
        this.assignPuppiesToActiveTarget();
      }

      this.saveState();
      this.emitChange();
    }

    spawnDirtScratchParticle(puppy, targetTile) {
      const dx = targetTile.x - puppy.x;
      const dy = targetTile.y - puppy.y;
      const len = Math.hypot(dx, dy) || 1;
      // Spawn near puppy's front paws
      const sx = puppy.x + (dx / len) * 10;
      const sy = puppy.y + (dy / len) * 10;
      // Kick soil back away from the wall with small scatter
      const backAngle = Math.atan2(-dy, -dx) + (Math.random() - 0.5) * 1.1;
      const spd = 24 + Math.random() * 34;

      this.particles.push({
        type: 'dirt',
        x: sx,
        y: sy,
        vx: Math.cos(backAngle) * spd,
        vy: Math.sin(backAngle) * spd - 14,
        gravity: 95,
        size: 2.2 + Math.random() * 2.4,
        color: Math.random() < 0.5 ? '#c68952' : '#7d5233',
        age: 0,
        life: 0.34 + Math.random() * 0.2,
      });
    }

    spawnDigCompleteBurst(x, y) {
      for (let i = 0; i < 16; i++) {
        const ang = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.25;
        const spd = 35 + Math.random() * 65;
        const isSparkle = i % 3 === 0;
        this.particles.push({
          type: isSparkle ? 'sparkle' : 'dirt',
          x: x + (Math.random() - 0.5) * 14,
          y: y + (Math.random() - 0.5) * 14,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 16,
          gravity: isSparkle ? 20 : 120,
          size: isSparkle ? 4.2 : 3 + Math.random() * 3,
          color: isSparkle ? '#ffe066' : (i % 2 === 0 ? '#c98a55' : '#8b5c3b'),
          age: 0,
          life: 0.45 + Math.random() * 0.28,
        });
      }
    }

    spawnTapRingParticle(x, y, color) {
      this.particles.push({
        type: 'ring',
        x,
        y,
        vx: 0,
        vy: 0,
        size: HEX_SIZE * 0.55,
        color,
        age: 0,
        life: 0.35,
      });
    }

    spawnZzzParticle(x, y) {
      this.particles.push({
        type: 'zzz',
        x,
        y,
        vx: 6 + Math.random() * 4,
        vy: -14,
        gravity: 0,
        size: 11,
        color: '#fff3d6',
        age: 0,
        life: 1.9,
      });
    }

    spawnHeartParticle(x, y) {
      this.particles.push({
        type: 'heart',
        x,
        y,
        vx: (Math.random() - 0.5) * 8,
        vy: -24,
        gravity: 0,
        size: 12,
        color: '#ff7b89',
        age: 0,
        life: 1.15,
      });
    }

    spawnCombatHitParticle(x, y, color, count) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 28 + Math.random() * 52;
        this.particles.push({
          type: 'sparkle',
          x: x + (Math.random() - 0.5) * 6,
          y: y + (Math.random() - 0.5) * 6,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 8,
          gravity: 35,
          size: 3.5 + Math.random() * 2.5,
          color,
          age: 0,
          life: 0.28 + Math.random() * 0.16,
        });
      }
    }

    spawnKnockoutBurst(x, y) {
      for (let i = 0; i < 10; i++) {
        const ang = (Math.PI * 2 * i) / 10;
        const spd = 24 + Math.random() * 34;
        this.particles.push({
          type: 'sparkle',
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 16,
          gravity: 40,
          size: 4.5,
          color: i % 2 === 0 ? '#ffd54f' : '#fff3df',
          age: 0,
          life: 0.55,
        });
      }
    }

    spawnFloatingText(x, y, text, color) {
      this.particles.push({
        type: 'text',
        x,
        y,
        text,
        vx: 0,
        vy: -24,
        gravity: 0,
        size: 12,
        color: color || '#ffe066',
        age: 0,
        life: 1.35,
      });
    }

    spawnSweepWaveParticle(x, y) {
      this.particles.push({
        type: 'sweep',
        x,
        y,
        vx: 0,
        vy: 0,
        size: BEAR_SWEEP_RADIUS,
        color: '#ff6e40',
        age: 0,
        life: 0.45,
      });
    }

    saveState() {
      try {
        const dugKeys = [];
        const beds = [];
        const storageKeys = [];
        const toilets = [];
        const brokenBoars = [];
        const brokenBears = [];
        for (let i = 0; i < this.tileList.length; i++) {
          const t = this.tileList[i];
          if (t.dug && t.dist > 1) {
            dugKeys.push(t.key);
          }
          if (t.hasBed) {
            beds.push({
              key: t.key,
              dogType: t.bedDogType || 'shiba',
              slots: (t.bedSlots || []).map((s) => ({
                status: s.status,
                lockTimer: s.status === 'locked' ? Math.ceil(s.lockTimer || 0) : 0,
              })),
              poop: t.poopCount || 0,
            });
          }
          if (t.hasMeatStorage) {
            storageKeys.push(t.key);
          }
          if (t.hasToilet) {
            toilets.push({
              key: t.key,
              poop: t.toiletPoop || 0,
              progress: t.toiletProgress || 0,
            });
          }
          if (BOAR_TILE_KEYS.has(t.key) && !t.hasBoar) {
            brokenBoars.push(t.key);
          }
          if (BEAR_TILE_KEYS.has(t.key) && !t.hasBear) {
            brokenBears.push(t.key);
          }
        }
        const activeBoars = this.boars
          .filter((b) => b.kind !== 'akayama')
          .map((b) => ({
            key: b.currentKey,
            hp: b.hp,
            kind: b.kind || 'boar',
          }));
        const payload = {
          v: 7,
          meat: this.meat,
          queenHp: this.queenHp,
          sacrificePoints: this.sacrificePoints,
          unlockedKai: this.unlockedKai,
          unlockedPinscher: this.unlockedPinscher,
          hasSeenPoop: this.hasSeenPoop,
          hasSeenHyena: this.hasSeenHyena,
          raidWave: this.raidWave,
          raidTimer: Math.max(10, Math.floor(this.raidTimer)),
          dug: dugKeys,
          beds,
          storage: storageKeys,
          toilets,
          mameshibaCount: this.mameshibas.length,
          queue: this.digQueue.slice(),
          brokenBoars,
          brokenBears,
          boars: activeBoars,
        };
        global.localStorage.setItem(this.getActiveStorageKey(), JSON.stringify(payload));
      } catch (e) {
        // Ignore storage errors (e.g. private browsing)
      }
    }

    loadState() {
      try {
        const raw = global.localStorage.getItem(this.getActiveStorageKey());
        if (!raw) return;
        const data = JSON.parse(raw);
        if (!data || ![1, 2, 3, 4, 5, 6, 7].includes(data.v)) return;

        if (typeof data.sacrificePoints === 'number' && !Number.isNaN(data.sacrificePoints)) {
          this.sacrificePoints = Math.max(0, Math.floor(data.sacrificePoints));
        }
        if (typeof data.unlockedKai === 'boolean') this.unlockedKai = data.unlockedKai;
        if (typeof data.unlockedPinscher === 'boolean') this.unlockedPinscher = data.unlockedPinscher;
        // Enforce exclusive evolution on legacy saves if both were somehow unlocked
        if (this.unlockedKai && this.unlockedPinscher) this.unlockedPinscher = false;
        if (typeof data.queenHp === 'number' && !Number.isNaN(data.queenHp) && data.queenHp > 0) {
          this.queenHp = Math.min(QUEEN_MAX_HP, Math.floor(data.queenHp));
        }
        if (data.hasSeenPoop) this.hasSeenPoop = true;
        if (data.hasSeenHyena) this.hasSeenHyena = true;
        if (this.gameMode === 'akayama') {
          this.hasSeenHyena = true;
          if (typeof data.raidWave === 'number' && data.raidWave >= 1) this.raidWave = Math.floor(data.raidWave);
          if (typeof data.raidTimer === 'number' && data.raidTimer > 0) {
            this.raidTimer = Math.min(AKAYAMA_WAVE_INTERVAL, data.raidTimer);
            this.raidWarningTriggered = this.raidTimer <= AKAYAMA_WARNING_LEAD;
          }
        }

        if (Array.isArray(data.dug)) {
          for (let i = 0; i < data.dug.length; i++) {
            const tile = this.tiles.get(data.dug[i]);
            if (tile && !tile.unbreakable) {
              tile.dug = true;
              tile.hasBoar = false;
              tile.hasBear = false;
              tile.enemyCount = 0;
            }
          }
        }

        if (Array.isArray(data.brokenBoars)) {
          for (let i = 0; i < data.brokenBoars.length; i++) {
            const tile = this.tiles.get(data.brokenBoars[i]);
            if (tile) {
              tile.hasBoar = false;
              tile.enemyCount = 0;
            }
          }
        }

        if (Array.isArray(data.brokenBears)) {
          for (let i = 0; i < data.brokenBears.length; i++) {
            const tile = this.tiles.get(data.brokenBears[i]);
            if (tile) {
              tile.hasBear = false;
              tile.enemyCount = 0;
            }
          }
        }

        if (Array.isArray(data.storage)) {
          for (let i = 0; i < data.storage.length; i++) {
            const tile = this.tiles.get(data.storage[i]);
            if (tile && tile.dug && !tile.isRoyal) {
              tile.hasMeatStorage = true;
            }
          }
        }

        if (Array.isArray(data.toilets)) {
          for (let i = 0; i < data.toilets.length; i++) {
            const entry = data.toilets[i];
            const tile = this.tiles.get(entry.key);
            if (tile && tile.dug && !tile.isRoyal && !tile.hasMeatStorage) {
              tile.hasToilet = true;
              tile.toiletPoop = Math.max(0, Math.min(1, Math.floor(entry.poop || 0)));
              tile.toiletProgress = Math.max(0, Math.min(0.99, entry.progress || 0));
            }
          }
        }

        if (data.v >= 3 && Array.isArray(data.beds)) {
          for (let i = 0; i < this.tileList.length; i++) {
            this.tileList[i].hasBed = false;
            this.tileList[i].bedDogType = null;
            this.tileList[i].bedSlots = [];
            this.tileList[i].poopCount = 0;
          }
          this.puppies = [];
          this.nextPuppyId = 0;
          for (let i = 0; i < data.beds.length; i++) {
            const entry = data.beds[i];
            const tile = this.tiles.get(entry.key);
            if (tile && tile.dug && !tile.isRoyal && !tile.hasMeatStorage && !tile.hasToilet) {
              const kind =
                entry.dogType === 'kai'
                  ? 'kai'
                  : entry.dogType === 'pinscher'
                    ? 'pinscher'
                    : 'shiba';
              tile.hasBed = true;
              tile.bedDogType = kind;
              tile.poopCount = Math.max(0, Math.min(MAX_BED_POOP, Math.floor(entry.poop || 0)));
              if (tile.poopCount > 0) this.hasSeenPoop = true;

              const expectedCount = kind === 'pinscher' ? PINSCHER_PER_BED : 1;
              const savedStatuses = Array.isArray(entry.slots)
                ? entry.slots
                : [entry.status || 'alive'];
              tile.bedSlots = [];
              for (let s = 0; s < expectedCount; s++) {
                const rawSlot = savedStatuses[s];
                const st = typeof rawSlot === 'object' && rawSlot !== null ? rawSlot.status : (rawSlot || 'alive');
                const lt = typeof rawSlot === 'object' && rawSlot !== null ? (rawSlot.lockTimer || 0) : 0;
                if (st === 'locked' && lt > 0) {
                  tile.bedSlots.push({ status: 'locked', reviveProgress: 0, lockTimer: lt });
                } else if (st === 'waiting') {
                  tile.bedSlots.push({ status: 'waiting', reviveProgress: 0, lockTimer: 0 });
                } else {
                  tile.bedSlots.push({ status: 'alive', reviveProgress: 0, lockTimer: 0 });
                  const dog = this.createPuppyOnBed(tile.key, undefined, kind, s);
                  if (kind !== 'pinscher' && tile.poopCount >= MAX_BED_POOP) dog.state = 'bedStuck';
                  this.puppies.push(dog);
                }
              }
            }
          }
        } else if (data.v === 2 && Array.isArray(data.beds)) {
          for (let i = 0; i < this.tileList.length; i++) {
            this.tileList[i].hasBed = false;
            this.tileList[i].bedDogType = null;
            this.tileList[i].bedSlots = [];
          }
          this.puppies = [];
          this.nextPuppyId = 0;
          for (let i = 0; i < data.beds.length; i++) {
            const tile = this.tiles.get(data.beds[i]);
            if (tile && tile.dug && !tile.isRoyal) {
              tile.hasBed = true;
              tile.bedDogType = 'shiba';
              tile.bedSlots = [{ status: 'alive', reviveProgress: 0 }];
              this.puppies.push(this.createPuppyOnBed(tile.key, undefined, 'shiba', 0));
            }
          }
        } else if (Array.isArray(data.extraBeds)) {
          for (let i = 0; i < data.extraBeds.length; i++) {
            const tile = this.tiles.get(data.extraBeds[i]);
            if (tile && tile.dug && !tile.isRoyal && !tile.hasBed) {
              tile.hasBed = true;
              tile.bedDogType = 'shiba';
              tile.bedSlots = [{ status: 'alive', reviveProgress: 0 }];
              this.puppies.push(this.createPuppyOnBed(tile.key, undefined, 'shiba', 0));
            }
          }
        }

        if (typeof data.mameshibaCount === 'number' && data.mameshibaCount > 0) {
          this.mameshibas = [];
          this.nextMameId = 0;
          const cnt = Math.min(40, Math.floor(data.mameshibaCount));
          for (let i = 0; i < cnt; i++) {
            this.mameshibas.push(this.createMameshiba());
          }
        }

        if (Array.isArray(data.boars)) {
          this.boars = [];
          for (let i = 0; i < data.boars.length; i++) {
            const entry = data.boars[i];
            const tile = this.tiles.get(entry.key);
            if (tile && tile.dug && !tile.isRoyal && entry.hp > 0) {
              this.spawnBoarAtTile(tile, entry.hp, entry.kind || 'boar');
            }
          }
        }

        if (Array.isArray(data.queue)) {
          this.digQueue = [];
          for (let i = 0; i < data.queue.length; i++) {
            const tile = this.tiles.get(data.queue[i]);
            if (tile && !tile.dug && !tile.queued) {
              tile.queued = true;
              this.digQueue.push(tile.key);
            }
          }
        }

        this.recomputeTileFlags();
        if (typeof data.meat === 'number' && !Number.isNaN(data.meat)) {
          this.meat = Math.max(0, Math.min(this.getMaxMeat(), Math.floor(data.meat)));
        }
        this.assignPuppiesToActiveTarget();
        this.emitChange();
      } catch (e) {
        // Ignore corrupt saved state
      }
    }

    resetGame() {
      this.buildMode = 'none';
      try {
        global.localStorage.removeItem(this.getActiveStorageKey());
      } catch (e) {}
      this.initFreshState();
    }
  }

  function lerpAngle(a, b, t) {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  global.ShibaGame = {
    Game,
    MAP_RADIUS,
    HEX_SIZE,
    BOAR_MEAT_REWARD,
    BEAR_MEAT_REWARD,
    BEAR_MAX_HP,
    BEAR_ATTACK_DAMAGE,
    BEAR_SWEEP_DAMAGE,
    BEAR_SWEEP_CHANCE,
    SHIBA_BED_COST,
    SHIBA_REVIVE_COST,
    KAI_BED_COST,
    KAI_REVIVE_COST,
    PINSCHER_BED_COST,
    PINSCHER_REVIVE_COST,
    PINSCHER_PER_BED,
    PINSCHER_MAX_HP,
    MAMESHIBA_COST,
    EVOLUTION_SACRIFICE_COST,
    QUEEN_OFFER_MEAT_COST,
    QUEEN_MAX_HP,
    MEAT_STORAGE_COST,
    MEAT_STORAGE_CAPACITY,
    TOILET_COST,
    TOILET_PURIFY_DURATION,
    AKAYAMA_WAVE_INTERVAL,
    AKAYAMA_WARNING_LEAD,
    AKAYAMA_WAVE_STEP,
    AKAYAMA_MAX_HP,
    AKAYAMA_ATTACK_DAMAGE,
    AKAYAMA_MEAT_STEAL,
    AKAYAMA_ABDUCT_LOCK_SEC,
  };
})(window);

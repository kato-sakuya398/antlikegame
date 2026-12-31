/**
 * HiDPI Canvas Renderer for Shiba Inu Undergrowth
 *
 * Renders:
 * - Radius-6 subterranean hex grid with layered soil texture & recessed tunnel shadows
 * - Bright brown border (明るい茶色のフチ) on un-dug dirt adjacent to dug tiles
 * - Golden yellow frame (黄色い枠) on queued tiles & yellow progress bar (黄色いバー) while digging
 * - 6 plush orange dog beds (橙色の寝床) around (0,0)
 * - Sleeping crowned King Shiba (王の柴犬) curled up & breathing gently at (0,0)
 * - 6 animated Shiba puppies walking via BFS corridors and digging together
 * - Dirt clods, sparkles, tap rings, sleeping Zzz & heart particles
 */
(function (global) {
  'use strict';

  const HEX_SIZE = ShibaGame.HEX_SIZE;
  const MAP_RADIUS = ShibaGame.MAP_RADIUS;

  // Precompute unit pointy-top hex corner offsets
  const HEX_CORNERS = [];
  for (let i = 0; i < 6; i++) {
    const rad = (Math.PI / 180) * (60 * i - 30);
    HEX_CORNERS.push({ x: Math.cos(rad), y: Math.sin(rad) });
  }

  class Renderer {
    constructor(canvas, game) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.game = game;

      // Camera state (world space centered at 0,0)
      this.camX = 0;
      this.camY = 0;
      this.zoom = 1;
      this.baseFitScale = 1;
      this.minZoom = 0.28;
      this.maxZoom = 2.4;

      this.width = 0;
      this.height = 0;
      this.dpr = 1;

      this.resize();
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      this.dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      this.width = Math.max(1, rect.width);
      this.height = Math.max(1, rect.height);

      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);

      // Default comfortable zoom shows ~radius 6.8 around the center so hexes stay crisp & tappable,
      // while minZoom allows zooming all the way out to view the entire 20-side (radius-19) hexagon!
      const playRadius = Math.min(MAP_RADIUS, 6.8);
      const playW = (2 * playRadius + 1.4) * Hex.SQRT3 * HEX_SIZE;
      const playH = (3 * playRadius + 2.6) * HEX_SIZE;

      const fullW = (2 * MAP_RADIUS + 1.6) * Hex.SQRT3 * HEX_SIZE;
      const fullH = (3 * MAP_RADIUS + 2.8) * HEX_SIZE;

      const padTop = 76;
      const padBottom = 80;
      const padSide = 20;

      const availW = Math.max(120, this.width - padSide * 2);
      const availH = Math.max(120, this.height - padTop - padBottom);

      this.baseFitScale = Math.min(availW / playW, availH / playH);
      const fullFitScale = Math.min(availW / fullW, availH / fullH);
      this.minZoom = Math.max(0.18, Math.min(0.65, fullFitScale / this.baseFitScale));
    }

    resetCamera() {
      this.camX = 0;
      this.camY = 0;
      this.zoom = 1;
    }

    getEffectiveScale() {
      return this.baseFitScale * this.zoom;
    }

    screenToWorld(sx, sy) {
      const scale = this.getEffectiveScale();
      const cx = this.width * 0.5;
      const cy = this.height * 0.52;
      return {
        x: (sx - cx) / scale + this.camX,
        y: (sy - cy) / scale + this.camY,
      };
    }

    traceHex(ctx, cx, cy, r) {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const vx = cx + HEX_CORNERS[i].x * r;
        const vy = cy + HEX_CORNERS[i].y * r;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();
    }

    render() {
      const ctx = this.ctx;
      const g = this.game;

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // 1. Subterranean backdrop
      this.drawBackground(ctx);

      // 2. Camera transform
      const scale = this.getEffectiveScale();
      const cx = this.width * 0.5;
      const cy = this.height * 0.52;

      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.translate(-this.camX, -this.camY);

      // Viewport culling bounds in world space for 60 FPS across 1,141 hexes
      const cullPad = HEX_SIZE * 1.8;
      const viewMinX = this.camX - cx / scale - cullPad;
      const viewMaxX = this.camX + (this.width - cx) / scale + cullPad;
      const viewMinY = this.camY - cy / scale - cullPad;
      const viewMaxY = this.camY + (this.height - cy) / scale + cullPad;

      // Collect visible tiles once per frame
      const visibleDug = [];
      const visibleUndug = [];
      for (let i = 0; i < g.tileList.length; i++) {
        const tile = g.tileList[i];
        if (tile.x < viewMinX || tile.x > viewMaxX || tile.y < viewMinY || tile.y > viewMaxY) {
          continue;
        }
        if (tile.dug) visibleDug.push(tile);
        else visibleUndug.push(tile);
      }

      // Soft outer earth aura behind the hex cavern
      this.drawOuterGridRim(ctx);

      // 3. Draw visible dug floor hexes first
      for (let i = 0; i < visibleDug.length; i++) {
        this.drawDugTile(ctx, visibleDug[i]);
      }

      // 4. Subtle warm lantern glow around the royal chamber (0,0)
      this.drawRoyalAmbientGlow(ctx);

      // 5. Draw visible un-dug soil hexes first, then unbreakable rocks on top so side doorways & labels never clip
      const visibleRocks = [];
      for (let i = 0; i < visibleUndug.length; i++) {
        if (visibleUndug[i].unbreakable) {
          visibleRocks.push(visibleUndug[i]);
        } else {
          this.drawUndugTile(ctx, visibleUndug[i]);
        }
      }
      for (let i = 0; i < visibleRocks.length; i++) {
        this.drawUndugTile(ctx, visibleRocks[i]);
      }

      // 6. Draw visible dog beds, meat storages, and toilets
      const storageTiles = [];
      for (let i = 0; i < visibleDug.length; i++) {
        const tile = visibleDug[i];
        if (tile.hasBed) {
          this.drawDogBed(ctx, tile);
        } else if (tile.hasMeatStorage) {
          storageTiles.push(tile);
        } else if (tile.hasToilet) {
          this.drawToiletTile(ctx, tile);
        }
      }

      if (storageTiles.length > 0) {
        const fillRatio = g.getMaxMeat() > 0 ? Math.min(1, g.meat / g.getMaxMeat()) : 0;
        for (let i = 0; i < storageTiles.length; i++) {
          this.drawMeatStorageTile(ctx, storageTiles[i].x, storageTiles[i].y, fillRatio);
        }
      }

      // 6b. In build mode ('bed' | 'kai' | 'pinscher' | 'storage' | 'toilet'), highlight targets
      if (g.buildMode !== 'none') {
        for (let i = 0; i < visibleDug.length; i++) {
          const tile = visibleDug[i];
          if (g.canPlaceStructureOnTile(tile)) {
            this.drawPlacementSlot(ctx, tile, g.buildMode, tile.key === g.hoverKey);
          } else if (g.buildMode === 'bed' && tile.hasBed && tile.bedDogType === 'shiba') {
            // Tapping an existing Shiba bed tile in "柴犬を増やす" mode spawns a Mameshiba!
            this.drawShibaTileMameshibaHighlight(ctx, tile, tile.key === g.hoverKey);
          }
        }
        // In 'storage' ("肉貯蔵") mode, highlight Queen (0,0) for offering meat storage -> +10 ささげる肉P!
        if (g.buildMode === 'storage') {
          this.drawQueenSacrificeHighlight(ctx, g.hoverKey === '0,0');
        }
      }

      // 6c. Draw Rally Beacon (集合マーカー) when player tapped an already-dug tile in dig mode
      if (g.rallyKey) {
        const rt = g.tiles.get(g.rallyKey);
        if (rt && rt.dug) {
          this.drawRallyBeacon(ctx, rt.x, rt.y, g.time);
        }
      }

      // 7. Draw queued yellow frames (above dirt tiles so frames are razor sharp)
      for (let i = 0; i < g.digQueue.length; i++) {
        const k = g.digQueue[i];
        const tile = g.tiles.get(k);
        if (tile && !tile.dug && tile.queued) {
          this.drawQueuedOverlay(ctx, tile, i + 1, k === g.activeTargetKey);
        }
      }

      // 8. Hover highlight (desktop pointer feedback)
      if (g.hoverKey && g.buildMode === 'none') {
        const ht = g.tiles.get(g.hoverKey);
        if (ht && !ht.dug) {
          this.drawHoverHighlight(ctx, ht);
        }
      }

      // 9. Draw sleeping crowned Queen Shiba at (0,0) (+ Queen HP bar when damaged)
      const qShake = g.queenHurtTimer > 0 ? (Math.random() - 0.5) * 3.5 : 0;
      this.drawKingShiba(ctx, qShake, qShake, g.time, g.kingHappyTimer);
      if (g.queenHp < g.queenMaxHp) {
        this.drawQueenHpBar(ctx, g.queenHp, g.queenMaxHp);
      }

      // 10. Draw dogs, Mameshibas, Boars, Bears, and Hyenas sorted by Y
      const actors = [];
      for (let i = 0; i < g.puppies.length; i++) {
        actors.push({ kind: 'puppy', y: g.puppies[i].y, ref: g.puppies[i] });
      }
      for (let i = 0; i < g.mameshibas.length; i++) {
        actors.push({ kind: 'mame', y: g.mameshibas[i].y, ref: g.mameshibas[i] });
      }
      for (let i = 0; i < g.boars.length; i++) {
        actors.push({ kind: 'boar', y: g.boars[i].y, ref: g.boars[i] });
      }
      actors.sort((a, b) => a.y - b.y);
      for (let i = 0; i < actors.length; i++) {
        if (actors[i].kind === 'puppy') {
          this.drawPuppy(ctx, actors[i].ref, g.time);
        } else if (actors[i].kind === 'mame') {
          this.drawMameshiba(ctx, actors[i].ref, g.time);
        } else if (actors[i].ref.kind === 'bear') {
          this.drawBear(ctx, actors[i].ref, g.time);
        } else if (actors[i].ref.kind === 'akayama') {
          this.drawHyena(ctx, actors[i].ref, g.time);
        } else {
          this.drawBoar(ctx, actors[i].ref, g.time);
        }
      }

      // 10b. Draw Enemy HP bars, Stun Stars (薙ぎ払いダウン), & Gloom marks (どんよりマーク)
      for (let i = 0; i < g.boars.length; i++) {
        this.drawBoarHpBar(ctx, g.boars[i]);
      }
      for (let i = 0; i < g.puppies.length; i++) {
        const p = g.puppies[i];
        if (p.stunTimer > 0) {
          this.drawStunStars(ctx, p.x, p.y - 14, g.time);
        } else {
          const poop = g.getDogPoopCount(p);
          if (poop >= 2) {
            this.drawGloomMark(ctx, p.x, p.y - 18, poop >= 3, g.time);
          }
        }
      }

      // 11. Draw yellow digging progress bar on top so puppies never obscure it
      if (g.activeTargetKey) {
        const activeTile = g.tiles.get(g.activeTargetKey);
        if (activeTile && !activeTile.dug && activeTile.progress > 0) {
          this.drawProgressBar(ctx, activeTile);
        }
      }

      // 12. Draw particles (dirt clods, sparkles, Zzz, hearts, tap rings)
      this.drawParticles(ctx, g.particles);

      ctx.restore();
    }

    drawBackground(ctx) {
      const grad = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.5,
        20,
        this.width * 0.5,
        this.height * 0.5,
        Math.max(this.width, this.height) * 0.78
      );
      grad.addColorStop(0, '#2a1c13');
      grad.addColorStop(0.55, '#1b120c');
      grad.addColorStop(1, '#110b07');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    drawOuterGridRim(ctx) {
      const r = (MAP_RADIUS + 0.85) * Hex.SQRT3 * HEX_SIZE;
      const grad = ctx.createRadialGradient(0, 0, r * 0.45, 0, 0, r * 1.15);
      grad.addColorStop(0, 'rgba(130, 82, 46, 0.14)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
      ctx.fill();
    }

    drawRoyalAmbientGlow(ctx) {
      const pulse = 0.94 + Math.sin(this.game.time * 1.6) * 0.06;
      const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, HEX_SIZE * 3.1 * pulse);
      grad.addColorStop(0, 'rgba(255, 198, 110, 0.20)');
      grad.addColorStop(0.55, 'rgba(255, 165, 80, 0.07)');
      grad.addColorStop(1, 'rgba(255, 150, 60, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, HEX_SIZE * 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    drawDugTile(ctx, tile) {
      const r = HEX_SIZE + 0.5;
      this.traceHex(ctx, tile.x, tile.y, r);

      // Slightly warmer tone near the center royal chamber
      const warmth = Math.max(0, 1 - tile.dist * 0.12);
      const baseR = Math.round(108 + warmth * 24 + (tile.seed1 - 0.5) * 8);
      const baseG = Math.round(74 + warmth * 18 + (tile.seed1 - 0.5) * 6);
      const baseB = Math.round(52 + warmth * 12 + (tile.seed1 - 0.5) * 5);

      ctx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
      ctx.fill();

      // Subtle floor hex grid seam
      ctx.strokeStyle = 'rgba(62, 39, 24, 0.34)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Newly dug celebratory warm flash
      if (tile.justDugAnim > 0) {
        this.traceHex(ctx, tile.x, tile.y, HEX_SIZE * 0.94);
        ctx.fillStyle = `rgba(255, 224, 130, ${tile.justDugAnim * 0.35})`;
        ctx.fill();
      }

      // Subtle packed-earth pebbles on non-bed, non-royal floors
      if (!tile.isRoyal && !tile.hasBed) {
        const px1 = tile.x + (tile.seed1 - 0.5) * HEX_SIZE * 0.85;
        const py1 = tile.y + (tile.seed2 - 0.5) * HEX_SIZE * 0.72;
        const px2 = tile.x + (tile.seed3 - 0.5) * HEX_SIZE * 0.75;
        const py2 = tile.y + (tile.seed1 - 0.5) * HEX_SIZE * 0.65;

        ctx.fillStyle = 'rgba(65, 42, 26, 0.25)';
        ctx.beginPath();
        ctx.arc(px1, py1, 2.3 + tile.seed2 * 1.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(176, 130, 92, 0.18)';
        ctx.beginPath();
        ctx.arc(px2, py2, 1.8 + tile.seed3 * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle warning floor threshold outside each of the 3 rock side doorways
      if (tile.isRaidEntrance && tile.raidSourceRockKey) {
        const rockT = this.game.tiles.get(tile.raidSourceRockKey);
        if (rockT) {
          const pulse = 0.5 + 0.5 * Math.sin(this.game.time * 3.8);
          const mx = (rockT.x + tile.x) * 0.5;
          const my = (rockT.y + tile.y) * 0.5;
          ctx.save();
          const glow = ctx.createRadialGradient(mx, my, 2, mx, my, 28);
          glow.addColorStop(0, `rgba(180, 32, 24, ${0.42 + pulse * 0.2})`);
          glow.addColorStop(1, 'rgba(180, 32, 24, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(mx, my, 28, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Royal chamber soft circular carpet under the King Shiba
      if (tile.isRoyal) {
        const matGrad = ctx.createRadialGradient(
          tile.x,
          tile.y,
          4,
          tile.x,
          tile.y,
          HEX_SIZE * 0.78
        );
        matGrad.addColorStop(0, '#a84232');
        matGrad.addColorStop(0.82, '#7d2a20');
        matGrad.addColorStop(1, '#5c1d15');
        ctx.fillStyle = matGrad;
        ctx.beginPath();
        ctx.arc(tile.x, tile.y, HEX_SIZE * 0.76, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 213, 102, 0.65)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tile.x, tile.y, HEX_SIZE * 0.69, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    drawUndugTile(ctx, tile) {
      const r = HEX_SIZE - 0.6;
      if (tile.unbreakable) {
        this.drawUnbreakableRockTile(ctx, tile.x, tile.y, r, tile);
        return;
      }
      // Slight shake while puppies are actively digging this tile
      let jx = 0;
      let jy = 0;
      if (tile.digPulse > 0 && tile.progress > 0) {
        const mag = 1.15 * tile.digPulse;
        jx = Math.sin(this.game.time * 48) * mag;
        jy = Math.cos(this.game.time * 53) * mag;
      }

      const cx = tile.x + jx;
      const cy = tile.y + jy;

      // Base soil fill (slightly richer/brighter when adjacent to dug corridor)
      this.traceHex(ctx, cx, cy, r);
      if (tile.hasBear) {
        const grad = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
        grad.addColorStop(0, tile.adjacentToDug ? '#6e2330' : '#4a1722');
        grad.addColorStop(0.6, tile.adjacentToDug ? '#4f1722' : '#351018');
        grad.addColorStop(1, '#240a10');
        ctx.fillStyle = grad;
      } else if (tile.hasBoar) {
        const grad = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
        grad.addColorStop(0, tile.adjacentToDug ? '#6c3429' : '#4e2720');
        grad.addColorStop(0.6, tile.adjacentToDug ? '#55261e' : '#3d1e19');
        grad.addColorStop(1, '#2f1612');
        ctx.fillStyle = grad;
      } else if (tile.adjacentToDug) {
        const grad = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
        grad.addColorStop(0, '#5a3b28');
        grad.addColorStop(0.55, '#492f20');
        grad.addColorStop(1, '#392317');
        ctx.fillStyle = grad;
      } else {
        const shade = Math.round((tile.seed1 - 0.5) * 8);
        ctx.fillStyle = `rgb(${54 + shade}, ${35 + Math.round(shade * 0.7)}, ${24 + Math.round(shade * 0.5)})`;
      }
      ctx.fill();

      // Inner soil bevel highlight (top-left light, bottom-right depth)
      this.traceHex(ctx, cx, cy, r * 0.84);
      ctx.fillStyle = tile.adjacentToDug
        ? 'rgba(130, 84, 52, 0.14)'
        : 'rgba(20, 12, 7, 0.18)';
      ctx.fill();

      // Procedural dirt clods / tiny rocks
      const d1x = cx + (tile.seed1 - 0.5) * r * 0.82;
      const d1y = cy + (tile.seed2 - 0.5) * r * 0.72;
      const d2x = cx + (tile.seed3 - 0.5) * r * 0.76;
      const d2y = cy + (tile.seed1 - 0.5) * r * 0.76;

      ctx.fillStyle = tile.adjacentToDug
        ? 'rgba(38, 22, 13, 0.42)'
        : 'rgba(26, 15, 9, 0.45)';
      ctx.beginPath();
      ctx.ellipse(d1x, d1y, 4.2, 2.8, tile.seed3 * Math.PI, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = tile.adjacentToDug
        ? 'rgba(165, 112, 72, 0.25)'
        : 'rgba(92, 62, 42, 0.22)';
      ctx.beginPath();
      ctx.arc(d2x, d2y, 2.2 + tile.seed2 * 1.4, 0, Math.PI * 2);
      ctx.fill();

      // Cracks appearing as progress increases
      if (tile.progress > 0.12) {
        ctx.save();
        ctx.strokeStyle = 'rgba(25, 14, 8, 0.65)';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        const crackAmt = Math.min(1, tile.progress);
        ctx.beginPath();
        ctx.moveTo(cx - 4, cy - 2);
        ctx.lineTo(cx - 4 - 14 * crackAmt, cy - 10 * crackAmt);
        ctx.moveTo(cx + 2, cy + 1);
        ctx.lineTo(cx + 15 * crackAmt, cy + 9 * crackAmt);
        if (crackAmt > 0.45) {
          ctx.moveTo(cx, cy - 1);
          ctx.lineTo(cx + 6 * crackAmt, cy - 16 * crackAmt);
          ctx.moveTo(cx - 2, cy + 3);
          ctx.lineTo(cx - 12 * crackAmt, cy + 13 * crackAmt);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Enemy emblems + spawn count badge (×1, ×2, ×4, ×8, ×10) on unbroken boar & bear tiles
      if (tile.hasBear) {
        this.drawBearTileMark(ctx, cx, cy, tile.adjacentToDug, tile.enemyCount || 1);
      } else if (tile.hasBoar) {
        this.drawBoarTileMark(ctx, cx, cy, tile.adjacentToDug, tile.enemyCount || 1);
      }

      // Outer border:
      // Adjacent to dug tiles => BRIGHT BROWN BORDER (明るい茶色のフチ) as specified!
      if (tile.adjacentToDug) {
        this.traceHex(ctx, cx, cy, r - 1.4);
        ctx.strokeStyle = '#d49257';
        ctx.lineWidth = 3.2;
        ctx.stroke();

        // Delicate warm inner rim gleam
        this.traceHex(ctx, cx, cy, r - 4.0);
        ctx.strokeStyle = 'rgba(240, 185, 126, 0.35)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        this.traceHex(ctx, cx, cy, r);
        ctx.strokeStyle = 'rgba(24, 15, 9, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    drawQueuedOverlay(ctx, tile, queueNum, isActive) {
      const pulse = 0.5 + 0.5 * Math.sin(this.game.time * 5.2);
      const r = HEX_SIZE - 2.2;

      ctx.save();

      // Translucent warm golden tint inside queued hex
      this.traceHex(ctx, tile.x, tile.y, r);
      ctx.fillStyle = isActive
        ? `rgba(255, 213, 79, ${0.14 + pulse * 0.08})`
        : 'rgba(255, 213, 79, 0.09)';
      ctx.fill();

      // Crisp yellow hexagonal frame (黄色い枠)
      this.traceHex(ctx, tile.x, tile.y, r);
      if (!tile.adjacentToDug) {
        ctx.setLineDash([7, 4]);
      }
      ctx.strokeStyle = isActive ? '#ffe066' : '#ffd038';
      ctx.lineWidth = isActive ? 3.8 : 3.1;
      ctx.shadowColor = 'rgba(255, 208, 56, 0.65)';
      ctx.shadowBlur = isActive ? 10 : 5;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;

      // Subtle queue order badge when multiple tiles are queued (and not covered by progress bar)
      if (this.game.digQueue.length > 1) {
        const bx = tile.x;
        const by = tile.y - HEX_SIZE * 0.48;
        ctx.fillStyle = 'rgba(34, 20, 10, 0.82)';
        ctx.beginPath();
        ctx.arc(bx, by, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffd54f';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = '#ffe899';
        ctx.font = '700 10.5px "Segoe UI", "Hiragino Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(queueNum), bx, by + 0.5);
      }

      ctx.restore();
    }

    drawHoverHighlight(ctx, tile) {
      ctx.save();
      this.traceHex(ctx, tile.x, tile.y, HEX_SIZE - 1.5);
      ctx.fillStyle = 'rgba(255, 232, 168, 0.11)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 232, 168, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    drawPlacementSlot(ctx, tile, mode, isHovered) {
      const pulse = 0.5 + 0.5 * Math.sin(this.game.time * 4.8);
      const palette = {
        bed:      { stroke: 'rgba(255, 167, 68, 0.85)',  hover: '#ffb74d', rgb: '255, 152, 56' },
        kai:      { stroke: 'rgba(229, 92, 54, 0.90)',   hover: '#ff8a65', rgb: '214, 72, 36' },
        pinscher: { stroke: 'rgba(77, 182, 172, 0.90)',  hover: '#80cbc4', rgb: '38, 166, 154' },
        storage:  { stroke: 'rgba(255, 138, 101, 0.88)', hover: '#ffab91', rgb: '255, 112, 82' },
        toilet:   { stroke: 'rgba(77, 208, 225, 0.88)',  hover: '#80deea', rgb: '77, 208, 225' },
      };
      const pal = palette[mode] || palette.bed;

      ctx.save();
      this.traceHex(ctx, tile.x, tile.y, HEX_SIZE - 2.4);
      ctx.fillStyle = isHovered
        ? `rgba(${pal.rgb}, 0.28)`
        : `rgba(${pal.rgb}, ${0.10 + pulse * 0.08})`;
      ctx.fill();

      ctx.strokeStyle = isHovered ? pal.hover : pal.stroke;
      ctx.lineWidth = isHovered ? 3.2 : 2.2;
      ctx.setLineDash(isHovered ? [] : [6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      if (isHovered) {
        ctx.globalAlpha = 0.65;
        if (mode === 'storage') {
          this.drawMeatStorageTile(ctx, tile.x, tile.y, 0.5);
        } else if (mode === 'toilet') {
          this.drawToiletTile(ctx, { x: tile.x, y: tile.y, toiletPoop: 0, toiletProgress: 0 });
        } else if (mode === 'kai') {
          this.drawDogBed(ctx, { x: tile.x, y: tile.y, bedDogType: 'kai', bedSlots: [{ status: 'alive', reviveProgress: 0 }], poopCount: 0 });
        } else if (mode === 'pinscher') {
          this.drawDogBed(ctx, { x: tile.x, y: tile.y, bedDogType: 'pinscher', bedSlots: [{ status: 'alive', reviveProgress: 0 }], poopCount: 0 });
        } else {
          this.drawDogBed(ctx, { x: tile.x, y: tile.y, bedDogType: 'shiba', bedSlots: [{ status: 'alive', reviveProgress: 0 }], poopCount: 0 });
        }
      } else {
        ctx.strokeStyle = 'rgba(255, 232, 200, 0.78)';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tile.x - 6, tile.y);
        ctx.lineTo(tile.x + 6, tile.y);
        ctx.moveTo(tile.x, tile.y - 6);
        ctx.lineTo(tile.x, tile.y + 6);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawShibaTileMameshibaHighlight(ctx, tile, isHovered) {
      const pulse = 0.5 + 0.5 * Math.sin(this.game.time * 5.2);
      ctx.save();
      this.traceHex(ctx, tile.x, tile.y, HEX_SIZE - 2.2);
      ctx.strokeStyle = isHovered ? '#80deea' : `rgba(77, 208, 225, ${0.52 + pulse * 0.32})`;
      ctx.lineWidth = isHovered ? 3.5 : 2.3;
      ctx.stroke();

      ctx.fillStyle = 'rgba(18, 36, 44, 0.88)';
      roundRectPath(ctx, tile.x - 24, tile.y + 15, 48, 14, 7);
      ctx.fill();
      ctx.strokeStyle = '#80deea';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.fillStyle = '#e0f7fa';
      ctx.font = '700 9px "Hiragino Sans", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('マメシバ', tile.x, tile.y + 22.3);
      ctx.restore();
    }

    drawQueenSacrificeHighlight(ctx, isHovered) {
      const pulse = 0.5 + 0.5 * Math.sin(this.game.time * 5.2);
      ctx.save();
      this.traceHex(ctx, 0, 0, HEX_SIZE - 2.0);
      ctx.strokeStyle = isHovered ? '#ffab91' : `rgba(255, 112, 67, ${0.62 + pulse * 0.35})`;
      ctx.lineWidth = isHovered ? 3.8 : 2.8;
      ctx.stroke();

      ctx.fillStyle = 'rgba(54, 16, 14, 0.90)';
      roundRectPath(ctx, -30, 19, 60, 15, 7);
      ctx.fill();
      ctx.strokeStyle = '#ffab91';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#ffe0b2';
      ctx.font = '700 9.5px "Hiragino Sans", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('肉P +10', 0, 26.8);
      ctx.restore();
    }

    drawUnbreakableRockTile(ctx, cx, cy, r, tile) {
      ctx.save();
      this.traceHex(ctx, cx, cy, r);
      const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      grad.addColorStop(0, '#5a5e66');
      grad.addColorStop(0.5, '#3b3e45');
      grad.addColorStop(1, '#23252a');
      ctx.fillStyle = grad;
      ctx.fill();

      // Rock facet polygon & jagged cracks
      this.traceHex(ctx, cx, cy, r * 0.78);
      ctx.fillStyle = 'rgba(130, 138, 152, 0.16)';
      ctx.fill();

      ctx.strokeStyle = 'rgba(20, 22, 26, 0.75)';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 14, cy - 8);
      ctx.lineTo(cx - 2, cy - 1);
      ctx.lineTo(cx + 12, cy - 10);
      ctx.moveTo(cx - 2, cy - 1);
      ctx.lineTo(cx + 4, cy + 14);
      ctx.stroke();

      this.traceHex(ctx, cx, cy, r - 0.8);
      ctx.strokeStyle = '#1b1d21';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Hyena Cave Archway carved directly into the side face (側面) of each of the 3 rock tiles!
      if (tile && tile.rockArchExitKey) {
        const exitT = this.game.tiles.get(tile.rockArchExitKey);
        if (exitT) {
          const pulse = 0.5 + 0.5 * Math.sin(this.game.time * 4.0);
          const ang = Math.atan2(exitT.y - cy, exitT.x - cx);
          const edgeDist = r * Hex.SQRT3 * 0.5;
          const archHalfH = r * 0.42;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(ang);

          // Carved stone arch rim along the exact hex side face (+X in rotated space)
          ctx.fillStyle = '#2c2320';
          ctx.strokeStyle = `rgba(255, 112, 82, ${0.55 + pulse * 0.35})`;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(edgeDist + 2, -archHalfH - 3);
          ctx.quadraticCurveTo(edgeDist - 22, -archHalfH - 1, edgeDist - 20, 0);
          ctx.quadraticCurveTo(edgeDist - 22, archHalfH + 1, edgeDist + 2, archHalfH + 3);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Pitch-black cave mouth hollowed into the rock side face
          const caveGrad = ctx.createLinearGradient(edgeDist - 16, 0, edgeDist + 4, 0);
          caveGrad.addColorStop(0, '#070202');
          caveGrad.addColorStop(0.7, '#260909');
          caveGrad.addColorStop(1, '#4a1210');
          ctx.fillStyle = caveGrad;
          ctx.beginPath();
          ctx.moveTo(edgeDist + 1.5, -archHalfH + 2);
          ctx.quadraticCurveTo(edgeDist - 16, -archHalfH + 3, edgeDist - 15, 0);
          ctx.quadraticCurveTo(edgeDist - 16, archHalfH - 3, edgeDist + 1.5, archHalfH - 2);
          ctx.closePath();
          ctx.fill();

          // Subtle glowing predator eyes peering from inside the dark doorway
          ctx.fillStyle = `rgba(255, 213, 79, ${0.45 + pulse * 0.45})`;
          ctx.beginPath();
          ctx.arc(edgeDist - 8, -3.5, 1.4, 0, Math.PI * 2);
          ctx.arc(edgeDist - 8, 3.5, 1.4, 0, Math.PI * 2);
          ctx.fill();

          ctx.restore();

          // Upright compact label near the doorway midpoint
          const idxLabel = tile.rockArchIndex ? ['', '①', '②', '③'][tile.rockArchIndex] || '' : '';
          const mx = (cx + exitT.x) * 0.5;
          const my = (cy + exitT.y) * 0.5 - 17;
          ctx.fillStyle = 'rgba(42, 12, 12, 0.90)';
          roundRectPath(ctx, mx - 23, my - 7, 46, 14, 7);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 138, 101, 0.85)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.fillStyle = '#ffd5cc';
          ctx.font = '800 8.5px "Hiragino Sans", "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`🐾入口${idxLabel}`, mx, my + 0.4);
        }
      }

      ctx.restore();
    }

    drawRallyBeacon(ctx, x, y, time) {
      const pulse = (time * 1.4) % 1;
      ctx.save();
      // Expanding green-gold rally ripple
      ctx.strokeStyle = `rgba(129, 199, 132, ${(1 - pulse) * 0.85})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(x, y, 10 + pulse * 24, 0, Math.PI * 2);
      ctx.stroke();

      // Inner crisp rally ring + small banner pin
      ctx.strokeStyle = '#a5d6a7';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(x, y, 15, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(24, 46, 28, 0.86)';
      roundRectPath(ctx, x - 18, y - 28, 36, 15, 7);
      ctx.fill();
      ctx.strokeStyle = '#81c784';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#e8f5e9';
      ctx.font = '800 9.5px "Hiragino Sans", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('集合', x, y - 20.2);
      ctx.restore();
    }

    drawQueenHpBar(ctx, hp, maxHp) {
      const barW = 58;
      const barH = 8;
      const bx = -barW * 0.5;
      const by = 24;
      const pct = Math.max(0, Math.min(1, hp / maxHp));

      ctx.save();
      roundRectPath(ctx, bx, by, barW, barH, 4);
      ctx.fillStyle = 'rgba(20, 10, 8, 0.90)';
      ctx.fill();

      const fillW = Math.max(0, (barW - 2.4) * pct);
      if (fillW > 0) {
        roundRectPath(ctx, bx + 1.2, by + 1.2, fillW, barH - 2.4, 2.8);
        ctx.fillStyle = pct > 0.4 ? '#66bb6a' : '#ef5350';
        ctx.fill();
      }
      roundRectPath(ctx, bx, by, barW, barH, 4);
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.restore();
    }

    drawProgressBar(ctx, tile) {
      const barW = HEX_SIZE * 1.24;
      const barH = 10;
      const bx = tile.x - barW * 0.5;
      const by = tile.y + 8;
      const pct = Math.max(0, Math.min(1, tile.progress));

      ctx.save();
      // Drop shadow
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;

      // Dark track background
      roundRectPath(ctx, bx, by, barW, barH, 5);
      ctx.fillStyle = 'rgba(24, 14, 8, 0.90)';
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      // Vivid yellow progress fill (黄色いバー)
      const innerPad = 1.6;
      const fillW = Math.max(3, (barW - innerPad * 2) * pct);
      roundRectPath(ctx, bx + innerPad, by + innerPad, fillW, barH - innerPad * 2, 3.5);
      const grad = ctx.createLinearGradient(bx, by, bx, by + barH);
      grad.addColorStop(0, '#fff08a');
      grad.addColorStop(0.5, '#ffd43b');
      grad.addColorStop(1, '#f0a500');
      ctx.fillStyle = grad;
      ctx.fill();

      // Track border
      roundRectPath(ctx, bx, by, barW, barH, 5);
      ctx.strokeStyle = 'rgba(255, 224, 102, 0.72)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.restore();
    }

    /**
     * Dog bed (orange: Shiba, crimson-black: Kai Ken, emerald-dark: Pinscher)
     * Supports multi-slot revival rings (3 slots for Pinscher) & bed poop icons
     */
    drawDogBed(ctx, tile) {
      const x = tile.x;
      const y = tile.y;
      const isKai = tile.bedDogType === 'kai';
      const isPinscher = tile.bedDogType === 'pinscher';
      const slots = Array.isArray(tile.bedSlots) ? tile.bedSlots : [];
      const poopCount = tile.poopCount || 0;

      // Aggregate slot revival & abduction lockout status for visual ring / badge
      let maxReviveProg = -1;
      let waitingCount = 0;
      let aliveCount = 0;
      let maxLockTimer = 0;
      for (let s = 0; s < slots.length; s++) {
        if (slots[s].status === 'reviving') {
          if (slots[s].reviveProgress > maxReviveProg) maxReviveProg = slots[s].reviveProgress;
        } else if (slots[s].status === 'locked') {
          if ((slots[s].lockTimer || 0) > maxLockTimer) maxLockTimer = slots[s].lockTimer || 0;
        } else if (slots[s].status === 'waiting') {
          waitingCount++;
        } else if (slots[s].status === 'alive') {
          aliveCount++;
        }
      }

      ctx.save();
      ctx.translate(x, y);

      if (waitingCount > 0 && aliveCount === 0 && maxReviveProg < 0) {
        ctx.globalAlpha = 0.72;
      }

      // Soft ground shadow
      ctx.fillStyle = 'rgba(24, 12, 6, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 4, 24, 19, 0, 0, Math.PI * 2);
      ctx.fill();

      // Outer plush bolster
      const rimGrad = ctx.createRadialGradient(-6, -6, 4, 0, 0, 24);
      if (isKai) {
        rimGrad.addColorStop(0, '#d9532b');
        rimGrad.addColorStop(0.55, '#8c2814');
        rimGrad.addColorStop(1, '#261410');
      } else if (isPinscher) {
        rimGrad.addColorStop(0, '#4db6ac');
        rimGrad.addColorStop(0.58, '#1d6e66');
        rimGrad.addColorStop(1, '#103834');
      } else {
        rimGrad.addColorStop(0, '#ffa54f');
        rimGrad.addColorStop(0.58, '#f07c26');
        rimGrad.addColorStop(1, '#c25010');
      }
      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 23, 18.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isKai
        ? 'rgba(22, 12, 10, 0.78)'
        : isPinscher
          ? 'rgba(14, 48, 44, 0.72)'
          : 'rgba(116, 42, 6, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Inner recessed cushion pillow
      const innerGrad = ctx.createRadialGradient(-2, -3, 2, 0, 1, 16);
      if (isKai) {
        innerGrad.addColorStop(0, '#f2b89b');
        innerGrad.addColorStop(0.7, '#b55638');
        innerGrad.addColorStop(1, '#5e2416');
      } else if (isPinscher) {
        innerGrad.addColorStop(0, '#c8ede8');
        innerGrad.addColorStop(0.7, '#6ab8af');
        innerGrad.addColorStop(1, '#2b6b64');
      } else {
        innerGrad.addColorStop(0, '#ffd4a3');
        innerGrad.addColorStop(0.7, '#f5a55c');
        innerGrad.addColorStop(1, '#d97629');
      }
      ctx.fillStyle = innerGrad;
      ctx.beginPath();
      ctx.ellipse(0, 1, 15.5, 11.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Delicate quilting stitch ring
      ctx.strokeStyle = isKai
        ? 'rgba(30, 12, 8, 0.4)'
        : isPinscher
          ? 'rgba(16, 62, 56, 0.35)'
          : 'rgba(180, 78, 18, 0.35)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.ellipse(0, 1, 15.5, 11.8, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Highlight arc
      ctx.strokeStyle = 'rgba(255, 240, 220, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-5, -4, 12, Math.PI * 1.1, Math.PI * 1.6);
      ctx.stroke();

      ctx.globalAlpha = 1;

      // Revival progress ring / Abduction 3-min lockout badge / Meat waiting badge
      if (maxReviveProg >= 0) {
        const pct = Math.max(0, Math.min(1, maxReviveProg));
        ctx.strokeStyle = 'rgba(30, 16, 8, 0.65)';
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.arc(0, 0, 21, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = '#ffe066';
        ctx.lineWidth = 3.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, 21, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * pct);
        ctx.stroke();
      } else if (maxLockTimer > 0) {
        const sec = Math.ceil(maxLockTimer);
        const mm = Math.floor(sec / 60);
        const ss = String(sec % 60).padStart(2, '0');
        ctx.fillStyle = 'rgba(56, 12, 14, 0.92)';
        roundRectPath(ctx, -22, -9, 44, 18, 7);
        ctx.fill();
        ctx.strokeStyle = '#ff5252';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = '#ffcdd2';
        ctx.font = '800 9.5px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`🔒${mm}:${ss}`, 0, 0.5);
      } else if (waitingCount > 0) {
        const costText = isKai ? '肉15' : isPinscher ? '肉4' : '肉10';
        ctx.fillStyle = 'rgba(28, 14, 8, 0.85)';
        roundRectPath(ctx, -16, -9, 32, 17, 7);
        ctx.fill();
        ctx.strokeStyle = '#ff8a65';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = '#ffd5b8';
        ctx.font = '700 10px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(costText, 0, 0);
      }

      // Draw accumulated poop piles (1..3) neatly along lower rim of bed
      if (poopCount > 0) {
        const poopOffsets = [
          { x: 14, y: 12 },
          { x: 2, y: 15 },
          { x: -11, y: 12 },
        ];
        const showCount = Math.min(3, poopCount);
        for (let i = 0; i < showCount; i++) {
          this.drawPoopSwirl(ctx, poopOffsets[i].x, poopOffsets[i].y, 0.88);
        }
      }

      ctx.restore();
    }

    drawPoopSwirl(ctx, x, y, scale) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      ctx.fillStyle = '#6d4423';
      ctx.strokeStyle = '#361d0a';
      ctx.lineWidth = 1.1;

      // Bottom tier
      ctx.beginPath();
      ctx.ellipse(0, 3.0, 6.2, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Middle tier
      ctx.beginPath();
      ctx.ellipse(0, 0.2, 4.6, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Top swirl peak
      ctx.beginPath();
      ctx.moveTo(-2.6, -1.2);
      ctx.quadraticCurveTo(0, -6.2, 2.6, -1.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tiny highlight
      ctx.fillStyle = 'rgba(255, 224, 185, 0.35)';
      ctx.beginPath();
      ctx.ellipse(-1.4, -0.4, 1.3, 0.7, -0.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    /**
     * Toilet Tile (トイレタイル: cost 10 meat, purifies 1 poop every 5 seconds)
     */
    drawToiletTile(ctx, tile) {
      const x = tile.x;
      const y = tile.y;
      const queuedPoop = tile.toiletPoop || 0;
      const progress = tile.toiletProgress || 0;

      ctx.save();
      ctx.translate(x, y);

      // Clean tiled restroom base
      this.traceHex(ctx, 0, 0, HEX_SIZE * 0.78);
      const grad = ctx.createRadialGradient(-4, -5, 4, 0, 0, HEX_SIZE * 0.78);
      grad.addColorStop(0, '#eef9ff');
      grad.addColorStop(0.75, '#cdeaf9');
      grad.addColorStop(1, '#99cfe8');
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = '#4fb3d9';
      ctx.lineWidth = 3.0;
      ctx.stroke();

      // Inner pet-toilet absorbent pad tray
      roundRectPath(ctx, -16, -13, 32, 24, 6);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#7ec8e8';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Subtle diamond pad quilting
      ctx.strokeStyle = 'rgba(110, 195, 232, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-14, -1);
      ctx.lineTo(14, -1);
      ctx.moveTo(0, -11);
      ctx.lineTo(0, 9);
      ctx.stroke();

      if (queuedPoop > 0) {
        const show = Math.min(3, queuedPoop);
        const xs = show === 1 ? [0] : show === 2 ? [-6, 6] : [-8, 0, 8];
        for (let i = 0; i < show; i++) {
          this.drawPoopSwirl(ctx, xs[i], -2, 0.78);
        }

        // Aqua purification progress bar (5s per poop)
        const bw = 34;
        const bh = 6;
        roundRectPath(ctx, -bw * 0.5, 11, bw, bh, 3);
        ctx.fillStyle = 'rgba(16, 40, 52, 0.85)';
        ctx.fill();

        const fw = Math.max(2, (bw - 2) * Math.min(1, progress));
        roundRectPath(ctx, -bw * 0.5 + 1, 12, fw, bh - 2, 2);
        ctx.fillStyle = '#4dd0e1';
        ctx.fill();
      } else {
        // Sparkling water-drop emblem when clean & ready
        ctx.fillStyle = '#4dd0e1';
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.quadraticCurveTo(6.5, -1, 0, 5.5);
        ctx.quadraticCurveTo(-6.5, -1, 0, -8);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
        ctx.beginPath();
        ctx.arc(-1.8, -1.5, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    /**
     * Anime-style Gloom Mark (どんよりマーク) shown above dogs with 2+ poop on their bed
     */
    drawGloomMark(ctx, x, y, isStuck, time) {
      const bob = Math.sin(time * 3.5) * 1.6;
      ctx.save();
      ctx.translate(x, y + bob);

      // Moody purple-blue aura cloud
      ctx.fillStyle = isStuck ? 'rgba(62, 54, 118, 0.85)' : 'rgba(84, 78, 148, 0.72)';
      ctx.beginPath();
      ctx.arc(-6, -2, 5.5, 0, Math.PI * 2);
      ctx.arc(0, -5, 6.8, 0, Math.PI * 2);
      ctx.arc(6.5, -2, 5.2, 0, Math.PI * 2);
      ctx.fill();

      // Classic vertical gloom lines
      ctx.strokeStyle = isStuck ? '#b8b0ff' : '#d2ccff';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 4.5, -5);
        ctx.lineTo(i * 4.5, 4 + (i === 0 ? 2 : 0));
        ctx.stroke();
      }

      ctx.restore();
    }

    /**
     * Tiny Mameshiba cleaner sprite (0.76x size, mint scarf, visibly carries poop to toilet!)
     */
    drawMameshiba(ctx, m, time) {
      const isMoving = m.state !== 'idle';
      const hop = isMoving ? Math.abs(Math.sin(m.walkPhase)) * 2.0 : Math.sin(time * 3.2 + m.id) * 0.4;
      const wag = Math.sin(m.wagPhase) * 0.45;

      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.scale(0.76, 0.76);

      // Soft ground shadow
      ctx.fillStyle = 'rgba(24, 12, 6, 0.30)';
      ctx.beginPath();
      ctx.ellipse(0, 3.5, 9.5, 7.2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(0, -hop);
      ctx.rotate(m.angle);

      // Tail
      ctx.save();
      ctx.translate(-8.8, 0);
      ctx.rotate(wag);
      ctx.fillStyle = '#f2ba77';
      ctx.strokeStyle = '#7c471b';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(-2.8, 0, 4.2, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Paws
      const swing = isMoving ? Math.sin(m.walkPhase) * 2.8 : 0;
      ctx.fillStyle = '#fff6e8';
      ctx.strokeStyle = '#7c471b';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.ellipse(-5 - swing * 0.5, -5.2, 2.5, 1.8, 0, 0, Math.PI * 2);
      ctx.ellipse(-5 + swing * 0.5, 5.2, 2.5, 1.8, 0, 0, Math.PI * 2);
      ctx.ellipse(4.8 + swing, -5.0, 2.5, 1.8, 0, 0, Math.PI * 2);
      ctx.ellipse(4.8 - swing, 5.0, 2.5, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Plump cream-tan body
      ctx.fillStyle = '#f2ba77';
      ctx.strokeStyle = '#7c471b';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(-1.8, 0, 8.2, 6.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Mint cleaner bandana
      ctx.strokeStyle = '#26c6da';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(2.5, 0, 5.8, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();

      // Head
      ctx.save();
      ctx.translate(5.4, 0);
      ctx.fillStyle = '#f2ba77';
      ctx.strokeStyle = '#7c471b';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.6, 7.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fff8ec';
      ctx.beginPath();
      ctx.ellipse(2.4, 0, 4.8, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f2ba77';
      ctx.beginPath();
      ctx.moveTo(-4.2, -5.2);
      ctx.quadraticCurveTo(3.0, 0, -4.2, 5.2);
      ctx.quadraticCurveTo(-6.8, 0, -4.2, -5.2);
      ctx.fill();

      // Ears
      ctx.fillStyle = '#d99852';
      ctx.strokeStyle = '#7c471b';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(-3.0, -5.0);
      ctx.lineTo(-0.8, -9.2);
      ctx.lineTo(1.6, -5.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-3.0, 5.0);
      ctx.lineTo(-0.8, 9.2);
      ctx.lineTo(1.6, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Eyes & nose
      ctx.fillStyle = '#24130a';
      ctx.beginPath();
      ctx.arc(2.5, -2.9, 1.35, 0, Math.PI * 2);
      ctx.arc(2.5, 2.9, 1.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(2.9, -3.2, 0.45, 0, Math.PI * 2);
      ctx.arc(2.9, 2.6, 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1f1008';
      ctx.beginPath();
      ctx.ellipse(6.2, 0, 1.5, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Carrying poop visibly in front of snout!
      if (m.carryingPoop) {
        ctx.rotate(-m.angle); // keep poop upright
        this.drawPoopSwirl(ctx, Math.cos(m.angle) * 11, Math.sin(m.angle) * 11, 0.92);
      }

      ctx.restore();
      ctx.restore();
    }

    /**
     * Meat Storage Tile (肉貯蔵タイル: cost 10 meat, +50 meat capacity each)
     */
    drawMeatStorageTile(ctx, x, y, fillRatio) {
      ctx.save();
      ctx.translate(x, y);

      // Wooden subterranean larder hex crate
      this.traceHex(ctx, 0, 0, HEX_SIZE * 0.78);
      const binGrad = ctx.createRadialGradient(-4, -5, 4, 0, 0, HEX_SIZE * 0.78);
      binGrad.addColorStop(0, '#5e3c26');
      binGrad.addColorStop(0.75, '#472c1b');
      binGrad.addColorStop(1, '#331e12');
      ctx.fillStyle = binGrad;
      ctx.fill();

      // Warm wooden border frame
      ctx.strokeStyle = '#b97b49';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      // Inner recessed rim
      this.traceHex(ctx, 0, 0, HEX_SIZE * 0.66);
      ctx.strokeStyle = 'rgba(24, 12, 6, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Draw bone-in meat chunks (1..4 chunks based on current meat fullness)
      const chunkCount = fillRatio <= 0.02
        ? 0
        : fillRatio < 0.3
          ? 1
          : fillRatio < 0.6
            ? 2
            : fillRatio < 0.85
              ? 3
              : 4;

      const slots = [
        { x: -8, y: 5, rot: -0.35 },
        { x: 9, y: 6, rot: 0.3 },
        { x: -7, y: -7, rot: 0.25 },
        { x: 8, y: -6, rot: -0.25 },
      ];

      if (chunkCount === 0) {
        // Subtle engraved meat icon when empty so storage tile is still unmistakable
        ctx.globalAlpha = 0.26;
        this.drawMeatChunk(ctx, 0, 0, -0.2, 1.05);
        ctx.globalAlpha = 1;
      } else {
        for (let i = 0; i < chunkCount; i++) {
          const s = slots[i];
          this.drawMeatChunk(ctx, s.x, s.y, s.rot, 0.86);
        }
      }

      ctx.restore();
    }

    drawMeatChunk(ctx, x, y, rot, scale) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(scale, scale);

      // Bone sticking out both ends
      ctx.fillStyle = '#fff5e4';
      ctx.strokeStyle = '#755038';
      ctx.lineWidth = 1.1;
      roundRectPath(ctx, -13, -2.1, 26, 4.2, 2);
      ctx.fill();
      ctx.stroke();

      // Bone knobs
      ctx.beginPath();
      ctx.arc(-13, -2.0, 2.2, 0, Math.PI * 2);
      ctx.arc(-13, 2.0, 2.2, 0, Math.PI * 2);
      ctx.arc(13, -2.0, 2.2, 0, Math.PI * 2);
      ctx.arc(13, 2.0, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Plump roasted meat body
      const meatGrad = ctx.createRadialGradient(-2, -3, 1, 0, 0, 9);
      meatGrad.addColorStop(0, '#f2785c');
      meatGrad.addColorStop(0.65, '#c94c38');
      meatGrad.addColorStop(1, '#8c2b1e');
      ctx.fillStyle = meatGrad;
      ctx.strokeStyle = '#4f1810';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8.8, 5.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Glossy highlight & marbling ring
      ctx.fillStyle = 'rgba(255, 224, 200, 0.42)';
      ctx.beginPath();
      ctx.ellipse(-2.5, -2.0, 3.2, 1.4, -0.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    /**
     * Sleeping Crowned King/Queen Shiba Inu (王の柴犬) at (0,0)
     * Curled up lying down (丸く伏せ), breathing gently in sync with a slow sinusoidal cycle.
     */
    drawKingShiba(ctx, x, y, time, happyTimer) {
      // Slow peaceful breathing cycle (~3.4s per breath)
      const breath = Math.sin(time * 1.85);
      const scaleX = 1 + breath * 0.038;
      const scaleY = 1 - breath * 0.028;
      const chestLift = -breath * 1.4;
      const happyBounce = happyTimer > 0 ? Math.sin(happyTimer * 18) * 1.6 : 0;

      ctx.save();
      ctx.translate(x, y + 2);

      // Soft contact shadow under curled sleeping body
      ctx.fillStyle = 'rgba(25, 10, 5, 0.42)';
      ctx.beginPath();
      ctx.ellipse(0, 6, 27 * scaleX, 20, 0, 0, Math.PI * 2);
      ctx.fill();

      // --- Curled Body (丸く伏せ) ---
      ctx.save();
      ctx.translate(0, chestLift * 0.4);
      ctx.scale(scaleX, scaleY);

      // Main curled back/torso
      const bodyGrad = ctx.createRadialGradient(-4, -8, 4, 0, 0, 26);
      bodyGrad.addColorStop(0, '#f2a24e');
      bodyGrad.addColorStop(0.65, '#de8232');
      bodyGrad.addColorStop(1, '#b55d1c');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.ellipse(0, 1, 25, 18.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7c3a10';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Warm cream underside crescent
      ctx.fillStyle = '#fff2dc';
      ctx.beginPath();
      ctx.ellipse(2, 7.5, 15.5, 8.5, 0.08, 0, Math.PI * 2);
      ctx.fill();

      // Fluffy curled Shiba tail wrapping neatly around right hip
      ctx.save();
      ctx.translate(15, 2 + breath * 0.8);
      ctx.rotate(breath * 0.06);
      ctx.fillStyle = '#e89442';
      ctx.beginPath();
      ctx.ellipse(2, -1, 10.5, 7.2, -0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7c3a10';
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // Cream tail tip
      ctx.fillStyle = '#fff4e0';
      ctx.beginPath();
      ctx.ellipse(6, -3.5, 5.2, 3.8, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Cute tucked front paws peeking below chin
      ctx.fillStyle = '#fff2dc';
      ctx.strokeStyle = '#8a4618';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(-10, 11.5, 5.8, 3.8, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(1, 12.2, 5.8, 3.8, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      // --- Sleeping Head (resting gently forward on tucked paws) ---
      ctx.save();
      ctx.translate(-5, -3 + chestLift + happyBounce * 0.5);
      ctx.rotate(breath * 0.025);

      // Left & Right pointed Shiba ears
      this.drawShibaEar(ctx, -10.5, -10.5, -0.48, 1.0);
      this.drawShibaEar(ctx, 9.5, -10.5, 0.45, 1.0);

      // Head base
      const headGrad = ctx.createRadialGradient(-2, -4, 2, 0, 0, 16);
      headGrad.addColorStop(0, '#f4a858');
      headGrad.addColorStop(0.75, '#df8434');
      headGrad.addColorStop(1, '#bd641e');
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 14.5, 12.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7c3a10';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Iconic Shiba cream cheeks & lower muzzle mask
      ctx.fillStyle = '#fff4e2';
      ctx.beginPath();
      ctx.ellipse(-6.2, 4.2, 7.2, 5.6, -0.15, 0, Math.PI * 2);
      ctx.ellipse(6.2, 4.2, 7.2, 5.6, 0.15, 0, Math.PI * 2);
      ctx.ellipse(0, 5.2, 7.5, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Iconic cream eyebrow dots (まろ眉)
      ctx.fillStyle = '#fff4e2';
      ctx.beginPath();
      ctx.ellipse(-4.4, -3.3, 2.3, 1.5, -0.2, 0, Math.PI * 2);
      ctx.ellipse(4.4, -3.3, 2.3, 1.5, 0.2, 0, Math.PI * 2);
      ctx.fill();

      // Peaceful closed sleeping eyes (curved U arcs)
      ctx.strokeStyle = '#3b2112';
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-5.2, 0.4, 3.0, 0.18 * Math.PI, 0.82 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(5.2, 0.4, 3.0, 0.18 * Math.PI, 0.82 * Math.PI);
      ctx.stroke();

      // Rosy sleeping cheeks (extra rosy when patted!)
      ctx.fillStyle = happyTimer > 0
        ? 'rgba(255, 118, 128, 0.55)'
        : 'rgba(244, 128, 118, 0.28)';
      ctx.beginPath();
      ctx.ellipse(-9.2, 3.5, 3.0, 1.8, 0, 0, Math.PI * 2);
      ctx.ellipse(9.2, 3.5, 3.0, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Little dark nose & peaceful tiny smile
      ctx.fillStyle = '#2d190e';
      ctx.beginPath();
      ctx.ellipse(0, 4.0, 2.7, 2.0, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#5c331c';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(-1.8, 6.0, 1.9, 0.1 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(1.8, 6.0, 1.9, 0.15 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();

      // --- Golden Royal Crown (王冠) ---
      this.drawCrown(ctx, 0, -13.2 + breath * 0.35);

      ctx.restore();
      ctx.restore();
    }

    drawShibaEar(ctx, x, y, rot, scale) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(scale, scale);

      ctx.fillStyle = '#d97c2e';
      ctx.strokeStyle = '#7c3a10';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-4.8, 4.5);
      ctx.quadraticCurveTo(0, -6.5, 4.8, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner ear triangle
      ctx.fillStyle = '#ffdfc4';
      ctx.beginPath();
      ctx.moveTo(-2.6, 3.4);
      ctx.quadraticCurveTo(0, -2.5, 2.6, 3.4);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    drawCrown(ctx, x, y) {
      ctx.save();
      ctx.translate(x, y);

      const grad = ctx.createLinearGradient(0, -8, 0, 4);
      grad.addColorStop(0, '#fff29c');
      grad.addColorStop(0.5, '#ffd23f');
      grad.addColorStop(1, '#d99300');

      ctx.fillStyle = grad;
      ctx.strokeStyle = '#8a5200';
      ctx.lineWidth = 1.3;
      ctx.lineJoin = 'round';

      ctx.beginPath();
      ctx.moveTo(-8.5, 3.5);
      ctx.lineTo(-9.5, -5.5);
      ctx.lineTo(-4.2, -1.2);
      ctx.lineTo(0, -8.2);
      ctx.lineTo(4.2, -1.2);
      ctx.lineTo(9.5, -5.5);
      ctx.lineTo(8.5, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tiny crown tip pearls
      ctx.fillStyle = '#fff5b8';
      ctx.beginPath();
      ctx.arc(-9.5, -5.8, 1.5, 0, Math.PI * 2);
      ctx.arc(0, -8.6, 1.8, 0, Math.PI * 2);
      ctx.arc(9.5, -5.8, 1.5, 0, Math.PI * 2);
      ctx.fill();

      // Center ruby & side emerald/sapphire gems
      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.arc(0, 0.5, 1.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#2ec4b6';
      ctx.beginPath();
      ctx.arc(-4.8, 1.1, 1.2, 0, Math.PI * 2);
      ctx.arc(4.8, 1.1, 1.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    /**
     * Wild Boar emblem (イノシシマーク) drawn on unbroken boar tiles
     */
    drawBoarTileMark(ctx, x, y, isAdjacent, count) {
      ctx.save();
      ctx.translate(x, y);

      const pulse = isAdjacent ? 0.5 + 0.5 * Math.sin(this.game.time * 4.5) : 0;

      // Dark crimson emblem medallion
      ctx.fillStyle = isAdjacent
        ? `rgba(175, 48, 38, ${0.42 + pulse * 0.16})`
        : 'rgba(130, 38, 32, 0.34)';
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isAdjacent ? 'rgba(255, 138, 118, 0.78)' : 'rgba(218, 110, 96, 0.45)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Stylized boar head silhouette
      // Ears
      ctx.fillStyle = '#4a3126';
      ctx.strokeStyle = '#1e110c';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-10, -4);
      ctx.lineTo(-12.5, -11.5);
      ctx.lineTo(-4.5, -8.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(10, -4);
      ctx.lineTo(12.5, -11.5);
      ctx.lineTo(4.5, -8.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Main head oval
      ctx.fillStyle = '#5c3c2e';
      ctx.beginPath();
      ctx.ellipse(0, -1, 11.5, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Curved ivory tusks jutting up from snout sides
      ctx.fillStyle = '#fff5e0';
      ctx.strokeStyle = '#6e4e35';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(-7.5, 5.5);
      ctx.quadraticCurveTo(-13.5, 4.5, -11.5, -2.2);
      ctx.quadraticCurveTo(-8.8, 2.2, -5.5, 3.0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(7.5, 5.5);
      ctx.quadraticCurveTo(13.5, 4.5, 11.5, -2.2);
      ctx.quadraticCurveTo(8.8, 2.2, 5.5, 3.0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Snout disc
      ctx.fillStyle = '#9c6858';
      ctx.strokeStyle = '#2d1812';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(0, 4.5, 6.2, 4.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Nostrils
      ctx.fillStyle = '#24110c';
      ctx.beginPath();
      ctx.ellipse(-2.1, 4.5, 1.1, 1.5, 0, 0, Math.PI * 2);
      ctx.ellipse(2.1, 4.5, 1.1, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Fierce glowing amber eyes
      ctx.fillStyle = '#ffcf5c';
      ctx.beginPath();
      ctx.arc(-4.2, -2.2, 1.8, 0, Math.PI * 2);
      ctx.arc(4.2, -2.2, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Angry brow slash
      ctx.strokeStyle = '#1e110c';
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-6.8, -4.8);
      ctx.lineTo(-2.2, -3.2);
      ctx.moveTo(6.8, -4.8);
      ctx.lineTo(2.2, -3.2);
      ctx.stroke();

      // Spawn count badge (×1, ×2, ×4, ×8, ×10)
      this.drawEnemyCountBadge(ctx, 0, 19, count || 1, false);

      ctx.restore();
    }

    drawEnemyCountBadge(ctx, x, y, count, isBoss) {
      const text = `×${count}`;
      const bw = count >= 10 ? 28 : 24;
      ctx.fillStyle = isBoss ? 'rgba(66, 12, 18, 0.92)' : 'rgba(34, 16, 12, 0.88)';
      roundRectPath(ctx, x - bw * 0.5, y - 7, bw, 14, 6);
      ctx.fill();
      ctx.strokeStyle = isBoss ? '#ffd54f' : '#ffab91';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.fillStyle = isBoss ? '#ffe082' : '#ffe0cc';
      ctx.font = '800 9.5px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x, y + 0.4);
    }

    /**
     * Wild Boar enemy sprite (top-down chibi style matching the Shiba puppies)
     */
    drawBoar(ctx, b, time) {
      const isMoving = b.path.length > 0;
      const hop = isMoving ? Math.abs(Math.sin(b.walkPhase)) * 2.4 : Math.sin(time * 3.5 + b.id) * 0.5;
      const lunge = b.attackLunge > 0 ? Math.sin(b.attackLunge * Math.PI) * 7.5 : 0;
      const hurtJitter = b.hurtTimer > 0 ? (Math.random() - 0.5) * 2.6 : 0;

      ctx.save();
      ctx.translate(b.x + hurtJitter, b.y + hurtJitter);

      // Ground shadow
      ctx.fillStyle = 'rgba(20, 9, 5, 0.44)';
      ctx.beginPath();
      ctx.ellipse(0, 5, 17, 12.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(0, -hop);
      ctx.rotate(b.angle);
      ctx.translate(lunge, 0);

      // Little tufted boar tail at -X
      const tailWag = Math.sin(time * 9 + b.id) * 0.25;
      ctx.save();
      ctx.translate(-15.5, 0);
      ctx.rotate(tailWag);
      ctx.strokeStyle = '#332018';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-5.5, 0);
      ctx.stroke();
      ctx.fillStyle = '#24140e';
      ctx.beginPath();
      ctx.arc(-6.5, 0, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Hooves stepping
      const hoofSwing = isMoving ? Math.sin(b.walkPhase) * 3.5 : 0;
      ctx.fillStyle = '#24150f';
      ctx.beginPath();
      ctx.ellipse(-7 - hoofSwing * 0.5, -10.5, 3.2, 2.2, 0, 0, Math.PI * 2);
      ctx.ellipse(-7 + hoofSwing * 0.5, 10.5, 3.2, 2.2, 0, 0, Math.PI * 2);
      ctx.ellipse(7 + hoofSwing, -10.2, 3.2, 2.2, 0, 0, Math.PI * 2);
      ctx.ellipse(7 - hoofSwing, 10.2, 3.2, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Bulky bristly body
      ctx.fillStyle = b.hurtTimer > 0 ? '#8c4b3b' : '#52372b';
      ctx.strokeStyle = '#21130d';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(-1.5, 0, 15.5, 11.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Spiky dark dorsal mane ridge along back
      ctx.fillStyle = '#2d1c15';
      ctx.beginPath();
      ctx.ellipse(-3, 0, 12.2, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Boar Head (+X)
      ctx.save();
      ctx.translate(10.5, 0);

      // Rounded boar ears
      ctx.fillStyle = '#472f24';
      ctx.strokeStyle = '#21130d';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(-2.5, -8.5, 4.2, 2.6, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-2.5, 8.5, 4.2, 2.6, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Curved ivory tusks jutting forward on both sides!
      ctx.fillStyle = '#fff5e0';
      ctx.strokeStyle = '#6e4e35';
      ctx.lineWidth = 1.2;
      // Left tusk
      ctx.beginPath();
      ctx.moveTo(4.5, -5.0);
      ctx.quadraticCurveTo(13.0, -9.8, 12.2, -3.5);
      ctx.quadraticCurveTo(9.0, -5.2, 5.2, -2.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Right tusk
      ctx.beginPath();
      ctx.moveTo(4.5, 5.0);
      ctx.quadraticCurveTo(13.0, 9.8, 12.2, 3.5);
      ctx.quadraticCurveTo(9.0, 5.2, 5.2, 2.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Head dome
      ctx.fillStyle = b.hurtTimer > 0 ? '#9c5644' : '#5e4032';
      ctx.strokeStyle = '#21130d';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8.2, 8.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Blunt boar snout at tip
      ctx.fillStyle = '#9c6756';
      ctx.strokeStyle = '#29150f';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(7.2, 0, 3.8, 5.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Nostrils
      ctx.fillStyle = '#24110c';
      ctx.beginPath();
      ctx.arc(8.1, -1.7, 1.0, 0, Math.PI * 2);
      ctx.arc(8.1, 1.7, 1.0, 0, Math.PI * 2);
      ctx.fill();

      // Fierce glowing amber eyes
      ctx.fillStyle = '#ffcf5c';
      ctx.beginPath();
      ctx.arc(2.2, -3.8, 1.65, 0, Math.PI * 2);
      ctx.arc(2.2, 3.8, 1.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1c0d08';
      ctx.beginPath();
      ctx.arc(2.6, -3.8, 0.75, 0, Math.PI * 2);
      ctx.arc(2.6, 3.8, 0.75, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      ctx.restore();
    }

    /**
     * Wild Bear Boss emblem (熊マーク) drawn on the Bear Boss tile
     */
    drawBearTileMark(ctx, x, y, isAdjacent, count) {
      ctx.save();
      ctx.translate(x, y);

      const pulse = 0.5 + 0.5 * Math.sin(this.game.time * 4.2);

      // Boss crimson-gold medallion
      ctx.fillStyle = isAdjacent
        ? `rgba(185, 36, 52, ${0.52 + pulse * 0.18})`
        : 'rgba(135, 26, 40, 0.45)';
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isAdjacent
        ? '#ffd54f'
        : `rgba(255, 196, 86, ${0.58 + pulse * 0.22})`;
      ctx.lineWidth = 2.0;
      ctx.stroke();

      // Round bear ears
      ctx.fillStyle = '#291c18';
      ctx.strokeStyle = '#120b09';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(-9.5, -8.5, 4.6, 0, Math.PI * 2);
      ctx.arc(9.5, -8.5, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#6e4c3d';
      ctx.beginPath();
      ctx.arc(-9.5, -8.5, 2.2, 0, Math.PI * 2);
      ctx.arc(9.5, -8.5, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Broad bear head
      ctx.fillStyle = '#33231d';
      ctx.beginPath();
      ctx.ellipse(0, 0.5, 13.0, 11.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tan muzzle
      ctx.fillStyle = '#a87d63';
      ctx.beginPath();
      ctx.ellipse(0, 4.2, 6.8, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Big dark bear nose
      ctx.fillStyle = '#170e0b';
      ctx.beginPath();
      ctx.ellipse(0, 2.2, 3.6, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Fierce red-amber eyes
      ctx.fillStyle = '#ff6b57';
      ctx.beginPath();
      ctx.arc(-4.8, -2.5, 2.0, 0, Math.PI * 2);
      ctx.arc(4.8, -2.5, 2.0, 0, Math.PI * 2);
      ctx.fill();

      // Scowling brow
      ctx.strokeStyle = '#120b09';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-7.8, -5.2);
      ctx.lineTo(-2.5, -3.5);
      ctx.moveTo(7.8, -5.2);
      ctx.lineTo(2.5, -3.5);
      ctx.stroke();

      this.drawEnemyCountBadge(ctx, 0, 20, count || 1, true);

      ctx.restore();
    }

    /**
     * Wild Bear Boss sprite (ツキノワグマ: imposing black-brown bear with crescent chest mark & claws)
     */
    drawBear(ctx, b, time) {
      const isMoving = b.path.length > 0;
      const hop = isMoving ? Math.abs(Math.sin(b.walkPhase)) * 2.6 : Math.sin(time * 2.8 + b.id) * 0.7;
      const lunge = b.attackLunge > 0 ? Math.sin(b.attackLunge * Math.PI) * 9.0 : 0;
      const sweepSpin = b.sweepAnim > 0 ? Math.sin(b.sweepAnim * Math.PI) * 0.65 : 0;
      const hurtJitter = b.hurtTimer > 0 ? (Math.random() - 0.5) * 3.0 : 0;

      ctx.save();
      ctx.translate(b.x + hurtJitter, b.y + hurtJitter);

      // Heavy boss shadow
      ctx.fillStyle = 'rgba(16, 6, 4, 0.52)';
      ctx.beginPath();
      ctx.ellipse(0, 7, 25, 19, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(0, -hop);
      ctx.rotate(b.angle + sweepSpin);
      ctx.translate(lunge, 0);

      // Stubby round bear tail at -X
      ctx.fillStyle = '#241915';
      ctx.strokeStyle = '#120b09';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(-21, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Massive paws with gleaming claws
      const pawSwing = isMoving ? Math.sin(b.walkPhase) * 4.2 : 0;
      const clawReach = b.sweepAnim > 0 ? 5.5 : 0;
      ctx.fillStyle = '#291c17';
      ctx.strokeStyle = '#120b09';
      ctx.lineWidth = 1.5;
      // Hind paws
      ctx.beginPath();
      ctx.ellipse(-10 - pawSwing * 0.5, -16, 5.2, 3.8, 0, 0, Math.PI * 2);
      ctx.ellipse(-10 + pawSwing * 0.5, 16, 5.2, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Front slashing paws
      ctx.beginPath();
      ctx.ellipse(10 + clawReach + pawSwing, -16.5, 6.2, 4.4, 0, 0, Math.PI * 2);
      ctx.ellipse(10 + clawReach - pawSwing, 16.5, 6.2, 4.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Ivory claws on front paws
      ctx.strokeStyle = '#fff3d9';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      for (let side = -1; side <= 1; side += 2) {
        const px = 15 + clawReach + (side < 0 ? pawSwing : -pawSwing);
        const py = side * 16.5;
        ctx.beginPath();
        ctx.moveTo(px, py - 2.2);
        ctx.lineTo(px + 3.8, py - 2.6);
        ctx.moveTo(px, py);
        ctx.lineTo(px + 4.4, py);
        ctx.moveTo(px, py + 2.2);
        ctx.lineTo(px + 3.8, py + 2.6);
        ctx.stroke();
      }

      // Massive shaggy torso
      ctx.fillStyle = b.hurtTimer > 0 ? '#6e3830' : '#2d201b';
      ctx.strokeStyle = '#120b09';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.ellipse(-2, 0, 21.5, 17.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Iconic Tsukinowaguma white crescent mark across shoulders/chest
      ctx.strokeStyle = '#fff3dc';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(4, 0, 12.2, -Math.PI * 0.36, Math.PI * 0.36);
      ctx.stroke();

      // Bear Head (+X)
      ctx.save();
      ctx.translate(15.5, 0);

      // Round bear ears
      ctx.fillStyle = '#291c17';
      ctx.strokeStyle = '#120b09';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-2.5, -10.5, 4.8, 0, Math.PI * 2);
      ctx.arc(-2.5, 10.5, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Head dome
      ctx.fillStyle = b.hurtTimer > 0 ? '#784038' : '#362620';
      ctx.beginPath();
      ctx.ellipse(0, 0, 11.2, 11.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tan snout
      ctx.fillStyle = '#a87d63';
      ctx.strokeStyle = '#1c110d';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(8.2, 0, 5.5, 6.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Big black nose
      ctx.fillStyle = '#120b09';
      ctx.beginPath();
      ctx.ellipse(11.6, 0, 2.6, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Fierce glowing boss eyes
      ctx.fillStyle = '#ff6b57';
      ctx.beginPath();
      ctx.arc(3.4, -4.6, 2.0, 0, Math.PI * 2);
      ctx.arc(3.4, 4.6, 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#140806';
      ctx.beginPath();
      ctx.arc(3.9, -4.6, 0.85, 0, Math.PI * 2);
      ctx.arc(3.9, 4.6, 0.85, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      ctx.restore();
    }

    /**
     * Spotted Hyena raider sprite (ブチハイエナ: sandy tawny coat, dark spots, scruffy dorsal mane, strong jaws)
     */
    drawHyena(ctx, h, time) {
      const isMoving = h.path.length > 0 || h.antState === 'retreating';
      const hop = isMoving ? Math.abs(Math.sin(h.walkPhase)) * 2.2 : Math.sin(time * 3.8 + h.id) * 0.5;
      const lunge = h.attackLunge > 0 ? Math.sin(h.attackLunge * Math.PI) * 6.5 : 0;
      const hurtJitter = h.hurtTimer > 0 ? (Math.random() - 0.5) * 2.5 : 0;

      ctx.save();
      ctx.translate(h.x + hurtJitter, h.y + hurtJitter);

      // Ground shadow
      ctx.fillStyle = 'rgba(18, 10, 6, 0.40)';
      ctx.beginPath();
      ctx.ellipse(0, 4, 15, 10.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(0, -hop);
      ctx.rotate(h.angle);
      ctx.translate(lunge, 0);

      // Bushy dark-tipped tail at -X
      const tailWag = Math.sin(time * 8 + h.id) * 0.25;
      ctx.save();
      ctx.translate(-13, 0);
      ctx.rotate(tailWag);
      ctx.fillStyle = '#3d2515';
      ctx.strokeStyle = '#1c1008';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(-4.0, 0, 5.2, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Stepping dark paws
      const swing = isMoving ? Math.sin(h.walkPhase) * 3.6 : 0;
      ctx.fillStyle = '#4a301d';
      ctx.strokeStyle = '#1c1008';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(-6.5 - swing * 0.5, -8.2, 3.0, 2.1, 0, 0, Math.PI * 2);
      ctx.ellipse(-6.5 + swing * 0.5, 8.2, 3.0, 2.1, 0, 0, Math.PI * 2);
      ctx.ellipse(6.5 + swing, -8.0, 3.2, 2.2, 0, 0, Math.PI * 2);
      ctx.ellipse(6.5 - swing, 8.0, 3.2, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Sandy tawny body with spotted hyena pattern
      ctx.fillStyle = h.hurtTimer > 0 ? '#e39a76' : '#c69557';
      ctx.strokeStyle = '#3b2412';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(-1.2, 0, 13.0, 8.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Iconic dark chocolate hyena spots
      ctx.fillStyle = '#3d2414';
      ctx.beginPath();
      ctx.arc(-7.5, -3.5, 1.9, 0, Math.PI * 2);
      ctx.arc(-7.2, 3.8, 1.7, 0, Math.PI * 2);
      ctx.arc(-2.5, -4.6, 2.1, 0, Math.PI * 2);
      ctx.arc(-2.0, 4.4, 2.0, 0, Math.PI * 2);
      ctx.arc(2.5, -3.4, 1.7, 0, Math.PI * 2);
      ctx.arc(2.8, 3.4, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Scruffy dark dorsal mane ridge along neck/back
      ctx.fillStyle = '#4a2e1a';
      ctx.beginPath();
      ctx.ellipse(1.0, 0, 8.5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Hyena Head (+X)
      ctx.save();
      ctx.translate(9.2, 0);

      // Rounded hyena ears
      ctx.fillStyle = '#4a2e1a';
      ctx.strokeStyle = '#1f1208';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(-2.4, -7.2, 3.6, 0, Math.PI * 2);
      ctx.arc(-2.4, 7.2, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Broad head
      ctx.fillStyle = h.hurtTimer > 0 ? '#e39a76' : '#ba884b';
      ctx.strokeStyle = '#3b2412';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.2, 6.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Dark muzzle & strong jaws
      ctx.fillStyle = '#362115';
      ctx.beginPath();
      ctx.ellipse(5.8, 0, 3.8, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Glowing yellow predator eyes
      ctx.fillStyle = '#ffd54f';
      ctx.beginPath();
      ctx.arc(2.2, -3.2, 1.5, 0, Math.PI * 2);
      ctx.arc(2.2, 3.2, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#140b06';
      ctx.beginPath();
      ctx.arc(2.6, -3.2, 0.7, 0, Math.PI * 2);
      ctx.arc(2.6, 3.2, 0.7, 0, Math.PI * 2);
      ctx.fill();

      // Visibly carry stolen 40 meat in jaws!
      if (h.carriedMeat > 0) {
        this.drawMeatChunk(ctx, 11, 0, Math.PI * 0.5, 0.88);
      }

      ctx.restore();
      ctx.restore();
    }

    drawStunStars(ctx, x, y, time) {
      ctx.save();
      ctx.translate(x, y);
      for (let i = 0; i < 3; i++) {
        const ang = time * 5.2 + (i * Math.PI * 2) / 3;
        const sx = Math.cos(ang) * 10;
        const sy = Math.sin(ang) * 4.2;
        ctx.fillStyle = i % 2 === 0 ? '#ffe066' : '#fff5b8';
        ctx.beginPath();
        ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawBoarHpBar(ctx, b) {
      const isBear = b.kind === 'bear';
      const barW = isBear ? 64 : 40;
      const barH = isBear ? 9 : 7;
      const bx = b.x - barW * 0.5;
      const by = b.y - (isBear ? 35 : 26);
      const pct = Math.max(0, Math.min(1, b.hp / b.maxHp));

      ctx.save();
      roundRectPath(ctx, bx, by, barW, barH, 4);
      ctx.fillStyle = 'rgba(20, 10, 8, 0.90)';
      ctx.fill();

      const pad = 1.3;
      const fillW = Math.max(0, (barW - pad * 2) * pct);
      if (fillW > 0) {
        roundRectPath(ctx, bx + pad, by + pad, fillW, barH - pad * 2, 2.8);
        const grad = ctx.createLinearGradient(bx, by, bx, by + barH);
        if (isBear) {
          grad.addColorStop(0, '#ff8a65');
          grad.addColorStop(0.5, '#e53935');
          grad.addColorStop(1, '#8e0000');
        } else {
          grad.addColorStop(0, '#ff7675');
          grad.addColorStop(1, '#d63031');
        }
        ctx.fillStyle = grad;
        ctx.fill();
      }

      roundRectPath(ctx, bx, by, barW, barH, 4);
      ctx.strokeStyle = isBear ? 'rgba(255, 213, 79, 0.85)' : 'rgba(255, 190, 175, 0.65)';
      ctx.lineWidth = isBear ? 1.5 : 1;
      ctx.stroke();
      ctx.restore();
    }

    /**
     * Adorable chibi top-down Shiba Inu puppy (oriented smoothly along p.angle)
     */
    drawPuppy(ctx, p, time) {
      const isMoving = p.state === 'walking' || p.state === 'goingToDig' || p.state === 'chasingBoar';
      const isDigging = p.state === 'digging';
      const isFighting = p.state === 'fightingBoar';

      // Subtle bounce when walking, digging, or fighting
      const hop = isMoving
        ? Math.abs(Math.sin(p.walkPhase)) * 2.2
        : isDigging
          ? Math.abs(Math.sin(p.digPhase)) * 1.8
          : isFighting
            ? Math.sin(p.attackLunge * Math.PI) * 2.4
            : Math.sin(time * 2.6 + p.id) * 0.4;

      const wag = Math.sin(p.wagPhase) * (isDigging || isFighting ? 0.55 : 0.34);
      const lunge = isDigging
        ? Math.sin(p.digPhase) * 2.2
        : p.attackLunge > 0
          ? Math.sin(p.attackLunge * Math.PI) * 5.2
          : 0;
      const hurtShake = p.hurtTimer > 0 ? (Math.random() - 0.5) * 3.0 : 0;

      const isKai = p.dogType === 'kai';
      const isPinscher = p.dogType === 'pinscher';

      ctx.save();
      ctx.translate(p.x + hurtShake, p.y + hurtShake);
      if (isKai) {
        ctx.scale(1.14, 1.14);
      } else if (isPinscher) {
        ctx.scale(0.86, 0.86);
      }
      if (p.stunTimer > 0) {
        // Visually flattened/knocked-down posture during Sweeping Claw stun
        ctx.scale(1.08, 0.78);
      }

      // Soft ground shadow
      ctx.fillStyle = 'rgba(24, 12, 6, 0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 3.5, 10.5, 7.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Lift slightly on hop
      ctx.translate(0, -hop);
      ctx.rotate(p.angle);
      ctx.translate(lunge, 0);

      // --- Wagging Tail (at -X) ---
      ctx.save();
      ctx.translate(-9.5, 0);
      ctx.rotate(wag);
      if (isPinscher) {
        // Sleek cropped upright Pinscher tail
        ctx.fillStyle = p.coat;
        ctx.strokeStyle = '#0d0b0c';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(-2.0, 0, 3.0, 1.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = p.coat;
        ctx.strokeStyle = isKai ? '#140f0e' : '#6e3410';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(-3.2, 0, 4.6, 3.1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (isKai && p.stripe) {
          // Black tiger band on red curled tail
          ctx.strokeStyle = p.stripe;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(-3.2, -2.5);
          ctx.lineTo(-3.2, 2.5);
          ctx.stroke();
        } else {
          ctx.fillStyle = '#fff2dc';
          ctx.beginPath();
          ctx.arc(-5.2, 0, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // --- Little Paws ---
      const pawSwing = isMoving
        ? Math.sin(p.walkPhase) * 3.0
        : isDigging
          ? Math.sin(p.digPhase * 1.2) * 3.8
          : 0;

      ctx.fillStyle = isPinscher ? (p.tan || '#c96d2c') : isKai ? '#261a16' : '#fff1da';
      ctx.strokeStyle = isPinscher || isKai ? '#120d0c' : '#7c3a10';
      ctx.lineWidth = 1.0;

      // Back paws
      ctx.beginPath();
      ctx.ellipse(-6.0 - pawSwing * 0.5, -5.6, 2.8, 2.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-6.0 + pawSwing * 0.5, 5.6, 2.8, 2.0, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Front paws (reach forward energetically while digging!)
      const digExtend = isDigging ? 3.2 : 0;
      ctx.beginPath();
      ctx.ellipse(5.5 + digExtend + pawSwing, -5.4, 3.0, 2.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(5.5 + digExtend - pawSwing, 5.4, 3.0, 2.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // --- Body ---
      ctx.fillStyle = p.coat;
      ctx.strokeStyle = isKai || isPinscher ? '#120e0d' : '#6e3410';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(-2.2, 0, isPinscher ? 8.4 : 8.8, isPinscher ? 5.6 : 6.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Kai Ken: BOLD RED-AND-BLACK TIGER BRINDLE STRIPES (赤と黒のトラ模様)
      if (isKai) {
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(-2.2, 0, 8.4, 6.4, 0, 0, Math.PI * 2);
        ctx.clip();

        ctx.strokeStyle = p.stripe || '#140f0e';
        ctx.lineWidth = 2.3;
        ctx.lineCap = 'round';
        // Curved bold jet-black tiger stripes across rich red coat
        ctx.beginPath();
        ctx.moveTo(-8.2, -6.2);
        ctx.quadraticCurveTo(-6.2, 0, -8.2, 6.2);
        ctx.moveTo(-4.4, -6.6);
        ctx.quadraticCurveTo(-2.4, 0, -4.4, 6.6);
        ctx.moveTo(-0.4, -6.4);
        ctx.quadraticCurveTo(1.4, 0, -0.4, 6.4);
        ctx.stroke();

        // Dark dorsal spine ridge linking stripes
        ctx.fillStyle = 'rgba(20, 15, 14, 0.72)';
        ctx.beginPath();
        ctx.ellipse(-3.5, 0, 5.8, 1.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Sleek collar accent
      ctx.strokeStyle = p.collar;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.arc(2.5, 0, isPinscher ? 5.2 : 6.1, -Math.PI * 0.44, Math.PI * 0.44);
      ctx.stroke();

      // --- Head (at +X) ---
      ctx.save();
      ctx.translate(5.8, 0);

      // Head fur
      ctx.fillStyle = p.coat;
      ctx.strokeStyle = isKai || isPinscher ? '#120e0d' : '#6e3410';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, isPinscher ? 6.6 : 6.8, isPinscher ? 6.2 : 7.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (isPinscher) {
        // Black-and-tan Pinscher snout & tan cheek/eyebrow markings
        ctx.fillStyle = p.tan || '#c96d2c';
        ctx.beginPath();
        ctx.ellipse(3.6, 0, 4.2, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Glossy black crown over forehead
        ctx.fillStyle = p.coat;
        ctx.beginPath();
        ctx.moveTo(-4.6, -4.8);
        ctx.quadraticCurveTo(3.2, 0, -4.6, 4.8);
        ctx.quadraticCurveTo(-6.8, 0, -4.6, -4.8);
        ctx.fill();

        // Iconic tan Pinscher eyebrow pips
        ctx.fillStyle = p.tan || '#c96d2c';
        ctx.beginPath();
        ctx.arc(1.0, -2.3, 1.15, 0, Math.PI * 2);
        ctx.arc(1.0, 2.3, 1.15, 0, Math.PI * 2);
        ctx.fill();
      } else if (isKai) {
        // Red-and-black tiger-striped Kai Ken face with smoky dark muzzle
        ctx.fillStyle = '#e89970';
        ctx.beginPath();
        ctx.ellipse(2.6, 0, 4.8, 5.2, 0, 0, Math.PI * 2);
        ctx.fill();

        // Red forehead wedge
        ctx.fillStyle = p.coat;
        ctx.beginPath();
        ctx.moveTo(-4.6, -5.6);
        ctx.quadraticCurveTo(3.6, 0, -4.6, 5.6);
        ctx.quadraticCurveTo(-7.2, 0, -4.6, -5.6);
        ctx.fill();

        // Bold jet-black tiger stripes on Kai Ken crown & cheeks
        ctx.strokeStyle = p.stripe || '#140f0e';
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-4.2, -3.5);
        ctx.lineTo(-0.8, -1.8);
        ctx.moveTo(-4.2, 3.5);
        ctx.lineTo(-0.8, 1.8);
        ctx.moveTo(-5.2, 0);
        ctx.lineTo(-1.2, 0);
        ctx.stroke();

        // Warm tan eyebrow dots
        ctx.fillStyle = '#ffdfc4';
        ctx.beginPath();
        ctx.arc(0.6, -2.5, 1.05, 0, Math.PI * 2);
        ctx.arc(0.6, 2.5, 1.05, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Classic Shiba cream cheeks & snout
        ctx.fillStyle = '#fff4e2';
        ctx.beginPath();
        ctx.ellipse(2.6, 0, 5.0, 5.4, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = p.coat;
        ctx.beginPath();
        ctx.moveTo(-4.5, -5.6);
        ctx.quadraticCurveTo(3.4, 0, -4.5, 5.6);
        ctx.quadraticCurveTo(-7.2, 0, -4.5, -5.6);
        ctx.fill();

        ctx.fillStyle = '#fff4e2';
        ctx.beginPath();
        ctx.arc(0.5, -2.5, 1.05, 0, Math.PI * 2);
        ctx.arc(0.5, 2.5, 1.05, 0, Math.PI * 2);
        ctx.fill();
      }

      // Perky triangular ears (taller/sharper for Pinscher, jet-black tipped for Kai Ken)
      ctx.fillStyle = isKai ? '#1a1311' : p.coatDark;
      ctx.strokeStyle = isKai || isPinscher ? '#0d0908' : '#6e3410';
      ctx.lineWidth = 1.0;
      const earTip = isPinscher ? 11.2 : 9.8;
      // Left ear
      ctx.beginPath();
      ctx.moveTo(-3.2, -5.0);
      ctx.lineTo(-0.8, -earTip);
      ctx.lineTo(1.8, -5.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Right ear
      ctx.beginPath();
      ctx.moveTo(-3.2, 5.0);
      ctx.lineTo(-0.8, earTip);
      ctx.lineTo(1.8, 5.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glossy dark eyes
      ctx.fillStyle = isKai ? '#1a0c08' : '#24130a';
      ctx.beginPath();
      ctx.arc(2.7, -3.0, 1.35, 0, Math.PI * 2);
      ctx.arc(2.7, 3.0, 1.35, 0, Math.PI * 2);
      ctx.fill();

      // Eye catchlights
      ctx.fillStyle = isKai ? '#ffe082' : '#ffffff';
      ctx.beginPath();
      ctx.arc(3.1, -3.3, 0.48, 0, Math.PI * 2);
      ctx.arc(3.1, 2.7, 0.48, 0, Math.PI * 2);
      ctx.fill();

      // Button black nose at snout tip
      ctx.fillStyle = '#120a06';
      ctx.beginPath();
      ctx.ellipse(isPinscher ? 7.2 : 6.5, 0, 1.6, 1.9, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      ctx.restore();
    }

    drawParticles(ctx, particles) {
      for (let i = 0; i < particles.length; i++) {
        const pt = particles[i];
        const t = pt.age / pt.life;
        const alpha = Math.max(0, 1 - t);

        ctx.save();
        ctx.globalAlpha = alpha;

        if (pt.type === 'dirt') {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size * (1 - t * 0.4), 0, Math.PI * 2);
          ctx.fill();
        } else if (pt.type === 'sparkle') {
          ctx.translate(pt.x, pt.y);
          ctx.rotate(t * 2.5);
          ctx.fillStyle = pt.color;
          const s = pt.size * (1 - t * 0.35);
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.lineTo(s * 0.32, -s * 0.32);
          ctx.lineTo(s, 0);
          ctx.lineTo(s * 0.32, s * 0.32);
          ctx.lineTo(0, s);
          ctx.lineTo(-s * 0.32, s * 0.32);
          ctx.lineTo(-s, 0);
          ctx.lineTo(-s * 0.32, -s * 0.32);
          ctx.closePath();
          ctx.fill();
        } else if (pt.type === 'ring') {
          this.traceHex(ctx, pt.x, pt.y, HEX_SIZE * (0.72 + t * 0.35));
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 2.5 * (1 - t);
          ctx.stroke();
        } else if (pt.type === 'zzz') {
          const fade = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
          ctx.globalAlpha = Math.max(0, fade * 0.85);
          ctx.fillStyle = pt.color;
          ctx.font = `700 ${Math.round(pt.size + t * 5)}px "Segoe UI", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('z', pt.x + Math.sin(t * 4) * 3, pt.y);
        } else if (pt.type === 'heart') {
          ctx.translate(pt.x, pt.y);
          const s = (0.7 + t * 0.4) * (pt.size / 12);
          ctx.scale(s, s);
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.moveTo(0, 4);
          ctx.bezierCurveTo(-7, -2, -7, -9, 0, -4);
          ctx.bezierCurveTo(7, -9, 7, -2, 0, 4);
          ctx.fill();
        } else if (pt.type === 'sweep') {
          const rad = pt.size * (0.28 + t * 0.78);
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 5.5 * (1 - t);
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
          ctx.stroke();

          // Three glowing claw-slash arcs
          ctx.strokeStyle = '#ffe082';
          ctx.lineWidth = 3.2 * (1 - t);
          ctx.lineCap = 'round';
          for (let k = 0; k < 3; k++) {
            const rArc = rad * (0.72 + k * 0.13);
            const start = t * 1.4 + k * 0.35;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, rArc, start, start + Math.PI * 0.85);
            ctx.stroke();
          }
        } else if (pt.type === 'text') {
          const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
          ctx.globalAlpha = Math.max(0, fade);
          ctx.font = `800 ${pt.size}px "Hiragino Sans", "Segoe UI", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 3.2;
          ctx.strokeStyle = 'rgba(22, 11, 6, 0.88)';
          ctx.strokeText(pt.text, pt.x, pt.y);
          ctx.fillStyle = pt.color;
          ctx.fillText(pt.text, pt.x, pt.y);
        }

        ctx.restore();
      }
    }
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  global.ShibaRenderer = Renderer;
})(window);

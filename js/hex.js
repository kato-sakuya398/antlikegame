/**
 * Hex Grid Utilities (Pointy-Top Axial Coordinates)
 * Center radius = 6 => 127 hexes total.
 */
(function (global) {
  'use strict';

  const SQRT3 = Math.sqrt(3);

  // 6 axial neighbor directions (clockwise starting from East)
  const DIRECTIONS = [
    { q: 1, r: 0 },
    { q: 1, r: -1 },
    { q: 0, r: -1 },
    { q: -1, r: 0 },
    { q: -1, r: 1 },
    { q: 0, r: 1 },
  ];

  function key(q, r) {
    return `${q},${r}`;
  }

  function distance(q1, r1, q2, r2) {
    const dq = q1 - q2;
    const dr = r1 - r2;
    const ds = -q1 - r1 - (-q2 - r2);
    return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(ds));
  }

  function axialToPixel(q, r, size) {
    return {
      x: size * SQRT3 * (q + r * 0.5),
      y: size * 1.5 * r,
    };
  }

  function pixelToAxial(x, y, size) {
    const fq = ((SQRT3 / 3) * x - (1 / 3) * y) / size;
    const fr = ((2 / 3) * y) / size;
    return axialRound(fq, fr);
  }

  function axialRound(fq, fr) {
    const fs = -fq - fr;
    let q = Math.round(fq);
    let r = Math.round(fr);
    let s = Math.round(fs);

    const qDiff = Math.abs(q - fq);
    const rDiff = Math.abs(r - fr);
    const sDiff = Math.abs(s - fs);

    if (qDiff > rDiff && qDiff > sDiff) {
      q = -r - s;
    } else if (rDiff > sDiff) {
      r = -q - s;
    }
    return { q, r };
  }

  function getNeighbors(q, r) {
    return DIRECTIONS.map((d) => ({ q: q + d.q, r: r + d.r }));
  }

  function generateHexDisk(radius) {
    const coords = [];
    for (let q = -radius; q <= radius; q++) {
      const r1 = Math.max(-radius, -q - radius);
      const r2 = Math.min(radius, -q + radius);
      for (let r = r1; r <= r2; r++) {
        coords.push({ q, r });
      }
    }
    return coords;
  }

  /**
   * Deterministic pseudo-random helper per hex coordinate for soil texture details
   */
  function hashCoord(q, r, salt) {
    let h = (q * 374761393 + r * 668265263 + (salt || 0) * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  /**
   * BFS shortest path on walkable hexes ONLY.
   * Ensures puppies never pass through undug soil walls.
   *
   * @param {string} startKey
   * @param {Set<string>} goalSet - one or more acceptable destination keys
   * @param {function(string): string[]} getWalkableNeighbors
   * @returns {string[] | null} array of hex keys from startKey to matched goal (inclusive), or null
   */
  function bfsShortestPath(startKey, goalSet, getWalkableNeighbors) {
    if (!goalSet || goalSet.size === 0) return null;
    if (goalSet.has(startKey)) return [startKey];

    const queue = [startKey];
    const cameFrom = new Map();
    cameFrom.set(startKey, null);

    let head = 0;
    while (head < queue.length) {
      const current = queue[head++];
      const neighbors = getWalkableNeighbors(current);
      for (let i = 0; i < neighbors.length; i++) {
        const next = neighbors[i];
        if (cameFrom.has(next)) continue;
        cameFrom.set(next, current);
        if (goalSet.has(next)) {
          // Reconstruct path
          const path = [];
          let cur = next;
          while (cur !== null) {
            path.push(cur);
            cur = cameFrom.get(cur);
          }
          path.reverse();
          return path;
        }
        queue.push(next);
      }
    }
    return null;
  }

  /**
   * BFS distance map from a start hex to all reachable walkable hexes.
   * Useful for distributing puppies cleanly across accessible adjacent tiles.
   */
  function bfsDistances(startKey, getWalkableNeighbors) {
    const dist = new Map();
    dist.set(startKey, 0);
    const queue = [startKey];
    let head = 0;
    while (head < queue.length) {
      const current = queue[head++];
      const d = dist.get(current);
      const neighbors = getWalkableNeighbors(current);
      for (let i = 0; i < neighbors.length; i++) {
        const next = neighbors[i];
        if (!dist.has(next)) {
          dist.set(next, d + 1);
          queue.push(next);
        }
      }
    }
    return dist;
  }

  global.Hex = {
    SQRT3,
    DIRECTIONS,
    key,
    distance,
    axialToPixel,
    pixelToAxial,
    axialRound,
    getNeighbors,
    generateHexDisk,
    hashCoord,
    bfsShortestPath,
    bfsDistances,
  };
})(window);

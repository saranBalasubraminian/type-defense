/* Type Defense game logic: no DOM, no canvas. The renderer reads `game` and drains
   `game.events`; tests drive it directly with a seeded random generator. */
(function (root) {
  'use strict';
  const Words = typeof module !== 'undefined' && module.exports ? require('./words.js') : root.Words;

  /* ---------- world (480 x 270 logical pixels; HUD uses the top 24) ---------- */
  const W = 480, H = 270;
  const PATH = [[-14, 78], [104, 78], [104, 214], [236, 214], [236, 112], [360, 112], [360, 214], [430, 214]];
  const BASE = { x: 452, y: 206 };
  const CANNON = { x: 446, y: 186 };
  const SEGS = [];
  let PATH_LEN = 0;
  for (let i = 1; i < PATH.length; i++) {
    const [x0, y0] = PATH[i - 1], [x1, y1] = PATH[i];
    const len = Math.hypot(x1 - x0, y1 - y0);
    SEGS.push({ x0, y0, x1, y1, len, start: PATH_LEN });
    PATH_LEN += len;
  }
  function pointAt(d) {
    if (d <= 0) return { x: PATH[0][0], y: PATH[0][1], dir: 1 };
    for (const s of SEGS) {
      if (d <= s.start + s.len) {
        const t = (d - s.start) / s.len;
        return { x: s.x0 + (s.x1 - s.x0) * t, y: s.y0 + (s.y1 - s.y0) * t, dir: s.x1 >= s.x0 ? 1 : -1 };
      }
    }
    const [x, y] = PATH[PATH.length - 1];
    return { x, y, dir: 1 };
  }

  /* ---------- enemies, towers, economy ---------- */
  const KINDS = {
    walker: { speed: 15, dmg: 1 },
    runner: { speed: 27, dmg: 1 },
    tank: { speed: 9, dmg: 2 },
    boss: { speed: 6.5, dmg: 4 },
  };

  const TOWERS = {
    frost: { name: 'FROST', pos: { x: 170, y: 176 }, radius: [0, 62, 76, 92], slow: [0, 0.25, 0.35, 0.45] },
    pulse: { name: 'PULSE', pos: { x: 298, y: 166 }, radius: [0, 44, 58, 72], strips: [0, 1, 1, 2] },
    laser: { name: 'LASER', pos: { x: 300, y: 58 }, cooldown: [0, 6, 4.5, 3] },
  };
  const UPGRADE_COST = [0, 40, 80, 140]; // cost to reach level 1, 2, 3
  const MAX_LEVEL = 3;
  const REPAIR = { cost: 30, hp: 3 };
  const MAX_HP = 10;

  const multiplier = (combo) => Math.min(4, 1 + Math.floor(combo / 10));

  /* Small deterministic generator so tests (and replays) are repeatable. */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* The enemies of wave n, in spawn order. Harder kinds and longer words arrive over time. */
  function makeWave(n, rng) {
    const count = 5 + n * 2;
    const runnerP = n >= 2 ? Math.min(0.35, 0.1 + 0.04 * n) : 0;
    const tankP = n >= 3 ? Math.min(0.3, 0.05 + 0.03 * n) : 0;
    const list = [];
    for (let i = 0; i < count; i++) {
      const r = rng();
      if (r < tankP) list.push({ kind: 'tank', tier: 3 });
      else if (r < tankP + runnerP) list.push({ kind: 'runner', tier: 1 });
      else {
        const t = rng();
        const tier = t < Math.max(0.15, 0.85 - 0.13 * n) ? 1 : t < 1 - Math.min(0.35, 0.04 * n) ? 2 : 3;
        list.push({ kind: 'walker', tier });
      }
    }
    if (n % 5 === 0) list.push({ kind: 'boss', tier: 4 });
    return list;
  }
  const spawnInterval = (n) => Math.max(0.85, 2.5 - 0.13 * n);
  const speedMul = (n) => Math.min(2, 1 + 0.05 * (n - 1));

  function createGame(opts = {}) {
    const rng = opts.rng || Math.random;
    const g = {
      rng, state: 'playing', paused: false,
      wave: 0, queue: [], spawnTimer: 0,
      enemies: [], nextId: 1, target: null,
      hp: MAX_HP, maxHp: MAX_HP, coins: 0, score: 0,
      combo: 0, bestCombo: 0, correct: 0, mistakes: 0, kills: 0,
      playTime: 0, laserTimer: 0,
      towers: { frost: 0, pulse: 0, laser: 0 },
      recent: new Set(), recentList: [],
      events: [],
    };
    startWave(g);
    return g;
  }

  function emit(g, type, data) { g.events.push({ type, ...data }); }

  function startWave(g) {
    g.wave += 1;
    g.queue = makeWave(g.wave, g.rng);
    g.spawnTimer = 1.2;
    g.state = 'playing';
    g.laserTimer = TOWERS.laser.cooldown[g.towers.laser] || 0;
    emit(g, 'waveStart', { wave: g.wave });
  }

  const nextLetter = (e) => e.word[e.typed];
  const targetEnemy = (g) => g.enemies.find((e) => e.id === g.target) || null;

  function spawn(g, spec) {
    const blocked = new Set(g.enemies.map(nextLetter));
    const word = Words.pickWord(g.rng, spec.tier, blocked, g.recent);
    g.recentList.push(word);
    g.recent.add(word);
    if (g.recentList.length > 40) g.recent.delete(g.recentList.shift());
    const k = KINDS[spec.kind];
    const e = { id: g.nextId++, kind: spec.kind, word, typed: 0, dist: 0, speed: k.speed * speedMul(g.wave), dmg: k.dmg, slowed: false, age: 0 };
    g.enemies.push(e);
    return e;
  }

  function enemyPos(e) { return pointAt(e.dist); }

  function removeEnemy(g, e) {
    g.enemies = g.enemies.filter((x) => x !== e);
    if (g.target === e.id) g.target = null;
  }

  function kill(g, e, by) {
    const p = enemyPos(e);
    removeEnemy(g, e);
    g.kills++;
    const len = e.word.length;
    const mult = by === 'player' ? multiplier(g.combo) : 1;
    const points = by === 'player' ? len * 10 * mult : len * 5;
    const coins = len + (e.kind === 'boss' ? 25 : e.kind === 'tank' ? 4 : 0) + (by === 'player' ? Math.floor((len * (mult - 1)) / 2) : 0);
    g.score += points;
    g.coins += coins;
    emit(g, 'kill', { x: p.x, y: p.y, word: e.word, kind: e.kind, points, coins, by });
    // Pulse tower: a word you finish knocks letters off nearby enemies.
    const lvl = g.towers.pulse;
    if (by === 'player' && lvl > 0) {
      const R = TOWERS.pulse.radius[lvl];
      emit(g, 'pulse', { x: p.x, y: p.y, r: R });
      for (const o of [...g.enemies]) {
        const q = enemyPos(o);
        if (Math.hypot(q.x - p.x, q.y - p.y) <= R) strip(g, o, TOWERS.pulse.strips[lvl]);
      }
    }
  }

  /* Knock `n` letters off an enemy's word (tower damage). Never touches the word you
     are typing, so towers can't change the letter you are about to press. */
  function strip(g, e, n) {
    if (e.id === g.target || !g.enemies.includes(e)) return;
    e.typed = Math.min(e.word.length, e.typed + n);
    emit(g, 'strip', { id: e.id });
    if (e.typed >= e.word.length) kill(g, e, 'tower');
  }

  /* Handle one typed character. Returns true for a correct letter. */
  function typeKey(g, ch) {
    if (g.state !== 'playing' || g.paused) return false;
    ch = String(ch).toLowerCase();
    if (!/^[a-z]$/.test(ch)) return false;
    let t = targetEnemy(g);
    if (!t) {
      const candidates = g.enemies.filter((e) => nextLetter(e) === ch);
      if (candidates.length) {
        t = candidates.reduce((a, b) => (b.dist > a.dist ? b : a)); // closest to the base
        g.target = t.id;
        emit(g, 'lock', { id: t.id });
      }
    }
    if (t && nextLetter(t) === ch) {
      t.typed++;
      g.correct++;
      g.combo++;
      g.bestCombo = Math.max(g.bestCombo, g.combo);
      const p = enemyPos(t);
      emit(g, 'shot', { x: CANNON.x, y: CANNON.y, tx: p.x, ty: p.y - 4, id: t.id });
      if (t.typed >= t.word.length) kill(g, t, 'player');
      return true;
    }
    g.mistakes++;
    const lost = g.combo;
    g.combo = 0;
    emit(g, 'miss', { lostCombo: lost });
    return false;
  }

  function releaseTarget(g) {
    if (g.target !== null) emit(g, 'release', { id: g.target });
    g.target = null;
  }

  function update(g, dt) {
    if (g.state !== 'playing' || g.paused) return;
    g.playTime += dt;

    // Spawning
    if (g.queue.length) {
      g.spawnTimer -= dt;
      if (g.spawnTimer <= 0) {
        spawn(g, g.queue.shift());
        g.spawnTimer = spawnInterval(g.wave);
      }
    }

    // Movement, frost slow, reaching the base
    const fl = g.towers.frost, F = TOWERS.frost;
    for (const e of [...g.enemies]) {
      e.age += dt;
      let v = e.speed;
      e.slowed = false;
      if (fl > 0) {
        const p = enemyPos(e);
        if (Math.hypot(p.x - F.pos.x, p.y - F.pos.y) <= F.radius[fl]) { v *= 1 - F.slow[fl]; e.slowed = true; }
      }
      e.dist += v * dt;
      if (e.dist >= PATH_LEN) {
        removeEnemy(g, e);
        g.hp = Math.max(0, g.hp - e.dmg);
        emit(g, 'baseHit', { dmg: e.dmg, word: e.word });
        if (g.hp <= 0) {
          g.state = 'gameover';
          emit(g, 'gameOver', {});
          return;
        }
      }
    }

    // Laser tower: knocks a letter off the enemy nearest the base (not your target).
    const ll = g.towers.laser;
    if (ll > 0) {
      g.laserTimer -= dt;
      if (g.laserTimer <= 0) {
        const pool = g.enemies.filter((e) => e.id !== g.target && e.dist > 0);
        if (pool.length) {
          const e = pool.reduce((a, b) => (b.dist > a.dist ? b : a));
          const p = enemyPos(e);
          emit(g, 'laser', { x: TOWERS.laser.pos.x, y: TOWERS.laser.pos.y - 6, tx: p.x, ty: p.y - 4 });
          strip(g, e, 1);
          g.laserTimer = TOWERS.laser.cooldown[ll];
        } else g.laserTimer = 0.2;
      }
    }

    // Wave cleared
    if (!g.queue.length && !g.enemies.length) {
      const bonus = 10 + 3 * g.wave;
      g.coins += bonus;
      g.state = 'shop';
      g.target = null;
      emit(g, 'waveClear', { wave: g.wave, bonus });
    }
  }

  /* ---------- shop ---------- */
  function upgradeCost(g, tower) {
    const lvl = g.towers[tower];
    return lvl >= MAX_LEVEL ? null : UPGRADE_COST[lvl + 1];
  }

  function buy(g, item) {
    if (g.state !== 'shop') return { ok: false, reason: 'Shop is open between waves' };
    if (item === 'repair') {
      if (g.hp >= g.maxHp) return { ok: false, reason: 'Base is at full HP' };
      if (g.coins < REPAIR.cost) return { ok: false, reason: 'Not enough coins' };
      g.coins -= REPAIR.cost;
      g.hp = Math.min(g.maxHp, g.hp + REPAIR.hp);
      emit(g, 'buy', { item });
      return { ok: true };
    }
    if (!TOWERS[item]) return { ok: false, reason: 'Unknown item' };
    const cost = upgradeCost(g, item);
    if (cost === null) return { ok: false, reason: 'Already max level' };
    if (g.coins < cost) return { ok: false, reason: 'Not enough coins' };
    g.coins -= cost;
    g.towers[item]++;
    emit(g, 'buy', { item, level: g.towers[item] });
    return { ok: true };
  }

  function nextWave(g) {
    if (g.state === 'shop') startWave(g);
  }

  /* ---------- stats & leaderboard ---------- */
  function stats(g) {
    const minutes = g.playTime / 60;
    const total = g.correct + g.mistakes;
    return {
      score: g.score, wave: g.wave, kills: g.kills, bestCombo: g.bestCombo,
      wpm: minutes > 0 ? Math.round(g.correct / 5 / minutes) : 0,
      accuracy: total ? Math.round((g.correct / total) * 100) : 100,
    };
  }

  const LEADERBOARD_SIZE = 10;
  const cleanInitials = (s) => (String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'AAA').padEnd(3, 'A');

  function sortScores(list) {
    return [...list].sort((a, b) => b.score - a.score || b.wave - a.wave || a.time - b.time);
  }

  function qualifies(list, score) {
    if (score <= 0) return false;
    return list.length < LEADERBOARD_SIZE || score > sortScores(list)[LEADERBOARD_SIZE - 1].score;
  }

  /* Returns { list, rank } with rank 1-based, or rank 0 if it did not make the board. */
  function addScore(list, entry) {
    const e = { ...entry, name: cleanInitials(entry.name) };
    const sorted = sortScores([...list, e]).slice(0, LEADERBOARD_SIZE);
    return { list: sorted, rank: sorted.indexOf(e) + 1 };
  }

  /* Leaderboard read from storage: drop anything malformed. */
  function parseScores(json) {
    try {
      const arr = JSON.parse(json);
      if (!Array.isArray(arr)) return [];
      return sortScores(arr.filter((s) => s && Number.isFinite(s.score) && Number.isFinite(s.wave) && typeof s.name === 'string')
        .map((s) => ({ name: cleanInitials(s.name), score: s.score, wave: s.wave, wpm: Number(s.wpm) || 0, time: Number(s.time) || 0 })))
        .slice(0, LEADERBOARD_SIZE);
    } catch (err) {
      return [];
    }
  }

  const api = {
    W, H, PATH, PATH_LEN, BASE, CANNON, KINDS, TOWERS, UPGRADE_COST, MAX_LEVEL, REPAIR, MAX_HP, LEADERBOARD_SIZE,
    mulberry32, makeWave, spawnInterval, speedMul, multiplier, pointAt, enemyPos,
    createGame, startWave, update, typeKey, releaseTarget, buy, upgradeCost, nextWave, stats,
    spawn, strip, kill, cleanInitials, sortScores, qualifies, addScore, parseScores,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Game = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

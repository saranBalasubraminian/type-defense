// Run with: npm test   (or: node --test tests/*.test.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../web/game.js');
const Words = require('../web/words.js');

const seeded = (s = 1) => G.mulberry32(s);
const typeWord = (g, word) => [...word].forEach((c) => G.typeKey(g, c));
function fresh(seed = 1) {
  const g = G.createGame({ rng: seeded(seed) });
  g.queue = [];
  g.events = [];
  return g;
}
function put(g, word, dist = 50, kind = 'walker') {
  const e = { id: g.nextId++, kind, word, typed: 0, dist, speed: 10, dmg: G.KINDS[kind].dmg, slowed: false, age: 0 };
  g.enemies.push(e);
  return e;
}

/* ---------- words ---------- */
test('word lists: lowercase a-z only, no duplicates, every tier stocked', () => {
  assert.equal(new Set(Words.ALL).size, Words.ALL.length);
  for (const w of Words.ALL) assert.match(w, /^[a-z]{3,}$/);
  for (const t of [1, 2, 3, 4]) assert.ok(Words.TIERS[t].length >= 20, `tier ${t} has ${Words.TIERS[t].length}`);
  const firsts = new Set(Words.TIERS[1].map((w) => w[0]));
  assert.ok(firsts.size >= 24, 'short words cover nearly every first letter');
});

test('pickWord avoids blocked first letters and recent words', () => {
  const rng = seeded(7);
  const blocked = new Set('abcdefghijklmnopqrst');
  for (let i = 0; i < 50; i++) {
    const w = Words.pickWord(rng, 1, blocked, new Set());
    assert.ok(!blocked.has(w[0]), w);
  }
  const recent = new Set(Words.TIERS[2].slice(1));
  assert.equal(Words.pickWord(rng, 2, new Set(), recent), Words.TIERS[2][0]);
});

test('pickWord borrows another tier before giving an ambiguous word', () => {
  const tier4Letters = new Set(Words.TIERS[4].map((w) => w[0]));
  const w = Words.pickWord(seeded(3), 4, tier4Letters, new Set());
  assert.ok(!tier4Letters.has(w[0]), w);
});

test('spawned enemies never share their next letter while letters are free', () => {
  const g = fresh(11);
  for (let i = 0; i < 12; i++) G.spawn(g, { kind: 'walker', tier: 2 });
  const next = g.enemies.map((e) => e.word[0]);
  assert.equal(new Set(next).size, next.length);
});

/* ---------- waves ---------- */
test('waves grow and get harder', () => {
  const rng = seeded(5);
  const w1 = G.makeWave(1, rng), w8 = G.makeWave(8, rng);
  assert.equal(w1.length, 7);
  assert.ok(w8.length > w1.length);
  assert.ok(w1.every((e) => e.kind === 'walker'));
  assert.ok(w8.some((e) => e.kind !== 'walker'));
  assert.equal(G.makeWave(5, rng).at(-1).kind, 'boss');
  assert.ok(G.spawnInterval(10) < G.spawnInterval(1));
  assert.ok(G.speedMul(10) > G.speedMul(1) && G.speedMul(99) === 2);
});

test('waves are deterministic for a seed', () => {
  assert.deepEqual(G.makeWave(6, seeded(9)), G.makeWave(6, seeded(9)));
});

/* ---------- typing & targeting ---------- */
test('first letter locks the enemy closest to the base; typing the word kills it', () => {
  const g = fresh();
  const far = put(g, 'cat', 20), near = put(g, 'cog', 90);
  assert.equal(G.typeKey(g, 'c'), true);
  assert.equal(g.target, near.id);
  typeWord(g, 'og');
  assert.ok(!g.enemies.includes(near));
  assert.ok(g.enemies.includes(far));
  assert.equal(g.target, null);
  assert.equal(g.kills, 1);
  assert.ok(g.score > 0 && g.coins > 0);
});

test('caps lock does not matter', () => {
  const g = fresh();
  put(g, 'zap');
  typeWord(g, 'ZAP');
  assert.equal(g.kills, 1);
});

test('a wrong letter is a miss: combo resets, target stays locked', () => {
  const g = fresh();
  const e = put(g, 'orbit');
  typeWord(g, 'or');
  assert.equal(g.combo, 2);
  assert.equal(G.typeKey(g, 'x'), false);
  assert.equal(g.combo, 0);
  assert.equal(g.mistakes, 1);
  assert.equal(g.target, e.id);
  typeWord(g, 'bit');
  assert.equal(g.kills, 1);
});

test('releasing keeps progress and lets you lock another enemy', () => {
  const g = fresh();
  const a = put(g, 'lava', 80), b = put(g, 'moon', 40);
  typeWord(g, 'la');
  G.releaseTarget(g);
  assert.equal(g.target, null);
  assert.equal(a.typed, 2);
  G.typeKey(g, 'm');
  assert.equal(g.target, b.id);
  G.releaseTarget(g);
  G.typeKey(g, 'v'); // continues "lava" where it was left
  assert.equal(g.target, a.id);
});

test('non-letters and keys while paused or between waves are ignored', () => {
  const g = fresh();
  put(g, 'jet');
  assert.equal(G.typeKey(g, '1'), false);
  assert.equal(G.typeKey(g, 'Enter'), false);
  assert.equal(g.mistakes, 0);
  g.paused = true;
  assert.equal(G.typeKey(g, 'j'), false);
  g.paused = false;
  g.state = 'shop';
  assert.equal(G.typeKey(g, 'j'), false);
  assert.equal(g.mistakes, 0);
});

/* ---------- scoring ---------- */
test('combo multiplier steps up every 10 correct letters, max x4', () => {
  assert.deepEqual([0, 9, 10, 19, 20, 30, 99].map(G.multiplier), [1, 1, 2, 2, 3, 4, 4]);
});

test('kill score uses the multiplier at the moment the word is finished', () => {
  const g = fresh();
  g.combo = 17; // next 3 letters reach 20 -> x3
  put(g, 'gem');
  typeWord(g, 'gem');
  assert.equal(g.score, 3 * 10 * 3);
});

test('stats: WPM and accuracy', () => {
  const g = fresh();
  g.correct = 250; g.mistakes = 50; g.playTime = 60;
  const s = G.stats(g);
  assert.equal(s.wpm, 50);
  assert.equal(s.accuracy, 83);
});

/* ---------- movement, base, waves ---------- */
test('an enemy reaching the base costs HP; at 0 HP the game is over', () => {
  const g = fresh();
  g.hp = 2;
  put(g, 'tank', G.PATH_LEN - 1, 'tank');
  G.update(g, 1);
  assert.equal(g.hp, 0);
  assert.equal(g.state, 'gameover');
  assert.ok(g.events.some((e) => e.type === 'gameOver'));
});

test('clearing a wave opens the shop with a bonus, next wave starts from there', () => {
  const g = fresh();
  const coins = g.coins;
  G.update(g, 0.1);
  assert.equal(g.state, 'shop');
  assert.equal(g.coins, coins + 10 + 3 * g.wave);
  G.nextWave(g);
  assert.equal(g.state, 'playing');
  assert.equal(g.wave, 2);
  assert.ok(g.queue.length > 0);
});

test('spawning follows the queue and interval', () => {
  const g = G.createGame({ rng: seeded(2) });
  const n = g.queue.length;
  G.update(g, 1.3);
  assert.equal(g.enemies.length, 1);
  assert.equal(g.queue.length, n - 1);
});

/* ---------- towers & shop ---------- */
test('shop: buying needs the shop to be open and enough coins; levels cap at 3', () => {
  const g = fresh();
  assert.equal(G.buy(g, 'frost').ok, false); // still playing
  g.state = 'shop';
  g.coins = 30;
  assert.deepEqual(G.buy(g, 'frost'), { ok: false, reason: 'Not enough coins' });
  g.coins = 1000;
  for (let i = 0; i < 3; i++) assert.equal(G.buy(g, 'frost').ok, true);
  assert.equal(g.towers.frost, 3);
  assert.equal(G.buy(g, 'frost').reason, 'Already max level');
  assert.equal(g.coins, 1000 - 40 - 80 - 140);
});

test('repair restores HP up to the maximum', () => {
  const g = fresh();
  g.state = 'shop';
  g.coins = 100;
  assert.equal(G.buy(g, 'repair').reason, 'Base is at full HP');
  g.hp = 9;
  assert.equal(G.buy(g, 'repair').ok, true);
  assert.equal(g.hp, 10);
  assert.equal(g.coins, 70);
});

test('frost slows enemies inside its radius', () => {
  const g = fresh();
  const F = G.TOWERS.frost;
  // find a path distance inside the frost radius
  let d = 0;
  while (d < G.PATH_LEN && Math.hypot(G.pointAt(d).x - F.pos.x, G.pointAt(d).y - F.pos.y) > F.radius[1] - 5) d += 1;
  assert.ok(d < G.PATH_LEN, 'path passes through the frost radius');
  const e = put(g, 'slow', d);
  const before = e.dist;
  G.update(g, 1);
  const free = e.dist - before;
  g.towers.frost = 1;
  const e2 = put(g, 'cold', d);
  G.update(g, 1);
  assert.ok(e2.slowed);
  assert.ok(Math.abs((e2.dist - d) - free * 0.75) < 1e-9);
});

test('pulse: finishing a word knocks a letter off nearby enemies, but not far ones', () => {
  const g = fresh();
  g.towers.pulse = 1;
  const a = put(g, 'jam', 100), near = put(g, 'rocket', 104), far = put(g, 'zebra', 400);
  typeWord(g, 'jam');
  assert.equal(near.typed, 1);
  assert.equal(far.typed, 0);
  assert.ok(!g.enemies.includes(a));
});

test('laser hits the enemy nearest the base, never your locked target', () => {
  const g = fresh();
  g.towers.laser = 1;
  g.laserTimer = 0;
  const front = put(g, 'rocket', 300), back = put(g, 'quiz', 100);
  G.typeKey(g, 'r'); // lock the front one
  G.update(g, 0.01);
  assert.equal(front.typed, 1); // only from typing
  assert.equal(back.typed, 1);  // laser
  assert.ok(g.laserTimer > 5);
});

test('tower damage that finishes a word kills the enemy', () => {
  const g = fresh();
  const e = put(g, 'ox');
  e.typed = 1;
  G.strip(g, e, 1);
  assert.equal(g.kills, 1);
  assert.equal(g.score, 2 * 5);
});

/* ---------- leaderboard ---------- */
test('leaderboard keeps the top 10, highest first', () => {
  let list = [];
  for (let i = 1; i <= 12; i++) list = G.addScore(list, { name: 'abc', score: i * 100, wave: i, time: i }).list;
  assert.equal(list.length, 10);
  assert.equal(list[0].score, 1200);
  assert.equal(list.at(-1).score, 300);
  assert.equal(G.qualifies(list, 300), false);
  assert.equal(G.qualifies(list, 301), true);
  assert.equal(G.qualifies([], 0), false);
  const { rank } = G.addScore(list, { name: 'zz', score: 650, wave: 6, time: 99 });
  assert.equal(rank, 7);
  assert.equal(G.addScore(list, { name: 'no', score: 5, wave: 1, time: 1 }).rank, 0);
});

test('initials are cleaned to 3 capital letters', () => {
  assert.equal(G.cleanInitials('ab'), 'ABA');
  assert.equal(G.cleanInitials('s4r@n'), 'SRN');
  assert.equal(G.cleanInitials(''), 'AAA');
  assert.equal(G.cleanInitials('<b>'), 'BAA');
});

test('stored leaderboard is validated', () => {
  assert.deepEqual(G.parseScores('not json'), []);
  assert.deepEqual(G.parseScores('{"a":1}'), []);
  const list = G.parseScores(JSON.stringify([{ name: 'x<y', score: 50, wave: 2 }, { name: 'ok', score: 'NaN', wave: 1 }, null]));
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'XYA');
});

/* ---------- a full simulated game ---------- */
test('a perfect typist survives 6 waves; an idle player loses', () => {
  const g = G.createGame({ rng: seeded(42) });
  let guard = 0;
  while (g.wave <= 6 && g.state !== 'gameover' && guard++ < 200000) {
    G.update(g, 1 / 60);
    if (g.state === 'shop') { G.nextWave(g); continue; }
    // type the front enemy once it has walked a little way in
    const e = g.enemies.filter((x) => x.dist > 60).sort((a, b) => b.dist - a.dist)[0];
    if (e && guard % 6 === 0) G.typeKey(g, e.word[e.typed]);
  }
  assert.notEqual(g.state, 'gameover');
  assert.ok(g.wave > 6, `reached wave ${g.wave}`);

  const idle = G.createGame({ rng: seeded(42) });
  for (let i = 0; i < 60 * 600 && idle.state !== 'gameover'; i++) {
    G.update(idle, 1 / 60);
    if (idle.state === 'shop') G.nextWave(idle);
  }
  assert.equal(idle.state, 'gameover');
});

/* Type Defense: screens, keyboard/touch input, sound, saving scores and the game loop. */
(function () {
  'use strict';
  const G = window.Game, R = window.Render;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const STEP = 1 / 60;
  const SCORES_KEY = 'type-defense-scores', MUTE_KEY = 'type-defense-muted';

  const canvas = $('game');
  const renderer = R.createRenderer(canvas);
  let game = null, screen = 'title', lastRank = 0, muted = false;

  /* ---------- storage (localStorage can throw in private modes) ---------- */
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* not saved */ } },
  };
  let scores = G.parseScores(store.get(SCORES_KEY) || '[]');
  muted = store.get(MUTE_KEY) === '1';

  /* ---------- chiptune sound ---------- */
  let audio = null;
  function tone(freq, dur, start = 0, type = 'square', vol = 0.05, slideTo = null) {
    const t0 = audio.currentTime + start;
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(audio.destination);
    o.start(t0);
    o.stop(t0 + dur);
  }
  function noise(dur, vol = 0.12) {
    const buf = audio.createBuffer(1, Math.floor(audio.sampleRate * dur), audio.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = audio.createBufferSource(), g = audio.createGain();
    g.gain.value = vol;
    src.buffer = buf;
    src.connect(g).connect(audio.destination);
    src.start();
  }
  const SFX = {
    type: () => tone(1400 + Math.random() * 200, 0.03, 0, 'square', 0.025),
    miss: () => tone(140, 0.12, 0, 'sawtooth', 0.05),
    kill: () => { tone(660, 0.06); tone(880, 0.06, 0.05); tone(1320, 0.1, 0.1); },
    laser: () => tone(1800, 0.15, 0, 'sawtooth', 0.03, 300),
    pulse: () => tone(220, 0.25, 0, 'triangle', 0.08, 880),
    baseHit: () => { noise(0.25); tone(90, 0.25, 0, 'square', 0.06, 50); },
    wave: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12, i * 0.09)); },
    clear: () => { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.14, i * 0.08, 'triangle', 0.07)); },
    buy: () => { tone(988, 0.06); tone(1319, 0.18, 0.06); },
    deny: () => tone(110, 0.15, 0, 'square', 0.05),
    over: () => { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.22, i * 0.2, 'square', 0.06)); },
    select: () => tone(880, 0.05, 0, 'square', 0.04),
  };
  function sfx(name) {
    if (muted) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      SFX[name]();
    } catch (e) { /* no audio */ }
  }
  function setMuted(m) {
    muted = m;
    store.set(MUTE_KEY, m ? '1' : '0');
    $('mute-btn').textContent = m ? 'SOUND OFF' : 'SOUND ON';
    $('mute-btn').setAttribute('aria-pressed', m);
  }

  /* ---------- screens ---------- */
  function show(name) {
    screen = name;
    for (const id of ['title', 'shop', 'pause', 'over']) $(`${id}-screen`).hidden = id !== name;
  }

  function boardHTML(list, highlight) {
    if (!list.length) return '<li class="none">No scores yet. Be the first!</li>';
    return list.map((s, i) => `<li class="${i + 1 === highlight ? 'me' : ''}"><span>${i + 1}.</span><span>${esc(s.name)}</span>` +
      `<span class="sc">${String(s.score).padStart(6, '0')}</span><span class="wv">W${s.wave}</span></li>`).join('');
  }

  function toTitle() {
    game = null;
    renderer.reset();
    $('title-board').innerHTML = boardHTML(scores, 0);
    show('title');
    $('start-btn').focus({ preventScroll: true });
  }

  function startGame() {
    renderer.reset();
    game = G.createGame();
    lastRank = 0;
    show('play');
    sfx('wave');
    focusTouch();
  }

  const ITEMS = [
    { id: 'frost', key: '1', name: 'FROST', desc: ['Slows invaders near it.', '25% slow', '35% slow, wider', '45% slow, widest'] },
    { id: 'pulse', key: '2', name: 'PULSE', desc: ['Each word you finish knocks letters off nearby invaders.', '1 letter', '1 letter, wider', '2 letters, widest'] },
    { id: 'laser', key: '3', name: 'LASER', desc: ['Zaps a letter off the invader closest to your core.', 'every 6s', 'every 4.5s', 'every 3s'] },
    { id: 'repair', key: '4', name: 'REPAIR', desc: [`Restore ${G.REPAIR.hp} core HP.`] },
  ];
  function iconCanvas(name) {
    const rows = R.SPRITES[name === 'repair' ? 'heart' : name][0];
    const c = document.createElement('canvas');
    c.width = rows[0].length; c.height = rows.length;
    const x = c.getContext('2d');
    const pal = { K: '#0b0614', W: '#fff', M: '#3a4260', F: '#9be8ff', P: '#ff3fa4', L: '#ffe14d', h: '#ff5c6c' };
    rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.') { x.fillStyle = pal[ch] || '#fff'; x.fillRect(i, j, 1, 1); } }));
    return c;
  }

  function renderShop(msg = '') {
    $('shop-title').textContent = `WAVE ${game.wave} CLEAR`;
    $('shop-coins').textContent = game.coins;
    $('shop-hp').textContent = `${game.hp}/${game.maxHp}`;
    $('shop-msg').textContent = msg;
    const box = $('shop-items');
    box.innerHTML = '';
    for (const it of ITEMS) {
      const b = document.createElement('button');
      b.className = 'item';
      b.type = 'button';
      b.dataset.item = it.id;
      let cost, lvlText, desc;
      if (it.id === 'repair') {
        cost = G.REPAIR.cost;
        lvlText = `HP ${game.hp}/${game.maxHp}`;
        desc = it.desc[0];
        b.disabled = game.hp >= game.maxHp || game.coins < cost;
      } else {
        const lvl = game.towers[it.id];
        cost = G.upgradeCost(game, it.id);
        lvlText = '★'.repeat(lvl) + '☆'.repeat(G.MAX_LEVEL - lvl);
        desc = lvl < G.MAX_LEVEL ? `${it.desc[0]} Next: ${it.desc[lvl + 1]}.` : `${it.desc[0]} MAX: ${it.desc[lvl]}.`;
        b.disabled = cost === null || game.coins < cost;
      }
      b.appendChild(iconCanvas(it.id));
      b.insertAdjacentHTML('beforeend', `<span class="nm">${it.name}</span><span class="lv">${lvlText}</span>` +
        `<span class="ds">${esc(desc)}</span><span class="cost">${cost === null ? 'MAXED' : `$${cost}`}</span><kbd>${it.key}</kbd>`);
      box.appendChild(b);
    }
  }

  function buy(id) {
    const r = G.buy(game, id);
    sfx(r.ok ? 'buy' : 'deny');
    renderShop(r.ok ? '' : r.reason.toUpperCase());
  }

  function openShop() { renderShop(); show('shop'); $('next-btn').focus({ preventScroll: true }); }
  function nextWave() { G.nextWave(game); show('play'); sfx('wave'); focusTouch(); }

  function pause() { if (game && game.state === 'playing' && !game.paused) { game.paused = true; show('pause'); } }
  function resume() { if (game && game.paused) { game.paused = false; show('play'); focusTouch(); } }

  function gameOver() {
    const s = G.stats(game);
    $('over-stats').innerHTML = [
      ['SCORE', s.score], ['WAVE', s.wave], ['WPM', s.wpm],
      ['ACCURACY', `${s.accuracy}%`], ['KILLS', s.kills], ['BEST COMBO', s.bestCombo],
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    const q = G.qualifies(scores, s.score);
    $('initials-form').hidden = !q;
    $('over-board').hidden = q;
    $('again-btn').hidden = q;
    if (!q) $('over-board').innerHTML = boardHTML(scores, 0);
    show('over');
    if (q) { $('initials').value = ''; $('initials').focus(); } else $('again-btn').focus({ preventScroll: true });
  }

  $('initials-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const s = G.stats(game);
    const r = G.addScore(scores, { name: $('initials').value, score: s.score, wave: s.wave, wpm: s.wpm, time: Date.now() });
    scores = r.list;
    lastRank = r.rank;
    store.set(SCORES_KEY, JSON.stringify(scores));
    $('initials-form').hidden = true;
    $('over-board').innerHTML = boardHTML(scores, lastRank);
    $('over-board').hidden = false;
    $('again-btn').hidden = false;
    $('again-btn').focus({ preventScroll: true });
    sfx('buy');
  });
  $('initials').addEventListener('input', () => {
    const v = $('initials').value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
    if (v !== $('initials').value) $('initials').value = v;
  });

  /* ---------- input ---------- */
  function feedLetter(ch) {
    if (!game || screen !== 'play') return;
    if (G.typeKey(game, ch)) sfx('type');
  }

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target === $('initials')) return; // initials form handles itself
    const k = e.key;
    const fromTouch = e.target === $('touch-input');

    if (screen === 'title') {
      if (k === 'Enter' || k === ' ') { e.preventDefault(); startGame(); } else if (k === 'm' || k === 'M') setMuted(!muted);
      return;
    }
    if (screen === 'shop') {
      const it = ITEMS.find((i) => i.key === k);
      if (it) { e.preventDefault(); buy(it.id); } else if (k === 'Enter' || k === ' ') { e.preventDefault(); nextWave(); } else if (k === 'm' || k === 'M') setMuted(!muted);
      return;
    }
    if (screen === 'pause') {
      if (k === ' ' || k === 'Enter' || k === 'Escape') { e.preventDefault(); resume(); } else if (k === 'q' || k === 'Q') toTitle(); else if (k === 'm' || k === 'M') setMuted(!muted);
      return;
    }
    if (screen === 'over') {
      if ((k === 'Enter' || k === ' ') && !$('again-btn').hidden) { e.preventDefault(); startGame(); }
      return;
    }
    if (screen === 'play' && game) {
      if (k === ' ') { e.preventDefault(); pause(); return; }
      if (k === 'Escape' || k === 'Backspace') { e.preventDefault(); G.releaseTarget(game); return; }
      if (/^[a-zA-Z]$/.test(k)) {
        e.preventDefault();
        if (!fromTouch) feedLetter(k);
        else { feedLetter(k); $('touch-input').value = ''; } // hardware key into the touch box
      }
    }
  });

  // Phones: an on-screen keyboard types into a small input; we read and clear it.
  const touchInput = $('touch-input');
  touchInput.addEventListener('input', () => {
    for (const ch of touchInput.value) {
      if (ch === ' ') pause(); else feedLetter(ch);
    }
    touchInput.value = '';
  });
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  if (coarse) { $('touch-wrap').hidden = false; $('key-hint').textContent = 'Tap the box to bring up your keyboard.'; }
  function focusTouch() { if (coarse) touchInput.focus({ preventScroll: true }); }
  canvas.addEventListener('pointerdown', () => focusTouch());

  $('start-btn').addEventListener('click', startGame);
  $('next-btn').addEventListener('click', nextWave);
  $('resume-btn').addEventListener('click', resume);
  $('quit-btn').addEventListener('click', toTitle);
  $('again-btn').addEventListener('click', startGame);
  $('mute-btn').addEventListener('click', () => setMuted(!muted));
  $('shop-items').addEventListener('click', (e) => { const b = e.target.closest('[data-item]'); if (b) buy(b.dataset.item); });

  // Pause when the tab or window loses focus.
  window.addEventListener('blur', () => { if (!coarse) pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

  /* ---------- events from the game ---------- */
  function drainEvents() {
    if (!game) return;
    for (const ev of game.events) {
      renderer.handle(ev, game);
      if (ev.type === 'kill') sfx(ev.by === 'player' ? 'kill' : 'select');
      else if (ev.type === 'miss') sfx('miss');
      else if (ev.type === 'laser') sfx('laser');
      else if (ev.type === 'pulse') sfx('pulse');
      else if (ev.type === 'baseHit') sfx('baseHit');
      else if (ev.type === 'waveClear') { sfx('clear'); setTimeout(() => { if (game && game.state === 'shop' && screen === 'play') openShop(); }, 1300); }
      else if (ev.type === 'gameOver') { sfx('over'); setTimeout(() => { if (game && screen === 'play') gameOver(); }, 1400); }
    }
    game.events.length = 0;
  }

  /* ---------- loop ---------- */
  let last = performance.now(), acc = 0;
  function frame(now) {
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    if (game && game.state === 'playing' && !game.paused) {
      acc += dt;
      while (acc >= STEP) { G.update(game, STEP); acc -= STEP; }
    } else acc = 0;
    drainEvents();
    renderer.draw(game, game && game.paused ? 0 : dt, screen === 'title');
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', () => renderer.resize());
  setMuted(muted);
  document.fonts.load('8px "Press Start 2P"').catch(() => {}).finally(() => {
    renderer.resize();
    toTitle();
    requestAnimationFrame(frame);
  });

  // Hooks for automated tests.
  window.__td = { get game() { return game; }, get screen() { return screen; } };
})();

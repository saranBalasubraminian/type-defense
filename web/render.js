/* Type Defense renderer: pixel-art sprites from text grids, effects driven by game events. */
(function (root) {
  'use strict';
  const G = root.Game;
  const FONT = '"Press Start 2P", monospace';

  const COLORS = {
    K: '#0b0614', W: '#ffffff', D: '#07080f', M: '#3a4260', N: '#565f86',
    Y: '#ffe14d', C: '#1f6f8b', T: '#2de2ff', F: '#9be8ff', P: '#ff3fa4', L: '#ffe14d',
    g: '#39d98a', r: '#ff8a1f', a: '#a66bff', b: '#6b3fd1', p: '#ff3fa4', e: '#c22a7a', h: '#ff5c6c',
  };

  const SPRITES = {
    walker: [[
      '..KKKKK..', '.KgggggK.', 'KggWgWggK', 'KggKgKggK', 'KgggggggK', '.KgggggK.', '..KgKgK..', '.KK...KK.',
    ], [
      '..KKKKK..', '.KgggggK.', 'KggWgWggK', 'KggKgKggK', 'KgggggggK', '.KgggggK.', '..KgKgK..', '..KK.KK..',
    ]],
    runner: [[
      '.K.....K.', '..KrrrK..', '.KrWrWrK.', 'KrrrrrrrK', '.KrrrrrK.', 'K.K...K.K',
    ], [
      '.K.....K.', '..KrrrK..', '.KrWrWrK.', 'KrrrrrrrK', '.KrrrrrK.', '.K.K.K.K.',
    ]],
    tank: [[
      '...KKKKK...', '..KaaaaaK..', '.KaaWaWaaK.', 'KaaaKaKaaaK', 'KaaaaaaaaaK', 'KabbbbbbbaK', 'KaaaaaaaaaK',
      '.KKKKKKKKK.', '.KMKMKMKMK.', '..KKKKKKK..',
    ], [
      '...KKKKK...', '..KaaaaaK..', '.KaaWaWaaK.', 'KaaaKaKaaaK', 'KaaaaaaaaaK', 'KabbbbbbbaK', 'KaaaaaaaaaK',
      '.KKKKKKKKK.', '.MKMKMKMKM.', '..KKKKKKK..',
    ]],
    boss: [[
      '....KKKKKKK....', '..KKpppppppKK..', '.KpppppppppppK.', 'KpppppppppppppK', 'KppKKKpppKKKppK',
      'KppKWKpppKWKppK', 'KppKKKpppKKKppK', 'KppppppKppppppK', '.KppppKKKppppK.', '..KpppppppppK..',
      '..KpKpKpKpKpK..', '..KeeeeeeeeeK..', '...KKKKKKKKK...',
    ], [
      '....KKKKKKK....', '..KKpppppppKK..', '.KpppppppppppK.', 'KpppppppppppppK', 'KppKKKpppKKKppK',
      'KppKhKpppKhKppK', 'KppKKKpppKKKppK', 'KppppppKppppppK', '.KppppKKKppppK.', '..KpppppppppK..',
      '..KKpKpKpKpKK..', '..KeeeeeeeeeK..', '...KKKKKKKKK...',
    ]],
    base: [[
      'KKK.KKKKKK.KKK', 'KTK.KCCCCK.KTK', 'KCKKKCCCCKKKCK', 'KCCCCCCCCCCCCK', 'KCCCCYYYYCCCCK', 'KCCCYYWWYYCCCK',
      'KCCCYWWWWYCCCK', 'KCCCYYWWYYCCCK', 'KCCCCYYYYCCCCK', 'KCCCCCCCCCCCCK', 'KCCKKKKKKKKCCK', 'KCCKDDDDDDKCCK',
      'KCCKDDDDDDKCCK', 'KCCKDDDDDDKCCK', 'KKKKKKKKKKKKKK',
    ]],
    frost: [[
      '....KK....', '...KFFK...', '.K.KFFK.K.', 'KFKKFFKKFK', '.KFFFFFFK.', '..KFWWFK..', '.KFFFFFFK.',
      'KFKKFFKKFK', '.K.KFFK.K.', '...KFFK...', '..KKKKKK..', '.KMMMMMMK.',
    ]],
    pulse: [[
      '.KKKKKKKK.', 'KPPPPPPPPK', '.KPPWWPPK.', '..KPPPPK..', '...KPPK...', '....KK....', '...KMMK...',
      '..KMMMMK..', '.KMMMMMMK.', 'KKKKKKKKKK',
    ]],
    laser: [[
      '....KK....', '...KLLK...', '...KLLK...', '...KLLK...', '..KKLLKK..', '.KMMMMMMK.', 'KMMWLLWMMK',
      'KMMMMMMMMK', '.KMMMMMMK.', 'KKKKKKKKKK',
    ]],
    heart: [['.KK.KK.', 'KhhKhhK', 'KhWhhhK', 'KhhhhhK', '.KhhhK.', '..KhK..', '...K...']],
    heartEmpty: [['.KK.KK.', 'KMMKMMK', 'KMMMMMK', 'KMMMMMK', '.KMMMK.', '..KMK..', '...K...']],
  };
  const SCALE = { walker: 2, runner: 2, tank: 2, boss: 2, base: 3, frost: 2, pulse: 2, laser: 2, heart: 1, heartEmpty: 1 };

  function makeSprite(rows) {
    const c = document.createElement('canvas');
    c.width = rows[0].length;
    c.height = rows.length;
    const x = c.getContext('2d');
    rows.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch !== '.') { x.fillStyle = COLORS[ch]; x.fillRect(i, j, 1, 1); }
    }));
    return c;
  }
  const SPR = {};
  for (const [name, frames] of Object.entries(SPRITES)) SPR[name] = frames.map(makeSprite);

  function drawSprite(ctx, name, cx, bottom, frame = 0, flip = false) {
    const img = SPR[name][frame % SPR[name].length], s = SCALE[name];
    const w = img.width * s, h = img.height * s;
    const x = Math.round(cx - w / 2), y = Math.round(bottom - h);
    if (flip) {
      ctx.save();
      ctx.translate(x + w, y);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0, w, h);
      ctx.restore();
    } else ctx.drawImage(img, x, y, w, h);
    return { x, y, w, h };
  }

  /* Static background: starfield, grid and the path, drawn once at logical size. */
  function makeBackground() {
    const c = document.createElement('canvas');
    c.width = G.W;
    c.height = G.H;
    const x = c.getContext('2d');
    x.fillStyle = '#07080f';
    x.fillRect(0, 0, G.W, G.H);
    const rng = G.mulberry32(99);
    for (let i = 0; i < 90; i++) {
      x.fillStyle = rng() < 0.2 ? '#2de2ff55' : '#ffffff22';
      x.fillRect(Math.floor(rng() * G.W), 24 + Math.floor(rng() * (G.H - 24)), 1, 1);
    }
    x.fillStyle = '#ffffff08';
    for (let gx = 0; gx < G.W; gx += 16) x.fillRect(gx, 24, 1, G.H - 24);
    for (let gy = 24; gy < G.H; gy += 16) x.fillRect(0, gy, G.W, 1);
    const path = (w, color) => {
      x.strokeStyle = color;
      x.lineWidth = w;
      x.lineJoin = 'miter';
      x.lineCap = 'square';
      x.beginPath();
      G.PATH.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
      x.stroke();
    };
    path(26, '#6b3fd1');
    path(22, '#1b1236');
    path(18, '#120d24');
    x.setLineDash([2, 6]);
    path(1, '#a66bff66');
    x.setLineDash([]);
    return c;
  }

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    const bg = makeBackground();
    let k = 1, fx = [], shake = 0, flash = 0, banner = null, time = 0, comboFlash = 0;

    function resize() {
      const box = canvas.parentElement; // inner size, without the border
      const dpr = window.devicePixelRatio || 1;
      const s = Math.min(box.clientWidth / G.W, box.clientHeight / G.H);
      k = Math.max(1, Math.ceil(s * dpr)); // whole device pixels per game pixel, then CSS fits it
      canvas.width = G.W * k;
      canvas.height = G.H * k;
      canvas.style.width = `${G.W * s}px`;
      canvas.style.height = `${G.H * s}px`;
    }

    function handle(ev, game) {
      switch (ev.type) {
        case 'shot': fx.push({ t: 'shot', x: ev.x, y: ev.y, tx: ev.tx, ty: ev.ty, age: 0, dur: 0.1 }); break;
        case 'kill': {
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            fx.push({ t: 'bit', x: ev.x, y: ev.y - 6, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60 - 20, age: 0, dur: 0.45, c: i % 2 ? '#ffe14d' : '#ffffff' });
          }
          fx.push({ t: 'text', x: ev.x, y: ev.y - 18, s: `+${ev.points}`, age: 0, dur: 0.9, c: ev.by === 'player' ? '#ffe14d' : '#2de2ff' });
          break;
        }
        case 'laser': fx.push({ t: 'beam', x: ev.x, y: ev.y, tx: ev.tx, ty: ev.ty, age: 0, dur: 0.18 }); break;
        case 'pulse': fx.push({ t: 'ring', x: ev.x, y: ev.y - 6, r: ev.r, age: 0, dur: 0.35 }); break;
        case 'baseHit': shake = 0.35; flash = 0.3; break;
        case 'miss': comboFlash = 0.25; break;
        case 'waveStart': banner = { s: `WAVE ${ev.wave}`, sub: ev.wave === 1 ? 'TYPE A WORD TO FIRE' : (ev.wave % 5 === 0 ? 'BOSS INCOMING' : ''), age: 0, dur: 2 }; break;
        case 'waveClear': banner = { s: 'WAVE CLEAR', sub: `+${ev.bonus} COINS`, age: 0, dur: 1.4 }; break;
        case 'gameOver': shake = 0.6; flash = 0.5; break;
        default: break;
      }
    }

    function text(s, x, y, color, size = 8, align = 'left') {
      ctx.font = `${size}px ${FONT}`;
      ctx.textAlign = align;
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#000';
      ctx.fillText(s, x + 1, y + 1);
      ctx.fillStyle = color;
      ctx.fillText(s, x, y);
    }

    /* Place each word label above its invader, or below / higher up if that spot is taken. */
    function layoutLabels(items, game) {
      const placed = [];
      const order = [...items].sort((a, b) => (b.e.id === game.target) - (a.e.id === game.target) || b.e.dist - a.e.dist);
      for (const it of order) {
        const w = it.e.word.length * 8 + 6;
        const x = Math.round(Math.min(G.W - w - 1, Math.max(1, it.x - w / 2)));
        const options = [it.top - 14, it.bottom + 2, it.top - 28, it.bottom + 16, it.top - 42];
        let y = options[0];
        for (const oy of options) {
          if (oy < 25 || oy > G.H - 12) continue;
          const hit = placed.some((r) => x < r.x + r.w + 2 && r.x < x + w + 2 && oy < r.y + 13 && r.y < oy + 13);
          if (!hit) { y = oy; break; }
        }
        it.lx = x;
        it.ly = Math.max(25, y);
        placed.push({ x, y: it.ly, w });
      }
      return order.reverse(); // draw the locked word last, on top
    }

    function drawWord(e, game, x, y) {
      const locked = e.id === game.target;
      const w = e.word.length * 8 + 6;
      x = Math.round(x);
      y = Math.round(y);
      ctx.fillStyle = locked ? '#1a1400ee' : '#000000cc';
      ctx.fillRect(x, y, w, 12);
      if (locked) {
        ctx.strokeStyle = '#ffe14d';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 11);
      }
      ctx.font = `8px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      for (let i = 0; i < e.word.length; i++) {
        ctx.fillStyle = i < e.typed ? '#39d98a55' : locked ? '#ffe14d' : '#ffffff';
        ctx.fillText(e.word[i], x + 3 + i * 8, y + 2);
      }
    }

    function drawTowers(game) {
      for (const [name, T] of Object.entries(G.TOWERS)) {
        const lvl = game ? game.towers[name] : 0;
        const { x, y } = T.pos;
        if (lvl === 0) {
          ctx.strokeStyle = '#3a4260';
          ctx.setLineDash([2, 2]);
          ctx.strokeRect(x - 10.5, y - 10.5, 21, 21);
          ctx.setLineDash([]);
          text(name === 'frost' ? '1' : name === 'pulse' ? '2' : '3', x, y - 4, '#3a4260', 8, 'center');
          continue;
        }
        if (name === 'frost') {
          ctx.fillStyle = '#9be8ff0d';
          ctx.beginPath();
          ctx.arc(x, y, T.radius[lvl], 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#9be8ff33';
          ctx.setLineDash([3, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        drawSprite(ctx, name, x, y + 11);
        for (let i = 0; i < lvl; i++) {
          ctx.fillStyle = '#ffe14d';
          ctx.fillRect(x - 7 + i * 6, y + 14, 4, 3);
        }
        if (name === 'laser' && game) {
          const cd = T.cooldown[lvl], left = Math.max(0, game.laserTimer);
          ctx.fillStyle = '#3a4260';
          ctx.fillRect(x - 10, y + 19, 20, 2);
          ctx.fillStyle = '#ffe14d';
          ctx.fillRect(x - 10, y + 19, Math.round(20 * (1 - left / cd)), 2);
        }
      }
    }

    function drawHUD(game) {
      ctx.fillStyle = '#0b0614';
      ctx.fillRect(0, 0, G.W, 24);
      ctx.fillStyle = '#ff3fa4';
      ctx.fillRect(0, 23, G.W, 1);
      if (!game) return;
      text(`WAVE ${game.wave}`, 8, 8, '#2de2ff');
      text(`SCORE ${String(game.score).padStart(6, '0')}`, 84, 8, '#ffffff');
      text(`$${game.coins}`, 206, 8, '#ffe14d');
      const mult = G.multiplier(game.combo);
      text(`COMBO ${game.combo}`, 250, 8, comboFlash > 0 ? '#ff5c6c' : '#8a93ad');
      if (mult > 1) text(`x${mult}`, 258 + (6 + String(game.combo).length) * 8, 8, '#ff3fa4');
      for (let i = 0; i < game.maxHp; i++) {
        ctx.drawImage(SPR[i < game.hp ? 'heart' : 'heartEmpty'][0], 356 + i * 12, 8, 7, 7);
      }
    }

    function draw(game, dt, idle) {
      time += dt;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.imageSmoothingEnabled = false;
      const sx = shake > 0 ? Math.round((Math.random() - 0.5) * 6) : 0;
      const sy = shake > 0 ? Math.round((Math.random() - 0.5) * 6) : 0;
      ctx.translate(sx, sy);
      ctx.drawImage(bg, 0, 0);
      drawTowers(game);

      // Base and its cannon
      drawSprite(ctx, 'base', G.BASE.x, G.BASE.y + 24);
      if (game) {
        const t = game.enemies.find((e) => e.id === game.target);
        const aim = t ? G.enemyPos(t) : { x: G.CANNON.x - 30, y: G.CANNON.y - 10 };
        const a = Math.atan2(aim.y - G.CANNON.y, aim.x - G.CANNON.x);
        ctx.strokeStyle = '#ffe14d';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(G.CANNON.x, G.CANNON.y);
        ctx.lineTo(G.CANNON.x + Math.cos(a) * 10, G.CANNON.y + Math.sin(a) * 10);
        ctx.stroke();
      }

      // Enemies (furthest back first so the front ones draw on top), then their words
      const list = game ? [...game.enemies].sort((a, b) => a.dist - b.dist) : [];
      const tops = [];
      for (const e of list) {
        const p = G.enemyPos(e);
        const frame = Math.floor(e.age * (e.kind === 'runner' ? 8 : 4)) % 2;
        const box = drawSprite(ctx, e.kind, p.x, p.y + 6, frame, p.dir < 0);
        if (e.slowed) {
          ctx.fillStyle = '#9be8ff55';
          ctx.fillRect(box.x, box.y, box.w, box.h);
        }
        tops.push({ e, x: p.x, top: box.y, bottom: box.y + box.h });
      }
      for (const it of layoutLabels(tops, game)) drawWord(it.e, game, it.lx, it.ly);

      // Effects
      fx = fx.filter((f) => (f.age += dt) < f.dur);
      for (const f of fx) {
        const p = f.age / f.dur;
        if (f.t === 'shot') {
          const x = f.x + (f.tx - f.x) * p, y = f.y + (f.ty - f.y) * p;
          ctx.fillStyle = '#ffe14d';
          ctx.fillRect(Math.round(x) - 2, Math.round(y) - 2, 4, 4);
          ctx.fillStyle = '#ffffff88';
          ctx.fillRect(Math.round(x - (f.tx - f.x) * 0.08) - 1, Math.round(y - (f.ty - f.y) * 0.08) - 1, 2, 2);
        } else if (f.t === 'bit') {
          ctx.fillStyle = f.c;
          ctx.fillRect(Math.round(f.x + f.vx * f.age), Math.round(f.y + f.vy * f.age + 80 * f.age * f.age), 2, 2);
        } else if (f.t === 'text') {
          ctx.globalAlpha = 1 - p;
          text(f.s, f.x, f.y - p * 14, f.c, 8, 'center');
          ctx.globalAlpha = 1;
        } else if (f.t === 'beam') {
          ctx.strokeStyle = p < 0.5 ? '#ffffff' : '#ffe14d';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(f.x, f.y);
          ctx.lineTo(f.tx, f.ty);
          ctx.stroke();
        } else if (f.t === 'ring') {
          ctx.strokeStyle = '#ff3fa4';
          ctx.globalAlpha = 1 - p;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r * p, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }

      ctx.setTransform(k, 0, 0, k, 0, 0);
      drawHUD(game);

      // Wave banner
      if (banner && !idle) {
        banner.age += dt;
        if (banner.age > banner.dur) banner = null;
        else if (Math.floor(banner.age * 6) % 2 === 0 || banner.age > 0.6) {
          text(banner.s, G.W / 2, 100, '#ffe14d', 16, 'center');
          if (banner.sub) text(banner.sub, G.W / 2, 124, '#2de2ff', 8, 'center');
        }
      }

      if (flash > 0) {
        ctx.fillStyle = `rgba(255, 40, 80, ${Math.min(0.35, flash)})`;
        ctx.fillRect(0, 0, G.W, G.H);
      }
      shake = Math.max(0, shake - dt);
      flash = Math.max(0, flash - dt);
      comboFlash = Math.max(0, comboFlash - dt);
    }

    function reset() { fx = []; shake = 0; flash = 0; banner = null; }

    return { resize, draw, handle, reset };
  }

  root.Render = { createRenderer, SPRITES };
})(typeof globalThis !== 'undefined' ? globalThis : this);

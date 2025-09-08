// Flappy Bird - Vanilla JS Canvas
// Basit, bağımsız; ses ve görseller olmadan çalışır.

(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  // Virtual design resolution (keeps math simple)
  const VIRTUAL_W = 480;
  const VIRTUAL_H = 720;

  let dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));

  function resize() {
    // Fit canvas to window while maintaining DPR
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  // Utility: map from virtual coords to actual
  function scaleX(x) {
    return (x / VIRTUAL_W) * (canvas.width / dpr);
  }
  function scaleY(y) {
    return (y / VIRTUAL_H) * (canvas.height / dpr);
  }

  // Colors
  const colors = {
    skyTop: '#a8e6ff',
    skyBottom: '#6ec6ff',
    groundTop: '#5ac86b',
    groundBottom: '#3aa04b',
    pipe: '#2dbd5a',
    pipeDark: '#1e8f41',
    bird: '#ffd166',
    birdBeak: '#ff9f1c',
    text: '#0b1020',
    shadow: 'rgba(0,0,0,0.15)'
  };

  // Bird skins (body/beak); can be cycled with C
  const skins = [
    { body: '#ffd166', beak: '#ff9f1c' }, // classic
    { body: '#6ee7b7', beak: '#10b981' }, // mint
    { body: '#93c5fd', beak: '#3b82f6' }, // blue
    { body: '#fca5a5', beak: '#ef4444' }  // red
  ];

  // Game state
  const State = {
    Ready: 'ready',
    Playing: 'playing',
    Paused: 'paused',
    GameOver: 'gameover'
  };

  let game = null;

  function newGame() {
    const groundHeight = 130; // virtual px (biraz daha yüksek çimen)

    const bird = {
      x: 120,
      y: VIRTUAL_H / 2,
      r: 16, // radius (effectlerle değişebilir)
      baseR: 16,
      vy: 0,
    };

    const cfg = {
      gravity: 1800, // px/s^2
      jump: -420,    // px/s impulse
      pipeGapMin: 140,
      pipeGapMax: 200,
      pipeSpeed: 200, // px/s
      pipeEvery: 1.35, // seconds
      pipeWidth: 70
    };

    return {
      state: State.Ready,
      bird,
      pipes: [], // { x, gapY, gapH }
      sincePipe: 0,
      coins: [], // { x, y, r }
      coinsRun: 0,
      walletCoins: Number(localStorage.getItem('flappyWallet') || 0),
      powerUps: [], // { x, y, t, r }
      sincePU: 0,
      nextPU: rand(7, 12),
      effects: { shield: 0, slow: 0, shrink: 0, iFrames: 0 },
      lives: 3,
      combo: 0,
      maxCombo: 0,
      floaters: [], // { x, y, text, t, life }
      skinIndex: Number(localStorage.getItem('flappySkin') || 0) % skins.length,
      score: 0,
      best: Number(localStorage.getItem('flappyBest') || 0),
      groundHeight,
      cfg,
      time: performance.now() / 1000,
      shake: { t: 0, dur: 0, amp: 0 },
      clouds: [],
      sinceCloud: 0,
      themeT: 0 // day-night cycle timer
    };
  }

  game = newGame();

  function rand(min, max) {
    return Math.random() * (max - min) + min;
  }

  function flap() {
    if (game.state === State.Ready) {
      game.state = State.Playing;
      // reset run coins at the moment the run starts
      game.coinsRun = 0;
      game.bird.vy = game.cfg.jump;
      sfxFlap();
      return;
    }
    if (game.state === State.Playing) {
      game.bird.vy = game.cfg.jump;
      sfxFlap();
      return;
    }
    if (game.state === State.GameOver) {
      game = newGame();
      return;
    }
  }

  // Inputs
  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) {
      e.preventDefault();
      flap();
    }
    if (e.code === 'KeyP') {
      // toggle pause only during play
      if (game.state === State.Playing) game.state = State.Paused;
      else if (game.state === State.Paused) game.state = State.Playing;
    }
    if (e.code === 'KeyT') {
      // small jump in theme timer to switch palette quickly
      game.themeT += 5;
    }
    if (e.code === 'KeyC') {
      // change skin on Ready with 20 coin cost
      if (game.state === State.Ready) {
        if (game.walletCoins >= 20) {
          game.walletCoins -= 20;
          try { localStorage.setItem('flappyWallet', String(game.walletCoins)); } catch {}
          game.skinIndex = (game.skinIndex + 1) % skins.length;
          try { localStorage.setItem('flappySkin', String(game.skinIndex)); } catch {}
          addFloater(game.bird.x, game.bird.y - 30, '-20 coin');
          sfxCoin(); vibrate(20);
        } else {
          addFloater(game.bird.x, game.bird.y - 30, '20 coin gerekli');
          vibrate(15);
        }
      }
    }
  });
  function toVirtual(clientX, clientY) {
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    const scale = Math.min(w / VIRTUAL_W, h / VIRTUAL_H);
    const offX = (w - VIRTUAL_W * scale) / 2;
    const offY = (h - VIRTUAL_H * scale) / 2;
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) * (canvas.width / rect.width) / dpr;
    const y = (clientY - rect.top) * (canvas.height / rect.height) / dpr;
    return {
      x: (x - offX) / scale,
      y: (y - offY) / scale
    };
  }

  function handlePointer(clientX, clientY) {
    if (game.state === State.Ready) {
      const p = toVirtual(clientX, clientY);
      // kuşun üstüne tıklandıysa renk değiştir (20 coin)
      const dx = p.x - game.bird.x, dy = p.y - game.bird.y;
      if (dx * dx + dy * dy <= (game.bird.r * 1.3) ** 2) {
        if (game.walletCoins >= 20) {
          game.walletCoins -= 20;
          try { localStorage.setItem('flappyWallet', String(game.walletCoins)); } catch {}
          game.skinIndex = (game.skinIndex + 1) % skins.length;
          try { localStorage.setItem('flappySkin', String(game.skinIndex)); } catch {}
          addFloater(game.bird.x, game.bird.y - 30, '-20 coin');
          sfxCoin(); vibrate(20);
        } else {
          addFloater(game.bird.x, game.bird.y - 30, '20 coin gerekli');
          vibrate(15);
        }
        return; // Ready durumunda kuşa tıklama oyunu başlatmaz
      }
    }
    flap();
  }

  canvas.addEventListener('mousedown', (e) => handlePointer(e.clientX, e.clientY));
  canvas.addEventListener('touchstart', (e) => { e.preventDefault(); const t = e.changedTouches[0]; handlePointer(t.clientX, t.clientY); }, { passive: false });

  // Game loop
  function update(dt) {
    // update shake timer always
    if (game.shake && game.shake.dur > 0) {
      game.shake.t = Math.min(game.shake.dur, game.shake.t + dt);
    }
    if (game.state !== State.Playing) {
      // still update light background anim even when paused/over
      game.themeT += dt * 0.2;
      return;
    }

    const { bird, cfg, groundHeight } = game;
    // Physics
    bird.vy += cfg.gravity * dt;
    bird.y += bird.vy * dt;

    // Effects timers and application
    if (game.effects.slow > 0) game.effects.slow = Math.max(0, game.effects.slow - dt);
    if (game.effects.shrink > 0) game.effects.shrink = Math.max(0, game.effects.shrink - dt);
    if (game.effects.iFrames > 0) game.effects.iFrames = Math.max(0, game.effects.iFrames - dt);
    bird.r = game.effects.shrink > 0 ? Math.round(bird.baseR * 0.75) : bird.baseR;

    // Difficulty scaling based on score (biraz yumuşatıldı)
    const diff = Math.min(1, game.score / 30);
    let curSpeed = cfg.pipeSpeed + diff * 90; // up to +90
    if (game.effects.slow > 0) curSpeed *= 0.6; // yavaşlatma güçlendirmesi
    const gapMin = Math.max(120, cfg.pipeGapMin - diff * 20);
    const gapMax = Math.max(gapMin + 10, cfg.pipeGapMax - diff * 30);
    game.themeT += dt * 0.25;

    // Pipes
    game.sincePipe += dt;
    const spawnEvery = Math.max(1.1, cfg.pipeEvery - diff * 0.3);
    if (game.sincePipe >= spawnEvery) {
      game.sincePipe = 0;
      const gapH = rand(gapMin, gapMax);
      const margin = 40;
      const maxY = VIRTUAL_H - groundHeight - margin - gapH;
      const gapY = rand(margin, maxY);
      game.pipes.push({ x: VIRTUAL_W + 40, gapY, gapH, passed: false });
      // chance to spawn a coin in the gap
      if (Math.random() < 0.45) {
        const cy = gapY + gapH / 2;
        game.coins.push({ x: VIRTUAL_W + 40 + game.cfg.pipeWidth + 30, y: cy, r: 7, taken: false });
      }
    }
    for (const p of game.pipes) {
      p.x -= curSpeed * dt;
    }
    // Remove off-screen
    while (game.pipes.length && game.pipes[0].x + game.cfg.pipeWidth < -40) {
      game.pipes.shift();
    }

    // Scoring + Perfect check
    for (const p of game.pipes) {
      if (!p.passed && p.x + cfg.pipeWidth < bird.x - bird.r) {
        p.passed = true;
        let gained = 1;
        const center = p.gapY + p.gapH / 2;
        const tol = 12; // perfect window
        if (Math.abs(bird.y - center) <= tol) {
          game.combo += 1;
          game.maxCombo = Math.max(game.maxCombo, game.combo);
          gained += 1; // bonus point
          addFloater(bird.x, bird.y - 20, `Perfect +1 (x${game.combo})`);
          sfxPerfect();
          vibrate(20);
        } else {
          game.combo = 0;
          sfxScore();
        }
        game.score += gained;
        if (game.score > game.best) {
          game.best = game.score;
          localStorage.setItem('flappyBest', String(game.best));
        }
      }
    }

    // Coins move / pickup
    for (const c of game.coins) c.x -= curSpeed * dt;
    while (game.coins.length && game.coins[0].x < -40) game.coins.shift();
    for (let i = 0; i < game.coins.length; i++) {
      const c = game.coins[i];
      const dx = bird.x - c.x, dy = bird.y - c.y;
      const rr = (bird.r + c.r) * (bird.r + c.r);
      if (dx * dx + dy * dy <= rr) {
        game.coinsRun += 1;
        game.walletCoins += 1;
        try { localStorage.setItem('flappyWallet', String(game.walletCoins)); } catch {}
        addFloater(c.x, c.y - 12, '+1 coin');
        sfxCoin();
        vibrate(15);
        game.coins.splice(i, 1);
        i--;
      }
    }

    // Power-ups spawn/move/pick
    game.sincePU += dt;
    if (game.sincePU >= game.nextPU) {
      game.sincePU = 0;
      game.nextPU = rand(7, 12);
      const types = ['shield', 'slow', 'shrink'];
      const t = weightedPick([
        ['shield', 0.4],
        ['slow', 0.35],
        ['shrink', 0.25]
      ]);
      const margin = 50;
      const y = rand(margin, VIRTUAL_H - groundHeight - margin);
      game.powerUps.push({ x: VIRTUAL_W + 50, y, t, r: 12 });
    }
    for (const u of game.powerUps) {
      u.x -= curSpeed * 0.6 * dt; // borulardan biraz daha yavaş
    }
    while (game.powerUps.length && game.powerUps[0].x < -40) game.powerUps.shift();
    // pickup check (circle distance)
    for (let i = 0; i < game.powerUps.length; i++) {
      const u = game.powerUps[i];
      const dx = (bird.x - u.x), dy = (bird.y - u.y);
      const rr = (bird.r + u.r) * (bird.r + u.r);
      if (dx * dx + dy * dy <= rr) {
        applyPowerUp(u.t);
        game.powerUps.splice(i, 1);
        i--;
      }
    }

    // Collisions
    if (collides()) {
      if (game.effects.shield > 0) {
        // Kalkan bir çarpmayı affeder
        game.effects.shield = 0;
        triggerShake(5, 0.3);
        bird.vy = -220;
        sfxShieldBreak();
      } else if (game.effects.iFrames > 0) {
        // Grace period aktifse yok say
      } else {
        game.lives -= 1;
        triggerShake(6, 0.8);
        sfxHit(); vibrate(60);
        if (game.lives <= 0) {
          game.state = State.GameOver;
          triggerShake(8, 5.0);
        } else {
          game.effects.iFrames = 1.2;
          bird.vy = -260;
          // güvenli aralığa kısaca hizala
          bird.y = Math.max(bird.r + 6, Math.min(bird.y, VIRTUAL_H - groundHeight - bird.r - 6));
        }
      }
    }

    function collides() {
      if (game.effects.iFrames > 0) return false;
      // With ground or ceiling
      if (bird.y - bird.r < 0) return true;
      if (bird.y + bird.r > VIRTUAL_H - groundHeight) return true;

      // With pipes: check AABB vs circle approximated by AABB
      const bx1 = bird.x - bird.r;
      const by1 = bird.y - bird.r;
      const bw = bird.r * 2;
      const bh = bird.r * 2;
      for (const p of game.pipes) {
        // top pipe
        const topRect = { x: p.x, y: 0, w: cfg.pipeWidth, h: p.gapY };
        // bottom pipe
        const bottomRect = { x: p.x, y: p.gapY + p.gapH, w: cfg.pipeWidth, h: (VIRTUAL_H - groundHeight) - (p.gapY + p.gapH) };
        if (rectsOverlap(bx1, by1, bw, bh, topRect.x, topRect.y, topRect.w, topRect.h)) return true;
        if (rectsOverlap(bx1, by1, bw, bh, bottomRect.x, bottomRect.y, bottomRect.w, bottomRect.h)) return true;
      }
      return false;
    }

    function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
      return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
    }
  }

  function draw(dt) {
    // Background gradient (fit canvas size)
    const w = canvas.width / dpr;
    const h = canvas.height / dpr;
    // day-night cycle between two palettes
    const t = (Math.sin(game.themeT) + 1) / 2; // 0..1
    const lerp = (a,b,u)=>a+(b-a)*u;
    const top = mixColor('#a8e6ff', '#1b2a4a', t);
    const bottom = mixColor('#6ec6ff', '#0d1730', t);
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, top);
    sky.addColorStop(1, bottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Compute scale to fit virtual area into actual canvas with letterboxing
    const scale = Math.min(w / VIRTUAL_W, h / VIRTUAL_H);
    const offX = (w - VIRTUAL_W * scale) / 2;
    const offY = (h - VIRTUAL_H * scale) / 2;
    ctx.save();
    // screen shake with smooth decay
    let sx = 0, sy = 0;
    if (game.shake && game.shake.dur > 0 && game.shake.t < game.shake.dur) {
      const p = 1 - (game.shake.t / game.shake.dur); // 1..0
      const ease = p * p; // quadratic ease-out
      const m = game.shake.amp * ease;
      sx = (Math.random() * 2 - 1) * m;
      sy = (Math.random() * 2 - 1) * m;
    }
    ctx.translate(offX + sx, offY + sy);
    ctx.scale(scale, scale);

    // Parallax clouds
    drawClouds(dt);

    // Ground
    const gY = VIRTUAL_H - game.groundHeight;
    const grd = ctx.createLinearGradient(0, gY, 0, VIRTUAL_H);
    grd.addColorStop(0, colors.groundTop);
    grd.addColorStop(1, colors.groundBottom);
    ctx.fillStyle = grd;
    ctx.fillRect(0, gY, VIRTUAL_W, VIRTUAL_H - gY);
    // ground stripes for motion
    const diff = Math.min(1, game.score / 30);
    const curSpeed = game.cfg.pipeSpeed + diff * 160;
    const scroll = (performance.now() / 1000 * curSpeed * 0.4) % 20;
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    for (let x = -20 + (-scroll); x < VIRTUAL_W + 20; x += 20) {
      ctx.fillRect(x, gY, 6, 8);
    }

    // Pipes
    for (const p of game.pipes) {
      ctx.fillStyle = colors.pipe;
      // top
      ctx.fillRect(p.x, 0, game.cfg.pipeWidth, p.gapY);
      // bottom
      const bottomY = p.gapY + p.gapH;
      ctx.fillRect(p.x, bottomY, game.cfg.pipeWidth, (VIRTUAL_H - game.groundHeight) - bottomY);
      // pipe edges
      ctx.fillStyle = colors.pipeDark;
      ctx.fillRect(p.x + game.cfg.pipeWidth - 8, 0, 8, p.gapY);
      ctx.fillRect(p.x + game.cfg.pipeWidth - 8, bottomY, 8, (VIRTUAL_H - game.groundHeight) - bottomY);
    }

    // Power-ups
    for (const u of game.powerUps) {
      drawPU(u);
    }

    // Coins
    for (const c of game.coins) {
      drawCoin(c);
    }

    // Bird (shadow)
    ctx.beginPath();
    ctx.fillStyle = colors.shadow;
    ctx.ellipse(game.bird.x + 8, game.bird.y + 22, game.bird.r, game.bird.r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bird with rotation + simple wing flap
    ctx.save();
    const angle = Math.max(-0.4, Math.min(0.7, game.bird.vy / 700));
    ctx.translate(game.bird.x, game.bird.y);
    ctx.rotate(angle);
    // body
    ctx.beginPath();
    const skin = skins[game.skinIndex % skins.length] || skins[0];
    ctx.fillStyle = skin.body || colors.bird;
    ctx.arc(0, 0, game.bird.r, 0, Math.PI * 2);
    ctx.fill();
    // wing
    const flap = Math.sin(performance.now() / 100) * 0.4;
    ctx.save();
    ctx.rotate(flap);
    ctx.fillStyle = '#ffe39a';
    ctx.beginPath();
    ctx.ellipse(-6, 2, 8, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // eye
    ctx.beginPath();
    ctx.fillStyle = '#1b1b1b';
    ctx.arc(6, -4, 3, 0, Math.PI * 2);
    ctx.fill();
    // beak
    ctx.fillStyle = skin.beak || colors.birdBeak;
    ctx.beginPath();
    ctx.moveTo(game.bird.r, 0);
    ctx.lineTo(game.bird.r + 12, -4);
    ctx.lineTo(game.bird.r, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Score/UI
    ctx.fillStyle = colors.text;
    ctx.textAlign = 'center';
    if (game.state === State.Playing) {
      ctx.font = '700 36px system-ui, sans-serif';
      ctx.fillText(String(game.score), VIRTUAL_W / 2, 80);
      // Pause hint
      ctx.font = '500 12px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('P: Duraklat', VIRTUAL_W - 16, 20);
      // Active effects HUD
      drawEffectsHUD();
      // Coins HUD (top-left under effects)
      drawCoinsHUD();
      // Lives
      drawLives();
    } else if (game.state === State.Ready) {
      drawBanner('Başlamak için tıkla/Space', `En iyi: ${game.best}  —  Cüzdan: ${game.walletCoins}`, 'Renk için kuşa tıkla (20 coin)');
    } else if (game.state === State.Paused) {
      drawBanner('Duraklatıldı', `Skor: ${game.score}`, 'Devam: P  —  Zıpla: Space');
    } else if (game.state === State.GameOver) {
      drawBanner('Oyun Bitti', `Skor: ${game.score}  —  En iyi: ${game.best}`, `Max Kombo: ${game.maxCombo}  —  Coin: ${game.coinsRun}`);
    }

    function drawBanner(title, subtitle, hint) {
      const bw = 320, bh = 150;
      const bx = (VIRTUAL_W - bw) / 2, by = 200;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.strokeStyle = 'rgba(0,0,0,0.08)';
      roundRect(ctx, bx, by, bw, bh, 14, true, true);
      ctx.fillStyle = '#0b1020';
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillText(title, VIRTUAL_W / 2, by + 46);
      ctx.font = '500 16px system-ui, sans-serif';
      ctx.fillText(subtitle, VIRTUAL_W / 2, by + 80);
      if (hint) {
        ctx.fillStyle = '#334155';
        ctx.font = '500 14px system-ui, sans-serif';
        ctx.fillText(hint, VIRTUAL_W / 2, by + 110);
      }
    }

    // Floaters overlay
    drawFloaters(dt);

    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r, fill, stroke) {
    if (w < 2 * r) r = w / 2;
    if (h < 2 * r) r = h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }

  function drawLives() {
    const total = 3;
    const x0 = VIRTUAL_W - 16, y0 = 36;
    const gap = 18;
    for (let i = 0; i < total; i++) {
      const x = x0 - i * gap;
      const alive = i < game.lives;
      heart(x, y0, 8, alive ? '#ef4444' : '#d1d5db');
    }
  }

  function heart(x, y, s, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, s);
    ctx.bezierCurveTo(s, s + 4, s + 6, s - 6, 0, -s * 0.2);
    ctx.bezierCurveTo(-6 - s, s - 6, -s, s + 4, 0, s);
    ctx.fill();
    ctx.restore();
  }

  function mixColor(a, b, t) {
    const ca = hexToRgb(a), cb = hexToRgb(b);
    const r = Math.round(lerp(ca.r, cb.r, t));
    const g = Math.round(lerp(ca.g, cb.g, t));
    const bl = Math.round(lerp(ca.b, cb.b, t));
    return `rgb(${r},${g},${bl})`;
    function lerp(x, y, u) { return x + (y - x) * u; }
  }

  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    const bigint = parseInt(h, 16);
    return { r: (bigint >> 16) & 255, g: (bigint >> 8) & 255, b: bigint & 255 };
  }

  function drawClouds(dt) {
    // spawn
    game.sinceCloud += dt;
    const cloudEvery = 2.2;
    if (game.sinceCloud >= cloudEvery) {
      game.sinceCloud = 0;
      const y = rand(40, 220);
      const s = rand(0.6, 1.2);
      game.clouds.push({ x: VIRTUAL_W + 60, y, s });
    }
    // update + draw
    const cTop = 'rgba(255,255,255,0.95)';
    const cBot = 'rgba(255,255,255,0.75)';
    for (const c of game.clouds) {
      c.x -= 10 * c.s * dt; // belirgin şekilde yavaşlatıldı (px/s)
      // cloud blob
      const g = ctx.createLinearGradient(0, c.y - 10, 0, c.y + 10);
      g.addColorStop(0, cTop); g.addColorStop(1, cBot);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 22 * c.s, 14 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + 18 * c.s, c.y + 2, 18 * c.s, 12 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x - 18 * c.s, c.y + 4, 16 * c.s, 10 * c.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // remove off-screen
    while (game.clouds.length && game.clouds[0].x < -80) game.clouds.shift();
  }

  function addFloater(x, y, text, life = 0.9) {
    game.floaters.push({ x, y, text, t: 0, life });
  }

  function drawFloaters(dt) {
    for (let i = 0; i < game.floaters.length; i++) {
      const f = game.floaters[i];
      f.t += dt;
      const a = 1 - f.t / f.life;
      const dy = -28 * (f.t / f.life);
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = '#0b1020';
      ctx.font = '700 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y + dy);
      ctx.globalAlpha = 1;
      if (f.t >= f.life) { game.floaters.splice(i, 1); i--; }
    }
  }

  function drawCoin(c) {
    ctx.save();
    ctx.translate(c.x, c.y);
    const g = ctx.createLinearGradient(0, -c.r, 0, c.r);
    g.addColorStop(0, '#fff3b0');
    g.addColorStop(1, '#fbbf24');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, c.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#b45309';
    ctx.font = '700 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('¢', 0, 1);
    ctx.restore();
  }

  function drawCoinsHUD() {
    const x = 12, y = 14 + 3 * 26; // leave room under effects (approx)
    // bubble
    const text = String(game.coinsRun);
    ctx.font = '700 14px system-ui, sans-serif';
    const w = Math.max(54, ctx.measureText(text).width + 26);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    roundRect(ctx, x, y, w, 24, 10, true, true);
    // coin icon
    drawCoin({ x: x + 12, y: y + 12, r: 7 });
    ctx.fillStyle = '#0b1020';
    ctx.textAlign = 'left';
    ctx.fillText(text, x + 24, y + 16);
  }

  // Simple WebAudio SFX
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    }
  }
  function beep(freq = 600, type = 'sine', dur = 0.08, gain = 0.15) {
    try {
      ensureAudio();
      const t0 = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    } catch {}
  }
  function sfxFlap() { beep(800, 'square', 0.06, 0.12); }
  function sfxScore() { beep(520, 'triangle', 0.08, 0.14); }
  function sfxHit() { beep(180, 'sawtooth', 0.18, 0.2); }
  function sfxPickup() { beep(900, 'triangle', 0.07, 0.16); }
  function sfxShieldBreak() { beep(320, 'square', 0.12, 0.2); }
  function sfxCoin() { beep(700, 'sine', 0.06, 0.16); }
  function sfxPerfect() { beep(980, 'square', 0.05, 0.14); }

  function vibrate(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch {}
  }

  function triggerShake(amp = 6, dur = 0.5) {
    game.shake = { amp, dur, t: 0 };
  }

  function applyPowerUp(t) {
    sfxPickup();
    if (t === 'shield') game.effects.shield = 1;
    else if (t === 'slow') game.effects.slow = 5.5;
    else if (t === 'shrink') game.effects.shrink = 6.0;
  }

  function weightedPick(items) {
    // items: [[value, weight], ...]
    const total = items.reduce((a, [, w]) => a + w, 0);
    let r = Math.random() * total;
    for (const [v, w] of items) { if ((r -= w) <= 0) return v; }
    return items[0][0];
  }

  function drawPU(u) {
    ctx.save();
    ctx.translate(u.x, u.y);
    let fill = '#ffffff', edge = '#000000';
    let txt = '';
    if (u.t === 'shield') { fill = '#a7f3d0'; edge = '#10b981'; txt = 'S'; }
    if (u.t === 'slow') { fill = '#bfdbfe'; edge = '#3b82f6'; txt = 'L'; }
    if (u.t === 'shrink') { fill = '#fde68a'; edge = '#f59e0b'; txt = 'M'; }
    ctx.fillStyle = fill; ctx.strokeStyle = edge;
    roundRect(ctx, -u.r, -u.r, u.r * 2, u.r * 2, 6, true, true);
    ctx.fillStyle = '#0b1020';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, 0, 1);
    ctx.restore();
  }

  function drawEffectsHUD() {
    const items = [];
    if (game.effects.shield > 0) items.push(['Kalkan', '']);
    if (game.effects.slow > 0) items.push(['Yavaş', Math.ceil(game.effects.slow) + 's']);
    if (game.effects.shrink > 0) items.push(['Mini', Math.ceil(game.effects.shrink) + 's']);
    const x0 = 12, y0 = 14, h = 20, pad = 6;
    let x = x0, y = y0;
    ctx.textAlign = 'left';
    for (const [label, sub] of items) {
      const text = sub ? `${label} ${sub}` : label;
      ctx.font = '600 12px system-ui, sans-serif';
      const w = ctx.measureText(text).width + 12;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.strokeStyle = 'rgba(0,0,0,0.08)';
      roundRect(ctx, x, y, w, h, 8, true, true);
      ctx.fillStyle = '#0b1020';
      ctx.fillText(text, x + 6, y + 13);
      y += h + pad;
    }
  }

  // RAF loop with delta time
  function loop() {
    const now = performance.now() / 1000;
    const dt = Math.min(0.033, now - game.time); // clamp to avoid big jumps
    game.time = now;
    update(dt);
    draw(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();

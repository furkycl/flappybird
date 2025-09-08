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

  // Game state
  const State = {
    Ready: 'ready',
    Playing: 'playing',
    Paused: 'paused',
    GameOver: 'gameover'
  };

  let game = null;

  function newGame() {
    const groundHeight = 110; // virtual px

    const bird = {
      x: 120,
      y: VIRTUAL_H / 2,
      r: 16, // radius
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
      score: 0,
      best: Number(localStorage.getItem('flappyBest') || 0),
      groundHeight,
      cfg,
      time: performance.now() / 1000,
      shakeT: 0,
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
  });
  canvas.addEventListener('mousedown', flap);
  canvas.addEventListener('touchstart', (e) => { e.preventDefault(); flap(); }, { passive: false });

  // Game loop
  function update(dt) {
    if (game.state !== State.Playing) {
      // still update light background anim even when paused/over
      game.themeT += dt * 0.2;
      if (game.shakeT > 0) game.shakeT = Math.max(0, game.shakeT - dt);
      return;
    }

    const { bird, cfg, groundHeight } = game;
    // Physics
    bird.vy += cfg.gravity * dt;
    bird.y += bird.vy * dt;

    // Difficulty scaling based on score
    const diff = Math.min(1, game.score / 30);
    const curSpeed = cfg.pipeSpeed + diff * 160; // up to +160
    const gapMin = Math.max(110, cfg.pipeGapMin - diff * 40);
    const gapMax = Math.max(gapMin + 10, cfg.pipeGapMax - diff * 60);
    game.themeT += dt * 0.25;

    // Pipes
    game.sincePipe += dt;
    const spawnEvery = Math.max(0.9, cfg.pipeEvery - diff * 0.45);
    if (game.sincePipe >= spawnEvery) {
      game.sincePipe = 0;
      const gapH = rand(gapMin, gapMax);
      const margin = 40;
      const maxY = VIRTUAL_H - groundHeight - margin - gapH;
      const gapY = rand(margin, maxY);
      game.pipes.push({ x: VIRTUAL_W + 40, gapY, gapH, passed: false });
    }
    for (const p of game.pipes) {
      p.x -= curSpeed * dt;
    }
    // Remove off-screen
    while (game.pipes.length && game.pipes[0].x + game.cfg.pipeWidth < -40) {
      game.pipes.shift();
    }

    // Scoring
    for (const p of game.pipes) {
      if (!p.passed && p.x + cfg.pipeWidth < bird.x - bird.r) {
        p.passed = true;
        game.score += 1;
        sfxScore();
        if (game.score > game.best) {
          game.best = game.score;
          localStorage.setItem('flappyBest', String(game.best));
        }
      }
    }

    // Collisions
    if (collides()) {
      game.state = State.GameOver;
      game.shakeT = 0.5;
      sfxHit();
    }

    function collides() {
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

  function draw() {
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
    // screen shake
    let sx = 0, sy = 0;
    if (game.shakeT > 0) {
      const m = 6 * (game.shakeT / 0.5);
      sx = (Math.random() * 2 - 1) * m;
      sy = (Math.random() * 2 - 1) * m;
    }
    ctx.translate(offX + sx, offY + sy);
    ctx.scale(scale, scale);

    // Parallax clouds
    drawClouds();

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
    ctx.fillStyle = colors.bird;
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
    ctx.fillStyle = colors.birdBeak;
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
    } else if (game.state === State.Ready) {
      drawBanner('Başlamak için tıkla/Space', `En iyi: ${game.best}`);
    } else if (game.state === State.Paused) {
      drawBanner('Duraklatıldı', `Skor: ${game.score}`, 'Devam: P  —  Zıpla: Space');
    } else if (game.state === State.GameOver) {
      drawBanner('Oyun Bitti', `Skor: ${game.score}  —  En iyi: ${game.best}`, 'Yeniden başlat: tıkla/Space');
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

  function drawClouds() {
    // spawn
    game.sinceCloud += 1 / 60; // approx; visual only
    const cloudEvery = 1.8;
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
      c.x -= 30 * c.s;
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

  // RAF loop with delta time
  function loop() {
    const now = performance.now() / 1000;
    const dt = Math.min(0.033, now - game.time); // clamp to avoid big jumps
    game.time = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();

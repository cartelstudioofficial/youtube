(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const PADDLE = { w: 110, h: 12, x: W / 2 - 55, y: H - 40, speed: 560 };
  const COLORS = ['#B9A4ED', '#7855C7', '#F2C879', '#7ED9C3', '#F58F9A'];
  const keys = {};
  let audio = null;

  const state = { ball: { x: W / 2, y: H - 60, vx: 0, vy: 0, r: 7 }, bricks: [], score: 0, lives: 3, launched: false, over: false, won: false, t: 0 };

  function tone(freq, dur, gainValue) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audio.createOscillator();
      const g = audio.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      g.gain.value = gainValue || 0.02;
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
      osc.connect(g).connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + dur);
    } catch (e) { /* optional */ }
  }

  function buildBricks() {
    state.bricks = [];
    const cols = 10;
    const rows = 5;
    const bw = 68;
    const bh = 22;
    const gap = 6;
    const startX = (W - cols * bw - (cols - 1) * gap) / 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        state.bricks.push({ x: startX + c * (bw + gap), y: 70 + r * (bh + gap), w: bw, h: bh, row: r, alive: true });
      }
    }
  }

  function resetBall() {
    state.ball.x = PADDLE.x + PADDLE.w / 2;
    state.ball.y = PADDLE.y - 12;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.launched = false;
  }

  function reset() {
    state.score = 0;
    state.lives = 3;
    state.over = false;
    state.won = false;
    PADDLE.x = W / 2 - PADDLE.w / 2;
    buildBricks();
    resetBall();
  }

  function launch() {
    if (state.launched || state.over) return;
    state.launched = true;
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.6;
    state.ball.vx = Math.cos(angle) * 430;
    state.ball.vy = Math.sin(angle) * 430;
    tone(520, 0.08);
  }

  function update(dt) {
    state.t += dt;
    if (state.over) return;
    if (keys.ArrowLeft || keys.KeyA) PADDLE.x -= PADDLE.speed * dt;
    if (keys.ArrowRight || keys.KeyD) PADDLE.x += PADDLE.speed * dt;
    PADDLE.x = Math.max(12, Math.min(W - PADDLE.w - 12, PADDLE.x));

    if (!state.launched) {
      state.ball.x = PADDLE.x + PADDLE.w / 2;
      state.ball.y = PADDLE.y - 12;
      return;
    }
    const b = state.ball;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx); }
    if (b.x + b.r > W) { b.x = W - b.r; b.vx = -Math.abs(b.vx); }
    if (b.y - b.r < 0) { b.y = b.r; b.vy = Math.abs(b.vy); }

    if (b.vy > 0 && b.y + b.r >= PADDLE.y && b.y - b.r <= PADDLE.y + PADDLE.h && b.x >= PADDLE.x - b.r && b.x <= PADDLE.x + PADDLE.w + b.r) {
      b.y = PADDLE.y - b.r;
      const offset = (b.x - (PADDLE.x + PADDLE.w / 2)) / (PADDLE.w / 2);
      const speed = Math.min(700, Math.hypot(b.vx, b.vy) * 1.02);
      const angle = -Math.PI / 2 + offset * 0.95;
      b.vx = Math.cos(angle) * speed;
      b.vy = Math.sin(angle) * speed;
      tone(360, 0.05);
    }

    for (const brick of state.bricks) {
      if (!brick.alive) continue;
      if (b.x + b.r > brick.x && b.x - b.r < brick.x + brick.w && b.y + b.r > brick.y && b.y - b.r < brick.y + brick.h) {
        brick.alive = false;
        state.score += 25;
        tone(500 + (4 - brick.row) * 90, 0.06, 0.03);
        const overlapX = Math.min(b.x + b.r - brick.x, brick.x + brick.w - (b.x - b.r));
        const overlapY = Math.min(b.y + b.r - brick.y, brick.y + brick.h - (b.y - b.r));
        if (overlapX < overlapY) b.vx *= -1; else b.vy *= -1;
        break;
      }
    }

    if (state.bricks.every((brick) => !brick.alive)) {
      state.won = true;
      state.over = true;
      tone(880, 0.4, 0.04);
      return;
    }

    if (b.y - b.r > H) {
      state.lives -= 1;
      tone(110, 0.3, 0.04);
      if (state.lives <= 0) {
        state.over = true;
      } else {
        resetBall();
        PADDLE.x = W / 2 - PADDLE.w / 2;
      }
    }
  }

  function draw() {
    ctx.fillStyle = '#14111b';
    ctx.fillRect(0, 0, W, H);
    for (const brick of state.bricks) {
      if (!brick.alive) continue;
      ctx.fillStyle = COLORS[brick.row % COLORS.length];
      ctx.globalAlpha = 0.9;
      ctx.fillRect(brick.x, brick.y, brick.w, brick.h);
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#fff';
      ctx.fillRect(brick.x, brick.y, brick.w, 4);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = '#B9A4ED';
    ctx.beginPath();
    ctx.roundRect(PADDLE.x, PADDLE.y, PADDLE.w, PADDLE.h, 6);
    ctx.fill();
    ctx.fillStyle = '#F6F3FA';
    ctx.beginPath();
    ctx.arc(state.ball.x, state.ball.y, state.ball.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F6F3FA';
    ctx.font = '600 22px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(state.score).padStart(4, '0'), 24, 38);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(246,243,250,0.45)';
    ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('LIVES ' + '●'.repeat(Math.max(0, state.lives)), W - 24, 36);

    if (!state.launched && !state.over) {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(246,243,250,0.5)';
      ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('SPACE / TAP TO LAUNCH', W / 2, H - 80);
    }
    if (state.over) {
      ctx.fillStyle = 'rgba(23,21,29,0.84)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = state.won ? '#B9A4ED' : '#F6F3FA';
      ctx.font = '700 46px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(state.won ? 'WALL CLEARED' : 'BALL LOST', W / 2, H / 2 - 16);
      ctx.fillStyle = 'rgba(246,243,250,0.6)';
      ctx.font = '500 15px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('SCORE ' + state.score + ' · PRESS SPACE OR TAP TO RETRY', W / 2, H / 2 + 26);
    }
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (e.code === 'Space') {
      e.preventDefault();
      if (state.over) reset(); else launch();
    }
    if (['ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    PADDLE.x = Math.max(12, Math.min(W - PADDLE.w - 12, x - PADDLE.w / 2));
  });
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (state.over) { reset(); return; }
    if (!state.launched) launch();
  });

  reset();
  requestAnimationFrame(loop);
})();

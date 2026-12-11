(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const PADDLE_W = 12;
  const PADDLE_H = 92;
  const WIN_SCORE = 7;
  const keys = {};
  let audio = null;

  const state = {
    p1: H / 2 - PADDLE_H / 2,
    p2: H / 2 - PADDLE_H / 2,
    ball: { x: W / 2, y: H / 2, vx: 0, vy: 0, r: 7 },
    s1: 0,
    s2: 0,
    serveTimer: 0.8,
    over: false,
    winner: 0,
    t: 0,
    touch1: null,
    touch2: null,
  };

  function tone(freq, dur, type, gainValue) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audio.createOscillator();
      const g = audio.createGain();
      osc.type = type || 'square';
      osc.frequency.value = freq;
      g.gain.value = gainValue || 0.025;
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
      osc.connect(g).connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + dur);
    } catch (e) { /* optional */ }
  }

  function serve(direction) {
    state.ball.x = W / 2;
    state.ball.y = H / 2;
    const speed = 400;
    const angle = (Math.random() - 0.5) * 0.7;
    state.ball.vx = Math.cos(angle) * speed * direction;
    state.ball.vy = Math.sin(angle) * speed;
    state.serveTimer = 0.5;
  }

  function reset() {
    state.s1 = 0;
    state.s2 = 0;
    state.p1 = H / 2 - PADDLE_H / 2;
    state.p2 = H / 2 - PADDLE_H / 2;
    state.over = false;
    state.winner = 0;
    serve(Math.random() < 0.5 ? 1 : -1);
  }

  function score(player) {
    if (player === 1) state.s1++; else state.s2++;
    tone(player === 1 ? 700 : 420, 0.18, 'square', 0.04);
    if (state.s1 >= WIN_SCORE || state.s2 >= WIN_SCORE) {
      state.over = true;
      state.winner = state.s1 >= WIN_SCORE ? 1 : 2;
      tone(880, 0.5, 'triangle', 0.05);
    } else {
      serve(player === 1 ? -1 : 1);
    }
  }

  function update(dt) {
    state.t += dt;
    if (state.over) return;
    if (state.serveTimer > 0) {
      state.serveTimer -= dt;
    } else {
      state.ball.x += state.ball.vx * dt;
      state.ball.y += state.ball.vy * dt;
    }
    const ball = state.ball;
    if (ball.y - ball.r < 0) { ball.y = ball.r; ball.vy = Math.abs(ball.vy); }
    if (ball.y + ball.r > H) { ball.y = H - ball.r; ball.vy = -Math.abs(ball.vy); }

    if (state.touch1 != null) state.p1 = state.touch1 - PADDLE_H / 2;
    if (state.touch2 != null) state.p2 = state.touch2 - PADDLE_H / 2;
    if (keys.KeyW) state.p1 -= 520 * dt;
    if (keys.KeyS) state.p1 += 520 * dt;
    if (keys.ArrowUp) state.p2 -= 520 * dt;
    if (keys.ArrowDown) state.p2 += 520 * dt;
    state.p1 = Math.max(0, Math.min(H - PADDLE_H, state.p1));
    state.p2 = Math.max(0, Math.min(H - PADDLE_H, state.p2));

    // Left paddle
    if (ball.vx < 0 && ball.x - ball.r < 34 + PADDLE_W && ball.x > 34 && ball.y > state.p1 - ball.r && ball.y < state.p1 + PADDLE_H + ball.r) {
      ball.x = 34 + PADDLE_W + ball.r;
      ball.vx = Math.abs(ball.vx) * 1.045;
      const offset = (ball.y - (state.p1 + PADDLE_H / 2)) / (PADDLE_H / 2);
      ball.vy = offset * 320 * 1.1;
      tone(420, 0.06);
    }
    // Right paddle
    if (ball.vx > 0 && ball.x + ball.r > W - 34 - PADDLE_W && ball.x < W - 34 && ball.y > state.p2 - ball.r && ball.y < state.p2 + PADDLE_H + ball.r) {
      ball.x = W - 34 - PADDLE_W - ball.r;
      ball.vx = -Math.abs(ball.vx) * 1.045;
      const offset = (ball.y - (state.p2 + PADDLE_H / 2)) / (PADDLE_H / 2);
      ball.vy = offset * 320 * 1.1;
      tone(480, 0.06);
    }
    // Cap speed
    const maxSpeed = 760;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > maxSpeed) {
      ball.vx = (ball.vx / speed) * maxSpeed;
      ball.vy = (ball.vy / speed) * maxSpeed;
    }
    if (ball.x < -20) score(2);
    else if (ball.x > W + 20) score(1);
  }

  function draw() {
    ctx.fillStyle = '#14111b';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(185,164,237,0.16)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 14]);
    ctx.beginPath();
    ctx.moveTo(W / 2, 0);
    ctx.lineTo(W / 2, H);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(246,243,250,0.035)';
    ctx.fillRect(0, 0, W / 2, H);
    ctx.fillRect(W / 2, 0, W / 2, H);

    ctx.fillStyle = '#B9A4ED';
    ctx.fillRect(34, state.p1, PADDLE_W, PADDLE_H);
    ctx.fillStyle = '#F2C879';
    ctx.fillRect(W - 34 - PADDLE_W, state.p2, PADDLE_W, PADDLE_H);
    ctx.fillStyle = '#F6F3FA';
    ctx.beginPath();
    ctx.arc(state.ball.x, state.ball.y, state.ball.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.font = '700 42px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(185,164,237,0.8)';
    ctx.fillText(String(state.s1), W / 2 - 60, 62);
    ctx.fillStyle = 'rgba(242,200,121,0.8)';
    ctx.fillText(String(state.s2), W / 2 + 60, 62);
    ctx.fillStyle = 'rgba(246,243,250,0.35)';
    ctx.font = '500 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('PLAYER 1', 76, H - 18);
    ctx.fillText('PLAYER 2', W - 76, H - 18);
    ctx.fillText('FIRST TO ' + WIN_SCORE, W / 2, H - 18);

    if (state.over) {
      ctx.fillStyle = 'rgba(23,21,29,0.84)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = state.winner === 1 ? '#B9A4ED' : '#F2C879';
      ctx.font = '700 40px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('PLAYER ' + state.winner + ' WINS', W / 2, H / 2 - 4);
      ctx.fillStyle = 'rgba(246,243,250,0.55)';
      ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('PRESS SPACE OR TAP TO PLAY AGAIN', W / 2, H / 2 + 38);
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
    if (state.over && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); reset(); }
    if (['Space', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function touchPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  }
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (state.over) { reset(); return; }
    const p = touchPos(e);
    if (p.x < W / 2) state.touch1 = p.y; else state.touch2 = p.y;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = touchPos(e);
    if (state.touch1 != null && p.x < W / 2) state.touch1 = p.y;
    else if (state.touch2 != null && p.x >= W / 2) state.touch2 = p.y;
  });
  canvas.addEventListener('pointerup', () => { state.touch1 = null; state.touch2 = null; });
  canvas.addEventListener('pointercancel', () => { state.touch1 = null; state.touch2 = null; });

  reset();
  requestAnimationFrame(loop);
})();

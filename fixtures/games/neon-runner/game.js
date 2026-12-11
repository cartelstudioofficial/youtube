(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const GROUND = 432;
  const hint = document.getElementById('hint');

  const state = {
    running: false,
    over: false,
    x: 130,
    y: GROUND - 42,
    vy: 0,
    w: 34,
    h: 42,
    speed: 320,
    distance: 0,
    score: 0,
    best: 0,
    obstacles: [],
    stars: [],
    particles: [],
    spawnIn: 0.9,
    t: 0,
  };
  try { state.best = Number(localStorage.getItem('neon-runner-best') || 0); } catch (e) { state.best = 0; }

  for (let i = 0; i < 52; i++) {
    state.stars.push({ x: Math.random() * W, y: Math.random() * GROUND, r: Math.random() * 1.8 + 0.4, s: 10 + Math.random() * 45 });
  }

  function reset() {
    state.running = true;
    state.over = false;
    state.score = 0;
    state.distance = 0;
    state.speed = 320;
    state.obstacles = [];
    state.particles = [];
    state.spawnIn = 0.9;
    state.y = GROUND - state.h;
    state.vy = 0;
    hint.textContent = 'SPACE / TAP TO JUMP';
  }

  function jump() {
    if (!state.running) { if (state.over) reset(); return; }
    if (state.y >= GROUND - state.h - 0.5) {
      state.vy = -660;
      beep(520, 0.06, 'square', 0.035);
      burst(state.x + state.w / 2, state.y + state.h, '#B9A4ED', 7);
    }
  }

  let audio = null;
  function beep(freq, time, type, gainValue) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      gain.gain.value = gainValue || 0.04;
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + time);
      osc.connect(gain).connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + time);
    } catch (e) { /* audio is optional */ }
  }

  function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      state.particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 240,
        vy: -Math.random() * 240,
        life: 0.5 + Math.random() * 0.3,
        color,
      });
    }
  }

  function spawnObstacle() {
    const tall = Math.random() < 0.3;
    const h = tall ? 76 : 42 + Math.random() * 26;
    const w = tall ? 26 : 26 + Math.random() * 22;
    state.obstacles.push({ x: W + 40, y: GROUND - h, w, h, hue: Math.random() < 0.5 });
  }

  function crash() {
    state.running = false;
    state.over = true;
    state.best = Math.max(state.best, Math.floor(state.score));
    try { localStorage.setItem('neon-runner-best', String(state.best)); } catch (e) { /* ignore */ }
    burst(state.x + state.w / 2, state.y + state.h / 2, '#F58F9A', 26);
    beep(120, 0.35, 'sawtooth', 0.07);
    hint.textContent = 'TAP OR PRESS SPACE TO RETRY';
  }

  function update(dt) {
    state.t += dt;
    for (const s of state.stars) {
      s.x -= s.s * dt;
      if (s.x < -4) { s.x = W + 4; s.y = Math.random() * GROUND; }
    }
    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 700 * dt;
      p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    if (!state.running) return;

    state.speed = Math.min(820, 320 + state.distance * 0.055);
    state.distance += state.speed * dt;
    state.score += state.speed * dt * 0.04;
    state.vy += 1900 * dt;
    state.y += state.vy * dt;
    if (state.y > GROUND - state.h) {
      state.y = GROUND - state.h;
      state.vy = 0;
    }
    state.spawnIn -= dt;
    if (state.spawnIn <= 0) {
      spawnObstacle();
      state.spawnIn = Math.max(0.52, 1.05 - state.distance / 9000) * (0.8 + Math.random() * 0.5);
    }
    for (const o of state.obstacles) o.x -= state.speed * dt;
    state.obstacles = state.obstacles.filter((o) => o.x + o.w > -20);

    const px = state.x;
    const py = state.y;
    for (const o of state.obstacles) {
      if (px + state.w - 6 > o.x && px + 6 < o.x + o.w && py + state.h - 4 > o.y) {
        crash();
        break;
      }
    }
  }

  function drawBackground() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#14111b');
    g.addColorStop(0.62, '#1b1723');
    g.addColorStop(1, '#0f0d14');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (const s of state.stars) {
      ctx.globalAlpha = 0.25 + (s.r / 2.2) * 0.55;
      ctx.fillStyle = '#B9A4ED';
      ctx.fillRect(s.x, s.y, s.r, s.r);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(120, 85, 199, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, GROUND + 0.5);
    ctx.lineTo(W, GROUND + 0.5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(120, 85, 199, 0.08)';
    ctx.fillRect(0, GROUND, W, H - GROUND);
    for (let x = -((state.distance * 0.7) % 80); x < W; x += 80) {
      ctx.fillStyle = 'rgba(185, 164, 237, 0.12)';
      ctx.fillRect(x, GROUND + 22, 44, 2);
    }
  }

  function drawPlayer() {
    const x = state.x;
    const y = state.y;
    ctx.save();
    ctx.shadowColor = 'rgba(185, 164, 237, 0.5)';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#B9A4ED';
    ctx.beginPath();
    const r = 7;
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + state.w, y, x + state.w, y + state.h, r);
    ctx.arcTo(x + state.w, y + state.h, x, y + state.h, r);
    ctx.arcTo(x, y + state.h, x, y, r);
    ctx.arcTo(x, y, x + state.w, y, r);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#2b2440';
    ctx.fillRect(x + 9, y + 12, 16, 4);
    ctx.fillRect(x + 9, y + 22, 10, 3);
    ctx.restore();
  }

  function drawObstacles() {
    for (const o of state.obstacles) {
      ctx.fillStyle = o.hue ? '#7855C7' : '#473a63';
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.fillStyle = 'rgba(246, 243, 250, 0.22)';
      ctx.fillRect(o.x + 4, o.y + 4, o.w - 8, 3);
    }
  }

  function drawParticles() {
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2));
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  function drawHud() {
    ctx.fillStyle = '#F6F3FA';
    ctx.font = '600 30px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.floor(state.score)).padStart(4, '0'), W - 36, 58);
    ctx.fillStyle = 'rgba(246, 243, 250, 0.45)';
    ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('BEST ' + String(state.best).padStart(4, '0'), W - 36, 80);
    ctx.textAlign = 'left';
    ctx.fillText('NEON RUNNER', 36, 58);
  }

  function drawOverlay() {
    if (!state.over) return;
    ctx.fillStyle = 'rgba(23, 21, 29, 0.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F6F3FA';
    ctx.font = '700 54px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('RUN ENDED', W / 2, H / 2 - 30);
    ctx.fillStyle = '#B9A4ED';
    ctx.font = '500 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('SCORE ' + Math.floor(state.score) + ' · BEST ' + state.best, W / 2, H / 2 + 12);
    ctx.fillStyle = 'rgba(246, 243, 250, 0.6)';
    ctx.font = '500 15px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('TAP OR PRESS SPACE TO RUN AGAIN', W / 2, H / 2 + 58);
  }

  function draw() {
    drawBackground();
    drawObstacles();
    drawPlayer();
    drawParticles();
    drawHud();
    drawOverlay();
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
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      if (state.over) reset(); else jump();
    }
  });
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (state.over) reset(); else jump();
  });
  window.addEventListener('blur', () => { /* keep running; browsers throttle the loop appropriately */ });

  reset();
  requestAnimationFrame(loop);
})();

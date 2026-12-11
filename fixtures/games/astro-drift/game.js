(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const keys = {};
  let audio = null;

  function tone(freq, dur, type, gainValue) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = type || 'square';
      osc.frequency.value = freq;
      gain.gain.value = gainValue || 0.025;
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
      osc.connect(gain).connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + dur);
    } catch (e) { /* optional */ }
  }

  const state = {
    ship: { x: W / 2, y: H / 2, vx: 0, vy: 0, angle: -Math.PI / 2, cooldown: 0, invulnerable: 0 },
    rocks: [],
    bullets: [],
    particles: [],
    stars: [],
    score: 0,
    lives: 3,
    running: false,
    over: false,
    touch: { active: false, x: 0, y: 0, fire: false },
    t: 0,
  };

  for (let i = 0; i < 90; i++) {
    state.stars.push({ x: Math.random() * W, y: Math.random() * H, z: Math.random() });
  }

  function reset() {
    state.ship = { x: W / 2, y: H / 2, vx: 0, vy: 0, angle: -Math.PI / 2, cooldown: 0, invulnerable: 2 };
    state.rocks = [];
    state.bullets = [];
    state.particles = [];
    state.score = 0;
    state.lives = 3;
    state.running = true;
    state.over = false;
    for (let i = 0; i < 5; i++) spawnRock(3);
  }

  function spawnRock(size) {
    let x;
    let y;
    do {
      x = Math.random() * W;
      y = Math.random() * H;
    } while (Math.hypot(x - state.ship.x, y - state.ship.y) < 180);
    const speed = 24 + Math.random() * 44 + (3 - size) * 8;
    const angle = Math.random() * Math.PI * 2;
    const r = size === 3 ? 52 : size === 2 ? 32 : 18;
    const verts = [];
    const count = 8 + Math.floor(Math.random() * 5);
    for (let i = 0; i < count; i++) verts.push(0.75 + Math.random() * 0.35);
    state.rocks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r, size, verts, angle: Math.random() * 6, spin: (Math.random() - 0.5) * 0.7 });
  }

  function shoot() {
    if (!state.running || state.ship.cooldown > 0) return;
    const angle = state.ship.angle;
    state.bullets.push({
      x: state.ship.x + Math.cos(angle) * 20,
      y: state.ship.y + Math.sin(angle) * 20,
      vx: Math.cos(angle) * 620,
      vy: Math.sin(angle) * 620,
      life: 1.1,
    });
    state.ship.cooldown = 0.14;
    tone(880, 0.05, 'square', 0.015);
  }

  function explode(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 40 + Math.random() * 260;
      state.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.4 + Math.random() * 0.5, color });
    }
  }

  function breakRock(rock) {
    state.score += rock.size * 60;
    explode(rock.x, rock.y, '#B9A4ED', rock.size * 6 + 6);
    tone(120 + rock.size * 40, 0.18, 'sawtooth', 0.035);
    if (rock.size > 1) {
      for (let i = 0; i < 2; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 40 + Math.random() * 50;
        const r = rock.size === 3 ? 32 : 18;
        const verts = [];
        for (let j = 0; j < 9; j++) verts.push(0.75 + Math.random() * 0.35);
        state.rocks.push({
          x: rock.x + (Math.random() - 0.5) * 18,
          y: rock.y + (Math.random() - 0.5) * 18,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          r, size: rock.size - 1, verts, angle: Math.random() * 6, spin: (Math.random() - 0.5) * 1.2,
        });
      }
    }
  }

  function shipHit() {
    if (state.ship.invulnerable > 0) return;
    state.lives -= 1;
    explode(state.ship.x, state.ship.y, '#F58F9A', 24);
    tone(80, 0.5, 'sawtooth', 0.05);
    state.ship.x = W / 2;
    state.ship.y = H / 2;
    state.ship.vx = 0;
    state.ship.vy = 0;
    state.ship.invulnerable = 2.5;
    if (state.lives <= 0) {
      state.running = false;
      state.over = true;
    }
  }

  function update(dt) {
    state.t += dt;
    for (const star of state.stars) {
      star.x -= (star.z * 18 + 4) * dt;
      if (star.x < 0) { star.x = W; star.y = Math.random() * H; }
    }
    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.995;
      p.vy *= 0.995;
      p.life -= dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);

    if (!state.running) return;
    const ship = state.ship;
    ship.invulnerable = Math.max(0, ship.invulnerable - dt);
    ship.cooldown = Math.max(0, ship.cooldown - dt);

    if (state.touch.active) {
      const dx = state.touch.x - ship.x;
      const dy = state.touch.y - ship.y;
      ship.vx += dx * 8 * dt;
      ship.vy += dy * 8 * dt;
      if (Math.hypot(dx, dy) > 10) ship.angle = Math.atan2(dy, dx);
    } else {
      if (keys.ArrowLeft || keys.KeyA) ship.angle -= 3.4 * dt;
      if (keys.ArrowRight || keys.KeyD) ship.angle += 3.4 * dt;
      const thrust = keys.ArrowUp || keys.KeyW;
      if (thrust) {
        ship.vx += Math.cos(ship.angle) * 300 * dt;
        ship.vy += Math.sin(ship.angle) * 300 * dt;
        if (Math.random() < 0.5) {
          state.particles.push({
            x: ship.x - Math.cos(ship.angle) * 18, y: ship.y - Math.sin(ship.angle) * 18,
            vx: -Math.cos(ship.angle) * 80 + (Math.random() - 0.5) * 40,
            vy: -Math.sin(ship.angle) * 80 + (Math.random() - 0.5) * 40,
            life: 0.25, color: '#7ED9C3',
          });
        }
      }
    }
    ship.vx *= 0.992;
    ship.vy *= 0.992;
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (ship.x < 12) { ship.x = 12; ship.vx *= -0.4; }
    if (ship.x > W - 12) { ship.x = W - 12; ship.vx *= -0.4; }
    if (ship.y < 12) { ship.y = 12; ship.vy *= -0.4; }
    if (ship.y > H - 12) { ship.y = H - 12; ship.vy *= -0.4; }

    if (state.touch.fire) shoot();
    if (keys.Space && Math.random() < 0.9) shoot();

    for (const b of state.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
    }
    state.bullets = state.bullets.filter((b) => b.life > 0 && b.x > -20 && b.x < W + 20 && b.y > -20 && b.y < H + 20);

    for (const r of state.rocks) {
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.angle += r.spin * dt;
      if (r.x < -r.r) r.x = W + r.r;
      if (r.x > W + r.r) r.x = -r.r;
      if (r.y < -r.r) r.y = H + r.r;
      if (r.y > H + r.r) r.y = -r.r;
    }

    for (const r of [...state.rocks]) {
      for (const b of [...state.bullets]) {
        if (Math.hypot(b.x - r.x, b.y - r.y) < r.r) {
          state.bullets.splice(state.bullets.indexOf(b), 1);
          state.rocks.splice(state.rocks.indexOf(r), 1);
          breakRock(r);
          break;
        }
      }
    }

    if (state.over) return;
    for (const r of state.rocks) {
      if (Math.hypot(ship.x - r.x, ship.y - r.y) < r.r + 12) {
        shipHit();
        if (r.size === 3) { state.rocks.splice(state.rocks.indexOf(r), 1); breakRock(r); }
        break;
      }
    }
    if (state.rocks.length === 0) {
      for (let i = 0; i < 5 + Math.floor(state.score / 500); i++) spawnRock(3);
    }
  }

  function drawShip() {
    const s = state.ship;
    if (s.invulnerable > 0 && Math.floor(state.t * 12) % 2 === 0) return;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.shadowColor = 'rgba(185,164,237,0.65)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#B9A4ED';
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-12, -11);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-12, 11);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#17151D';
    ctx.beginPath();
    ctx.arc(2, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawRock(r) {
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.angle);
    ctx.strokeStyle = '#8F82A8';
    ctx.lineWidth = 2;
    ctx.fillStyle = '#211E29';
    ctx.beginPath();
    for (let i = 0; i < r.verts.length; i++) {
      const a = (i / r.verts.length) * Math.PI * 2;
      const radius = r.r * r.verts[i];
      const x = Math.cos(a) * radius;
      const y = Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    ctx.fillStyle = '#14111b';
    ctx.fillRect(0, 0, W, H);
    for (const star of state.stars) {
      ctx.globalAlpha = 0.15 + star.z * 0.55;
      ctx.fillStyle = '#B9A4ED';
      ctx.fillRect(star.x, star.y, 1.5, 1.5);
    }
    ctx.globalAlpha = 1;
    for (const r of state.rocks) drawRock(r);
    for (const b of state.bullets) {
      ctx.fillStyle = '#F2C879';
      ctx.fillRect(b.x - 2, b.y - 2, 4, 4);
    }
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life * 1.6);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, 2.5, 2.5);
    }
    ctx.globalAlpha = 1;
    drawShip();

    ctx.fillStyle = '#F6F3FA';
    ctx.font = '600 26px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(state.score).padStart(4, '0'), 30, 46);
    ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(246,243,250,0.45)';
    ctx.fillText('ASTRO DRIFT', 30, 66);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#B9A4ED';
    ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('SHIPS ' + '▲'.repeat(Math.max(0, state.lives)), W - 30, 46);

    if (state.over) {
      ctx.fillStyle = 'rgba(23,21,29,0.82)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F6F3FA';
      ctx.font = '700 50px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('SHIP LOST', W / 2, H / 2 - 20);
      ctx.fillStyle = '#B9A4ED';
      ctx.font = '500 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('SCORE ' + state.score, W / 2, H / 2 + 18);
      ctx.fillStyle = 'rgba(246,243,250,0.6)';
      ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('PRESS SPACE OR TAP TO FLY AGAIN', W / 2, H / 2 + 58);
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
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });

  function touchPos(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  }
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (state.over) { reset(); return; }
    const p = touchPos(e);
    state.touch.active = true;
    state.touch.x = p.x;
    state.touch.y = p.y;
    state.touch.fire = true;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!state.touch.active) return;
    const p = touchPos(e);
    state.touch.x = p.x;
    state.touch.y = p.y;
  });
  const endTouch = () => { state.touch.active = false; state.touch.fire = false; };
  canvas.addEventListener('pointerup', endTouch);
  canvas.addEventListener('pointercancel', endTouch);

  reset();
  requestAnimationFrame(loop);
})();

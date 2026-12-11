(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const SIZE = canvas.width;
  const GRID = 24;
  const CELL = SIZE / GRID;
  let audio = null;

  const state = { snake: [], dir: { x: 1, y: 0 }, nextDir: { x: 1, y: 0 }, food: { x: 12, y: 12 }, score: 0, best: 0, over: false, paused: false, acc: 0, step: 0.14, running: false };
  try { state.best = Number(localStorage.getItem('snake-circuit-best') || 0); } catch (e) { /* ignore */ }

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

  function placeFood() {
    const free = [];
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        if (!state.snake.some((s) => s.x === x && s.y === y)) free.push({ x, y });
      }
    }
    state.food = free[Math.floor(Math.random() * free.length)] || { x: 0, y: 0 };
  }

  function reset() {
    state.snake = [{ x: 9, y: 12 }, { x: 8, y: 12 }, { x: 7, y: 12 }];
    state.dir = { x: 1, y: 0 };
    state.nextDir = { x: 1, y: 0 };
    state.score = 0;
    state.over = false;
    state.paused = false;
    state.acc = 0;
    state.step = 0.14;
    state.running = true;
    placeFood();
  }

  function turn(x, y) {
    if (state.dir.x + x === 0 && state.dir.y + y === 0) return;
    state.nextDir = { x, y };
  }

  function stepGame() {
    state.dir = state.nextDir;
    const head = state.snake[0];
    const next = { x: head.x + state.dir.x, y: head.y + state.dir.y };
    if (next.x < 0 || next.x >= GRID || next.y < 0 || next.y >= GRID || state.snake.some((s) => s.x === next.x && s.y === next.y)) {
      state.over = true;
      state.running = false;
      state.best = Math.max(state.best, state.score);
      try { localStorage.setItem('snake-circuit-best', String(state.best)); } catch (e) { /* ignore */ }
      tone(90, 0.4, 0.05);
      return;
    }
    state.snake.unshift(next);
    if (next.x === state.food.x && next.y === state.food.y) {
      state.score += 10;
      state.step = Math.max(0.065, 0.14 - state.score * 0.0009);
      placeFood();
      tone(660, 0.08, 0.04);
    } else {
      state.snake.pop();
    }
  }

  function drawCell(x, y, color, inset) {
    const pad = inset == null ? 1.5 : inset;
    ctx.fillStyle = color;
    ctx.beginPath();
    const rx = x * CELL + pad;
    const ry = y * CELL + pad;
    const rw = CELL - pad * 2;
    const rr = 4;
    ctx.moveTo(rx + rr, ry);
    ctx.arcTo(rx + rw, ry, rx + rw, ry + rw, rr);
    ctx.arcTo(rx + rw, ry + rw, rx, ry + rw, rr);
    ctx.arcTo(rx, ry + rw, rx, ry, rr);
    ctx.arcTo(rx, ry, rx + rw, ry, rr);
    ctx.closePath();
    ctx.fill();
  }

  function draw() {
    ctx.fillStyle = '#14111b';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.strokeStyle = 'rgba(185,164,237,0.05)';
    for (let i = 1; i < GRID; i++) {
      ctx.beginPath();
      ctx.moveTo(i * CELL, 0);
      ctx.lineTo(i * CELL, SIZE);
      ctx.moveTo(0, i * CELL);
      ctx.lineTo(SIZE, i * CELL);
      ctx.stroke();
    }
    drawCell(state.food.x, state.food.y, '#F2C879', 3);
    state.snake.forEach((s, i) => {
      drawCell(s.x, s.y, i === 0 ? '#D6A6F5' : '#7855C7', i === 0 ? 0.5 : 2);
    });
    ctx.fillStyle = '#F6F3FA';
    ctx.font = '600 22px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(state.score).padStart(3, '0'), 18, 36);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(246,243,250,0.4)';
    ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('BEST ' + state.best, SIZE - 18, 34);

    if (state.over) {
      ctx.fillStyle = 'rgba(23,21,29,0.82)';
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F6F3FA';
      ctx.font = '700 42px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('CIRCUIT BROKEN', SIZE / 2, SIZE / 2 - 16);
      ctx.fillStyle = '#B9A4ED';
      ctx.font = '500 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('SCORE ' + state.score, SIZE / 2, SIZE / 2 + 20);
      ctx.fillStyle = 'rgba(246,243,250,0.6)';
      ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('PRESS SPACE OR TAP TO RESTART', SIZE / 2, SIZE / 2 + 58);
    }
  }

  let last = performance.now();
  let raf = 0;
  function loop(now) {
    const dt = Math.min(0.08, (now - last) / 1000);
    last = now;
    if (state.running && !state.paused) {
      state.acc += dt;
      while (state.acc >= state.step) {
        state.acc -= state.step;
        stepGame();
        if (!state.running) break;
      }
    }
    draw();
    raf = requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (state.over) {
      if (e.code === 'Space' || e.code === 'Enter') reset();
      return;
    }
    if (e.code === 'ArrowUp' || e.code === 'KeyW') turn(0, -1);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') turn(0, 1);
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') turn(-1, 0);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') turn(1, 0);
    else if (e.code === 'KeyP') state.paused = !state.paused;
  });

  let start = null;
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (state.over) { reset(); return; }
    start = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) < 14 && Math.abs(dy) < 14) { state.paused = !state.paused; start = null; return; }
    if (Math.abs(dx) > Math.abs(dy)) turn(dx > 0 ? 1 : -1, 0);
    else turn(0, dy > 0 ? 1 : -1);
    start = null;
  });

  reset();
  requestAnimationFrame(loop);
})();

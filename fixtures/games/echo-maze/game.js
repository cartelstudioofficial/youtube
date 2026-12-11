(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const N = 11;
  const CELL = W / N;
  const levelEl = document.getElementById('level');
  const shardsEl = document.getElementById('shards');
  const movesEl = document.getElementById('moves');
  const state = { level: 1, moves: 0, grid: [], player: { x: 1, y: 1 }, shards: [], exit: { x: N - 2, y: N - 2 }, collected: 0, won: false };

  function generate() {
    const grid = Array.from({ length: N }, () => Array(N).fill(1));
    const stack = [{ x: 1, y: 1 }];
    grid[1][1] = 0;
    while (stack.length) {
      const current = stack[stack.length - 1];
      const dirs = [
        { x: 2, y: 0 }, { x: -2, y: 0 }, { x: 0, y: 2 }, { x: 0, y: -2 },
      ].sort(() => Math.random() - 0.5);
      let moved = false;
      for (const d of dirs) {
        const nx = current.x + d.x;
        const ny = current.y + d.y;
        if (nx > 0 && ny > 0 && nx < N - 1 && ny < N - 1 && grid[ny][nx] === 1) {
          grid[current.y + d.y / 2][current.x + d.x / 2] = 0;
          grid[ny][nx] = 0;
          stack.push({ x: nx, y: ny });
          moved = true;
          break;
        }
      }
      if (!moved) stack.pop();
    }
    grid[N - 2][N - 2] = 0;
    state.grid = grid;
    state.player = { x: 1, y: 1 };
    state.collected = 0;
    state.moves = 0;
    state.won = false;
    state.exit = { x: N - 2, y: N - 2 };
    const open = [];
    for (let y = 1; y < N - 1; y++) {
      for (let x = 1; x < N - 1; x++) {
        if (grid[y][x] === 0 && !(x === 1 && y === 1) && !(x === state.exit.x && y === state.exit.y)) open.push({ x, y });
      }
    }
    state.shards = [];
    for (let i = 0; i < 3 && open.length; i++) {
      const index = Math.floor(Math.random() * open.length);
      state.shards.push(open.splice(index, 1)[0]);
    }
    updateHud();
  }

  function updateHud() {
    levelEl.textContent = String(state.level);
    shardsEl.textContent = state.collected + '/3';
    movesEl.textContent = String(state.moves);
  }

  function move(dx, dy) {
    if (state.won) return;
    const nx = state.player.x + dx;
    const ny = state.player.y + dy;
    if (nx < 0 || ny < 0 || nx >= N || ny >= N || state.grid[ny][nx] === 1) return;
    state.player = { x: nx, y: ny };
    state.moves++;
    state.shards = state.shards.filter((s) => {
      if (s.x === nx && s.y === ny) {
        state.collected++;
        return false;
      }
      return true;
    });
    if (nx === state.exit.x && ny === state.exit.y && state.collected === 3) {
      state.won = true;
      setTimeout(() => {
        state.level++;
        generate();
      }, 900);
    }
    updateHud();
  }

  function draw() {
    ctx.fillStyle = '#14111b';
    ctx.fillRect(0, 0, W, W);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (state.grid[y][x] === 1) {
          ctx.fillStyle = '#211E29';
          ctx.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
          ctx.fillStyle = 'rgba(185,164,237,0.05)';
          ctx.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, 2);
        } else {
          ctx.fillStyle = 'rgba(246,243,250,0.02)';
          ctx.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
        }
      }
    }
    const ex = state.exit;
    ctx.strokeStyle = state.collected === 3 ? '#F2C879' : 'rgba(246,243,250,0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(ex.x * CELL + 8, ex.y * CELL + 8, CELL - 16, CELL - 16);
    ctx.fillStyle = state.collected === 3 ? '#F2C879' : 'rgba(242,200,121,0.25)';
    ctx.fillRect(ex.x * CELL + CELL / 2 - 3, ex.y * CELL + CELL / 2 - 3, 6, 6);

    for (const s of state.shards) {
      ctx.save();
      ctx.shadowColor = 'rgba(185,164,237,0.6)';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#B9A4ED';
      ctx.beginPath();
      ctx.arc(s.x * CELL + CELL / 2, s.y * CELL + CELL / 2, CELL * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.shadowColor = 'rgba(126,217,195,0.6)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#7ED9C3';
    ctx.beginPath();
    ctx.roundRect(state.player.x * CELL + 7, state.player.y * CELL + 7, CELL - 14, CELL - 14, 5);
    ctx.fill();
    ctx.restore();

    if (state.won) {
      ctx.fillStyle = 'rgba(23,21,29,0.75)';
      ctx.fillRect(0, 0, W, W);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F6F3FA';
      ctx.font = '700 34px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('MAZE CLEARED', W / 2, W / 2 - 8);
      ctx.fillStyle = '#B9A4ED';
      ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('ENTERING LEVEL ' + (state.level + 1) + '…', W / 2, W / 2 + 24);
    }
  }

  let last = performance.now();
  function loop(now) {
    if (now - last > 30) {
      last = now;
      draw();
    }
    requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) e.preventDefault();
    if (e.code === 'ArrowUp' || e.code === 'KeyW') move(0, -1);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') move(0, 1);
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') move(-1, 0);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') move(1, 0);
  });

  let start = null;
  canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); start = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) { start = null; return; }
    if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1, 0);
    else move(0, dy > 0 ? 1 : -1);
    start = null;
  });

  generate();
  requestAnimationFrame(loop);
})();

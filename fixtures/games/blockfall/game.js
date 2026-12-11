(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const COLS = 10;
  const ROWS = 18;
  const CELL = 28;
  const BX = 40;
  const BY = 32;
  const W = canvas.width;
  const H = canvas.height;

  const SHAPES = [
    { color: '#B9A4ED', cells: [[1, 1, 1, 1]] },
    { color: '#F2C879', cells: [[1, 1], [1, 1]] },
    { color: '#7ED9C3', cells: [[0, 1, 0], [1, 1, 1]] },
    { color: '#F58F9A', cells: [[1, 0, 0], [1, 1, 1]] },
    { color: '#8FB8FF', cells: [[0, 0, 1], [1, 1, 1]] },
    { color: '#D6A6F5', cells: [[0, 1, 1], [1, 1, 0]] },
    { color: '#9BE37A', cells: [[1, 1, 0], [0, 1, 1]] },
  ];

  const state = {
    board: [],
    piece: null,
    next: null,
    score: 0,
    lines: 0,
    level: 1,
    dropTimer: 0,
    over: false,
    paused: false,
    t: 0,
  };

  let audio = null;
  function tone(freq, dur, gainValue) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audio.createOscillator();
      const g = audio.createGain();
      osc.frequency.value = freq;
      osc.type = 'triangle';
      g.gain.value = gainValue || 0.03;
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
      osc.connect(g).connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + dur);
    } catch (e) { /* optional */ }
  }

  function emptyBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  }

  function randomPiece() {
    const shape = SHAPES[Math.floor(Math.random() * SHAPES.length)];
    return {
      cells: shape.cells.map((r) => r.slice()),
      color: shape.color,
      x: Math.floor((COLS - shape.cells[0].length) / 2),
      y: 0,
    };
  }

  function collides(piece, dx, dy, cells) {
    const shape = cells || piece.cells;
    for (let y = 0; y < shape.length; y++) {
      for (let x = 0; x < shape[y].length; x++) {
        if (!shape[y][x]) continue;
        const nx = piece.x + x + (dx || 0);
        const ny = piece.y + y + (dy || 0);
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
        if (ny >= 0 && state.board[ny][nx]) return true;
      }
    }
    return false;
  }

  function rotateCells(cells) {
    const rows = cells.length;
    const cols = cells[0].length;
    const out = Array.from({ length: cols }, () => Array(rows).fill(0));
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) out[x][rows - 1 - y] = cells[y][x];
    }
    return out;
  }

  function rotate() {
    if (state.over || state.paused || !state.piece) return;
    const rotated = rotateCells(state.piece.cells);
    for (const kick of [0, -1, 1, -2, 2]) {
      if (!collides(state.piece, kick, 0, rotated)) {
        state.piece.cells = rotated;
        state.piece.x += kick;
        tone(660, 0.04);
        return;
      }
    }
  }

  function move(dir) {
    if (state.over || state.paused || !state.piece) return;
    if (!collides(state.piece, dir, 0)) state.piece.x += dir;
  }

  function softDrop() {
    if (state.over || state.paused || !state.piece) return;
    if (!collides(state.piece, 0, 1)) {
      state.piece.y += 1;
      state.dropTimer = 0;
    } else {
      lockPiece();
    }
  }

  function hardDrop() {
    if (state.over || state.paused || !state.piece) return;
    let moved = 0;
    while (!collides(state.piece, 0, 1)) {
      state.piece.y += 1;
      moved++;
    }
    state.score += moved * 2;
    lockPiece();
  }

  function lockPiece() {
    const p = state.piece;
    for (let y = 0; y < p.cells.length; y++) {
      for (let x = 0; x < p.cells[y].length; x++) {
        if (p.cells[y][x]) {
          const by = p.y + y;
          if (by < 0) { gameOver(); return; }
          state.board[by][p.x + x] = p.color;
        }
      }
    }
    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y--) {
      if (state.board[y].every(Boolean)) {
        state.board.splice(y, 1);
        state.board.unshift(Array(COLS).fill(null));
        cleared++;
        y++;
      }
    }
    if (cleared) {
      state.lines += cleared;
      state.score += [0, 100, 300, 600, 1000][cleared] * state.level;
      state.level = 1 + Math.floor(state.lines / 8);
      tone(720 + cleared * 90, 0.12, 0.05);
    } else {
      tone(180, 0.05);
    }
    state.piece = state.next;
    state.next = randomPiece();
    if (collides(state.piece, 0, 0)) gameOver();
  }

  function gameOver() {
    state.over = true;
    state.piece = null;
    tone(110, 0.4, 0.06);
  }

  function reset() {
    state.board = emptyBoard();
    state.piece = randomPiece();
    state.next = randomPiece();
    state.score = 0;
    state.lines = 0;
    state.level = 1;
    state.dropTimer = 0;
    state.over = false;
    state.paused = false;
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawCell(cx, cy, color, alpha) {
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.fillStyle = color;
    roundRect(cx + 1, cy + 1, CELL - 2, CELL - 2, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(cx + 4, cy + 4, CELL - 8, 3);
    ctx.globalAlpha = 1;
  }

  function draw() {
    ctx.fillStyle = '#14111b';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(33, 30, 41, 0.75)';
    roundRect(BX - 8, BY - 8, COLS * CELL + 16, ROWS * CELL + 16, 10);
    ctx.fill();

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const px = BX + x * CELL;
        const py = BY + y * CELL;
        ctx.strokeStyle = 'rgba(185, 164, 237, 0.055)';
        ctx.strokeRect(px, py, CELL, CELL);
        if (state.board[y][x]) drawCell(px, py, state.board[y][x]);
      }
    }

    if (state.piece) {
      for (let y = 0; y < state.piece.cells.length; y++) {
        for (let x = 0; x < state.piece.cells[y].length; x++) {
          if (state.piece.cells[y][x]) {
            drawCell(BX + (state.piece.x + x) * CELL, BY + (state.piece.y + y) * CELL, state.piece.color);
          }
        }
      }
    }

    const sx = 400;
    ctx.fillStyle = '#F6F3FA';
    ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('BLOCKFALL', sx, 54);
    ctx.fillStyle = 'rgba(246,243,250,0.45)';
    ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('SCORE', sx, 94);
    ctx.fillStyle = '#F6F3FA';
    ctx.font = '700 30px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(String(state.score), sx, 124);
    ctx.fillStyle = 'rgba(246,243,250,0.45)';
    ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('LINES', sx, 166);
    ctx.fillStyle = '#B9A4ED';
    ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(String(state.lines), sx, 192);
    ctx.fillStyle = 'rgba(246,243,250,0.45)';
    ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('LEVEL', sx, 234);
    ctx.fillStyle = '#B9A4ED';
    ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(String(state.level), sx, 260);

    ctx.fillStyle = 'rgba(246,243,250,0.45)';
    ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('NEXT', sx, 306);
    if (state.next) {
      const size = 22;
      const ox = sx;
      const oy = 322;
      ctx.fillStyle = 'rgba(33, 30, 41, 0.9)';
      roundRect(ox - 8, oy - 8, size * 4 + 16, size * 2 + 16, 8);
      ctx.fill();
      for (let y = 0; y < state.next.cells.length; y++) {
        for (let x = 0; x < state.next.cells[y].length; x++) {
          if (state.next.cells[y][x]) {
            ctx.fillStyle = state.next.color;
            ctx.fillRect(ox + x * size, oy + y * size, size - 2, size - 2);
          }
        }
      }
    }

    ctx.fillStyle = 'rgba(246,243,250,0.4)';
    ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
    const lines = ['ARROWS / A D  MOVE', 'UP / W  ROTATE', 'DOWN / S  SOFT DROP', 'SPACE  HARD DROP', 'P  PAUSE'];
    lines.forEach((line, i) => ctx.fillText(line, sx, 420 + i * 22));

    if (state.over) {
      ctx.fillStyle = 'rgba(23,21,29,0.82)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F6F3FA';
      ctx.font = '700 44px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('STACK LOCKED', W / 2, H / 2 - 20);
      ctx.fillStyle = '#B9A4ED';
      ctx.font = '500 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('SCORE ' + state.score + ' · LINES ' + state.lines, W / 2, H / 2 + 18);
      ctx.fillStyle = 'rgba(246,243,250,0.6)';
      ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('PRESS SPACE OR TAP TO RESTART', W / 2, H / 2 + 58);
    } else if (state.paused) {
      ctx.fillStyle = 'rgba(23,21,29,0.82)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F6F3FA';
      ctx.font = '700 40px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('PAUSED', W / 2, H / 2);
    }
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!state.over && !state.paused) {
      const interval = Math.max(0.09, 0.72 - (state.level - 1) * 0.06);
      state.dropTimer += dt;
      if (state.dropTimer >= interval) {
        state.dropTimer = 0;
        if (state.piece && !collides(state.piece, 0, 1)) state.piece.y += 1;
        else if (state.piece) lockPiece();
      }
    }
    draw();
    requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', (e) => {
    if (state.over) {
      if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); reset(); }
      return;
    }
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') move(-1);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') move(1);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') softDrop();
    else if (e.code === 'ArrowUp' || e.code === 'KeyW') rotate();
    else if (e.code === 'Space') { e.preventDefault(); hardDrop(); }
    else if (e.code === 'KeyP') state.paused = !state.paused;
    if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.code)) e.preventDefault();
  });

  function action(name) {
    if (state.over) { reset(); return; }
    if (name === 'left') move(-1);
    else if (name === 'right') move(1);
    else if (name === 'rotate') rotate();
    else if (name === 'drop') hardDrop();
  }

  document.querySelectorAll('.touch-controls button').forEach((btn) => {
    let repeat = null;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      action(btn.getAttribute('data-action'));
      if (btn.getAttribute('data-action') !== 'rotate' && btn.getAttribute('data-action') !== 'drop') {
        repeat = setInterval(() => action(btn.getAttribute('data-action')), 120);
      }
    });
    const stop = () => { if (repeat) clearInterval(repeat); repeat = null; };
    btn.addEventListener('pointerup', stop);
    btn.addEventListener('pointerleave', stop);
    btn.addEventListener('pointercancel', stop);
  });
  canvas.addEventListener('pointerdown', () => { if (state.over) reset(); });

  reset();
  requestAnimationFrame(loop);
})();

(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const CX = W / 2;
  const CY = H / 2;
  const ARENA_R = 226;
  const MATCH_SECONDS = 75;
  const hint = document.getElementById('hint');
  const sdk = window.CartelPlay;
  const embedded = Boolean(sdk && sdk.isEmbedded && sdk.isEmbedded());
  const keys = {};

  const state = {
    phase: 'lobby',
    players: new Map(),
    inputs: new Map(),
    orbs: [],
    t: 0,
    timeLeft: MATCH_SECONDS,
    startedAt: 0,
    embedded,
    sound: true,
  };

  let audio = null;
  function tone(freq, dur, type, gainValue) {
    if (!state.sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audio.createOscillator();
      const g = audio.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      g.gain.value = gainValue || 0.025;
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
      osc.connect(g).connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + dur);
    } catch (e) { /* optional */ }
  }

  function randomOrb() {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.sqrt(Math.random()) * (ARENA_R - 52);
    return {
      x: CX + Math.cos(angle) * radius,
      y: CY + Math.sin(angle) * radius,
      r: 10,
      pulse: Math.random() * Math.PI * 2,
      alive: true,
    };
  }

  function seedOrbs() {
    state.orbs = [];
    for (let i = 0; i < 10; i++) state.orbs.push(randomOrb());
  }

  function addPlayer(info) {
    const player = {
      id: info.id,
      name: (info.nickname || 'Player').toString().slice(0, 18),
      slot: Number(info.slot) || 1,
      color: info.color || '#B9A4ED',
      connected: info.connected !== false,
      x: CX,
      y: CY,
      vx: 0,
      vy: 0,
      score: 0,
      dash: 0,
      dashReady: 0,
      kb: false,
    };
    state.players.set(player.id, player);
    return player;
  }

  function syncPlayers(list) {
    const seen = new Set();
    for (const info of Array.isArray(list) ? list : []) {
      seen.add(info.id);
      const existing = state.players.get(info.id);
      if (existing) {
        existing.connected = info.connected !== false;
        existing.name = (info.nickname || existing.name).slice(0, 18);
        existing.color = info.color || existing.color;
      } else {
        addPlayer(info);
      }
    }
    for (const [id, p] of state.players) {
      if (!seen.has(id) && state.phase === 'lobby') state.players.delete(id);
      else if (!seen.has(id)) p.connected = false;
    }
  }

  function positionPlayers() {
    const list = [...state.players.values()];
    list.forEach((p, index) => {
      const angle = (index / Math.max(1, list.length)) * Math.PI * 2 - Math.PI / 2;
      p.x = CX + Math.cos(angle) * 120;
      p.y = CY + Math.sin(angle) * 120;
      p.vx = 0;
      p.vy = 0;
      p.score = 0;
      p.dashReady = 0;
    });
  }

  function startMatch() {
    if (state.phase === 'playing') return;
    if (state.players.size === 0) return;
    state.phase = 'playing';
    state.timeLeft = MATCH_SECONDS;
    state.startedAt = performance.now();
    positionPlayers();
    seedOrbs();
    hint.textContent = 'COLLECT ORBS · DASH TO SHOVE RIVALS';
    tone(520, 0.12, 'triangle', 0.04);
  }

  function endMatch() {
    state.phase = 'ended';
    hint.textContent = 'MATCH OVER';
    const sorted = [...state.players.values()].sort((a, b) => b.score - a.score);
    if (sdk && embedded) {
      sdk.gameOver({ winner: sorted[0]?.name || null, scores: sorted.map((p) => ({ name: p.name, score: p.score })) });
    }
    tone(720, 0.35, 'triangle', 0.05);
  }

  function setupLocalDemo() {
    state.embedded = false;
    addPlayer({ id: 'local-1', nickname: 'Player 1', slot: 1, color: '#B9A4ED', connected: true });
    addPlayer({ id: 'local-2', nickname: 'Player 2', slot: 2, color: '#F2C879', connected: true });
    state.players.get('local-1').kb = true;
    state.players.get('local-2').kb = true;
    hint.textContent = 'PRESS ENTER OR TAP TO START · WASD + SPACE · ARROWS + ENTER';
  }

  function currentInputs() {
    const map = {};
    for (const [id, p] of state.players) {
      if (!p.kb) {
        map[id] = state.inputs.get(id) || { x: 0, y: 0, dash: false };
      }
    }
    if (state.players.has('local-1')) {
      map['local-1'] = {
        x: (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0),
        y: (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0),
        dash: Boolean(keys.Space),
      };
    }
    if (state.players.has('local-2')) {
      map['local-2'] = {
        x: (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0),
        y: (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0),
        dash: Boolean(keys.Enter),
      };
    }
    return map;
  }

  function push(input, p) {
    if (!input || typeof input !== 'object') return;
    if (input.kind === 'move') {
      p.vx += Math.max(-1, Math.min(1, Number(input.x) || 0)) * 1150 * 0.016;
      p.vy += Math.max(-1, Math.min(1, Number(input.y) || 0)) * 1150 * 0.016;
      p.moveX = Math.max(-1, Math.min(1, Number(input.x) || 0));
      p.moveY = Math.max(-1, Math.min(1, Number(input.y) || 0));
    } else if (input.kind === 'button' && (input.id === 'a' || input.id === 'b')) {
      if (input.down) dash(p);
    } else if (input.kind === 'button' && input.direction) {
      const dir = input.direction;
      p.moveX = (dir === 'right' ? 1 : 0) - (dir === 'left' ? 1 : 0);
      p.moveY = (dir === 'down' ? 1 : 0) - (dir === 'up' ? 1 : 0);
    }
  }

  function dash(p) {
    if (state.phase !== 'playing' || p.dashReady > 0) return;
    let dx = p.moveX || 0;
    let dy = p.moveY || 0;
    if (!dx && !dy) { dx = 1; }
    const len = Math.hypot(dx, dy) || 1;
    p.vx += (dx / len) * 430;
    p.vy += (dy / len) * 430;
    p.dashReady = 0.9;
    p.dash = 1;
    for (const other of state.players.values()) {
      if (other.id === p.id) continue;
      const d = Math.hypot(other.x - p.x, other.y - p.y);
      if (d < 92) {
        const f = (92 - d) / 92;
        other.vx += ((other.x - p.x) / (d || 1)) * 360 * f;
        other.vy += ((other.y - p.y) / (d || 1)) * 360 * f;
        other.dashReady = Math.max(other.dashReady, 0.25);
      }
    }
    tone(260, 0.09, 'sawtooth', 0.03);
  }

  function update(dt) {
    state.t += dt;
    if (state.phase === 'playing') {
      state.timeLeft -= dt;
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        endMatch();
      }
    }
    const inputs = currentInputs();
    for (const p of state.players.values()) {
      if (state.phase !== 'playing') break;
      p.dashReady = Math.max(0, p.dashReady - dt);
      p.dash = Math.max(0, p.dash - dt * 4);
      const input = inputs[p.id];
      if (p.connected && input) {
        if (input.kind === 'move') {
          p.moveX = Math.max(-1, Math.min(1, Number(input.x) || 0));
          p.moveY = Math.max(-1, Math.min(1, Number(input.y) || 0));
          p.vx += (p.moveX || 0) * 780 * dt;
          p.vy += (p.moveY || 0) * 780 * dt;
        } else if (input.kind === 'button' && (input.id === 'a' || input.id === 'b') && input.down) {
          dash(p);
        }
      }
      p.vx *= 0.985;
      p.vy *= 0.985;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const dx = p.x - CX;
      const dy = p.y - CY;
      const dist = Math.hypot(dx, dy);
      if (dist > ARENA_R - 16) {
        const nx = dx / (dist || 1);
        const ny = dy / (dist || 1);
        p.x = CX + nx * (ARENA_R - 16);
        p.y = CY + ny * (ARENA_R - 16);
        const dot = p.vx * nx + p.vy * ny;
        if (dot > 0) {
          p.vx -= nx * dot * 0.7;
          p.vy -= ny * dot * 0.7;
        }
      }
    }
    if (state.phase === 'playing') {
      for (const orb of state.orbs) {
        orb.pulse += dt * 3;
        if (!orb.alive) continue;
        for (const p of state.players.values()) {
          if (!p.connected) continue;
          if (Math.hypot(p.x - orb.x, p.y - orb.y) < 24) {
            orb.alive = false;
            p.score += 1;
            tone(660, 0.07, 'sine', 0.03);
            setTimeout(() => {
              const index = state.orbs.indexOf(orb);
              if (index >= 0) state.orbs[index] = randomOrb();
            }, 900);
            break;
          }
        }
      }
    }
  }

  function drawArena() {
    const bg = ctx.createRadialGradient(CX, CY, 40, CX, CY, W * 0.72);
    bg.addColorStop(0, '#201a2c');
    bg.addColorStop(0.55, '#17141f');
    bg.addColorStop(1, '#0f0d14');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(185,164,237,0.12)';
    ctx.lineWidth = 1;
    for (let r = 60; r < ARENA_R; r += 42) {
      ctx.beginPath();
      ctx.arc(CX, CY, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(185,164,237,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(CX, CY, ARENA_R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(185,164,237,0.08)';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(CX + Math.cos(a) * 60, CY + Math.sin(a) * 60);
      ctx.lineTo(CX + Math.cos(a) * ARENA_R, CY + Math.sin(a) * ARENA_R);
      ctx.stroke();
    }
  }

  function drawOrbs() {
    for (const orb of state.orbs) {
      if (!orb.alive) continue;
      const pulse = 1 + Math.sin(orb.pulse) * 0.16;
      ctx.save();
      ctx.shadowColor = 'rgba(242,200,121,0.55)';
      ctx.shadowBlur = 16;
      ctx.fillStyle = '#F2C879';
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.r * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPlayers() {
    for (const p of state.players.values()) {
      ctx.save();
      ctx.globalAlpha = p.connected ? 1 : 0.35;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = p.dash > 0 ? 30 : 14;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(23,21,29,0.5)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
      ctx.fill();
      if (state.phase === 'playing' && p.dashReady > 0) {
        ctx.strokeStyle = 'rgba(246,243,250,0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 26, -Math.PI / 2, -Math.PI / 2 + (1 - p.dashReady / 0.9) * Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#F6F3FA';
      ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.name, p.x, p.y - 32);
      ctx.fillStyle = p.color;
      ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(String(p.score), p.x, p.y + 40);
      ctx.restore();
    }
  }

  function drawHud() {
    if (state.phase === 'lobby') {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F6F3FA';
      ctx.font = '700 34px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('ARENA CLASH', CX, 64);
      ctx.fillStyle = 'rgba(246,243,250,0.5)';
      ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('WAITING FOR PLAYERS ON THE BIG SCREEN', CX, 88);
      const list = [...state.players.values()];
      list.forEach((p, i) => {
        const x = CX + (i - (list.length - 1) / 2) * 132;
        ctx.fillStyle = 'rgba(33,30,41,0.85)';
        ctx.beginPath();
        ctx.roundRect(x - 54, 120, 108, 30, 8);
        ctx.fill();
        ctx.fillStyle = p.color;
        ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
        ctx.fillText(p.name, x, 139);
      });
      if (!embedded) {
        ctx.fillStyle = 'rgba(246,243,250,0.6)';
        ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
        ctx.fillText('LOCAL DEMO · PRESS ENTER OR TAP TO START A 2-PLAYER MATCH', CX, H - 66);
      }
      return;
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#F6F3FA';
    ctx.font = '600 24px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(Math.ceil(state.timeLeft) + 's', 30, 42);
    ctx.fillStyle = 'rgba(246,243,250,0.35)';
    ctx.font = '500 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('ARENA CLASH', 30, 58);

    const sorted = [...state.players.values()].sort((a, b) => b.score - a.score).slice(0, 5);
    ctx.textAlign = 'right';
    sorted.forEach((p, i) => {
      ctx.fillStyle = p.color;
      ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(p.score + '  ' + p.name, W - 30, 34 + i * 20);
    });

    if (state.phase === 'ended') {
      ctx.fillStyle = 'rgba(23,21,29,0.78)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#F6F3FA';
      ctx.font = '700 48px "Segoe UI", system-ui, sans-serif';
      const winner = sorted[0];
      ctx.fillText(winner ? winner.name + ' WINS' : 'MATCH OVER', CX, CY - 16);
      ctx.fillStyle = '#B9A4ED';
      ctx.font = '500 17px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(sorted.slice(0, 3).map((p) => p.name + ' ' + p.score).join('   ·   '), CX, CY + 20);
      ctx.fillStyle = 'rgba(246,243,250,0.45)';
      ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(embedded ? 'END THE ROOM FROM THE HOST SCREEN' : 'PRESS R TO RUN ANOTHER MATCH', CX, CY + 58);
    }
  }

  function draw() {
    drawArena();
    drawOrbs();
    drawPlayers();
    drawHud();
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  if (sdk && embedded) {
    state.embedded = true;
    sdk.on('session', (session) => {
      syncPlayers(session.players);
      if (session.started) startMatch();
    });
    sdk.on('players', (players) => {
      if (state.phase === 'lobby') syncPlayers(players);
      else syncPlayers(players);
    });
    sdk.on('start', (session) => {
      syncPlayers(session.players);
      startMatch();
    });
    sdk.on('end', () => {
      if (state.phase !== 'playing') return;
      endMatch();
    });
    sdk.on('input', (event) => {
      if (state.phase !== 'playing') return;
      const p = state.players.get(event.playerId);
      if (!p) return;
      push(event.input, p);
    });
    sdk.ready({ name: 'Arena Clash', players: true });
    hint.textContent = 'CONNECTED · WAITING FOR HOST TO START';
  } else {
    setupLocalDemo();
  }

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.code)) e.preventDefault();
    if (!embedded && state.phase === 'lobby' && (e.code === 'Enter' || e.code === 'Space')) startMatch();
    if (!embedded && state.phase === 'ended' && e.code === 'KeyR') {
      state.phase = 'lobby';
      for (const p of state.players.values()) p.score = 0;
      hint.textContent = 'PRESS ENTER OR TAP TO START';
    }
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  canvas.addEventListener('pointerdown', () => {
    if (!embedded && state.phase === 'lobby') startMatch();
    else if (!embedded && state.phase === 'ended') {
      state.phase = 'lobby';
      for (const p of state.players.values()) p.score = 0;
    }
  });

  requestAnimationFrame(loop);
})();

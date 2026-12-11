(() => {
  'use strict';
  const SYMBOLS = ['✦', '◈', '❖', '⬢', '▲', '●', '◆', '✚'];
  const boardEl = document.getElementById('board');
  const movesEl = document.getElementById('moves');
  const pairsEl = document.getElementById('pairs');
  const timerEl = document.getElementById('timer');
  const winEl = document.getElementById('win');
  const winStats = document.getElementById('win-stats');
  const state = { open: [], matched: new Set(), moves: 0, start: null, timer: null, busy: false, elapsed: 0 };

  function shuffle(items) {
    const arr = items.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  function updateHud() {
    movesEl.textContent = String(state.moves);
    pairsEl.textContent = state.matched.size / 2 + '/8';
    timerEl.textContent = formatTime(state.elapsed);
  }

  function tick() {
    if (!state.start) return;
    state.elapsed = Math.floor((Date.now() - state.start) / 1000);
    updateHud();
  }

  function startTimer() {
    if (state.timer) return;
    state.start = Date.now();
    state.timer = setInterval(tick, 500);
  }

  function stopTimer() {
    clearInterval(state.timer);
    state.timer = null;
  }

  function newRound() {
    stopTimer();
    state.open = [];
    state.matched = new Set();
    state.moves = 0;
    state.busy = false;
    state.start = null;
    state.elapsed = 0;
    winEl.classList.add('hidden');
    boardEl.innerHTML = '';
    const deck = shuffle(SYMBOLS.concat(SYMBOLS));
    deck.forEach((symbol, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'card';
      card.dataset.symbol = symbol;
      card.dataset.index = String(index);
      card.setAttribute('aria-label', 'Hidden card ' + (index + 1));
      card.textContent = symbol;
      card.addEventListener('click', () => reveal(card));
      boardEl.appendChild(card);
    });
    updateHud();
  }

  function reveal(card) {
    if (state.busy || card.classList.contains('revealed') || card.classList.contains('matched')) return;
    startTimer();
    card.classList.add('revealed');
    card.setAttribute('aria-label', 'Card shows ' + card.dataset.symbol);
    state.open.push(card);
    if (state.open.length < 2) return;
    state.moves += 1;
    const [a, b] = state.open;
    if (a.dataset.symbol === b.dataset.symbol) {
      a.classList.add('matched');
      b.classList.add('matched');
      state.matched.add(a.dataset.index);
      state.matched.add(b.dataset.index);
      state.open = [];
      updateHud();
      if (state.matched.size === 16) finish();
      return;
    }
    state.busy = true;
    a.classList.add('wrong');
    b.classList.add('wrong');
    setTimeout(() => {
      a.classList.remove('revealed', 'wrong');
      b.classList.remove('revealed', 'wrong');
      a.setAttribute('aria-label', 'Hidden card');
      b.setAttribute('aria-label', 'Hidden card');
      state.open = [];
      state.busy = false;
      updateHud();
    }, 750);
    updateHud();
  }

  function finish() {
    stopTimer();
    winStats.textContent = 'Cleared in ' + state.moves + ' moves and ' + formatTime(state.elapsed) + '.';
    winEl.classList.remove('hidden');
  }

  document.getElementById('reset').addEventListener('click', newRound);
  document.getElementById('again').addEventListener('click', newRound);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyR') newRound();
  });

  newRound();
})();

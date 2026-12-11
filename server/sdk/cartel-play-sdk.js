/*!
 * Cartel Play Game SDK v1
 * Bridges an HTML5 game running on the isolated game origin with the Cartel Play platform.
 * Docs: /developer/docs in the platform.
 */
(function () {
  'use strict';

  var params = new URLSearchParams(window.location.search);
  var cpOrigin = params.get('cpOrigin') || '';
  try {
    if (!cpOrigin && document.referrer) cpOrigin = new URL(document.referrer).origin;
  } catch (e) {
    cpOrigin = '';
  }
  var embedded = window.parent && window.parent !== window && Boolean(cpOrigin);
  var ready = false;
  var state = { mode: 'solo', room: null, players: [], started: false };
  var listeners = {};

  function emit(name, payload) {
    var fns = listeners[name] || [];
    for (var i = 0; i < fns.length; i++) {
      try {
        fns[i](payload);
      } catch (err) {
        console.error('[CartelPlay] listener error', err);
      }
    }
  }

  function post(type, payload) {
    if (!embedded) return;
    window.parent.postMessage(Object.assign({ type: type, source: 'cartel-game' }, payload || {}), cpOrigin);
  }

  window.addEventListener('message', function (event) {
    if (!embedded) return;
    if (event.origin !== cpOrigin) return;
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || typeof data.type !== 'string') return;
    if (data.type === 'cp:session') {
      state.mode = data.room ? 'bigscreen' : 'solo';
      state.room = data.room || null;
      state.players = Array.isArray(data.players) ? data.players : [];
      state.started = Boolean(data.started);
      emit('session', state);
    } else if (data.type === 'cp:players') {
      state.players = Array.isArray(data.players) ? data.players : [];
      emit('players', state.players);
    } else if (data.type === 'cp:input') {
      emit('input', { playerId: data.playerId, slot: data.slot, nickname: data.nickname, input: data.input });
    } else if (data.type === 'cp:start') {
      state.started = true;
      if (Array.isArray(data.players)) state.players = data.players;
      emit('start', state);
    } else if (data.type === 'cp:end') {
      state.started = false;
      emit('end', data.reason || 'host_ended');
    } else if (data.type === 'cp:ping') {
      post('cp:pong', {});
    }
  });

  var CartelPlay = {
    version: '1.0.0',
    isEmbedded: function () {
      return embedded;
    },
    isBigScreen: function () {
      return state.mode === 'bigscreen';
    },
    getState: function () {
      return JSON.parse(JSON.stringify(state));
    },
    on: function (name, fn) {
      if (!listeners[name]) listeners[name] = [];
      listeners[name].push(fn);
      return function () {
        listeners[name] = listeners[name].filter(function (f) {
          return f !== fn;
        });
      };
    },
    ready: function (info) {
      ready = true;
      post('cp:game-ready', { info: info || {}, mode: state.mode });
    },
    reportScore: function (score) {
      post('cp:score', { score: score });
    },
    gameOver: function (result) {
      post('cp:game-over', { result: result || {} });
    },
    /** Send an event that the platform host can consume (e.g. a local player's name). */
    send: function (type, payload) {
      post('cp:event', { eventType: String(type).slice(0, 40), payload: payload || {} });
    }
  };

  window.CartelPlay = CartelPlay;

  // Games that load the SDK on the game origin inside Big Screen mode automatically
  // announce readiness so the host can show accurate connection state.
  if (document.readyState === 'complete') {
    CartelPlay.ready();
  } else {
    window.addEventListener('load', function () {
      if (!ready) CartelPlay.ready();
    });
  }
})();

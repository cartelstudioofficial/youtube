/*!
 * Cartel Play Controller SDK v1
 * For optional custom controller builds. The controller runs in a sandboxed iframe on the
 * isolated game origin; this SDK bridges touch input to the Cartel Play controller shell.
 */
(function () {
  'use strict';

  var params = new URLSearchParams(window.location.search);
  var cpOrigin = params.get('cpOrigin') || '';
  var listeners = {};
  var context = null;

  function emit(name, payload) {
    var fns = listeners[name] || [];
    for (var i = 0; i < fns.length; i++) {
      try {
        fns[i](payload);
      } catch (err) {
        console.error('[CartelController] listener error', err);
      }
    }
  }

  function post(payload) {
    if (window.parent === window || !cpOrigin) return;
    window.parent.postMessage(Object.assign({ source: 'cartel-controller' }, payload), cpOrigin);
  }

  window.addEventListener('message', function (event) {
    if (event.origin !== cpOrigin) return;
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || typeof data.type !== 'string') return;
    if (data.type === 'cp:controller-context') {
      context = data;
      emit('context', data);
    } else if (data.type === 'cp:controller-status') {
      emit('status', data);
    } else if (data.type === 'cp:controller-vibrate') {
      if (navigator.vibrate) navigator.vibrate(data.pattern || 20);
    }
  });

  window.CartelController = {
    version: '1.0.0',
    on: function (name, fn) {
      if (!listeners[name]) listeners[name] = [];
      listeners[name].push(fn);
      return function () {
        listeners[name] = listeners[name].filter(function (f) {
          return f !== fn;
        });
      };
    },
    getContext: function () {
      return context;
    },
    ready: function () {
      post({ type: 'cp:controller-ready' });
    },
    /** Send one of: {kind:'move',x,y} | {kind:'button',id,down} | {kind:'dpad',direction,down} */
    send: function (input) {
      post({ type: 'cp:input', input: input });
    },
    vibrate: function (pattern) {
      if (navigator.vibrate) navigator.vibrate(pattern || 20);
    }
  };

  window.CartelController.ready();
})();

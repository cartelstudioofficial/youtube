/*!
 * Cartel Play Input Bridge v1
 * Runs inside the isolated game origin. It converts platform touch/phone input into
 * trusted-local keyboard and pointer events so any HTML5 build can be played with a
 * phone, without changing the game source.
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
  if (!cpOrigin || window.parent === window) return;

  var held = new Set();
  var pointerDown = false;
  var pointerId = 9001;
  var lookX = 0.5;
  var lookY = 0.5;
  var looking = false;

  var KEY_NAMES = {
    Space: ' ',
    Enter: 'Enter',
    Escape: 'Escape',
    Tab: 'Tab',
    ArrowUp: 'ArrowUp',
    ArrowDown: 'ArrowDown',
    ArrowLeft: 'ArrowLeft',
    ArrowRight: 'ArrowRight',
    ShiftLeft: 'Shift',
    ShiftRight: 'Shift',
    ControlLeft: 'Control',
    ControlRight: 'Control',
  };

  function keyName(code) {
    if (KEY_NAMES[code]) return KEY_NAMES[code];
    if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    if (/^Numpad[0-9]$/.test(code)) return code.slice(6);
    return code;
  }

  function eventTarget() {
    var active = document.activeElement;
    if (active && active !== document.body && active !== document.documentElement && typeof active.dispatchEvent === 'function') {
      return active;
    }
    return document.querySelector('canvas') || document.body || document.documentElement;
  }

  function fireKey(type, code, source) {
    try {
      var event = new KeyboardEvent(type, {
        key: keyName(code),
        code: code,
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
      });
      // Dispatch once on the most specific element. The event bubbles through
      // document to window, so games listening at any of those levels see it once.
      eventTarget().dispatchEvent(event);
      return event;
    } catch (err) {
      return null;
    }
  }

  function press(code) {
    if (!code || held.has(code)) return;
    held.add(code);
    if (code === 'Mouse0' || code === 'Mouse2') {
      mouseButton(code, true);
      return;
    }
    fireKey('keydown', code, 'press');
  }

  function release(code) {
    if (!code || !held.has(code)) return;
    held.delete(code);
    if (code === 'Mouse0' || code === 'Mouse2') {
      mouseButton(code, false);
      return;
    }
    fireKey('keyup', code, 'release');
  }

  function releaseAll() {
    for (var code of Array.from(held)) release(code);
    if (looking) {
      pointer('pointerup', lookX, lookY);
      looking = false;
    }
    if (touchLook.active) {
      var zone = touchLookZone();
      if (zone) touchZoneEvent('touchend', zone, touchLook.x, touchLook.y);
      touchLook.active = false;
    }
  }

  function move(x, y, map) {
    var mapping = map || {};
    var up = mapping.up || 'ArrowUp';
    var down = mapping.down || 'ArrowDown';
    var left = mapping.left || 'ArrowLeft';
    var right = mapping.right || 'ArrowRight';
    var dead = 0.32;
    if (y < -dead) press(up);
    else release(up);
    if (y > dead) press(down);
    else release(down);
    if (x < -dead) press(left);
    else release(left);
    if (x > dead) press(right);
    else release(right);
  }

  function pointerTarget(x, y) {
    var canvas = document.querySelector('canvas');
    var rect = (canvas && canvas.getBoundingClientRect()) || {
      left: 0,
      top: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    };
    var clientX = rect.left + Math.max(0, Math.min(1, x)) * rect.width;
    var clientY = rect.top + Math.max(0, Math.min(1, y)) * rect.height;
    var target = document.elementFromPoint(clientX, clientY) || canvas || document.body;
    return { target: target, clientX: clientX, clientY: clientY };
  }

  function pointer(eventType, x, y) {
    var spot = pointerTarget(x, y);
    if (!spot.target) return;
    try {
      var event = new PointerEvent(eventType, {
        pointerId: pointerId,
        pointerType: 'touch',
        isPrimary: true,
        bubbles: true,
        cancelable: true,
        composed: true,
        clientX: spot.clientX,
        clientY: spot.clientY,
        screenX: spot.clientX,
        screenY: spot.clientY,
        buttons: eventType === 'pointerup' ? 0 : 1,
        pressure: eventType === 'pointerup' ? 0 : 0.5,
      });
      spot.target.dispatchEvent(event);
      if (eventType === 'pointerdown') {
        spot.target.dispatchEvent(
          new MouseEvent('mousedown', {
            bubbles: true,
            cancelable: true,
            clientX: spot.clientX,
            clientY: spot.clientY,
            buttons: 1,
          }),
        );
        pointerDown = true;
      }
      if (eventType === 'pointerup') {
        spot.target.dispatchEvent(
          new MouseEvent('mouseup', {
            bubbles: true,
            cancelable: true,
            clientX: spot.clientX,
            clientY: spot.clientY,
          }),
        );
        pointerDown = false;
      }
    } catch (err) {
      /* PointerEvent can be unavailable in very old engines. */
    }
  }

  function tap(x, y) {
    var spot = pointerTarget(x, y);
    if (!spot.target) return;
    try {
      spot.target.dispatchEvent(
        new MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          clientX: spot.clientX,
          clientY: spot.clientY,
        }),
      );
    } catch (err) {
      /* ignore */
    }
  }

  // First-person builds read fire/aim from mouse buttons on the canvas. Phone
  // buttons mapped to Mouse0/Mouse2 drive the same code paths.
  function mouseButton(code, down) {
    var canvas = document.querySelector('canvas');
    if (!canvas) return;
    var type = code === 'Mouse2' ? 'contextmenu' : down ? 'mousedown' : 'mouseup';
    try {
      if (code === 'Mouse2' && down) {
        canvas.dispatchEvent(
          new MouseEvent('mousedown', {
            bubbles: true,
            cancelable: true,
            button: 2,
            buttons: 2,
            clientX: window.innerWidth / 2,
            clientY: window.innerHeight / 2,
          }),
        );
        return;
      }
      canvas.dispatchEvent(
        new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          button: 0,
          buttons: down ? 1 : 0,
          clientX: window.innerWidth / 2,
          clientY: window.innerHeight / 2,
        }),
      );
    } catch (err) {
      /* ignore */
    }
  }

  // Touch-first builds expose a full-screen look zone that accumulates finger
  // deltas without needing pointer lock. Driving it with real TouchEvents gives
  // those builds working camera control from the phone's right stick.
  var touchLook = { active: false, id: 7001, x: 0, y: 0 };

  function touchZoneEvent(type, target, x, y) {
    try {
      var empty = type === 'touchend' || type === 'touchcancel';
      var point;
      var event;
      if (typeof Touch === 'function' && typeof TouchEvent === 'function') {
        point = new Touch({
          identifier: touchLook.id,
          target: target,
          clientX: x,
          clientY: y,
          pageX: x,
          pageY: y,
          screenX: x,
          screenY: y,
          radiusX: 2,
          radiusY: 2,
          force: 0.5,
        });
        event = new TouchEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          touches: empty ? [] : [point],
          targetTouches: empty ? [] : [point],
          changedTouches: [point],
        });
      } else {
        // Older TV browsers have no Touch/TouchEvent constructors. Builds only
        // read identifier/clientX/clientY from the list, so a plain event with
        // the same shape behaves identically.
        point = {
          identifier: touchLook.id,
          target: target,
          clientX: x,
          clientY: y,
          pageX: x,
          pageY: y,
          screenX: x,
          screenY: y,
        };
        event = new Event(type, { bubbles: true, cancelable: true, composed: true });
        var list = empty ? [] : [point];
        Object.defineProperty(event, 'touches', { value: list });
        Object.defineProperty(event, 'targetTouches', { value: list });
        Object.defineProperty(event, 'changedTouches', { value: [point] });
      }
      target.dispatchEvent(event);
      return true;
    } catch (err) {
      return false;
    }
  }

  function touchLookZone() {
    return document.getElementById('mobile-look-zone');
  }

  function wheel(deltaY) {
    try {
      var spot = pointerTarget(0.5, 0.5);
      (spot.target || document.body).dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: deltaY,
          deltaMode: 0,
          bubbles: true,
          cancelable: true,
        }),
      );
    } catch (err) {
      /* ignore */
    }
  }

  // Right-stick camera: prefer a direct hook exposed by the game (works even on
  // TV browsers without Touch constructors), then fall back to emulating a drag
  // gesture on the canvas for builds authored for mouse look.
  function look(x, y) {
    if (typeof window.__cartelLook === 'function') {
      try {
        window.__cartelLook(x, y);
        return;
      } catch (err) {
        /* fall through to the generic paths */
      }
    }
    var magnitude = Math.max(Math.abs(x), Math.abs(y));

    var zone = touchLookZone();
    if (zone) {
      if (magnitude < 0.04) {
        if (touchLook.active) {
          touchZoneEvent('touchend', zone, touchLook.x, touchLook.y);
          touchLook.active = false;
        }
        return;
      }
      if (!touchLook.active) {
        touchLook.x = window.innerWidth / 2;
        touchLook.y = window.innerHeight / 2;
        touchZoneEvent('touchstart', zone, touchLook.x, touchLook.y);
        touchLook.active = true;
      }
      touchLook.x += x * 46;
      touchLook.y += y * 46;
      touchZoneEvent('touchmove', zone, touchLook.x, touchLook.y);
      return;
    }

    if (magnitude < 0.04) {
      if (looking) {
        pointer('pointerup', lookX, lookY);
        looking = false;
      }
      return;
    }
    if (!looking) {
      lookX = 0.5;
      lookY = 0.5;
      pointer('pointerdown', lookX, lookY);
      looking = true;
    }
    lookX = Math.max(0, Math.min(1, lookX + x * 0.05));
    lookY = Math.max(0, Math.min(1, lookY + y * 0.05));
    pointer('pointermove', lookX, lookY);
  }

  function handle(input) {
    if (!input || typeof input !== 'object') return;
    var kind = String(input.kind || '');
    if (kind === 'move') {
      var x = Number(input.x);
      var y = Number(input.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      move(Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y)), input.map);
      return;
    }
    if (kind === 'button') {
      var id = String(input.id || '');
      var keys = (input.keys && typeof input.keys === 'object' && input.keys) || {};
      var code = String(keys[id] || input.code || '');
      if (!code) return;
      if (input.down) press(code);
      else release(code);
      return;
    }
    if (kind === 'key') {
      var keyCode = String(input.code || '');
      if (!keyCode) return;
      if (input.down) press(keyCode);
      else release(keyCode);
      return;
    }
    if (kind === 'look') {
      var lx = Number(input.x);
      var ly = Number(input.y);
      if (!Number.isFinite(lx) || !Number.isFinite(ly)) return;
      look(Math.max(-1, Math.min(1, lx)), Math.max(-1, Math.min(1, ly)));
      return;
    }
    if (kind === 'pointer') {
      var px = Number(input.x);
      var py = Number(input.y);
      if (!Number.isFinite(px) || !Number.isFinite(py)) return;
      var phase = String(input.phase || 'move');
      if (phase === 'down') pointer('pointerdown', px, py);
      else if (phase === 'up') pointer('pointerup', px, py);
      else pointer('pointermove', px, py);
      return;
    }
    if (kind === 'tap') {
      var tx = Number(input.x);
      var ty = Number(input.y);
      if (Number.isFinite(tx) && Number.isFinite(ty)) tap(tx, ty);
      return;
    }
    if (kind === 'wheel') {
      var dy = Number(input.dy);
      if (Number.isFinite(dy)) wheel(dy);
      return;
    }
    if (kind === 'reset') releaseAll();
  }

  window.addEventListener('message', function (event) {
    if (event.origin !== cpOrigin) return;
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'cp:virtual-input' || data.type === 'cp:input') handle(data.input || data);
    if (data.type === 'cp:virtual-reset') releaseAll();
  });

  window.addEventListener('keyup', function () {
    if (pointerDown) {
      pointerDown = false;
    }
  });

  // Announce the bridge is alive; the host can use this to enable controls only
  // after the game origin has accepted the injected script.
  try {
    window.parent.postMessage({ type: 'cp:bridge-ready', source: 'cartel-game' }, cpOrigin);
  } catch (err) {
    /* ignore */
  }
})();

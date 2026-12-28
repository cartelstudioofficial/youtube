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
    if (netActive) {
      netRecord(code, true);
      return;
    }
    if (!code || held.has(code)) return;
    held.add(code);
    if (code === 'Mouse0' || code === 'Mouse2') {
      mouseButton(code, true);
      return;
    }
    fireKey('keydown', code, 'press');
  }

  function release(code) {
    if (netActive) {
      netRecord(code, false);
      return;
    }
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
      var ms = input.analog ? touchSens.move : 1;
      move(Math.max(-1, Math.min(1, x * ms)), Math.max(-1, Math.min(1, y * ms)), input.map);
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
      look(Math.max(-1, Math.min(1, lx * touchSens.look)), Math.max(-1, Math.min(1, ly * touchSens.look)));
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

  // ---- in-game touch HUD ---------------------------------------------------
  // Mobile mode draws a translucent thumb pad inside the game viewport so the
  // site's standalone controller page stays a Console-mode remote. The HUD
  // talks to the same input bridge as the platform pad; native-touch builds
  // (CARTEL WAR) are sent config:null and keep their own HUD.
  var hudHost = null;
  var hudSignature = '';
  var hudCleanup = [];

  var SENS_KEY = 'cp-touch-sensitivity';
  var touchSens = { look: 1, move: 1 };
  function clampSens(v, min, max, fallback) {
    var n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }
  function loadTouchSens() {
    try {
      var raw = JSON.parse(localStorage.getItem(SENS_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        touchSens.look = clampSens(raw.look, 0.4, 3, 1);
        touchSens.move = clampSens(raw.move, 0.5, 2, 1);
      }
    } catch (err) {
      /* ignore */
    }
  }
  function saveTouchSens() {
    try {
      localStorage.setItem(SENS_KEY, JSON.stringify(touchSens));
    } catch (err) {
      /* ignore */
    }
  }
  loadTouchSens();

  function clearHud() {
    for (var i = 0; i < hudCleanup.length; i++) {
      try {
        hudCleanup[i]();
      } catch (err) {
        /* ignore */
      }
    }
    hudCleanup = [];
    if (hudHost && hudHost.parentNode) hudHost.parentNode.removeChild(hudHost);
    hudHost = null;
    hudSignature = '';
    releaseAll();
  }

  function hudEl(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  var HUD_CSS = [
    ':host{all:initial}',
    '.hud{position:fixed;inset:0;pointer-events:none;color:#eefbff;--a:var(--cp-hud-accent,#35e6ff);',
    'font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;',
    '-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;touch-action:none}',
    '.btn{pointer-events:auto;touch-action:none;cursor:pointer;color:#eafcff;border:1px solid rgba(53,230,255,.42);',
    'background:linear-gradient(180deg,rgba(16,32,48,.62),rgba(5,12,20,.72));',
    'box-shadow:inset 0 1px 0 rgba(255,255,255,.07),0 4px 14px rgba(0,0,0,.32);',
    'transition:transform .06s ease,background .06s ease,box-shadow .06s ease;font-family:inherit;',
    'display:inline-flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}',
    '.btn.on{transform:scale(.94);background:linear-gradient(180deg,rgba(53,230,255,.5),rgba(12,72,92,.88));',
    'box-shadow:inset 0 0 12px rgba(53,230,255,.36),0 0 16px rgba(53,230,255,.22)}',
    '.stick{position:absolute;width:clamp(94px,27vmin,148px);height:clamp(94px,27vmin,148px);border-radius:50%;',
    'pointer-events:auto;touch-action:none;background:radial-gradient(circle at 50% 42%,rgba(16,34,48,.34),rgba(4,9,16,.56));',
    'border:1px solid rgba(53,230,255,.38);box-shadow:inset 0 0 24px rgba(0,0,0,.5),0 6px 22px rgba(0,0,0,.35)}',
    '.stick.move{left:max(16px,env(safe-area-inset-left));bottom:max(18px,env(safe-area-inset-bottom))}',
    '.stick.look{right:max(16px,env(safe-area-inset-right));bottom:max(18px,env(safe-area-inset-bottom))}',
    '.stick.active{border-color:rgba(53,230,255,.88);box-shadow:inset 0 0 28px rgba(0,0,0,.56),0 0 22px rgba(53,230,255,.28)}',
    '.stick .ring{position:absolute;inset:15%;border-radius:50%;border:1px dashed rgba(255,255,255,.16);pointer-events:none}',
    '.stick .knob{position:absolute;left:50%;top:50%;width:42%;height:42%;border-radius:50%;pointer-events:none;',
    'transform:translate(-50%,-50%);background:radial-gradient(circle at 38% 32%,rgba(255,255,255,.62),rgba(53,230,255,.38) 44%,rgba(10,30,46,.92));',
    'border:1px solid rgba(210,250,255,.58);box-shadow:0 4px 14px rgba(0,0,0,.45);will-change:transform}',
    '.stick.active .knob{background:radial-gradient(circle at 38% 32%,rgba(255,255,255,.8),rgba(53,230,255,.62) 46%,rgba(12,52,74,.95))}',
    '.dpad{position:absolute;left:max(14px,env(safe-area-inset-left));bottom:max(16px,env(safe-area-inset-bottom));',
    'width:clamp(118px,30vmin,158px);height:clamp(118px,30vmin,158px);display:grid;grid-template-columns:repeat(3,1fr);',
    'grid-template-rows:repeat(3,1fr);gap:3px;pointer-events:none}',
    '.dpad .btn{border-radius:11px;font-size:clamp(15px,3.4vmin,20px);font-weight:700;padding:0}',
    '.dpad .up{grid-area:1/2}.dpad .left{grid-area:2/1}.dpad .right{grid-area:2/3}.dpad .down{grid-area:3/2}',
    '.steer{position:absolute;left:max(14px,env(safe-area-inset-left));bottom:max(18px,env(safe-area-inset-bottom));',
    'display:flex;gap:8px;pointer-events:none}',
    '.steer .btn{width:clamp(64px,16vmin,88px);height:clamp(64px,16vmin,88px);border-radius:18px;font-size:clamp(22px,5vmin,30px);font-weight:700;padding:0}',
    '.face{position:absolute;right:max(14px,env(safe-area-inset-right));',
    'bottom:calc(max(18px,env(safe-area-inset-bottom)) + clamp(106px,29vmin,156px));display:grid;',
    'grid-template-columns:repeat(2,clamp(46px,10vmin,58px));grid-auto-rows:clamp(46px,10vmin,58px);gap:7px;pointer-events:none}',
    '.face-btn{border-radius:50%;padding:2px;gap:1px;font-size:clamp(13px,3vmin,17px);font-weight:800;line-height:1}',
    '.face-btn .cap{font-size:clamp(6px,1.5vmin,8.5px);font-weight:600;letter-spacing:.03em;opacity:.78;text-transform:uppercase;line-height:1}',
    '.face-btn.f-x{grid-area:1/1}.face-btn.f-y{grid-area:1/2}.face-btn.f-b{grid-area:2/1}.face-btn.f-a{grid-area:2/2}',
    '.shoulders,.sys{position:absolute;top:max(10px,env(safe-area-inset-top));display:flex;gap:6px;pointer-events:none}',
    '.shoulders.left{left:max(12px,env(safe-area-inset-left))}',
    '.shoulders.right{right:max(12px,env(safe-area-inset-right))}',
    '.sys{left:50%;transform:translateX(-50%)}',
    '.pill{min-width:44px;height:28px;padding:0 9px;border-radius:9px;font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase}',
    '.actions{position:absolute;right:max(14px,env(safe-area-inset-right));bottom:max(18px,env(safe-area-inset-bottom));',
    'display:flex;flex-wrap:wrap-reverse;justify-content:flex-end;align-items:flex-end;gap:8px;width:min(48vw,225px);pointer-events:none}',
    '.actions .btn{min-width:68px;height:48px;padding:0 16px;border-radius:999px;gap:1px;font-size:clamp(11px,2.6vmin,14px);font-weight:700;letter-spacing:.04em}',
    '.actions .btn .cap{font-size:clamp(7px,1.6vmin,9px);font-weight:600;opacity:.72;text-transform:uppercase}',
    '.settings{position:absolute;top:max(10px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));pointer-events:none;z-index:4}',
    '.settings.has-sys{top:calc(max(10px,env(safe-area-inset-top)) + 34px)}',
    '.gear{pointer-events:auto;touch-action:manipulation;width:34px;height:34px;border-radius:10px;border:1px solid rgba(53,230,255,.32);',
    'background:rgba(6,16,26,.58);color:#dff9ff;font-size:17px;line-height:1;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.28)}',
    '.gear.on{background:rgba(20,72,92,.82);border-color:rgba(53,230,255,.72)}',
    '.panel{position:absolute;top:40px;right:0;width:min(220px,72vw);padding:10px 12px;border-radius:14px;pointer-events:auto;',
    'background:rgba(8,18,30,.94);border:1px solid rgba(53,230,255,.34);box-shadow:0 10px 28px rgba(0,0,0,.45);backdrop-filter:blur(6px);display:none}',
    '.panel.open{display:block}',
    '.panel h4{margin:0 0 8px;font:700 11px/1.2 ui-sans-serif,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#9befff}',
    '.row{margin:0 0 10px}.row:last-child{margin-bottom:0}',
    '.row label{display:flex;justify-content:space-between;gap:8px;font:600 11px/1.2 ui-sans-serif,system-ui,sans-serif;color:#d7f6ff;margin-bottom:4px}',
    '.row label span{color:#7fd8ea;font-variant-numeric:tabular-nums}',
    '.row input[type=range]{width:100%;margin:0;accent-color:#35e6ff;height:22px;background:transparent;cursor:pointer}',
    '@media (max-height:430px){.pill{height:25px;min-width:38px;font-size:9px}.stick{width:clamp(88px,30vmin,128px);height:clamp(88px,30vmin,128px)}}',
  ].join('');

  function addSettings(offsetTop) {
    var wrap = hudEl('div', 'settings' + (offsetTop ? ' has-sys' : ''));
    var btn = hudEl('button', 'gear');
    btn.type = 'button';
    btn.title = 'Controller settings';
    btn.setAttribute('aria-label', 'Controller settings');
    btn.textContent = '\u2699';
    var panel = hudEl('div', 'panel');
    var title = hudEl('h4', '', 'Sensitivity');
    panel.appendChild(title);

    function row(label, key, min, max, step) {
      var r = hudEl('div', 'row');
      var lab = document.createElement('label');
      lab.textContent = label + ' ';
      var val = document.createElement('span');
      val.textContent = touchSens[key].toFixed(1) + 'x';
      lab.appendChild(val);
      var input = document.createElement('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(touchSens[key]);
      input.setAttribute('aria-label', label);
      input.addEventListener('input', function () {
        touchSens[key] = clampSens(input.value, min, max, 1);
        val.textContent = touchSens[key].toFixed(1) + 'x';
        saveTouchSens();
      });
      // Prevent stick/pointer handlers from stealing the gesture.
      ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove'].forEach(function (ev) {
        input.addEventListener(ev, function (e) { e.stopPropagation(); });
      });
      r.appendChild(lab);
      r.appendChild(input);
      return r;
    }

    panel.appendChild(row('Look', 'look', 0.4, 3, 0.1));
    panel.appendChild(row('Move', 'move', 0.5, 2, 0.1));

    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var open = panel.classList.toggle('open');
      btn.classList.toggle('on', open);
    });
    btn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    panel.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    panel.addEventListener('click', function (e) { e.stopPropagation(); });

    wrap.appendChild(btn);
    wrap.appendChild(panel);
    return wrap;
  }

  function setTouchHud(config) {
    if (!config || typeof config !== 'object') {
      if (hudHost) clearHud();
      return;
    }
    var signature;
    try {
      signature = JSON.stringify(config);
    } catch (err) {
      signature = String(Date.now());
    }
    if (hudHost && hudSignature === signature) return;
    clearHud();
    hudSignature = signature;

    var host = document.createElement('div');
    host.id = 'cp-touch-hud';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none;';
    var shadow = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    var style = document.createElement('style');
    style.textContent = HUD_CSS;
    shadow.appendChild(style);
    var root = hudEl('div', 'hud');
    if (typeof config.accent === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(config.accent)) {
      root.style.setProperty('--cp-hud-accent', config.accent);
    }

    var keys = config.keys && typeof config.keys === 'object' ? config.keys : {};
    var movement = config.movement && typeof config.movement === 'object' ? config.movement : {};

    function addButton(def, extraClass) {
      var btn = hudEl('button', 'btn ' + (extraClass || ''));
      btn.type = 'button';
      btn.setAttribute('aria-label', String(def.label || def.id || 'Button'));
      btn.appendChild(hudEl('span', 'lbl', String(def.label || def.id || '')));
      if (def.caption) btn.appendChild(hudEl('span', 'cap', String(def.caption)));
      var pointers = {};
      var count = 0;
      function down(event) {
        event.preventDefault();
        event.stopPropagation();
        if (pointers[event.pointerId]) return;
        pointers[event.pointerId] = true;
        count += 1;
        btn.classList.add('on');
        try {
          btn.setPointerCapture(event.pointerId);
        } catch (err) {
          /* ignore */
        }
        handle({ kind: 'button', id: def.id, code: def.code, down: true, keys: keys });
        try {
          if (navigator.vibrate) navigator.vibrate(6);
        } catch (err) {
          /* ignore */
        }
      }
      function up(event) {
        if (!pointers[event.pointerId]) return;
        event.preventDefault();
        event.stopPropagation();
        delete pointers[event.pointerId];
        count -= 1;
        if (count > 0) return;
        count = 0;
        btn.classList.remove('on');
        handle({ kind: 'button', id: def.id, code: def.code, down: false, keys: keys });
      }
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', up);
      btn.addEventListener('contextmenu', function (event) {
        event.preventDefault();
      });
      return btn;
    }

    function addStick(kind, cls) {
      var base = hudEl('div', 'stick ' + cls);
      base.setAttribute('role', 'application');
      base.setAttribute('aria-label', kind === 'move' ? 'Movement joystick' : 'Camera joystick');
      base.appendChild(hudEl('span', 'ring'));
      var knob = hudEl('span', 'knob');
      base.appendChild(knob);
      var activeId = null;
      var latest = { x: 0, y: 0 };
      var timer = null;

      function emit() {
        if (kind === 'move') handle({ kind: 'move', x: latest.x, y: latest.y, map: movement, analog: true });
        else handle({ kind: 'look', x: latest.x, y: latest.y });
      }
      function setKnob(px, py) {
        knob.style.transform = 'translate(calc(-50% + ' + px.toFixed(1) + 'px), calc(-50% + ' + py.toFixed(1) + 'px))';
      }
      function update(event) {
        var rect = base.getBoundingClientRect();
        var cx = rect.left + rect.width / 2;
        var cy = rect.top + rect.height / 2;
        var max = rect.width * 0.33;
        var dx = event.clientX - cx;
        var dy = event.clientY - cy;
        var distance = Math.hypot(dx, dy);
        if (distance > max) {
          dx = (dx / distance) * max;
          dy = (dy / distance) * max;
        }
        latest.x = dx / max;
        latest.y = dy / max;
        setKnob(dx, dy);
      }
      base.addEventListener('pointerdown', function (event) {
        if (activeId !== null) return;
        event.preventDefault();
        event.stopPropagation();
        activeId = event.pointerId;
        base.classList.add('active');
        try {
          base.setPointerCapture(event.pointerId);
        } catch (err) {
          /* ignore */
        }
        update(event);
        emit();
        if (timer) window.clearInterval(timer);
        timer = window.setInterval(emit, kind === 'look' ? 16 : 32);
      });
      base.addEventListener('pointermove', function (event) {
        if (activeId !== event.pointerId) return;
        event.preventDefault();
        event.stopPropagation();
        update(event);
        if (kind === 'look') emit();
      });
      function end(event) {
        if (activeId === null || event.pointerId !== activeId) return;
        event.preventDefault();
        event.stopPropagation();
        activeId = null;
        latest.x = 0;
        latest.y = 0;
        setKnob(0, 0);
        base.classList.remove('active');
        if (timer) {
          window.clearInterval(timer);
          timer = null;
        }
        emit();
      }
      base.addEventListener('pointerup', end);
      base.addEventListener('pointercancel', end);
      base.addEventListener('lostpointercapture', end);
      base.addEventListener('contextmenu', function (event) {
        event.preventDefault();
      });
      hudCleanup.push(function () {
        if (timer) window.clearInterval(timer);
      });
      return base;
    }

    function addDpad() {
      var wrap = hudEl('div', 'dpad');
      var pressed = { up: false, down: false, left: false, right: false };
      var timer = null;
      function emit() {
        var x = (pressed.right ? 1 : 0) - (pressed.left ? 1 : 0);
        var y = (pressed.down ? 1 : 0) - (pressed.up ? 1 : 0);
        handle({ kind: 'move', x: x, y: y, map: movement });
      }
      ['up', 'left', 'right', 'down'].forEach(function (dir) {
        var btn = hudEl('button', 'btn ' + dir, dir === 'up' ? '\u2191' : dir === 'down' ? '\u2193' : dir === 'left' ? '\u2190' : '\u2192');
        btn.type = 'button';
        btn.setAttribute('aria-label', 'Move ' + dir);
        var pointer = null;
        function down(event) {
          if (pointer !== null) return;
          event.preventDefault();
          event.stopPropagation();
          pointer = event.pointerId;
          pressed[dir] = true;
          btn.classList.add('on');
          try {
            btn.setPointerCapture(event.pointerId);
          } catch (err) {
            /* ignore */
          }
          emit();
          if (!timer) timer = window.setInterval(emit, 45);
        }
        function up(event) {
          if (pointer === null || event.pointerId !== pointer) return;
          event.preventDefault();
          event.stopPropagation();
          pointer = null;
          pressed[dir] = false;
          btn.classList.remove('on');
          emit();
          if (!pressed.up && !pressed.down && !pressed.left && !pressed.right && timer) {
            window.clearInterval(timer);
            timer = null;
          }
        }
        btn.addEventListener('pointerdown', down);
        btn.addEventListener('pointerup', up);
        btn.addEventListener('pointercancel', up);
        btn.addEventListener('lostpointercapture', up);
        btn.addEventListener('contextmenu', function (event) {
          event.preventDefault();
        });
        wrap.appendChild(btn);
      });
      hudCleanup.push(function () {
        if (timer) window.clearInterval(timer);
      });
      return wrap;
    }

    function addSteer() {
      var wrap = hudEl('div', 'steer');
      var pressed = { left: false, right: false };
      var timer = null;
      function emit() {
        var x = (pressed.right ? 1 : 0) - (pressed.left ? 1 : 0);
        handle({ kind: 'move', x: x, y: 0, map: movement });
      }
      ['left', 'right'].forEach(function (dir) {
        var btn = hudEl('button', 'btn', dir === 'left' ? '\u25c0' : '\u25b6');
        btn.type = 'button';
        btn.setAttribute('aria-label', 'Steer ' + dir);
        var pointer = null;
        function down(event) {
          if (pointer !== null) return;
          event.preventDefault();
          event.stopPropagation();
          pointer = event.pointerId;
          pressed[dir] = true;
          btn.classList.add('on');
          try {
            btn.setPointerCapture(event.pointerId);
          } catch (err) {
            /* ignore */
          }
          emit();
          if (!timer) timer = window.setInterval(emit, 45);
        }
        function up(event) {
          if (pointer === null || event.pointerId !== pointer) return;
          event.preventDefault();
          event.stopPropagation();
          pointer = null;
          pressed[dir] = false;
          btn.classList.remove('on');
          emit();
          if (!pressed.left && !pressed.right && timer) {
            window.clearInterval(timer);
            timer = null;
          }
        }
        btn.addEventListener('pointerdown', down);
        btn.addEventListener('pointerup', up);
        btn.addEventListener('pointercancel', up);
        btn.addEventListener('lostpointercapture', up);
        btn.addEventListener('contextmenu', function (event) {
          event.preventDefault();
        });
        wrap.appendChild(btn);
      });
      hudCleanup.push(function () {
        if (timer) window.clearInterval(timer);
      });
      return wrap;
    }

    var layout = String(config.layout || 'joystick');
    var buttons = Array.isArray(config.buttons) ? config.buttons : [];
    var hasSys = false;
    if (layout === 'gamepad') {
      root.appendChild(addStick('move', 'move'));
      root.appendChild(addStick('look', 'look'));
      var face = hudEl('div', 'face');
      var left = hudEl('div', 'shoulders left');
      var right = hudEl('div', 'shoulders right');
      var sys = hudEl('div', 'sys');
      buttons.forEach(function (def) {
        if (!def || !def.id) return;
        if (def.id === 'a' || def.id === 'b' || def.id === 'x' || def.id === 'y') {
          face.appendChild(addButton(def, 'face-btn f-' + def.id));
        } else if (def.id === 'lb' || def.id === 'lt') {
          left.appendChild(addButton(def, 'pill'));
        } else if (def.id === 'rb' || def.id === 'rt') {
          right.appendChild(addButton(def, 'pill'));
        } else {
          sys.appendChild(addButton(def, 'pill'));
        }
      });
      if (face.children.length) root.appendChild(face);
      if (left.children.length) root.appendChild(left);
      if (right.children.length) root.appendChild(right);
      if (sys.children.length) {
        root.appendChild(sys);
        hasSys = true;
      }
    } else {
      if (layout === 'dpad') root.appendChild(addDpad());
      else if (layout === 'steer') root.appendChild(addSteer());
      else root.appendChild(addStick('move', 'move'));
      var actions = hudEl('div', 'actions');
      buttons.forEach(function (def) {
        if (!def || !def.id) return;
        actions.appendChild(addButton(def, ''));
      });
      if (actions.children.length) root.appendChild(actions);
    }
    root.appendChild(addSettings(hasSys || layout === 'gamepad'));

    shadow.appendChild(root);
    (document.body || document.documentElement).appendChild(host);
    hudHost = host;
  }

  // ---- online lockstep netplay (fixed-timestep versus builds) ------------
  // The platform page relays per-tick held/tap key sets between the two
  // clients. The patched game loop calls __cpNetGate before every fixed
  // simulation step: a step only runs once both players' inputs for that tick
  // are present, then __cpNetApply replays them as real key events so both
  // simulations advance identically.
  var cpNet = params.get('cpNet') === '1';
  var netActive = false;
  var netTick = 0;
  var netRemote = {};
  var netLocalHeld = new Set();
  var netLocalTaps = new Set();
  var netPendingLocal = null;
  var netLocalSent = false;
  var netGameHeld = new Set();

  function netPost(payload) {
    try {
      window.parent.postMessage(Object.assign({ source: 'cartel-game' }, payload || {}), cpOrigin);
    } catch (err) {
      /* ignore */
    }
  }

  function netRecord(code, down) {
    if (!code || code === 'Escape') return;
    if (down) {
      if (!netLocalHeld.has(code)) netLocalTaps.add(code);
      netLocalHeld.add(code);
    } else {
      netLocalHeld.delete(code);
    }
  }

  function netReleaseGameHeld() {
    for (var code of Array.from(netGameHeld)) {
      fireKey('keyup', code);
      netGameHeld.delete(code);
    }
  }

  window.__cpNetGate = function () {
    if (!netActive) return true;
    if (!netLocalSent) {
      var snap = { held: Array.from(netLocalHeld), taps: Array.from(netLocalTaps) };
      netPendingLocal = snap;
      netLocalSent = true;
      netLocalTaps.clear();
      netPost({ type: 'cp:net-input', tick: netTick, held: snap.held, taps: snap.taps });
    }
    return Boolean(netRemote[netTick]);
  };

  window.__cpNetApply = function () {
    if (!netActive) return;
    var local = netPendingLocal || { held: [], taps: [] };
    var remote = netRemote[netTick] || { held: [], taps: [] };
    var want = new Set(local.held.concat(remote.held));
    for (var code of Array.from(netGameHeld)) {
      if (!want.has(code)) {
        fireKey('keyup', code);
        netGameHeld.delete(code);
      }
    }
    want.forEach(function (code) {
      if (!netGameHeld.has(code)) {
        fireKey('keydown', code);
        netGameHeld.add(code);
      }
    });
    var taps = new Set((local.taps || []).concat(remote.taps || []));
    taps.forEach(function (code) {
      if (!want.has(code)) {
        fireKey('keydown', code);
        fireKey('keyup', code);
      }
    });
    delete netRemote[netTick];
    netTick += 1;
    netPendingLocal = null;
    netLocalSent = false;
    if (netTick % 900 === 0) {
      Object.keys(netRemote).forEach(function (key) {
        if (Number(key) < netTick - 120) delete netRemote[key];
      });
    }
  };

  var netStartBusy = false;
  function netStart() {
    if (netStartBusy || netActive) return;
    netStartBusy = true;
    var seed = 987654321;
    Math.random = function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    netTick = 0;
    netRemote = {};
    netPendingLocal = null;
    netLocalSent = false;
    netLocalHeld.clear();
    netLocalTaps.clear();
    netReleaseGameHeld();
    var localBtn = document.getElementById('btn-play-local');
    if (localBtn) localBtn.click();
    var tries = 0;
    var iv = window.setInterval(function () {
      tries += 1;
      var select = document.getElementById('screen-char-select');
      var fight = document.getElementById('btn-cs-fight');
      if (fight && select && !select.classList.contains('hidden')) {
        window.clearInterval(iv);
        fight.click();
        netActive = true;
        netStartBusy = false;
      } else if (tries > 80) {
        window.clearInterval(iv);
        netStartBusy = false;
      }
    }, 250);
  }

  if (cpNet) {
    window.addEventListener(
      'keydown',
      function (event) {
        if (!netActive) return;
        event.stopImmediatePropagation();
        event.preventDefault();
        if (!event.repeat) netRecord(event.code, true);
      },
      true,
    );
    window.addEventListener(
      'keyup',
      function (event) {
        if (!netActive) return;
        event.stopImmediatePropagation();
        event.preventDefault();
        netRecord(event.code, false);
      },
      true,
    );
    var netReadySent = false;
    var netWasActive = false;
    var netHudSeen = false;
    window.setInterval(function () {
      if (netActive) {
        netWasActive = true;
        var hud = document.getElementById('hud-match');
        if (hud && !hud.classList.contains('hidden')) netHudSeen = true;
        else if (hud && netHudSeen) { netActive = false; netStartBusy = false; }
        return;
      }
      netHudSeen = false;
      if (netWasActive) {
        netWasActive = false;
        netReadySent = false;
        netReleaseGameHeld();
        netLocalHeld.clear();
        netLocalTaps.clear();
      }
      if (netReadySent) return;
      var title = document.getElementById('screen-title');
      var localBtn = document.getElementById('btn-play-local');
      if (localBtn && title && !title.classList.contains('hidden')) {
        netReadySent = true;
        netPost({ type: 'cp:net-ready' });
      }
    }, 600);
  }

  window.addEventListener('message', function (event) {
    if (event.origin !== cpOrigin) return;
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'cp:touch-hud') {
      setTouchHud(data.config || null);
      return;
    }
    if (data.type === 'cp:net-remote') {
      var tick = Number(data.tick);
      if (Number.isInteger(tick) && tick >= 0) {
        netRemote[tick] = {
          held: Array.isArray(data.held) ? data.held.map(String) : [],
          taps: Array.isArray(data.taps) ? data.taps.map(String) : [],
        };
      }
      return;
    }
    if (data.type === 'cp:net-start') {
      netStart();
      return;
    }
    if (data.type === 'cp:virtual-input' || data.type === 'cp:input') handle(data.input || data);
    if (data.type === 'cp:virtual-reset') releaseAll();
  });

  window.addEventListener('keyup', function () {
    if (pointerDown) {
      pointerDown = false;
    }
  });

  // Announce the bridge is alive; the host can use this to enable controls only
  // ---- in-game online 1v1 UI (Primal Clash / Cartel Combat) ------------
  // Built into the game (no separate platform option): inject title-screen
  // button + room panel inside the game frame.
  function setupOnlineUi() {
    if (cpNet) return;
    var localBtn = document.getElementById('btn-play-local');
    var title = document.getElementById('screen-title');
    if (!localBtn || !title) return;
    if (document.getElementById('cp-online-btn')) return;

    var btn = document.createElement('button');
    btn.id = 'cp-online-btn';
    btn.className = localBtn.className || 'cc-btn';
    btn.type = 'button';
    btn.textContent = 'ONLINE 1V1';
    btn.style.marginTop = '8px';
    localBtn.parentNode.insertBefore(btn, localBtn.nextSibling);

    var panel = document.createElement('div');
    panel.id = 'cp-online-panel';
    panel.style.cssText = 'display:none;position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.72);align-items:center;justify-content:center;font-family:system-ui,sans-serif;';
    panel.innerHTML = '<div style="background:#14161d;color:#fff;border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:24px;min-width:min(92vw,420px);max-width:92vw;box-shadow:0 20px 60px rgba(0,0,0,.5)">' +
      '<div style="font-size:12px;letter-spacing:.18em;opacity:.7;margin-bottom:6px">CARTEL COMBAT</div>' +
      '<div style="font-size:28px;font-weight:800;margin-bottom:8px">Online 1v1</div>' +
      '<div style="font-size:13px;opacity:.78;margin-bottom:16px;line-height:1.45">Friend ke saath online fight. Room banao aur code share karo, ya friend ka code daalo.</div>' +
      '<div id="cp-online-status" style="font-size:13px;min-height:20px;margin-bottom:10px;color:#ffd166"></div>' +
      '<div id="cp-online-code" style="font-size:32px;font-weight:800;letter-spacing:.22em;margin:8px 0 14px;display:none"></div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">' +
        '<button id="cp-online-create" style="padding:12px 16px;border-radius:10px;border:0;background:#e63946;color:#fff;font-weight:700;cursor:pointer">Create room</button>' +
        '<input id="cp-online-join-code" maxlength="6" placeholder="ROOM CODE" style="padding:12px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:#0d0f14;color:#fff;width:150px;text-transform:uppercase;font-weight:700;letter-spacing:.12em" />' +
        '<button id="cp-online-join" style="padding:12px 16px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:transparent;color:#fff;font-weight:700;cursor:pointer">Join</button>' +
      '</div>' +
      '<button id="cp-online-close" style="margin-top:16px;background:none;border:0;color:#fff;opacity:.7;cursor:pointer;padding:0">Close</button>' +
      '</div>';
    document.body.appendChild(panel);

    function showPanel() { panel.style.display = 'flex'; }
    function hidePanel() { panel.style.display = 'none'; }
    function setStatus(msg) { var el = document.getElementById('cp-online-status'); if (el) el.textContent = msg || ''; }
    function setCode(code) {
      var el = document.getElementById('cp-online-code');
      if (!el) return;
      if (code) { el.textContent = code; el.style.display = 'block'; }
      else { el.textContent = ''; el.style.display = 'none'; }
    }

    btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); showPanel(); });
    document.getElementById('cp-online-close').addEventListener('click', function () { hidePanel(); });
    document.getElementById('cp-online-create').addEventListener('click', function () {
      setStatus('Creating room...');
      netPost({ type: 'cp:net-create' });
    });
    document.getElementById('cp-online-join').addEventListener('click', function () {
      var code = (document.getElementById('cp-online-join-code').value || '').trim().toUpperCase();
      if (code.length < 6) { setStatus('6-character room code daalo.'); return; }
      setStatus('Joining room...');
      netPost({ type: 'cp:net-join', code: code });
    });

    window.addEventListener('message', function (event) {
      if (event.origin !== cpOrigin) return;
      var data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'cp:net-room') {
        setCode(String(data.code || ''));
        var slot = Number(data.slot) || 1;
        setStatus(slot === 1 ? 'Room ready. Code share karo — friend join karega to match auto start hoga.' : 'Joined as Player 2. Match start ho raha hai...');
      }
      if (data.type === 'cp:net-error') setStatus(String(data.message || 'Online room error.'));
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupOnlineUi);
  else setupOnlineUi();
  setTimeout(setupOnlineUi, 1500);
  setTimeout(setupOnlineUi, 4000);

  // after the game origin has accepted the injected script.
  try {
    window.parent.postMessage({ type: 'cp:bridge-ready', source: 'cartel-game' }, cpOrigin);
  } catch (err) {
    /* ignore */
  }
})();

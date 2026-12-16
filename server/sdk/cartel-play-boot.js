/*!
 * Cartel Play Boot v1
 * Injected before </body> into every game build on the isolated game origin.
 *
 * 1. Draws the Cartel Studio loading plate so games never show a white/blank
 *    first paint, then fades it out after a short branded beat.
 * 2. Hides game-level sign-in screens (CARTEL WAR). Games run as guests of the
 *    Cartel Play platform account, which is the only sign-in a player needs.
 * 3. In split-screen console play it auto-starts the match and reports laps and
 *    race finishes back to the host for the "Player 1 wins" plate.
 */
(function () {
  'use strict';

  var MIN_VISIBLE_MS = 3000;
  var MAX_VISIBLE_MS = 30000;
  var startedAt = Date.now();

  var params = new URLSearchParams(window.location.search);
  var cpOrigin = params.get('cpOrigin') || '';
  if (!cpOrigin) {
    try {
      if (document.referrer) cpOrigin = new URL(document.referrer).origin;
    } catch (e) {
      cpOrigin = '';
    }
  }
  var cpSlot = Number(params.get('cpSlot') || 0) || 0;
  // The embedded platform experience skips the game's own login. A game opened
  // in its own tab (the "Online with friends" launch) also skips it when the
  // platform handed over a Cartel Play token, so there is still just one sign-in.
  var embedded = window.parent !== window;
  var hasPlatformToken = Boolean(params.get('cpToken'));
  var hasStoredPlatformToken = false;
  try {
    hasStoredPlatformToken = Boolean(window.sessionStorage.getItem('cw_cp_token_v1'));
  } catch (err) {
    hasStoredPlatformToken = false;
  }
  // When a Cartel Play token is present the game restores the cloud account
  // itself. Clicking the in-game guest button here would race that request and
  // could overwrite a signed-in Cartel Play profile with a local guest one.
  var tokenPresent = hasPlatformToken || hasStoredPlatformToken;

  function addStyle(css) {
    var style = document.createElement('style');
    style.setAttribute('data-cartel-boot', '');
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  addStyle(
    [
      '#cp-studio-boot{position:fixed;inset:0;z-index:2147483646;display:grid;place-items:center;',
      'background:radial-gradient(900px 520px at 18% -10%,rgba(120,85,199,.42),transparent 62%),',
      'radial-gradient(700px 460px at 92% 110%,rgba(53,230,255,.16),transparent 60%),#08060d;',
      'font-family:"Chakra Petch",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;',
      'color:#f4f2fa;transition:opacity .42s ease;will-change:opacity}',
      '#cp-studio-boot .cp-boot-card{display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center;padding:24px}',
      '#cp-studio-boot .cp-boot-mark{width:58px;height:58px;border-radius:16px;display:grid;place-items:center;',
      'background:linear-gradient(160deg,#8c6fe0,#4d2f9e);box-shadow:0 18px 40px rgba(120,85,199,.45),inset 0 1px 0 rgba(255,255,255,.28);',
      'font-size:28px;font-weight:700;letter-spacing:-.02em}',
      '#cp-studio-boot .cp-boot-title{font-size:20px;font-weight:700;letter-spacing:.24em;text-transform:uppercase}',
      '#cp-studio-boot .cp-boot-title span{color:#b9a4ed}',
      '#cp-studio-boot .cp-boot-sub{font-size:10.5px;letter-spacing:.32em;text-transform:uppercase;color:rgba(244,242,250,.5)}',
      '#cp-studio-boot .cp-boot-bar{width:180px;height:3px;border-radius:999px;overflow:hidden;background:rgba(255,255,255,.1)}',
      '#cp-studio-boot .cp-boot-bar i{display:block;height:100%;width:38%;border-radius:999px;',
      'background:linear-gradient(90deg,transparent,#b9a4ed,#35e6ff,transparent);animation:cp-boot-slide 1.15s ease-in-out infinite}',
      '@keyframes cp-boot-slide{0%{transform:translateX(-120%)}100%{transform:translateX(330%)}}',
      'html.cp-auth-done #login-screen{display:none!important}',
      '@media (prefers-reduced-motion:reduce){#cp-studio-boot .cp-boot-bar i{animation:none;width:66%}}',
    ].join(''),
  );

  if (!document.getElementById('cp-studio-boot')) {
    var overlay = document.createElement('div');
    overlay.id = 'cp-studio-boot';
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.innerHTML =
      '<div class="cp-boot-card">' +
      '<div class="cp-boot-mark">C</div>' +
      '<div class="cp-boot-title">Cartel <span>Studio</span></div>' +
      '<div class="cp-boot-sub">Loading game</div>' +
      '<div class="cp-boot-bar"><i></i></div>' +
      '</div>';
    (document.body || document.documentElement).appendChild(overlay);
  }

  var dismissed = false;
  function dismiss() {
    if (dismissed) return;
    dismissed = true;
    var el = document.getElementById('cp-studio-boot');
    if (!el) return;
    var remaining = Math.max(0, MIN_VISIBLE_MS - (Date.now() - startedAt));
    window.setTimeout(function () {
      el.style.opacity = '0';
      window.setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 480);
    }, remaining);
  }

  if (document.readyState === 'complete') dismiss();
  else window.addEventListener('load', dismiss);
  window.setTimeout(dismiss, MAX_VISIBLE_MS);

  // ---- report back to the platform host -------------------------------------
  function report(eventType, payload) {
    if (!cpOrigin || window.parent === window) return;
    try {
      window.parent.postMessage(
        {
          type: 'cp:event',
          source: 'cartel-game',
          eventType: eventType,
          payload: Object.assign({ slot: cpSlot }, payload || {}),
        },
        cpOrigin,
      );
    } catch (err) {
      /* ignore */
    }
  }

  // ---- single sign-in: skip game-level login screens -----------------------
  // CARTEL WAR ships its own Google/guest screen. The platform already has an
  // account, so the game drops straight into a guest profile and the login
  // section stays hidden afterwards.
  function authDone() {
    var title = document.getElementById('title-screen');
    return Boolean(title && title.classList.contains('active'));
  }

  function skipGameLogin() {
    if (!embedded && !tokenPresent) return;
    var login = document.getElementById('login-screen');
    var guest = document.getElementById('btn-login-guest');
    if (!login || !guest) return;
    if (authDone()) {
      document.documentElement.classList.add('cp-auth-done');
      login.classList.remove('active');
      return;
    }
    if (tokenPresent) return;
    if (login.classList.contains('active')) {
      try {
        guest.click();
      } catch (err) {
        /* the game may not have bound its handlers yet */
      }
    }
  }

  var authTicks = 0;
  var authTimer = window.setInterval(function () {
    authTicks += 1;
    skipGameLogin();
    // Big builds over a slow link can take a minute to boot, so keep trying
    // until the game reaches its title screen.
    if (authDone() || authTicks > 240) window.clearInterval(authTimer);
  }, 300);
  window.setTimeout(skipGameLogin, 0);

  // ---- auto-start a split-screen match --------------------------------------
  // Racing builds warm up their assets first and ignore clicks until ready, so
  // keep knocking until the welcome dialog actually closes.
  var autoStartTimer = null;
  function autoStart() {
    if (autoStartTimer) window.clearInterval(autoStartTimer);
    var tries = 0;
    var attempt = function () {
      tries += 1;
      var dialog = document.getElementById('welcome-dialog-overlay');
      if (!dialog || dialog.classList.contains('hidden') || tries > 40) {
        window.clearInterval(autoStartTimer);
        autoStartTimer = null;
        return;
      }
      var button = document.getElementById('btn-welcome-start');
      if (button) {
        try {
          button.click();
          return;
        } catch (err) {
          /* fall through to a synthetic Enter */
        }
      }
      try {
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }),
        );
      } catch (err) {
        /* ignore */
      }
    };
    attempt();
    autoStartTimer = window.setInterval(attempt, 700);
  }

  // ---- laps and race finish ------------------------------------------------
  function watchRace() {
    var lapEl = document.getElementById('hud-lap-curr');
    var finishEl = document.getElementById('hud-finish-overlay');
    if (!lapEl && !finishEl) return;
    var lastLap = lapEl ? String(lapEl.textContent || '').trim() : '';
    var finished = false;
    var reportedLap = false;
    var timer = window.setInterval(function () {
      if (lapEl) {
        var lap = String(lapEl.textContent || '').trim();
        if (lap && lastLap && lap !== lastLap) {
          reportedLap = true;
          report('lap', { lap: Number(lap) || lap, lapText: lap });
        }
        if (lap) lastLap = lap;
      }
      if (finishEl && !finishEl.classList.contains('hidden') && !finished) {
        finished = true;
        report('race-finish', { laps: reportedLap ? lastLap : null });
        window.clearInterval(timer);
      }
    }, 400);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', watchRace);
  } else {
    watchRace();
  }

  // Bridges the loader dismissal and match control to the platform host.
  window.addEventListener('message', function (event) {
    if (cpOrigin && event.origin !== cpOrigin) return;
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'cp:boot-dismiss') dismiss();
    if (data.type === 'cp:start' || (data.type === 'cp:session' && data.started)) autoStart();
  });
})();

export interface CombinedInputState {
  moveX: number;
  moveZ: number;
  lookDeltaX: number;
  lookDeltaY: number;
  jump: boolean;
  jumpJustPressed: boolean;
  sprint: boolean;
  sprintJustPressed: boolean;
  crouch: boolean;
  crouchJustPressed: boolean;
  fire: boolean;
  fireJustPressed: boolean;
  ads: boolean;
  reloadJustPressed: boolean;
  weaponNextJustPressed: boolean;
  weaponPrevJustPressed: boolean;
  pauseJustPressed: boolean;
  scoreboardHeld: boolean;
}

export interface ControllerCallbacks {
  onControllerChange: (connected: boolean, name: string) => void;
  onMenuBack: () => void;
  onSelectWeaponSlot: (slot: number) => void;
  onAudioUnlock: () => void;
}

export class CrossPlatformInputManager {
  public controllerConnected = false;
  public controllerName = '';
  public isTouchDevice = false;

  // Gamepad previous button edge detection
  private prevBtns: boolean[] = [];
  private menuNavCooldown = 0;

  // Touch state
  private joyTouchId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyX = 0;
  private joyY = 0;

  private lookTouchId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;
  private touchLookAccumX = 0;
  private touchLookAccumY = 0;
  private externalLookX = 0;
  private externalLookY = 0;
  private externalLookAt = 0;
  private externalLookSmoothX = 0;
  private externalLookSmoothY = 0;

  private touchFire = false;
  private touchFireJustPressed = false;
  private touchAds = false;
  private touchJump = false;
  private touchJumpJustPressed = false;
  private touchSprint = false;
  private touchSprintJustPressed = false;
  private touchCrouch = false;
  private touchCrouchJustPressed = false;
  private touchReloadJustPressed = false;
  private touchPauseJustPressed = false;

  private readonly callbacks: ControllerCallbacks;

  constructor(callbacks: ControllerCallbacks) {
    this.callbacks = callbacks;
    this.isTouchDevice =
      window.matchMedia?.('(pointer: coarse)').matches ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0;

    window.addEventListener('gamepadconnected', (e) => {
      const gp = (e as GamepadEvent).gamepad;
      this.controllerConnected = true;
      this.controllerName = gp?.id ? gp.id.slice(0, 32) : 'Game Controller';
      this.callbacks.onControllerChange(true, this.controllerName);
    });

    window.addEventListener('gamepaddisconnected', () => {
      const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
      if (pads.length === 0) {
        this.controllerConnected = false;
        this.controllerName = '';
        this.callbacks.onControllerChange(false, '');
      }
    });

    // Check already-connected gamepads
    const initialPads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
    if (initialPads.length > 0 && initialPads[0]) {
      this.controllerConnected = true;
      this.controllerName = initialPads[0].id.slice(0, 32);
    }

    this.bindTouchControls();

    // The Cartel Play phone controller's right stick reaches the game through
    // the input bridge. A direct hook is more reliable than synthetic events
    // (TV browsers have no Touch constructors) and lets us integrate by time so
    // camera speed does not depend on how often the phone sends events.
    (window as unknown as { __cartelLook?: (x: number, y: number) => void }).__cartelLook = (x, y) =>
      this.applyExternalLook(x, y);
  }

  public applyExternalLook(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    // Store the stick vector as a live rate instead of a per-message delta:
    // the frame loop applies it smoothly, so camera speed does not depend on
    // how often (or how bursty) the phone's messages arrive. A light response
    // curve keeps small thumb movements precise and edges fast.
    const magnitude = Math.min(1, Math.hypot(x, y));
    const curve = magnitude > 0 ? Math.pow(magnitude, 1.35) / magnitude : 0;
    this.externalLookX = x * curve;
    this.externalLookY = y * curve;
    this.externalLookAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  public shouldShowMobileControls(mode: 'auto' | 'on' | 'off'): boolean {
    if (mode === 'on') return true;
    if (mode === 'off') return false;
    return this.isTouchDevice || window.innerWidth <= 920;
  }

  private bindTouchControls(): void {
    const moveZone = document.getElementById('mobile-move-zone');
    const joyZone = document.getElementById('mobile-joy-zone');
    const joyThumb = document.getElementById('mobile-joy-thumb');
    const lookZone = document.getElementById('mobile-look-zone');

    const joyTarget = moveZone ?? joyZone;
    if (joyTarget && joyZone && joyThumb) {
      const maxR = 44;
      joyTarget.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          this.callbacks.onAudioUnlock();
          if (this.joyTouchId !== null) return;
          const t = e.changedTouches[0];
          this.joyTouchId = t.identifier;
          const rect = joyZone.getBoundingClientRect();
          // If touching inside the fixed joystick circle, anchor to its center; otherwise float anchor to thumb
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          if (Math.hypot(t.clientX - cx, t.clientY - cy) <= rect.width * 0.7) {
            this.joyOriginX = cx;
            this.joyOriginY = cy;
          } else {
            this.joyOriginX = t.clientX;
            this.joyOriginY = t.clientY;
          }
          this.updateJoy(t.clientX, t.clientY, maxR, joyThumb);
        },
        { passive: false }
      );

      joyTarget.addEventListener(
        'touchmove',
        (e) => {
          e.preventDefault();
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === this.joyTouchId) {
              this.updateJoy(t.clientX, t.clientY, maxR, joyThumb);
            }
          }
        },
        { passive: false }
      );

      const endJoy = (e: TouchEvent) => {
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this.joyTouchId) {
            this.joyTouchId = null;
            this.joyX = 0;
            this.joyY = 0;
            joyThumb.style.transform = 'translate(-50%, -50%)';
          }
        }
      };
      joyTarget.addEventListener('touchend', endJoy);
      joyTarget.addEventListener('touchcancel', endJoy);
    }

    if (lookZone) {
      lookZone.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          this.callbacks.onAudioUnlock();
          if (this.lookTouchId !== null) return;
          const t = e.changedTouches[0];
          this.lookTouchId = t.identifier;
          this.lookLastX = t.clientX;
          this.lookLastY = t.clientY;
        },
        { passive: false }
      );

      lookZone.addEventListener(
        'touchmove',
        (e) => {
          e.preventDefault();
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === this.lookTouchId) {
              this.touchLookAccumX += t.clientX - this.lookLastX;
              this.touchLookAccumY += t.clientY - this.lookLastY;
              this.lookLastX = t.clientX;
              this.lookLastY = t.clientY;
            }
          }
        },
        { passive: false }
      );

      const endLook = (e: TouchEvent) => {
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === this.lookTouchId) {
            this.lookTouchId = null;
          }
        }
      };
      lookZone.addEventListener('touchend', endLook);
      lookZone.addEventListener('touchcancel', endLook);
    }

    const bindHoldBtn = (id: string, onDown: () => void, onUp: () => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.callbacks.onAudioUnlock();
          el.classList.add('pressed');
          onDown();
        },
        { passive: false }
      );
      const release = (e: TouchEvent) => {
        e.preventDefault();
        el.classList.remove('pressed');
        onUp();
      };
      el.addEventListener('touchend', release, { passive: false });
      el.addEventListener('touchcancel', release, { passive: false });
    };

    bindHoldBtn(
      'mbtn-fire',
      () => {
        this.touchFire = true;
        this.touchFireJustPressed = true;
      },
      () => {
        this.touchFire = false;
      }
    );

    const aimBtn = document.getElementById('mbtn-aim');
    if (aimBtn) {
      aimBtn.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.callbacks.onAudioUnlock();
          this.touchAds = !this.touchAds;
          aimBtn.classList.toggle('active', this.touchAds);
        },
        { passive: false }
      );
    }

    bindHoldBtn(
      'mbtn-jump',
      () => {
        this.touchJump = true;
        this.touchJumpJustPressed = true;
      },
      () => {
        this.touchJump = false;
      }
    );

    // Combined Sprint / Slide mobile button: press triggers slide when moving & off cooldown, hold sprints
    bindHoldBtn(
      'mbtn-sprint',
      () => {
        this.touchSprint = true;
        this.touchSprintJustPressed = true;
      },
      () => {
        this.touchSprint = false;
      }
    );

    const crouchBtn = document.getElementById('mbtn-crouch');
    if (crouchBtn) {
      crouchBtn.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.touchCrouch = !this.touchCrouch;
          this.touchCrouchJustPressed = true;
          crouchBtn.classList.toggle('active', this.touchCrouch);
        },
        { passive: false }
      );
    }

    const reloadBtn = document.getElementById('mbtn-reload');
    if (reloadBtn) {
      reloadBtn.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.touchReloadJustPressed = true;
        },
        { passive: false }
      );
    }

    const pauseBtn = document.getElementById('mbtn-pause');
    if (pauseBtn) {
      pauseBtn.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.touchPauseJustPressed = true;
        },
        { passive: false }
      );
      pauseBtn.addEventListener('click', () => {
        this.touchPauseJustPressed = true;
      });
    }

    document.querySelectorAll<HTMLElement>('.slot-chip').forEach((chip) => {
      const slot = parseInt(chip.dataset.slot ?? '0', 10);
      chip.addEventListener('click', () => {
        this.callbacks.onSelectWeaponSlot(slot);
      });
      chip.addEventListener(
        'touchstart',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.callbacks.onSelectWeaponSlot(slot);
        },
        { passive: false }
      );
    });
  }

  private updateJoy(cx: number, cy: number, maxR: number, thumb: HTMLElement): void {
    let dx = cx - this.joyOriginX;
    let dy = cy - this.joyOriginY;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    this.joyX = dx / maxR;
    this.joyY = dy / maxR;
    thumb.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
  }

  public resetTransientTouch(): void {
    this.touchFire = false;
    this.touchAds = false;
    this.touchJump = false;
    this.touchJumpJustPressed = false;
    this.touchCrouch = false;
    this.touchSprint = false;
    this.touchSprintJustPressed = false;
    this.joyX = 0;
    this.joyY = 0;
    document.getElementById('mbtn-aim')?.classList.remove('active');
    document.getElementById('mbtn-crouch')?.classList.remove('active');
    document.getElementById('mbtn-sprint')?.classList.remove('active', 'pressed');
  }

  public poll(
    dt: number,
    inGameplay: boolean,
    opts: {
      controllerSens: number;
      controllerDeadzone: number;
      touchSens: number;
    }
  ): CombinedInputState {
    const out: CombinedInputState = {
      moveX: this.joyX,
      moveZ: this.joyY,
      lookDeltaX: this.touchLookAccumX * 0.0048 * opts.touchSens,
      lookDeltaY: this.touchLookAccumY * 0.0042 * opts.touchSens,
      jump: this.touchJump,
      jumpJustPressed: this.touchJumpJustPressed,
      sprint: this.touchSprint || (this.joyY < -0.88 && Math.abs(this.joyX) < 0.45),
      sprintJustPressed: this.touchSprintJustPressed,
      crouch: this.touchCrouch,
      crouchJustPressed: this.touchCrouchJustPressed,
      fire: this.touchFire,
      fireJustPressed: this.touchFireJustPressed,
      ads: this.touchAds,
      reloadJustPressed: this.touchReloadJustPressed,
      weaponNextJustPressed: false,
      weaponPrevJustPressed: false,
      pauseJustPressed: this.touchPauseJustPressed,
      scoreboardHeld: false,
    };

    // Phone controller right stick: apply the last stick vector as a rate for
    // a short window so look keeps turning between messages and survives
    // delayed/bursted delivery. The pad sends zero on release, which stops it.
    // A short smoothing pass removes the stepwise feel of 20-30 Hz messages.
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const live = this.externalLookAt && nowMs - this.externalLookAt < 600;
    const targetX = live ? this.externalLookX : 0;
    const targetY = live ? this.externalLookY : 0;
    // Ramp in gently, but drop fast when the thumb releases so the camera
    // stops with the stick instead of drifting after it.
    const targetMag = Math.abs(targetX) + Math.abs(targetY);
    const currentMag = Math.abs(this.externalLookSmoothX) + Math.abs(this.externalLookSmoothY);
    const blend = Math.min(1, dt * (targetMag >= currentMag ? 22 : 34));
    this.externalLookSmoothX += (targetX - this.externalLookSmoothX) * blend;
    this.externalLookSmoothY += (targetY - this.externalLookSmoothY) * blend;
    if (Math.abs(this.externalLookSmoothX) > 0.001 || Math.abs(this.externalLookSmoothY) > 0.001) {
      out.lookDeltaX += this.externalLookSmoothX * 2.1 * opts.touchSens * dt;
      out.lookDeltaY += this.externalLookSmoothY * 1.7 * opts.touchSens * dt;
    }

    // Consume one-shot touch flags
    this.touchLookAccumX = 0;
    this.touchLookAccumY = 0;
    this.touchFireJustPressed = false;
    this.touchJumpJustPressed = false;
    this.touchSprintJustPressed = false;
    this.touchCrouchJustPressed = false;
    this.touchReloadJustPressed = false;
    this.touchPauseJustPressed = false;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads[0] ?? pads[1] ?? pads[2] ?? pads[3] ?? null;
    if (!gp) {
      this.prevBtns = [];
      return out;
    }

    if (!this.controllerConnected) {
      this.controllerConnected = true;
      this.controllerName = gp.id.slice(0, 32);
      this.callbacks.onControllerChange(true, this.controllerName);
    }

    const dz = (v: number) => {
      const abs = Math.abs(v);
      if (abs < opts.controllerDeadzone) return 0;
      const scaled = (abs - opts.controllerDeadzone) / (1 - opts.controllerDeadzone);
      return Math.sign(v) * scaled;
    };

    const btn = (idx: number) => Boolean(gp.buttons[idx]?.pressed);
    const justPressed = (idx: number) => btn(idx) && !this.prevBtns[idx];

    if (inGameplay) {
      const lx = dz(gp.axes[0] ?? 0);
      const ly = dz(gp.axes[1] ?? 0);
      if (Math.abs(lx) > Math.abs(out.moveX)) out.moveX = lx;
      if (Math.abs(ly) > Math.abs(out.moveZ)) out.moveZ = ly;

      const rx = dz(gp.axes[2] ?? 0);
      const ry = dz(gp.axes[3] ?? 0);
      if (rx !== 0 || ry !== 0) {
        out.lookDeltaX += rx * dt * 2.6 * opts.controllerSens;
        out.lookDeltaY += ry * dt * 2.0 * opts.controllerSens;
      }

      if (btn(0)) out.jump = true;
      if (justPressed(0)) out.jumpJustPressed = true;
      if (btn(1)) out.crouch = true;
      if (justPressed(1)) out.crouchJustPressed = true;
      if (justPressed(2)) out.reloadJustPressed = true;
      if (justPressed(3) || justPressed(5)) out.weaponNextJustPressed = true;
      if (justPressed(4)) out.weaponPrevJustPressed = true;
      if (btn(6)) out.ads = true;
      if (btn(7)) out.fire = true;
      if (justPressed(7)) out.fireJustPressed = true;
      if (btn(8)) out.scoreboardHeld = true;
      if (justPressed(9)) out.pauseJustPressed = true;
      if (btn(10)) out.sprint = true;
      if (justPressed(10)) out.sprintJustPressed = true;
    } else {
      // Menu navigation via D-pad / Left Stick + A confirm + B back
      this.menuNavCooldown = Math.max(0, this.menuNavCooldown - dt);
      const navY = (btn(12) ? -1 : btn(13) ? 1 : 0) || (Math.abs(gp.axes[1] ?? 0) > 0.55 ? Math.sign(gp.axes[1]) : 0);
      const navX = (btn(14) ? -1 : btn(15) ? 1 : 0) || (Math.abs(gp.axes[0] ?? 0) > 0.55 ? Math.sign(gp.axes[0]) : 0);

      if ((navY !== 0 || navX !== 0) && this.menuNavCooldown <= 0) {
        this.moveMenuFocus(navY !== 0 ? navY : navX);
        this.menuNavCooldown = 0.2;
      }
      if (justPressed(0)) {
        const active = document.activeElement as HTMLElement | null;
        if (active && typeof active.click === 'function') {
          active.click();
        }
      }
      if (justPressed(1)) {
        this.callbacks.onMenuBack();
      }
    }

    this.prevBtns = gp.buttons.map((b) => Boolean(b.pressed));
    return out;
  }

  private moveMenuFocus(dir: number): void {
    const activeScreen = document.querySelector<HTMLElement>('.screen.active');
    if (!activeScreen) return;
    const focusables = Array.from(
      activeScreen.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled)')
    ).filter((el) => el.offsetParent !== null);
    if (focusables.length === 0) return;

    const currentIdx = focusables.indexOf(document.activeElement as HTMLElement);
    const nextIdx =
      currentIdx === -1
        ? 0
        : (currentIdx + (dir > 0 ? 1 : -1) + focusables.length) % focusables.length;
    focusables[nextIdx].focus();
  }
}

export type SfxKey =
  | 'ar'
  | 'shotgun'
  | 'smg'
  | 'sniper'
  | 'reload'
  | 'step'
  | 'slide'
  | 'hit'
  | 'headshot'
  | 'kill'
  | 'ui'
  | 'spin_tick'
  | 'reward';

const SFX_FILES: Record<SfxKey, string> = {
  ar: 'assets/audio/sfx_ar.wav',
  shotgun: 'assets/audio/sfx_shotgun.wav',
  smg: 'assets/audio/sfx_smg.wav',
  sniper: 'assets/audio/sfx_sniper.wav',
  reload: 'assets/audio/sfx_reload.wav',
  step: 'assets/audio/sfx_step.wav',
  slide: 'assets/audio/sfx_slide.wav',
  hit: 'assets/audio/sfx_hit.wav',
  headshot: 'assets/audio/sfx_headshot.wav',
  kill: 'assets/audio/sfx_kill.wav',
  ui: 'assets/audio/sfx_ui.wav',
  spin_tick: 'assets/audio/sfx_spin_tick.wav',
  reward: 'assets/audio/sfx_reward.wav',
};

export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private buffers = new Map<SfxKey, AudioBuffer>();
  private bgmEl: HTMLAudioElement | null = null;
  private sfxVolume = 0.75;
  private musicVolume = 0.35;
  private unlocked = false;
  private loadingStarted = false;

  public setVolume(v: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, v));
    if (this.masterGain) this.masterGain.gain.value = this.sfxVolume;
  }

  public setMusicVolume(v: number): void {
    this.musicVolume = Math.max(0, Math.min(1, v));
    if (this.bgmEl) this.bgmEl.volume = this.musicVolume * 0.45;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.sfxVolume;
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.loadingStarted) {
      this.loadingStarted = true;
      void this.preloadAll();
    }
    if (!this.unlocked) {
      this.unlocked = true;
      this.startBgm();
    }
  }

  private async preloadAll(): Promise<void> {
    if (!this.ctx) return;
    const entries = Object.entries(SFX_FILES) as [SfxKey, string][];
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const resp = await fetch(url);
          if (!resp.ok) return;
          const arr = await resp.arrayBuffer();
          if (this.ctx) {
            const decoded = await this.ctx.decodeAudioData(arr);
            this.buffers.set(key, decoded);
          }
        } catch {
          // ignore offline decode errors
        }
      })
    );
  }

  private startBgm(): void {
    if (this.bgmEl) return;
    try {
      const audio = new Audio('assets/audio/bgm_cartel.mp3');
      audio.loop = true;
      audio.volume = this.musicVolume * 0.45;
      audio.play().catch(() => {});
      this.bgmEl = audio;
    } catch {
      // ignore
    }
  }

  public play(key: SfxKey, gainScale = 1.0, pitchJitter = 0.06): void {
    if (!this.ctx || !this.masterGain || this.sfxVolume <= 0.001) return;
    const buf = this.buffers.get(key);
    if (!buf) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 1.0 + (Math.random() * 2 - 1) * pitchJitter;
      const g = this.ctx.createGain();
      g.gain.value = gainScale;
      src.connect(g);
      g.connect(this.masterGain);
      src.start();
    } catch {
      // ignore
    }
  }
}

/* Web Audio port of GameAudio.gd — loads public/audio/<name>.ogg, missing files ignored */

const FILES = {
  music: "music_loop",
  engine: "engine_loop",
  wind: "wind_loop",
  takeoff: "takeoff",
  explosion: "explosion",
  cashout: "cashout",
  bet: "bet",
  tick: "tick",
  click: "click",
  go: "go",
  milestone: "milestone",
  lose: "lose",
};

const LOOPS = new Set(["music", "engine", "wind"]);
const DIR = "/audio/";
const MAX_M = 25.0;
const MUSIC_BASE = 0.35;
const ENGINE_BASE = 0.4;

class GameAudio {
  constructor() {
    this.musicOn = true;
    this.sfxOn = true;
    this._ctx = null;
    this._buffers = {};
    this._sources = {};
    this._gains = {};
    this._phase = 0;
    this._flying = false;
    this._mult = 1;
    this._flightT = 0;
    this._lastTick = -1;
    this._duckT = 0;
    this._loseT = 0;
    this._unlocked = false;
    this._loadSettings();
  }

  async unlock() {
    if (this._unlocked) return;
    try {
      const ctx = this._ensureCtx();
      if (ctx.state === "suspended") await ctx.resume();
      this._unlocked = true;
      await this._preload();
      if (this.musicOn) this._startMusic();
    } catch (_) {}
  }

  _ensureCtx() {
    if (!this._ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this._ctx = new AC();
    }
    return this._ctx;
  }

  async _preload() {
    const ctx = this._ensureCtx();
    const keys = Object.keys(FILES);
    await Promise.all(
      keys.map(async (key) => {
        const name = FILES[key];
        try {
          const res = await fetch(DIR + name + ".ogg");
          if (!res.ok) return;
          const ab = await res.arrayBuffer();
          this._buffers[key] = await ctx.decodeAudioData(ab);
        } catch (_) {
          /* missing file — ignore */
        }
      })
    );
  }

  _loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem("audio") || "{}");
      if (typeof s.musicOn === "boolean") this.musicOn = s.musicOn;
      if (typeof s.sfxOn === "boolean") this.sfxOn = s.sfxOn;
    } catch (_) {}
  }

  _saveSettings() {
    localStorage.setItem(
      "audio",
      JSON.stringify({ musicOn: this.musicOn, sfxOn: this.sfxOn })
    );
  }

  isMusicEnabled() {
    return this.musicOn;
  }
  isSfxEnabled() {
    return this.sfxOn;
  }

  setMusicEnabled(b) {
    this.musicOn = !!b;
    this._saveSettings();
    if (b && this._unlocked) this._startMusic();
    else this._stopSource("music");
  }

  setSfxEnabled(b) {
    this.sfxOn = !!b;
    this._saveSettings();
    if (!b) {
      this._stopSource("engine");
      this._stopSource("wind");
    }
  }

  enterGame() {
    if (this._unlocked && this.musicOn) this._startMusic();
  }

  leaveGame() {
    this._phase = 0;
    this._endFlight();
    this._stopSource("music");
  }

  setPhase(p) {
    if (p === this._phase) return;
    const prev = this._phase;
    this._phase = p;
    this._lastTick = -1;
    if (p === 1) this.play("go", 0.35);
    if (p === 2) this._beginFlight();
    else if (prev === 2) {
      if (p === 3) this.crash();
      else this._endFlight();
    }
  }

  setMultiplier(m) {
    this._mult = Math.max(1, m);
  }

  crash() {
    if (!this._flying) return;
    this._endFlight();
    this._duckT = 2.6;
    this.play("explosion", 0.8);
  }

  countdown(secsLeft) {
    const k = Math.ceil(secsLeft);
    if (k < 1 || k > 3 || k === this._lastTick) return;
    this._lastTick = k;
    this.play("tick", 0.35, k > 1 ? 1 : 1.5);
  }

  milestone(i) {
    this.play("milestone", 0.45, 1 + 0.07 * i);
  }

  cashout() {
    this.play("cashout", 0.6);
  }

  bet() {
    this.play("bet", 0.55);
  }

  click() {
    this.play("click", 0.3);
  }

  lose() {
    this._loseT = 0.9;
  }

  play(key, vol = 0.5, pitch = 1) {
    if (!this.sfxOn || !this._unlocked) return;
    const buf = this._buffers[key];
    if (!buf) return;
    const ctx = this._ensureCtx();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = pitch;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g);
    g.connect(ctx.destination);
    src.start();
  }

  _startMusic() {
    if (!this.musicOn || !this._unlocked) return;
    this._loop("music", MUSIC_BASE);
  }

  _beginFlight() {
    this._flying = true;
    this._flightT = 0;
    if (this.sfxOn) {
      this.play("takeoff", 0.7);
      this._loop("engine", 0.01);
      this._loop("wind", 0.01);
    }
  }

  _endFlight() {
    this._flying = false;
    this._stopSource("engine");
    this._stopSource("wind");
  }

  _loop(key, vol) {
    if (this._sources[key]) return;
    const buf = this._buffers[key];
    if (!buf) return;
    const ctx = this._ensureCtx();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g);
    g.connect(ctx.destination);
    src.start();
    this._sources[key] = src;
    this._gains[key] = g;
  }

  _stopSource(key) {
    try {
      if (this._sources[key]) {
        this._sources[key].stop();
      }
    } catch (_) {}
    delete this._sources[key];
    delete this._gains[key];
  }

  _norm(m) {
    return Math.min(1, Math.max(0, Math.log(Math.max(m, 1)) / Math.log(MAX_M)));
  }

  tick(delta) {
    if (!this._unlocked) return;
    delta = Math.min(delta, 0.1);
    if (this._duckT > 0) this._duckT -= delta;
    if (this._loseT > 0) {
      this._loseT -= delta;
      if (this._loseT <= 0) this.play("lose", 0.4);
    }
    if (this._flying) {
      this._flightT += delta;
      const n = this._norm(this._mult);
      const fade = Math.min(1, Math.max(0, (this._flightT - 0.7) / 1.8));
      if (this._gains.engine) {
        this._gains.engine.gain.value = Math.max(
          0.01,
          0.05 + (ENGINE_BASE + 0.3 * n) * fade
        );
        if (this._sources.engine)
          this._sources.engine.playbackRate.value = 0.85 + 0.85 * n;
      }
      if (this._gains.wind) {
        this._gains.wind.gain.value = Math.max(
          0.01,
          0.03 + (0.25 + 0.4 * n) * fade
        );
      }
    }
    if (this._gains.music) {
      let duck = this._flying ? 0.55 : 1;
      if (this._duckT > 0) duck = 0.2;
      this._gains.music.gain.value = MUSIC_BASE * duck * (this.musicOn ? 1 : 0);
    }
  }
}

export const audio = new GameAudio();

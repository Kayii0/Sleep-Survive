(function (root) {
  class DesertAudioEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.musicEnabled = true;
      this.musicTimer = null;
      this.stepIndex = 0;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    setMuted(muted) {
      this.muted = muted;
      if (muted) this.stopMusic();
      else if (this.musicEnabled) this.startMusic();
    }

    setMusicEnabled(enabled) {
      this.musicEnabled = enabled;
      if (enabled && !this.muted) this.startMusic();
      else this.stopMusic();
    }

    _tone(freq, dur, type = 'sine', gainVal = 0.12, slideTo = null, delay = 0) {
      if (this.muted) return;
      this.init();
      if (!this.ctx) return;

      const t = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
      }
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(gainVal, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    startMusic() {
      if (this.muted || !this.musicEnabled || this.musicTimer) return;
      this.init();
      // Gamme Hijaz / désertique en Ré (D, Eb, F#, G, A, Bb, C#)
      const scale = [146.83, 155.56, 185.0, 196.0, 220.0, 233.08, 277.18, 293.66];
      const pattern = [0, 4, 2, 1, 0, 5, 4, 2];

      this.musicTimer = setInterval(() => {
        if (this.muted || !this.musicEnabled || !this.ctx || this.ctx.state !== 'running') return;
        const idx = pattern[this.stepIndex % pattern.length];
        const freq = scale[idx];
        // Bass pulse every 2 steps
        if (this.stepIndex % 2 === 0) {
          this._tone(73.42, 0.28, 'triangle', 0.055, 65);
        }
        // Subtle desert synth arp
        if (this.stepIndex % 2 === 1 || Math.random() < 0.35) {
          this._tone(freq * 2, 0.24, 'sine', 0.032, freq * 1.98);
        }
        this.stepIndex++;
      }, 280);
    }

    stopMusic() {
      if (this.musicTimer) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
    }

    playLaser(weapon = 'STANDARD') {
      if (weapon === 'SOLAR') {
        this._tone(920, 0.16, 'sawtooth', 0.11, 180);
        this._tone(460, 0.18, 'square', 0.06, 110);
      } else if (weapon === 'RICOCHET') {
        this._tone(740, 0.12, 'triangle', 0.1, 1120);
      } else if (weapon === 'TRIPLE') {
        this._tone(620, 0.1, 'sawtooth', 0.08, 220);
        this._tone(780, 0.1, 'sine', 0.06, 260, 0.02);
      } else {
        this._tone(680, 0.09, 'sawtooth', 0.08, 190);
      }
    }

    playWallDestroy() {
      this._tone(180, 0.14, 'sawtooth', 0.14, 48);
      this._tone(110, 0.18, 'square', 0.09, 36, 0.03);
    }

    playWallClank() {
      this._tone(980, 0.08, 'square', 0.09, 620);
      this._tone(420, 0.12, 'triangle', 0.08, 290, 0.05);
    }

    playDoor(category) {
      if (category === 'positive' || category === 'weapon') {
        this._tone(440, 0.11, 'triangle', 0.11);
        this._tone(587.33, 0.12, 'triangle', 0.11, null, 0.07);
        this._tone(880, 0.18, 'sine', 0.12, null, 0.14);
      } else if (category === 'negative') {
        this._tone(240, 0.15, 'sawtooth', 0.11, 130);
        this._tone(160, 0.2, 'sawtooth', 0.11, 90, 0.1);
      } else {
        // Chaos / multi-stage
        this._tone(520, 0.12, 'square', 0.09, 260);
        this._tone(290, 0.14, 'sawtooth', 0.09, 760, 0.08);
      }
    }

    playSurpriseSound() {
      const notes = [311, 622, 466, 932, 370, 740];
      notes.forEach((n, i) => {
        this._tone(n, 0.09, i % 2 === 0 ? 'square' : 'sawtooth', 0.09, n * 1.15, i * 0.055);
      });
    }

    playSequenceCombo() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this._tone(f, 0.22, 'triangle', 0.13, null, i * 0.07);
      });
    }

    playTeleport() {
      this._tone(240, 0.25, 'sine', 0.12, 1280);
      this._tone(1280, 0.22, 'triangle', 0.09, 320, 0.12);
    }

    playHit() {
      this._tone(130, 0.16, 'sawtooth', 0.15, 52);
    }

    playExtracted() {
      [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => {
        this._tone(f, 0.26, 'triangle', 0.13, null, i * 0.08);
      });
    }
  }

  root.DesertAudio = new DesertAudioEngine();
})(window);

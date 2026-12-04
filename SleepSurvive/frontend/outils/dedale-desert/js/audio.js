// Synthétiseur audio libre de droits (Web Audio API 100 % procédural)
(function (global) {
  'use strict';

  class DedaleAudio {
    constructor() {
      this.enabled = true;
      this.ctx = null;
      this.ambientInterval = null;
    }

    ensureContext() {
      if (!this.enabled) return null;
      if (!this.ctx && typeof window !== 'undefined') {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setEnabled(val) {
      this.enabled = Boolean(val);
      if (!this.enabled) {
        this.stopAmbient();
      }
      return this.enabled;
    }

    tone({ freq = 440, endFreq = null, duration = 0.12, type = 'square', gain = 0.08, delay = 0 } = {}) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      amp.gain.setValueAtTime(gain, now);
      amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.01);
    }

    laser(variant = 'standard') {
      if (variant === 'triple') {
        this.tone({ freq: 880, endFreq: 260, duration: 0.11, type: 'sawtooth', gain: 0.06 });
        this.tone({ freq: 1120, endFreq: 340, duration: 0.09, type: 'triangle', gain: 0.05, delay: 0.02 });
      } else if (variant === 'pierce') {
        this.tone({ freq: 1240, endFreq: 160, duration: 0.18, type: 'sawtooth', gain: 0.07 });
      } else if (variant === 'ricochet') {
        this.tone({ freq: 640, endFreq: 980, duration: 0.1, type: 'square', gain: 0.05 });
      } else {
        this.tone({ freq: 760, endFreq: 210, duration: 0.11, type: 'square', gain: 0.055 });
      }
    }

    wallBreak() {
      this.tone({ freq: 190, endFreq: 55, duration: 0.18, type: 'sawtooth', gain: 0.09 });
      this.tone({ freq: 140, endFreq: 45, duration: 0.22, type: 'triangle', gain: 0.07, delay: 0.04 });
    }

    wallClang() {
      this.tone({ freq: 240, endFreq: 180, duration: 0.09, type: 'square', gain: 0.04 });
    }

    door(kind = 'bonus') {
      if (kind === 'surprise') {
        // Effet sonore surprenant décalé
        const notes = [330, 587, 293, 784, 220];
        notes.forEach((f, i) => this.tone({ freq: f, duration: 0.07, type: 'sawtooth', gain: 0.05, delay: i * 0.05 }));
      } else if (kind === 'combo') {
        [523, 659, 784, 1046].forEach((f, i) =>
          this.tone({ freq: f, duration: 0.13, type: 'triangle', gain: 0.07, delay: i * 0.07 })
        );
      } else if (kind === 'trap') {
        this.tone({ freq: 380, endFreq: 110, duration: 0.25, type: 'sawtooth', gain: 0.08 });
      } else if (kind === 'teleport') {
        this.tone({ freq: 260, endFreq: 1200, duration: 0.22, type: 'sine', gain: 0.07 });
      } else {
        this.tone({ freq: 520, endFreq: 780, duration: 0.14, type: 'triangle', gain: 0.06 });
      }
    }

    botHit() {
      this.tone({ freq: 320, endFreq: 90, duration: 0.15, type: 'square', gain: 0.07 });
    }

    playerHit() {
      this.tone({ freq: 160, endFreq: 65, duration: 0.22, type: 'sawtooth', gain: 0.09 });
    }

    heartbeat() {
      this.tone({ freq: 78, endFreq: 42, duration: 0.09, type: 'sine', gain: 0.06 });
    }

    lowO2() {
      this.tone({ freq: 920, duration: 0.06, type: 'sine', gain: 0.04 });
    }

    victory() {
      [440, 554, 659, 880].forEach((f, i) =>
        this.tone({ freq: f, duration: 0.16, type: 'triangle', gain: 0.075, delay: i * 0.09 })
      );
    }

    gameover() {
      [330, 277, 220, 146].forEach((f, i) =>
        this.tone({ freq: f, duration: 0.2, type: 'sawtooth', gain: 0.065, delay: i * 0.11 })
      );
    }

    startAmbient() {
      if (this.ambientInterval || !this.enabled || typeof window === 'undefined') return;
      let step = 0;
      const scale = [110, 130.81, 146.83, 164.81, 146.83, 130.81];
      this.ambientInterval = window.setInterval(() => {
        if (!this.enabled) return;
        const f = scale[step % scale.length];
        step++;
        this.tone({ freq: f, endFreq: f * 0.98, duration: 0.45, type: 'sine', gain: 0.018 });
      }, 650);
    }

    stopAmbient() {
      if (this.ambientInterval && typeof window !== 'undefined') {
        window.clearInterval(this.ambientInterval);
      }
      this.ambientInterval = null;
    }
  }

  global.DedaleAudio = DedaleAudio;
})(typeof window !== 'undefined' ? window : globalThis);

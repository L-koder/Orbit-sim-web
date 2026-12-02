/**
 * Procedural Web Audio API Sound Effects Engine
 * Synthesizes launch ignition, thruster burns, UI telemetry clicks,
 * stable-orbit chimes, escape alerts, and crash impacts with zero external assets.
 */
class SoundFX {
    constructor() {
        this.ctx = null;
        this.masterGain = null;
        this.noiseBuffer = null;
        this.muted = false;
        this.volume = 0.55;
        this.activeThrustNode = null;
    }

    ensureContext() {
        if (this.muted) return false;
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return false;
            this.ctx = new AudioCtx();
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = this.volume;
            this.masterGain.connect(this.ctx.destination);
            this.noiseBuffer = this._createNoiseBuffer(2.0);
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }
        return true;
    }

    setVolume(val) {
        this.volume = Math.max(0, Math.min(1, val));
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.setTargetAtTime(
                this.muted ? 0 : this.volume,
                this.ctx.currentTime,
                0.02
            );
        }
    }

    setMuted(muted) {
        this.muted = muted;
        if (muted) this.stopContinuousThrust();
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.setTargetAtTime(
                muted ? 0 : this.volume,
                this.ctx.currentTime,
                0.02
            );
        }
    }

    _createNoiseBuffer(durationSec) {
        const sampleRate = this.ctx.sampleRate;
        const length = Math.floor(sampleRate * durationSec);
        const buffer = this.ctx.createBuffer(1, length, sampleRate);
        const data = buffer.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < length; i++) {
            const white = Math.random() * 2 - 1;
            // Warm pink-ish rumble blend
            lastOut = (lastOut + 0.04 * white) / 1.04;
            data[i] = white * 0.45 + lastOut * 2.2;
        }
        return buffer;
    }

    /** Crisp UI telemetry click */
    playClick(freq = 680) {
        if (!this.ensureContext()) return;
        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.65, t + 0.045);

        gain.gain.setValueAtTime(0.08, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.055);
    }

    /** Rocket ignition & launch roar */
    playLaunch() {
        if (!this.ensureContext()) return;
        const t = this.ctx.currentTime;

        // Filtered noise roar
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(160, t);
        filter.frequency.exponentialRampToValueAtTime(1400, t + 0.35);
        filter.frequency.exponentialRampToValueAtTime(240, t + 1.35);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.55, t + 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 1.4);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        noise.start(t);
        noise.stop(t + 1.45);

        // Sub-bass ignition thump
        const sub = this.ctx.createOscillator();
        const subGain = this.ctx.createGain();
        sub.type = 'triangle';
        sub.frequency.setValueAtTime(95, t);
        sub.frequency.exponentialRampToValueAtTime(34, t + 0.6);

        subGain.gain.setValueAtTime(0.42, t);
        subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);

        sub.connect(subGain);
        subGain.connect(this.masterGain);
        sub.start(t);
        sub.stop(t + 0.7);
    }

    /** Short impulse thruster burst (for single-click delta-v burn) */
    playBurnImpulse(intensity = 1.0) {
        if (!this.ensureContext()) return;
        const t = this.ctx.currentTime;
        const dur = 0.22;

        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;

        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(750, t);
        bp.frequency.exponentialRampToValueAtTime(420, t + dur);
        bp.Q.value = 0.9;

        const gain = this.ctx.createGain();
        const amp = Math.min(0.45, 0.22 + intensity * 0.15);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(amp, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

        noise.connect(bp);
        bp.connect(gain);
        gain.connect(this.masterGain);
        noise.start(t);
        noise.stop(t + dur + 0.02);

        // Soft RCS solenoid thump
        const thump = this.ctx.createOscillator();
        const thumpGain = this.ctx.createGain();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(140, t);
        thump.frequency.exponentialRampToValueAtTime(55, t + 0.08);
        thumpGain.gain.setValueAtTime(0.18, t);
        thumpGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        thump.connect(thumpGain);
        thumpGain.connect(this.masterGain);
        thump.start(t);
        thump.stop(t + 0.1);
    }

    /** Continuous thruster hiss while holding burn key/button */
    startContinuousThrust() {
        if (!this.ensureContext() || this.activeThrustNode) return;
        const t = this.ctx.currentTime;

        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        noise.loop = true;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 620;
        filter.Q.value = 0.8;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.24, t + 0.06);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        noise.start(t);

        this.activeThrustNode = { noise, gain };
    }

    stopContinuousThrust() {
        if (!this.activeThrustNode || !this.ctx) return;
        const { noise, gain } = this.activeThrustNode;
        const t = this.ctx.currentTime;
        try {
            gain.gain.cancelScheduledValues(t);
            gain.gain.setValueAtTime(gain.gain.value, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
            noise.stop(t + 0.1);
        } catch (_) {}
        this.activeThrustNode = null;
    }

    /** Harmonic chime when achieving a closed orbit (Pe > 0, e < 1) */
    playOrbitAchieved() {
        if (!this.ensureContext()) return;
        const t = this.ctx.currentTime;
        const freqs = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
        freqs.forEach((f, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            const start = t + idx * 0.055;
            osc.type = 'sine';
            osc.frequency.setValueAtTime(f, start);

            gain.gain.setValueAtTime(0.001, start);
            gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);

            osc.connect(gain);
            gain.connect(this.masterGain);
            osc.start(start);
            osc.stop(start + 0.48);
        });
    }

    /** Rising telemetry sweep when reaching escape velocity */
    playEscapeVelocity() {
        if (!this.ensureContext()) return;
        const t = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(320, t);
        osc.frequency.exponentialRampToValueAtTime(980, t + 0.45);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.16, t + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.52);
    }

    /** Impact explosion when crashing into Earth */
    playCrash() {
        if (!this.ensureContext()) return;
        this.stopContinuousThrust();
        const t = this.ctx.currentTime;

        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;

        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(950, t);
        lp.frequency.exponentialRampToValueAtTime(85, t + 0.9);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.65, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 1.0);

        noise.connect(lp);
        lp.connect(gain);
        gain.connect(this.masterGain);
        noise.start(t);
        noise.stop(t + 1.05);

        // Low warning tone
        const warn = this.ctx.createOscillator();
        const warnGain = this.ctx.createGain();
        warn.type = 'sawtooth';
        warn.frequency.setValueAtTime(160, t);
        warn.frequency.exponentialRampToValueAtTime(48, t + 0.5);
        warnGain.gain.setValueAtTime(0.2, t);
        warnGain.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
        warn.connect(warnGain);
        warnGain.connect(this.masterGain);
        warn.start(t);
        warn.stop(t + 0.6);
    }
}

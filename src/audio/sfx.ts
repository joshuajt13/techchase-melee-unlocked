/* Zero-dependency Web Audio Melee-style SFX synthesizer (iOS/Android safe). */
let ctx: AudioContext | null = null;

function ensureCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
  }
  if (ctx.state === 'suspended') {
    void ctx.resume();
  }
  return ctx;
}

export function unlockAudio(): void {
  ensureCtx();
}

function tone(
  freqStart: number,
  freqEnd: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
  delay = 0
): void {
  const c = ensureCtx();
  if (!c) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, now);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(now);
  osc.stop(now + duration + 0.01);
}

export function playHitSfx(godlike: boolean): void {
  if (godlike) {
    tone(740, 1180, 0.09, 'triangle', 0.16, 0);
    tone(1180, 1560, 0.12, 'sine', 0.14, 0.045);
  } else {
    tone(520, 880, 0.085, 'triangle', 0.14, 0);
  }
}

export function playMissSfx(): void {
  tone(240, 130, 0.14, 'sawtooth', 0.12, 0);
}

export function playEarlySfx(): void {
  tone(330, 260, 0.09, 'square', 0.08, 0);
}

export function playTickSfx(): void {
  tone(660, 660, 0.035, 'sine', 0.06, 0);
}

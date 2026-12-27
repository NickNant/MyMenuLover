/**
 * Synthesizes a clear, continuous restaurant kitchen service bell alarm
 * using the Web Audio API (no external audio assets required).
 */

let audioCtx: AudioContext | null = null;
let alarmIntervalId: number | null = null;

function getOrCreateContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtxCtor =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtxCtor) return null;
  if (!audioCtx) {
    audioCtx = new AudioCtxCtor();
  }
  return audioCtx;
}

export async function unlockKitchenAudio(): Promise<boolean> {
  const ctx = getOrCreateContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === 'running';
}

export function isKitchenAudioUnlocked(): boolean {
  return Boolean(audioCtx && audioCtx.state === 'running');
}

function playBellTone(ctx: AudioContext, startTime: number, freq: number, duration: number, gainPeak: number) {
  const osc = ctx.createOscillator();
  const overtone = ctx.createOscillator();
  const gain = ctx.createGain();
  const overtoneGain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startTime);

  // Subtle metallic bell harmonic
  overtone.type = 'triangle';
  overtone.frequency.setValueAtTime(freq * 2, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(gainPeak, startTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  overtoneGain.gain.setValueAtTime(0.0001, startTime);
  overtoneGain.gain.exponentialRampToValueAtTime(gainPeak * 0.28, startTime + 0.01);
  overtoneGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.55);

  osc.connect(gain);
  overtone.connect(overtoneGain);
  overtoneGain.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  overtone.start(startTime);
  osc.stop(startTime + duration + 0.02);
  overtone.stop(startTime + duration + 0.02);
}

function playDoubleBell(ctx: AudioContext): void {
  const now = ctx.currentTime;
  playBellTone(ctx, now, 880, 0.42, 0.34);        // A5
  playBellTone(ctx, now + 0.19, 1174.66, 0.65, 0.4); // D6
}

/**
 * Plays a distinct double restaurant chime ("ติ๊ง-ต่อง").
 */
export function playKitchenChimeOnce(): void {
  const ctx = getOrCreateContext();
  if (!ctx) return;
  if (ctx.state === 'running') {
    playDoubleBell(ctx);
    return;
  }
  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') {
          playDoubleBell(ctx);
        }
      })
      .catch(() => {});
  }
}

/**
 * Continuously rings the kitchen bell every 1.6s until stopKitchenAlarmLoop() is called.
 */
export function startKitchenAlarmLoop(): void {
  if (alarmIntervalId !== null) return;
  playKitchenChimeOnce();
  alarmIntervalId = window.setInterval(() => {
    playKitchenChimeOnce();
  }, 1600);
}

export function stopKitchenAlarmLoop(): void {
  if (alarmIntervalId !== null) {
    window.clearInterval(alarmIntervalId);
    alarmIntervalId = null;
  }
}

export function isKitchenAlarmLooping(): boolean {
  return alarmIntervalId !== null;
}

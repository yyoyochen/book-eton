export const ScanAudio = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

export function playBeep(ctx: AudioContext) {
  if (ctx.state !== 'running') return;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  const at = ctx.currentTime;
  oscillator.type = 'square';
  oscillator.frequency.value = 2400;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.06, at + 0.005);
  gain.gain.setValueAtTime(0.06, at + 0.11);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(at);
  oscillator.stop(at + 0.13);
  return oscillator;
}

/** Start from the switch gesture and release the preview context after the tone. */
export async function previewScanSound() {
  if (!ScanAudio) return;
  let ctx: AudioContext | undefined;
  try {
    ctx = new ScanAudio();
    if (ctx.state !== 'running') await ctx.resume();
    const tone = playBeep(ctx);
    if (tone) await new Promise<void>(resolve => { tone.onended = () => resolve(); });
  } catch { /* Audio may be unavailable even when the browser exposes Web Audio. */ }
  finally { await ctx?.close().catch(() => {}); }
}

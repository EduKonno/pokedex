let audioCtx: AudioContext | null = null;
let currentCryAudio: HTMLAudioElement | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.08, delay = 0) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration);
}

export function playShutterSfx(enabled: boolean) {
  if (!enabled) return;
  playTone(980, 0.06, 'triangle', 0.1, 0);
  playTone(620, 0.08, 'square', 0.05, 0.04);
}

export function playScanMatchSfx(enabled: boolean) {
  if (!enabled) return;
  playTone(587.33, 0.1, 'triangle', 0.09, 0);
  playTone(880, 0.12, 'triangle', 0.09, 0.09);
  playTone(1174.66, 0.2, 'triangle', 0.1, 0.19);
}

export function playClickSfx(enabled: boolean) {
  if (!enabled) return;
  playTone(740, 0.045, 'square', 0.04, 0);
}

export function playErrorSfx(enabled: boolean) {
  if (!enabled) return;
  playTone(300, 0.12, 'sawtooth', 0.06, 0);
  playTone(210, 0.18, 'sawtooth', 0.06, 0.11);
}

export function playPokemonCry(cryUrl: string | null): Promise<void> {
  return new Promise((resolve) => {
    if (!cryUrl) {
      resolve();
      return;
    }
    try {
      if (currentCryAudio) {
        currentCryAudio.pause();
        currentCryAudio = null;
      }
      const audio = new Audio(cryUrl);
      audio.volume = 0.7;
      currentCryAudio = audio;
      audio.onended = () => resolve();
      audio.onerror = () => resolve();
      audio.play().catch(() => resolve());
    } catch {
      resolve();
    }
  });
}

export function stopPokedexSpeech() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function speakPokedexEntry(
  text: string,
  onStart?: () => void,
  onEnd?: () => void
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'pt-BR';
  utterance.rate = 1.04;
  utterance.pitch = 1.08;

  const voices = window.speechSynthesis.getVoices();
  const ptVoice =
    voices.find((v) => v.lang.toLowerCase().startsWith('pt-br')) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('pt'));
  if (ptVoice) {
    utterance.voice = ptVoice;
  }

  utterance.onstart = () => onStart?.();
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();

  window.speechSynthesis.speak(utterance);
  return true;
}

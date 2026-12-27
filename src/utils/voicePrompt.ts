/**
 * Cheerful Thai voice prompt helper using the browser Web Speech API.
 * Selects a Thai female voice when available and tunes pitch/rate for a bright, friendly tone.
 */

let voicesWarmed = false;

function getVoicesSafely(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  try {
    return window.speechSynthesis.getVoices() || [];
  } catch {
    return [];
  }
}

export function warmUpThaiVoice(): void {
  if (voicesWarmed || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  voicesWarmed = true;
  try {
    getVoicesSafely();
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', () => {
        getVoicesSafely();
      });
    }
  } catch {
    // Ignore unsupported environments
  }
}

function pickCheerfulThaiVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const thaiVoices = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith('th'));
  if (thaiVoices.length === 0) return null;

  const preferredFemaleHints = [
    'premwadee',
    'kanya',
    'narisa',
    'siri',
    'female',
    'natural',
    'google',
  ];

  for (const hint of preferredFemaleHints) {
    const match = thaiVoices.find((v) => v.name.toLowerCase().includes(hint));
    if (match) return match;
  }

  return thaiVoices[0];
}

export function speakThaiPrompt(text: string): void {
  if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    warmUpThaiVoice();
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'th-TH';
    utterance.pitch = 1.18;
    utterance.rate = 1.05;
    utterance.volume = 1;

    const voice = pickCheerfulThaiVoice(getVoicesSafely());
    if (voice) {
      utterance.voice = voice;
    }

    synth.speak(utterance);
  } catch {
    // Silently ignore if speech synthesis is blocked or unavailable
  }
}

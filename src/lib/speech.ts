let cachedVoice: SpeechSynthesisVoice | null | undefined;

function pickJapaneseVoice(): SpeechSynthesisVoice | null {
  if (cachedVoice !== undefined) return cachedVoice;
  if (typeof window === 'undefined' || !window.speechSynthesis) {
    cachedVoice = null;
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) {
    cachedVoice = null;
    return null;
  }
  const preferred = [
    'Google 日本語',
    'Kyoko',
    'Otoya',
    'Microsoft Nanami',
    'Microsoft Ayumi',
  ];
  const ja = voices.filter((voice) => voice.lang.toLowerCase().startsWith('ja'));
  cachedVoice =
    preferred.map((name) => ja.find((voice) => voice.name.includes(name))).find(Boolean) ??
    ja.find((voice) => voice.localService) ??
    ja[0] ??
    null;
  return cachedVoice;
}

if (typeof window !== 'undefined' && window.speechSynthesis) {
  window.speechSynthesis.addEventListener('voiceschanged', () => {
    cachedVoice = undefined;
    pickJapaneseVoice();
  });
}

export function speak(text: string): boolean {
  if (typeof window === 'undefined' || !window.speechSynthesis) return false;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'ja-JP';
  utterance.rate = 0.68;
  utterance.pitch = 1;
  const voice = pickJapaneseVoice();
  if (voice) utterance.voice = voice;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeaking(): void {
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
}

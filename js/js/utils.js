export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function formatDate(ms) {
  const d = new Date(ms);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${m}/${day} ${h}:${min}`;
}

export function formatDuration(sec) {
  const s = Math.max(0, Math.round(sec));
  const min = Math.floor(s / 60);
  const rem = s % 60;
  return min > 0 ? `${min}分${rem}秒` : `${rem}秒`;
}

export function normalizeText(str) {
  return String(str ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

// 和英の記述判定（"/" 区切りの別解にも対応）
export function checkEnglishAnswer(input, target) {
  const user = normalizeText(input);
  if (!user) return false;
  const candidates = String(target)
    .split('/')
    .map(normalizeText)
    .filter(Boolean);
  return candidates.includes(user);
}

// 英語音声の読み上げ（Web Speech API）
let speechRate = 1.0;

export function getSpeechRate() {
  return speechRate;
}

export function toggleSpeechRate() {
  speechRate = speechRate === 1.0 ? 0.75 : 1.0;
  return speechRate;
}

export function speakEnglish(text) {
  if (!('speechSynthesis' in window) || !text) return;
  window.speechSynthesis.cancel();
  const uttr = new SpeechSynthesisUtterance(text);
  uttr.lang = 'en-US';
  uttr.rate = speechRate;

  const voices = window.speechSynthesis.getVoices();
  const enVoice =
    voices.find((v) => v.lang === 'en-US') ||
    voices.find((v) => v.lang.startsWith('en'));
  if (enVoice) uttr.voice = enVoice;

  window.speechSynthesis.speak(uttr);
}

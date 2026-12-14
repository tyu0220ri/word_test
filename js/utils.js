export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// 複数品詞の改行を <br> に変換して表示
export function formatJaHtml(ja) {
  return escapeHtml(ja).replace(/\r?\n/g, '<br>');
}

// 4択ボタンなど1行で収めたい場合の表示
export function formatJaInline(ja) {
  return String(ja ?? '').replace(/\r?\n/g, ' / ');
}

export function importanceBadgeHtml(imp) {
  const level = [1, 2, 3].includes(Number(imp)) ? Number(imp) : 2;
  return `<span class="badge badge-imp${level}">重要${level}</span>`;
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
  if (!ms) return '-';
  const d = new Date(ms);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${m}/${day} ${h}:${min}`;
}

export function formatFullDate(ms) {
  if (!ms) return '記録なし';
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const w = ['日', '月', '火', '水', '木', '金', '土'][d.getDay()];
  return `${y}/${m}/${day}(${w}) ${h}:${min}`;
}

export function getTodayKey(ms = Date.now()) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDuration(sec) {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const min = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}時間${min}分`;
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

// 英語音声の読み上げ（iOS Safari対応）
let speechRate = 1.0;

export function getSpeechRate() {
  return speechRate;
}

export function toggleSpeechRate() {
  speechRate = speechRate === 1.0 ? 0.75 : 1.0;
  return speechRate;
}

function isIOS() {
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function speakEnglish(text) {
  if (!('speechSynthesis' in window) || !text) return;

  const synth = window.speechSynthesis;
  const runSpeak = () => {
    const uttr = new SpeechSynthesisUtterance(text);
    uttr.lang = 'en-US';
    uttr.rate = speechRate;

    // iOSはvoiceを手動指定すると無音になることがあるためlangのみ指定
    if (!isIOS()) {
      const voices = synth.getVoices();
      const enVoice =
        voices.find((v) => v.lang === 'en-US') ||
        voices.find((v) => v.lang.startsWith('en'));
      if (enVoice) uttr.voice = enVoice;
    }

    synth.speak(uttr);
  };

  if (synth.speaking || synth.pending) {
    synth.cancel();
    setTimeout(runSpeak, 60);
  } else {
    runSpeak();
  }
}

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

// 英語音声の読み上げ（MP3再生優先＋Web Speech APIフォールバック）
let speechRate = 1.0;
const audioUrlCache = new Map();
const sharedAudio = new Audio();
// iOS Safariでタップ直後の非同期再生を許可させるための極小無音WAV
const SILENT_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export function getSpeechRate() {
  return speechRate;
}

export function toggleSpeechRate() {
  speechRate = speechRate === 1.0 ? 0.75 : 1.0;
  return speechRate;
}

function fallbackSpeechSynthesis(text) {
  if (!('speechSynthesis' in window) || !text) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const uttr = new SpeechSynthesisUtterance(text);
  uttr.lang = 'en-US';
  uttr.rate = speechRate;
  synth.speak(uttr);
}

async function fetchPronunciationUrl(word) {
  const key = normalizeText(word);
  if (audioUrlCache.has(key)) {
    return audioUrlCache.get(key);
  }

  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(key)}`
    );
    if (!res.ok) {
      audioUrlCache.set(key, null);
      return null;
    }
    const data = await res.json();
    const audios = [];
    if (Array.isArray(data)) {
      data.forEach((entry) => {
        if (Array.isArray(entry.phonetics)) {
          entry.phonetics.forEach((p) => {
            if (p && typeof p.audio === 'string' && p.audio.trim()) {
              const raw = p.audio.trim();
              audios.push(raw.startsWith('//') ? `https:${raw}` : raw);
            }
          });
        }
      });
    }

    // アメリカ英語音声があれば優先し、無ければ最初の有効な音声を使用
    const picked =
      audios.find((u) => /[-_]us[-_.]/i.test(u)) || audios[0] || null;
    audioUrlCache.set(key, picked);
    return picked;
  } catch {
    return null;
  }
}

export async function speakEnglish(text) {
  if (!text) return;
  const key = normalizeText(text);

  sharedAudio.pause();
  sharedAudio.currentTime = 0;

  // キャッシュ済みの場合は同期的に即再生
  if (audioUrlCache.has(key)) {
    const cachedUrl = audioUrlCache.get(key);
    if (cachedUrl) {
      sharedAudio.src = cachedUrl;
      sharedAudio.playbackRate = speechRate;
      sharedAudio.play().catch(() => fallbackSpeechSynthesis(text));
    } else {
      fallbackSpeechSynthesis(text);
    }
    return;
  }

  // 初回取得時：タップの同期イベント内で無音を再生してiOSの再生制限を解除
  try {
    sharedAudio.src = SILENT_WAV;
    await sharedAudio.play();
  } catch {
    // 無視して続行
  }

  const url = await fetchPronunciationUrl(key);
  if (url) {
    sharedAudio.src = url;
    sharedAudio.playbackRate = speechRate;
    sharedAudio.play().catch(() => fallbackSpeechSynthesis(text));
  } else {
    fallbackSpeechSynthesis(text);
  }
}

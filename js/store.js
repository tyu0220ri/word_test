import { GAS_URL, CSV_PATH, STORAGE_KEY, MAX_HISTORY } from './config.js';
import { normalizeText } from './utils.js';

// word.csv が見つからない場合のフォールバック用サンプル
const SAMPLE_WORDS = [
  ['1', 'achieve', '達成する', '英和'],
  ['2', 'benefit', '利益、恩恵', '英和'],
  ['3', 'consider', 'よく考える、みなす', '英和'],
  ['4', 'develop', '発達させる、開発する', '英和'],
  ['5', 'environment', '環境', '英和'],
  ['6', 'feature', '特徴、特集する', '英和'],
  ['7', 'improve', '改善する、向上させる', '英和'],
  ['8', 'maintain', '維持する、主張する', '英和'],
  ['9', 'provide', '提供する、与える', '英和'],
  ['10', 'require', '必要とする、要求する', '英和'],
  ['11', 'accept', '受け入れる', '和英'],
  ['12', 'create', '作り出す、創造する', '和英'],
  ['13', 'decide', '決める、決心する', '和英'],
  ['14', 'explain', '説明する', '和英'],
  ['15', 'follow', '従う、ついて行く', '和英'],
  ['16', 'include', '含む', '和英'],
  ['17', 'prepare', '準備する', '和英'],
  ['18', 'protect', '保護する、守る', '和英'],
  ['19', 'reduce', '減らす、縮小する', '和英'],
  ['20', 'support', '支える、応援する', '和英'],
];

const listeners = new Set();
let saveTimer = null;

export const store = {
  words: [],
  wordMap: new Map(),
  isSample: false,
  syncStatus: GAS_URL ? 'loading' : 'local',
  data: {
    starred: [],
    mistakes: {},
    history: [],
    updatedAt: 0,
  },
};

export function subscribeStore(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  listeners.forEach((fn) => fn(store));
}

function makeWordKey(dir, en) {
  return `${dir}:${normalizeText(en)}`;
}

// RFC4180準拠のシンプルなCSVパーサー
function parseCsvText(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuote = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuote) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuote = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuote = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function decodeBuffer(buffer) {
  const bytes = new Uint8Array(buffer);
  // UTF-8 BOM付き
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  // まずUTF-8(fatal)で試し、失敗したらShift-JIS
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('shift_jis').decode(bytes);
  }
}

function buildWords(rows) {
  const result = [];
  rows.forEach((cols, idx) => {
    if (cols.length < 3) return;
    const no = String(cols[0] ?? '').trim();
    const en = String(cols[1] ?? '').trim();
    const ja = String(cols[2] ?? '').trim();
    const rawDir = String(cols[3] ?? '英和').trim();

    if (!en || !ja) return;
    // 1行目のヘッダー判定
    if (idx === 0 && (no.includes('番号') || en.toLowerCase() === 'english' || en.includes('英語'))) {
      return;
    }

    const dir = rawDir.includes('和英') ? 'je' : 'ej';
    const key = makeWordKey(dir, en);
    result.push({
      no: no || String(result.length + 1),
      en,
      ja,
      dir,
      dirLabel: dir === 'je' ? '和英' : '英和',
      key,
    });
  });
  return result;
}

function normalizeData(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  return {
    starred: Array.isArray(obj.starred) ? [...new Set(obj.starred)] : [],
    mistakes: obj.mistakes && typeof obj.mistakes === 'object' ? { ...obj.mistakes } : {},
    history: Array.isArray(obj.history) ? obj.history.slice(0, MAX_HISTORY) : [],
    updatedAt: Number(obj.updatedAt) || 0,
  };
}

function loadLocalData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      store.data = normalizeData(JSON.parse(raw));
    }
  } catch {
    // 無視して初期値を使用
  }
}

function saveLocalData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store.data));
  } catch {
    // 容量制限等は無視
  }
}

async function fetchFromGas() {
  if (!GAS_URL) return;
  store.syncStatus = 'loading';
  notify();

  try {
    const res = await fetch(GAS_URL, { method: 'GET', cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const remote = normalizeData(await res.json());

    const remoteHasData =
      remote.starred.length > 0 ||
      Object.keys(remote.mistakes).length > 0 ||
      remote.history.length > 0;

    // GAS側にデータがあり、ローカルより新しい（または初回）なら反映
    if (remoteHasData && remote.updatedAt >= store.data.updatedAt) {
      store.data = remote;
      saveLocalData();
    } else if (store.data.updatedAt > remote.updatedAt) {
      // ローカルの方が新しければGASへ送る
      await pushToGas();
    }
    store.syncStatus = 'synced';
  } catch (err) {
    console.error('GAS読み込み失敗:', err);
    store.syncStatus = 'error';
  }
  notify();
}

async function pushToGas() {
  if (!GAS_URL) return;
  store.syncStatus = 'saving';
  notify();

  try {
    const res = await fetch(GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(store.data),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    store.syncStatus = 'synced';
  } catch (err) {
    console.error('GAS保存失敗:', err);
    store.syncStatus = 'error';
  }
  notify();
}

function commitData(immediate = false) {
  store.data.updatedAt = Date.now();
  saveLocalData();
  notify();

  if (!GAS_URL) return;
  clearTimeout(saveTimer);

  if (immediate) {
    pushToGas();
  } else {
    store.syncStatus = 'saving';
    notify();
    saveTimer = setTimeout(() => {
      pushToGas();
    }, 800);
  }
}

// 初期化（CSV読み込み＋ローカル復元＋GAS同期）
export async function initStore() {
  loadLocalData();

  try {
    const res = await fetch(CSV_PATH, { cache: 'no-store' });
    if (!res.ok) throw new Error(`CSV HTTP ${res.status}`);
    const text = decodeBuffer(await res.arrayBuffer());
    const parsed = buildWords(parseCsvText(text));
    if (parsed.length === 0) throw new Error('CSVが空です');
    store.words = parsed;
    store.isSample = false;
  } catch {
    store.words = buildWords(SAMPLE_WORDS);
    store.isSample = true;
  }

  store.wordMap = new Map(store.words.map((w) => [w.key, w]));
  notify();

  // GAS同期は画面表示を止めずに裏で実行
  if (GAS_URL) {
    fetchFromGas();
  }
}

// 操作用ヘルパー
export function getWordByKey(key) {
  return store.wordMap.get(key) || null;
}

export function isStarred(key) {
  return store.data.starred.includes(key);
}

export function toggleStar(key) {
  const idx = store.data.starred.indexOf(key);
  if (idx >= 0) {
    store.data.starred.splice(idx, 1);
  } else {
    store.data.starred.push(key);
  }
  commitData(false);
  return idx < 0;
}

export function addStars(keys) {
  let changed = false;
  keys.forEach((k) => {
    if (!store.data.starred.includes(k)) {
      store.data.starred.push(k);
      changed = true;
    }
  });
  if (changed) commitData(true);
}

export function getMistakeCount(key) {
  return Number(store.data.mistakes[key]) || 0;
}

export function recordMistake(key) {
  store.data.mistakes[key] = getMistakeCount(key) + 1;
  commitData(false);
}

export function recordTestResult({ label, dir, total, correct, durationSec, wrongKeys }) {
  wrongKeys.forEach((k) => {
    store.data.mistakes[k] = getMistakeCount(k) + 1;
  });

  store.data.history.unshift({
    id: Date.now(),
    date: Date.now(),
    label,
    dir,
    total,
    correct,
    durationSec: Math.round(durationSec),
    wrongKeys: [...wrongKeys],
  });

  if (store.data.history.length > MAX_HISTORY) {
    store.data.history.length = MAX_HISTORY;
  }

  commitData(true);
}

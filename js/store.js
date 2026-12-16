import { GAS_URL, CSV_PATH, STORAGE_KEY, MAX_HISTORY } from './config.js';
import { normalizeText, getTodayKey } from './utils.js';

const SAMPLE_WORDS = [
  ['1', 'achieve', '[動]達成する', '英和', '3'],
  ['2', 'benefit', '[名]利益、恩恵', '英和', '3'],
  ['3', 'consider', '[動]よく考える、みなす', '英和', '3'],
  ['4', 'develop', '[動]発達させる、開発する', '英和', '3'],
  ['5', 'environment', '[名]環境', '英和', '3'],
  ['6', 'accept', '[動]受け入れる', '和英', '3'],
  ['7', 'create', '[動]作り出す、創造する', '和英', '3'],
  ['8', 'decide', '[動]決める、決心する', '和英', '2'],
  ['9', 'prepare', '[動]準備する', '和英', '2'],
  ['10', 'reduce', '[動]減らす、縮小する', '和英', '3'],
];

const listeners = new Set();
let saveTimer = null;
let hasPendingSave = false;

export const store = {
  words: [],
  wordMap: new Map(),
  isSample: false,
  syncStatus: GAS_URL ? 'loading' : 'local',
  data: {
    starred: [],
    mistakes: {},
    history: [],
    qaCount: 0,
    qaTimeSec: 0,
    vocabTimeSec: 0,
    dailyLogs: {},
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
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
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
    const rawImp = Number(String(cols[4] ?? '').trim());

    if (!en || !ja) return;
    if (idx === 0 && (no.includes('番号') || en.toLowerCase() === 'english' || en.includes('英語'))) {
      return;
    }

    const dir = rawDir.includes('和英') ? 'je' : 'ej';
    const imp = [1, 2, 3].includes(rawImp) ? rawImp : 2;
    const key = makeWordKey(dir, en);

    result.push({
      no: no || String(result.length + 1),
      en,
      ja,
      dir,
      dirLabel: dir === 'je' ? '和英' : '英和',
      imp,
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
    qaCount: Number(obj.qaCount) || 0,
    qaTimeSec: Number(obj.qaTimeSec) || 0,
    vocabTimeSec: Number(obj.vocabTimeSec) || 0,
    dailyLogs: obj.dailyLogs && typeof obj.dailyLogs === 'object' ? { ...obj.dailyLogs } : {},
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
    // 無視
  }
}

function saveLocalData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store.data));
  } catch {
    // 無視
  }
}

export async function forcePullFromGas() {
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
      remote.history.length > 0 ||
      remote.qaCount > 0 ||
      remote.vocabTimeSec > 0;

    if (remoteHasData && remote.updatedAt >= store.data.updatedAt) {
      store.data = remote;
      saveLocalData();
    } else if (store.data.updatedAt > remote.updatedAt) {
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
  hasPendingSave = false;
  store.syncStatus = 'saving';
  notify();

  try {
    const res = await fetch(GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(store.data),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();

    if (json && json.status === 'ok' && json.data) {
      store.data = normalizeData(json.data);
      saveLocalData();
    }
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
    hasPendingSave = true;
    store.syncStatus = 'saving';
    notify();
    saveTimer = setTimeout(() => {
      pushToGas();
    }, 1500);
  }
}

document.addEventListener('visibilitychange', () => {
  if (!GAS_URL) return;
  if (document.visibilityState === 'hidden' && hasPendingSave) {
    clearTimeout(saveTimer);
    pushToGas();
  } else if (document.visibilityState === 'visible' && !hasPendingSave) {
    forcePullFromGas();
  }
});

function addDailyLog({ tests = 0, qa = 0, vocabSec = 0, sec = 0 }) {
  const today = getTodayKey();
  const prev = store.data.dailyLogs[today] || { tests: 0, qa: 0, vocabSec: 0, sec: 0 };
  store.data.dailyLogs[today] = {
    tests: (Number(prev.tests) || 0) + tests,
    qa: (Number(prev.qa) || 0) + qa,
    vocabSec: Math.round((Number(prev.vocabSec) || 0) + vocabSec),
    sec: Math.round((Number(prev.sec) || 0) + sec),
  };
}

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

  if (GAS_URL) {
    forcePullFromGas();
  }
}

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

export function recordQaAnswer(key, isCorrect, elapsedSec = 5) {
  const sec = Math.min(60, Math.max(1, Math.round(elapsedSec)));
  store.data.qaCount += 1;
  store.data.qaTimeSec += sec;
  addDailyLog({ qa: 1, sec });

  if (!isCorrect) {
    store.data.mistakes[key] = getMistakeCount(key) + 1;
  }
  commitData(false);
}

export function recordVocabTime(sec, shouldSync = false) {
  const s = Math.round(sec);
  if (s > 0) {
    store.data.vocabTimeSec += s;
    addDailyLog({ vocabSec: s, sec: s });
    store.data.updatedAt = Date.now();
    saveLocalData();
  }
  if (shouldSync && GAS_URL) {
    clearTimeout(saveTimer);
    pushToGas();
  }
}

export function recordTestResult({ label, dir, total, correct, durationSec, wrongKeys }) {
  const sec = Math.round(durationSec);
  wrongKeys.forEach((k) => {
    store.data.mistakes[k] = getMistakeCount(k) + 1;
  });

  addDailyLog({ tests: 1, sec });

  store.data.history.unshift({
    id: Date.now(),
    date: Date.now(),
    label,
    dir,
    total,
    correct,
    durationSec: sec,
    wrongKeys: [...wrongKeys],
  });

  if (store.data.history.length > MAX_HISTORY) {
    store.data.history.length = MAX_HISTORY;
  }

  commitData(true);
}

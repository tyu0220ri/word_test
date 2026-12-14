import { store, initStore, subscribeStore, recordVocabTime } from './store.js';
import { toggleSpeechRate } from './utils.js';
import { renderHome } from './home.js';
import { renderQA, renderTestMenu, renderTest } from './quiz.js';
import { renderVocab } from './vocab.js';
import { renderAdmin } from './admin.js';

const appEl = document.getElementById('app');
const titleEl = document.getElementById('header-title');
const syncBadgeEl = document.getElementById('sync-badge');
const rateBtnEl = document.getElementById('btn-rate');
const navItems = document.querySelectorAll('.nav-item');

const SYNC_LABELS = {
  local: 'ローカル',
  loading: '読込中...',
  saving: '保存中...',
  synced: '同期済',
  error: '同期エラー',
};

function updateSyncBadge() {
  syncBadgeEl.textContent = SYNC_LABELS[store.syncStatus] || 'ローカル';
  syncBadgeEl.className = `sync-badge sync-${store.syncStatus}`;
}

function setActiveTab(tab) {
  navItems.forEach((item) => {
    item.classList.toggle('active', item.dataset.tab === tab);
  });
}

/* =========================================
 * 単語帳（#vocab）閲覧時間の計測（無操作60秒で自動一時停止）
 * ========================================= */
let vocabTimer = null;
let lastUserActionAt = Date.now();
let unsyncedVocabSec = 0;

['pointerdown', 'touchstart', 'scroll', 'keydown'].forEach((ev) => {
  window.addEventListener(ev, () => {
    lastUserActionAt = Date.now();
  }, { passive: true });
});

function startVocabTracking() {
  if (vocabTimer) return;
  lastUserActionAt = Date.now();
  vocabTimer = setInterval(() => {
    const isVisible = document.visibilityState === 'visible';
    const isActive = Date.now() - lastUserActionAt < 60_000;
    if (isVisible && isActive) {
      recordVocabTime(5, false);
      unsyncedVocabSec += 5;
    }
  }, 5000);
}

function stopVocabTracking(flushToGas = true) {
  if (vocabTimer) {
    clearInterval(vocabTimer);
    vocabTimer = null;
  }
  if (flushToGas && unsyncedVocabSec > 0) {
    unsyncedVocabSec = 0;
    recordVocabTime(0, true);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && unsyncedVocabSec > 0) {
    unsyncedVocabSec = 0;
    recordVocabTime(0, true);
  } else if (document.visibilityState === 'visible') {
    lastUserActionAt = Date.now();
  }
});

function route() {
  const hash = location.hash || '#home';
  window.scrollTo(0, 0);

  if (hash === '#vocab') {
    startVocabTracking();
  } else {
    stopVocabTracking(true);
  }

  if (hash === '#qa') {
    titleEl.textContent = '1問1答';
    setActiveTab('qa');
    renderQA(appEl);
  } else if (hash === '#test') {
    titleEl.textContent = 'テスト選択';
    setActiveTab('test');
    renderTestMenu(appEl);
  } else if (hash.startsWith('#test-')) {
    const mode = hash.replace('#test-', '');
    titleEl.textContent = 'テスト';
    setActiveTab('test');
    renderTest(appEl, mode);
  } else if (hash === '#vocab') {
    titleEl.textContent = '単語帳';
    setActiveTab('vocab');
    renderVocab(appEl);
  } else if (hash === '#admin') {
    titleEl.textContent = 'Admin';
    setActiveTab('');
    renderAdmin(appEl);
  } else {
    titleEl.textContent = 'ホーム';
    setActiveTab('home');
    renderHome(appEl);
  }
}

rateBtnEl.addEventListener('click', () => {
  const rate = toggleSpeechRate();
  rateBtnEl.textContent = `${rate}x`;
});

let prevStatus = store.syncStatus;
subscribeStore(() => {
  updateSyncBadge();
  if (prevStatus === 'loading' && store.syncStatus === 'synced') {
    const hash = location.hash || '#home';
    if (hash === '#home' || hash === '#vocab' || hash === '#admin') {
      route();
    }
  }
  prevStatus = store.syncStatus;
});

window.addEventListener('hashchange', route);

initStore().then(() => {
  updateSyncBadge();
  route();
});

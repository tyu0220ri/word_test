import { GAS_URL, CSV_PATH, MAX_HISTORY } from './config.js';
import {
  escapeHtml,
  formatJaHtml,
  formatJaInline,
  importanceBadgeHtml,
  formatFullDate,
  formatDuration,
  getTodayKey,
  normalizeText,
} from './utils.js';

const appEl = document.getElementById('app');
const syncBadgeEl = document.getElementById('sync-badge');

let wordMap = new Map();
let wordsList = [];

function setStatus(status, label) {
  syncBadgeEl.textContent = label;
  syncBadgeEl.className = `sync-badge sync-${status}`;
}

/* =========================================
 * word.csv の読み取り（単語の意味・重要度表示用）
 * ========================================= */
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

async function loadWordsReadOnly() {
  try {
    const res = await fetch(CSV_PATH, { method: 'GET', cache: 'no-store' });
    if (!res.ok) return;
    const text = decodeBuffer(await res.arrayBuffer());
    const rows = parseCsvText(text);

    const parsed = [];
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
      const key = `${dir}:${normalizeText(en)}`;

      parsed.push({
        no: no || String(parsed.length + 1),
        en,
        ja,
        dir,
        dirLabel: dir === 'je' ? '和英' : '英和',
        imp,
        key,
      });
    });

    wordsList = parsed;
    wordMap = new Map(parsed.map((w) => [w.key, w]));
  } catch {
    // CSV取得失敗時はキー名でフォールバック表示
  }
}

/* =========================================
 * GAS からの読み取り専用フェッチ（GETのみ）
 * ========================================= */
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

async function fetchStudyDataReadOnly() {
  if (!GAS_URL) {
    setStatus('error', 'GAS未設定');
    appEl.innerHTML = `<div class="card"><div class="empty-text">js/config.js に GAS_URL が設定されていません。</div></div>`;
    return;
  }

  setStatus('loading', '読込中...');
  try {
    const res = await fetch(GAS_URL, { method: 'GET', cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = normalizeData(await res.json());
    setStatus('synced', 'ROM読込済');
    renderDashboard(data);
  } catch (err) {
    console.error('GAS読み込みエラー:', err);
    setStatus('error', '読込エラー');
    appEl.innerHTML = `
      <div class="card">
        <div class="empty-text">データの読み込みに失敗しました。</div>
        <button type="button" class="btn btn-primary btn-full" id="btn-retry-load">再読み込み</button>
      </div>
    `;
    appEl.querySelector('#btn-retry-load')?.addEventListener('click', fetchStudyDataReadOnly);
  }
}

/* =========================================
 * 画面描画
 * ========================================= */
function renderDashboard(data) {
  const { history, qaCount, qaTimeSec, vocabTimeSec, dailyLogs, updatedAt, starred, mistakes } = data;

  const testCount = history.length;
  const totalTestQuestions = history.reduce((sum, h) => sum + (Number(h.total) || 0), 0);
  const totalTestCorrect = history.reduce((sum, h) => sum + (Number(h.correct) || 0), 0);
  const totalTestSec = history.reduce((sum, h) => sum + (Number(h.durationSec) || 0), 0);
  const avgAccuracy =
    totalTestQuestions > 0 ? Math.round((totalTestCorrect / totalTestQuestions) * 100) : 0;

  const totalStudySec = totalTestSec + qaTimeSec + vocabTimeSec;

  const dayKeys = new Set(Object.keys(dailyLogs));
  history.forEach((h) => {
    if (h.date) dayKeys.add(getTodayKey(h.date));
  });
  const activeDaysCount = dayKeys.size;

  const sortedDays = [...dayKeys].sort((a, b) => (a < b ? 1 : -1));
  const dailyRows = sortedDays.map((day) => {
    const log = dailyLogs[day] || { tests: 0, qa: 0, vocabSec: 0, sec: 0 };
    if (!dailyLogs[day]) {
      const dayTests = history.filter((h) => h.date && getTodayKey(h.date) === day);
      log.tests = dayTests.length;
      log.sec = dayTests.reduce((s, h) => s + (Number(h.durationSec) || 0), 0);
    }
    const tests = Number(log.tests) || 0;
    const qa = Number(log.qa) || 0;
    const vSec = Number(log.vocabSec) || 0;
    const sec = Number(log.sec) || 0;

    return {
      day,
      tests,
      qa,
      vocabSec: vSec,
      sec,
      effort: tests * 15 + qa + Math.round(vSec / 15),
    };
  });
  const maxEffort = Math.max(1, ...dailyRows.map((d) => d.effort));

  // 間違い回数ランキング
  const allMistakes = Object.entries(mistakes)
    .map(([key, cnt]) => ({
      key,
      word: wordMap.get(key) || null,
      count: Number(cnt) || 0,
    }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count || (b.word?.imp || 0) - (a.word?.imp || 0));

  appEl.innerHTML = `
    <div class="admin-banner">
      <div>
        <div style="font-weight:700;font-size:15px;">学習状況モニター（読み取り専用）</div>
        <div style="font-size:11px;opacity:0.85;">最終記録：${formatFullDate(updatedAt)} ・ 要復習★ ${starred.length}語</div>
      </div>
      <button type="button" class="btn btn-sm" id="admin-refresh">最新読込</button>
    </div>

    <section class="card">
      <h2 class="section-title">全体の取り組み状況</h2>
      <div class="grid-3">
        <div class="stat-box">
          <div class="stat-value">${activeDaysCount}日</div>
          <div class="stat-label">学習した日数</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${formatDuration(totalStudySec)}</div>
          <div class="stat-label">累計学習時間</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${avgAccuracy}%</div>
          <div class="stat-label">テスト平均正答率</div>
        </div>
      </div>

      <div class="grid-3 mt-8">
        <div class="stat-box">
          <div class="stat-value">${testCount}回</div>
          <div class="stat-label">テスト（計${totalTestQuestions}問）</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${qaCount}問</div>
          <div class="stat-label">1問1答 解答数</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${formatDuration(vocabTimeSec)}</div>
          <div class="stat-label">単語帳 閲覧時間</div>
        </div>
      </div>
    </section>

    <section class="card">
      <h2 class="section-title">
        <span>日別の学習ログ（直近14日）</span>
        <span style="font-size:12px;color:var(--muted);">全${dailyRows.length}日</span>
      </h2>
      ${dailyRows.length === 0 ? `<div class="empty-text">まだ日別データがありません</div>` : `
        <div>
          ${dailyRows.slice(0, 14).map((d) => {
            const barPct = Math.min(100, Math.round((d.effort / maxEffort) * 100));
            return `
              <div class="admin-day-row">
                <div class="flex-between">
                  <strong>${escapeHtml(d.day)}</strong>
                  <span style="color:var(--muted);font-size:12px;">
                    計 ${formatDuration(d.sec)}（テスト${d.tests} / 1問1答${d.qa} / 単語帳${formatDuration(d.vocabSec)}）
                  </span>
                </div>
                <div class="admin-bar-bg">
                  <div class="admin-bar-fill" style="width:${barPct}%"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </section>

    <section class="card">
      <h2 class="section-title">
        <span>テスト受験履歴（全${history.length}件）</span>
        ${history.length > 0 ? `<button type="button" class="btn btn-sm btn-soft" id="admin-export-csv">CSV出力</button>` : ''}
      </h2>
      ${history.length === 0 ? `<div class="empty-text">テスト履歴はありません</div>` : `
        <div>
          ${history.map((h, idx) => {
            const pct = h.total > 0 ? Math.round((h.correct / h.total) * 100) : 0;
            const wrongKeys = Array.isArray(h.wrongKeys) ? h.wrongKeys : [];
            return `
              <div class="history-item">
                <div class="history-head" data-admin-hist="${idx}">
                  <div>
                    <div style="font-weight:700;font-size:13px;">${escapeHtml(h.label)}</div>
                    <div style="font-size:12px;color:var(--muted);">
                      ${formatFullDate(h.date)} ・ ${formatDuration(h.durationSec)} ・ 不正解 ${wrongKeys.length}問
                    </div>
                  </div>
                  <div class="history-score">${h.correct}/${h.total} (${pct}%)</div>
                </div>
                <div class="history-detail" id="admin-hist-detail-${idx}" style="display:none;">
                  ${wrongKeys.length === 0
                    ? `<div style="font-size:12px;color:var(--ok);font-weight:700;">全問正解</div>`
                    : wrongKeys.map((key) => {
                        const w = wordMap.get(key);
                        const missCnt = Number(mistakes[key]) || 0;
                        if (!w) return `<div style="font-size:12px;">${escapeHtml(key)}</div>`;
                        return `
                          <div style="font-size:12px;padding:4px 0;border-bottom:1px solid var(--border);">
                            <strong>${escapeHtml(w.en)}</strong>（${escapeHtml(formatJaInline(w.ja))}）
                            <span class="badge badge-miss">累計${missCnt}回</span>
                          </div>
                        `;
                      }).join('')
                  }
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </section>

    <section class="card">
      <h2 class="section-title">間違えた単語一覧（${allMistakes.length}語）</h2>
      ${allMistakes.length === 0 ? `<div class="empty-text">間違えた単語はありません</div>` : `
        <div>
          ${allMistakes.map(({ key, word, count }) => {
            if (!word) {
              return `
                <div class="word-row">
                  <div class="word-main">
                    <div class="word-meta"><span class="badge badge-miss">ミス ${count}回</span></div>
                    <div class="word-en">${escapeHtml(key)}</div>
                  </div>
                </div>
              `;
            }
            return `
              <div class="word-row">
                <div class="word-main">
                  <div class="word-meta">
                    <span class="badge">No.${escapeHtml(word.no)}</span>
                    <span class="badge badge-${word.dir}">${word.dirLabel}</span>
                    ${importanceBadgeHtml(word.imp)}
                    <span class="badge badge-miss">ミス ${count}回</span>
                  </div>
                  <div class="word-en">${escapeHtml(word.en)}</div>
                  <div class="word-ja">${formatJaHtml(word.ja)}</div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </section>
  `;

  appEl.querySelector('#admin-refresh')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = '取得中...';
    await fetchStudyDataReadOnly();
  });

  appEl.querySelectorAll('[data-admin-hist]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = appEl.querySelector(`#admin-hist-detail-${el.dataset.adminHist}`);
      if (target) {
        target.style.display = target.style.display === 'none' ? 'block' : 'none';
      }
    });
  });

  appEl.querySelector('#admin-export-csv')?.addEventListener('click', () => {
    const header = ['受験日時', 'テスト名', '正答数', '問題数', '正答率(%)', '所要時間(秒)', '間違えた単語'];
    const lines = [header.join(',')];

    history.forEach((h) => {
      const pct = h.total > 0 ? Math.round((h.correct / h.total) * 100) : 0;
      const wrongKeys = Array.isArray(h.wrongKeys) ? h.wrongKeys : [];
      const wrongWords = wrongKeys
        .map((k) => wordMap.get(k)?.en || k)
        .join(' / ');
      const row = [
        `"${formatFullDate(h.date)}"`,
        `"${String(h.label).replace(/"/g, '""')}"`,
        h.correct,
        h.total,
        pct,
        h.durationSec,
        `"${wrongWords.replace(/"/g, '""')}"`,
      ];
      lines.push(row.join(','));
    });

    const bom = new Uint8Array([0xef, 0xbb, 0xbf]);
    const blob = new Blob([bom, lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `study-history-${getTodayKey()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

// 起動：CSVとGASを両方GETして描画
Promise.all([loadWordsReadOnly(), fetchStudyDataReadOnly()]);

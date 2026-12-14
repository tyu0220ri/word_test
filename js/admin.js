import { store, getWordByKey, getMistakeCount, forcePullFromGas } from './store.js';
import {
  escapeHtml,
  formatJaHtml,
  formatJaInline,
  importanceBadgeHtml,
  formatFullDate,
  formatDuration,
  getTodayKey,
} from './utils.js';

export function renderAdmin(container) {
  const { history, qaCount, qaTimeSec, vocabTimeSec, dailyLogs, updatedAt, starred } = store.data;

  // テスト統計の集計
  const testCount = history.length;
  const totalTestQuestions = history.reduce((sum, h) => sum + (Number(h.total) || 0), 0);
  const totalTestCorrect = history.reduce((sum, h) => sum + (Number(h.correct) || 0), 0);
  const totalTestSec = history.reduce((sum, h) => sum + (Number(h.durationSec) || 0), 0);
  const avgAccuracy =
    totalTestQuestions > 0 ? Math.round((totalTestCorrect / totalTestQuestions) * 100) : 0;

  // 累計学習時間（テスト＋1問1答＋単語帳）
  const totalStudySec = totalTestSec + qaTimeSec + vocabTimeSec;

  // 学習日数
  const dayKeys = new Set(Object.keys(dailyLogs));
  history.forEach((h) => {
    if (h.date) dayKeys.add(getTodayKey(h.date));
  });
  const activeDaysCount = dayKeys.size;

  // 日別一覧（新しい順）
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

  // 間違い回数ランキング（全件）
  const allMistakes = store.words
    .map((w) => ({ word: w, count: getMistakeCount(w.key) }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count || b.word.imp - a.word.imp);

  container.innerHTML = `
    <div class="admin-banner">
      <div>
        <div style="font-weight:700;font-size:15px;">学習状況モニター（Admin）</div>
        <div style="font-size:11px;opacity:0.8;">最終記録：${formatFullDate(updatedAt)} ・ 要復習★ ${starred.length}語</div>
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
            return `
              <div class="history-item">
                <div class="history-head" data-admin-hist="${idx}">
                  <div>
                    <div style="font-weight:700;font-size:13px;">${escapeHtml(h.label)}</div>
                    <div style="font-size:12px;color:var(--muted);">
                      ${formatFullDate(h.date)} ・ ${formatDuration(h.durationSec)} ・ 不正解 ${h.wrongKeys.length}問
                    </div>
                  </div>
                  <div class="history-score">${h.correct}/${h.total} (${pct}%)</div>
                </div>
                <div class="history-detail" id="admin-hist-detail-${idx}" style="display:none;">
                  ${h.wrongKeys.length === 0
                    ? `<div style="font-size:12px;color:var(--ok);font-weight:700;">全問正解</div>`
                    : h.wrongKeys.map((key) => {
                        const w = getWordByKey(key);
                        if (!w) return `<div style="font-size:12px;">${escapeHtml(key)}</div>`;
                        return `
                          <div style="font-size:12px;padding:4px 0;border-bottom:1px solid var(--border);">
                            <strong>${escapeHtml(w.en)}</strong>（${escapeHtml(formatJaInline(w.ja))}）
                            <span class="badge badge-miss">累計${getMistakeCount(w.key)}回</span>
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
          ${allMistakes.map(({ word, count }) => `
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
          `).join('')}
        </div>
      `}
    </section>
  `;

  container.querySelector('#admin-refresh')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = '取得中...';
    await forcePullFromGas();
    renderAdmin(container);
  });

  container.querySelectorAll('[data-admin-hist]').forEach((el) => {
    el.addEventListener('click', () => {
      const target = container.querySelector(`#admin-hist-detail-${el.dataset.adminHist}`);
      if (target) {
        target.style.display = target.style.display === 'none' ? 'block' : 'none';
      }
    });
  });

  container.querySelector('#admin-export-csv')?.addEventListener('click', () => {
    const header = ['受験日時', 'テスト名', '正答数', '問題数', '正答率(%)', '所要時間(秒)', '間違えた単語'];
    const lines = [header.join(',')];

    history.forEach((h) => {
      const pct = h.total > 0 ? Math.round((h.correct / h.total) * 100) : 0;
      const wrongWords = h.wrongKeys
        .map((k) => getWordByKey(k)?.en || k)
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

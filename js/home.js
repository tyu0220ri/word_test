import { store, getWordByKey, getMistakeCount, isStarred, toggleStar } from './store.js';
import {
  escapeHtml,
  formatJaHtml,
  importanceBadgeHtml,
  formatDate,
  formatDuration,
  speakEnglish,
} from './utils.js';
import { setCustomTest } from './quiz.js';

export function renderHome(container) {
  const ejCount = store.words.filter((w) => w.dir === 'ej').length;
  const jeCount = store.words.filter((w) => w.dir === 'je').length;
  const starCount = store.data.starred.length;

  const topMistakes = store.words
    .map((w) => ({ word: w, count: getMistakeCount(w.key) }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const history = store.data.history;

  container.innerHTML = `
    ${store.isSample ? `<div class="notice">word.csv が見つからないため、サンプル単語（${store.words.length}語）を表示中です。</div>` : ''}

    <section class="card">
      <div class="grid-3">
        <div class="stat-box">
          <div class="stat-value">${store.words.length}</div>
          <div class="stat-label">登録単語（英和${ejCount}/和英${jeCount}）</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${starCount}</div>
          <div class="stat-label">要復習 ★</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${history.length}</div>
          <div class="stat-label">テスト履歴</div>
        </div>
      </div>

      <div class="grid-2 mt-12">
        <a href="#qa" class="btn btn-primary">⚡ 1問1答</a>
        <a href="#vocab" class="btn btn-soft">📖 単語帳</a>
      </div>
    </section>

    <section class="card">
      <h2 class="section-title">テストをはじめる</h2>
      <div class="grid-2">
        <a href="#test-ej-50" class="btn">英和 50問（4択）</a>
        <a href="#test-je-50" class="btn">和英 50問（記述）</a>
        <a href="#test-ej-100" class="btn">英和 100問（4択）</a>
        <a href="#test-je-100" class="btn">和英 100問（記述）</a>
      </div>
      <a href="#test" class="btn btn-soft btn-full mt-8">重要度別・復習テストを選ぶ →</a>
    </section>

    <section class="card">
      <h2 class="section-title">
        <span>よく間違える単語（TOP 5）</span>
        ${topMistakes.length > 0 ? `<button type="button" class="btn btn-sm btn-soft" id="btn-retry-top">これらをテスト</button>` : ''}
      </h2>
      ${topMistakes.length === 0 ? `<div class="empty-text">まだ間違えた単語はありません</div>` : `
        <div>
          ${topMistakes.map(({ word, count }) => `
            <div class="word-row">
              <div class="word-main">
                <div class="word-meta">
                  <span class="badge badge-${word.dir}">${word.dirLabel}</span>
                  ${importanceBadgeHtml(word.imp)}
                  <span class="badge badge-miss">ミス ${count}回</span>
                </div>
                <div class="word-en">${escapeHtml(word.en)}</div>
                <div class="word-ja">${formatJaHtml(word.ja)}</div>
              </div>
              <div class="word-actions">
                <button type="button" class="icon-btn" data-speak="${escapeHtml(word.en)}" aria-label="発音を聞く">🔊</button>
                <button type="button" class="icon-btn ${isStarred(word.key) ? 'starred' : ''}" data-star="${escapeHtml(word.key)}" aria-label="要復習">★</button>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    </section>

    <section class="card">
      <h2 class="section-title">テスト結果の履歴</h2>
      ${history.length === 0 ? `<div class="empty-text">まだテスト履歴はありません</div>` : `
        <div id="history-list">
          ${history.slice(0, 20).map((h, idx) => {
            const pct = h.total > 0 ? Math.round((h.correct / h.total) * 100) : 0;
            return `
              <div class="history-item">
                <div class="history-head" data-toggle-history="${idx}">
                  <div>
                    <div style="font-weight:700;font-size:14px;">${escapeHtml(h.label)}</div>
                    <div style="font-size:12px;color:var(--muted);">${formatDate(h.date)} ・ ${formatDuration(h.durationSec)} ・ 不正解 ${h.wrongKeys.length}問</div>
                  </div>
                  <div class="history-score">${h.correct}/${h.total} (${pct}%)</div>
                </div>
                <div class="history-detail" id="history-detail-${idx}" style="display:none;">
                  ${h.wrongKeys.length === 0
                    ? `<div style="font-size:13px;color:var(--ok);font-weight:700;">全問正解！</div>`
                    : `
                      <div style="margin-bottom:8px;">
                        <button type="button" class="btn btn-sm btn-primary" data-retry-history="${idx}">間違えた${h.wrongKeys.length}問を再テスト</button>
                      </div>
                      ${h.wrongKeys.map((key) => {
                        const w = getWordByKey(key);
                        if (!w) return '';
                        return `
                          <div class="word-row">
                            <div class="word-main">
                              <div class="word-meta">
                                <span class="badge badge-${w.dir}">${w.dirLabel}</span>
                                ${importanceBadgeHtml(w.imp)}
                                <span class="badge badge-miss">累計ミス ${getMistakeCount(w.key)}回</span>
                              </div>
                              <div class="word-en">${escapeHtml(w.en)}</div>
                              <div class="word-ja">${formatJaHtml(w.ja)}</div>
                            </div>
                            <div class="word-actions">
                              <button type="button" class="icon-btn" data-speak="${escapeHtml(w.en)}">🔊</button>
                            </div>
                          </div>
                        `;
                      }).join('')}
                    `
                  }
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `}
    </section>
  `;

  container.querySelectorAll('[data-speak]').forEach((btn) => {
    btn.addEventListener('click', () => speakEnglish(btn.dataset.speak));
  });

  container.querySelectorAll('[data-star]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const on = toggleStar(btn.dataset.star);
      btn.classList.toggle('starred', on);
    });
  });

  container.querySelector('#btn-retry-top')?.addEventListener('click', () => {
    const keys = store.words
      .filter((w) => getMistakeCount(w.key) > 0)
      .sort((a, b) => getMistakeCount(b.key) - getMistakeCount(a.key))
      .slice(0, 50)
      .map((w) => w.key);
    setCustomTest(keys, 'よく間違える単語 復習テスト');
    location.hash = '#test-custom';
  });

  container.querySelectorAll('[data-toggle-history]').forEach((el) => {
    el.addEventListener('click', () => {
      const detail = container.querySelector(`#history-detail-${el.dataset.toggleHistory}`);
      if (detail) {
        detail.style.display = detail.style.display === 'none' ? 'block' : 'none';
      }
    });
  });

  container.querySelectorAll('[data-retry-history]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const h = history[Number(btn.dataset.retryHistory)];
      if (!h || h.wrongKeys.length === 0) return;
      setCustomTest(h.wrongKeys, `${h.label}（間違い復習）`);
      location.hash = '#test-custom';
    });
  });
}

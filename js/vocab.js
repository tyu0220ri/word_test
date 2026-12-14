import { store, isStarred, toggleStar, getMistakeCount } from './store.js';
import {
  escapeHtml,
  formatJaHtml,
  importanceBadgeHtml,
  speakEnglish,
} from './utils.js';

export function renderVocab(container) {
  let viewMode = 'list';   // list | card
  let filter = 'all';      // all | ej | je | star | miss
  let impFilter = 'all';   // all | 3 | 2 | 1
  let sortMode = 'no';     // no | miss | imp
  let maskMode = 'none';   // none | ja | en
  let query = '';
  let cardIdx = 0;
  let cardFlipped = false;

  const SORT_LABELS = {
    no: '番号順',
    miss: 'ミス多い順',
    imp: '重要度高い順',
  };

  function getFilteredWords() {
    const q = query.trim().toLowerCase();
    let list = store.words.filter((w) => {
      if (filter === 'ej' && w.dir !== 'ej') return false;
      if (filter === 'je' && w.dir !== 'je') return false;
      if (filter === 'star' && !isStarred(w.key)) return false;
      if (filter === 'miss' && getMistakeCount(w.key) === 0) return false;
      if (impFilter !== 'all' && String(w.imp) !== impFilter) return false;
      if (q && !w.en.toLowerCase().includes(q) && !w.ja.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    if (sortMode === 'miss') {
      list = [...list].sort((a, b) => getMistakeCount(b.key) - getMistakeCount(a.key));
    } else if (sortMode === 'imp') {
      list = [...list].sort((a, b) => b.imp - a.imp || Number(a.no) - Number(b.no));
    }
    return list;
  }

  function render() {
    const list = getFilteredWords();
    if (cardIdx >= list.length) cardIdx = Math.max(0, list.length - 1);

    container.innerHTML = `
      <section class="card">
        <div class="grid-2" style="margin-bottom:10px;">
          <button type="button" class="btn btn-sm ${viewMode === 'list' ? 'btn-primary' : ''}" data-view="list">リスト表示</button>
          <button type="button" class="btn btn-sm ${viewMode === 'card' ? 'btn-primary' : ''}" data-view="card">カード表示</button>
        </div>

        <input type="search" id="vocab-search" class="input" placeholder="英語・日本語で検索..." value="${escapeHtml(query)}" />

        <div class="chip-row mt-8">
          ${[
            ['all', 'すべて'],
            ['ej', '英和'],
            ['je', '和英'],
            ['star', '要復習★'],
            ['miss', 'ミスあり'],
          ].map(([val, label]) => `
            <button type="button" class="chip ${filter === val ? 'active' : ''}" data-vfilter="${val}">${label}</button>
          `).join('')}
        </div>

        <div class="chip-row">
          ${[
            ['all', '全重要度'],
            ['3', '重要3'],
            ['2', '重要2'],
            ['1', '重要1'],
          ].map(([val, label]) => `
            <button type="button" class="chip ${impFilter === val ? 'active' : ''}" data-vimp="${val}">${label}</button>
          `).join('')}
        </div>

        <div class="flex-between" style="font-size:12px;">
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            ${viewMode === 'list' ? `
              <button type="button" class="chip ${maskMode === 'none' ? 'active' : ''}" data-mask="none">全表示</button>
              <button type="button" class="chip ${maskMode === 'ja' ? 'active' : ''}" data-mask="ja">日本語隠し</button>
              <button type="button" class="chip ${maskMode === 'en' ? 'active' : ''}" data-mask="en">英語隠し</button>
            ` : `<span>${list.length > 0 ? `${cardIdx + 1} / ${list.length}` : '0件'}</span>`}
          </div>
          <button type="button" class="chip ${sortMode !== 'no' ? 'active' : ''}" id="btn-sort">
            ${SORT_LABELS[sortMode]}
          </button>
        </div>
      </section>

      ${list.length === 0
        ? `<div class="card"><div class="empty-text">該当する単語がありません</div></div>`
        : viewMode === 'list' ? renderListHtml(list) : renderCardHtml(list[cardIdx])
      }
    `;

    const searchInput = container.querySelector('#vocab-search');
    searchInput.addEventListener('input', (e) => {
      query = e.target.value;
      cardIdx = 0;
      cardFlipped = false;
      render();
      const el = container.querySelector('#vocab-search');
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });

    container.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        viewMode = btn.dataset.view;
        cardFlipped = false;
        render();
      });
    });

    container.querySelectorAll('[data-vfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filter = btn.dataset.vfilter;
        cardIdx = 0;
        cardFlipped = false;
        render();
      });
    });

    container.querySelectorAll('[data-vimp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        impFilter = btn.dataset.vimp;
        cardIdx = 0;
        cardFlipped = false;
        render();
      });
    });

    container.querySelectorAll('[data-mask]').forEach((btn) => {
      btn.addEventListener('click', () => {
        maskMode = btn.dataset.mask;
        render();
      });
    });

    container.querySelector('#btn-sort').addEventListener('click', () => {
      const order = ['no', 'miss', 'imp'];
      sortMode = order[(order.indexOf(sortMode) + 1) % order.length];
      cardIdx = 0;
      render();
    });

    container.querySelectorAll('[data-speak]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        speakEnglish(btn.dataset.speak);
      });
    });

    container.querySelectorAll('[data-star]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const on = toggleStar(btn.dataset.star);
        btn.classList.toggle('starred', on);
      });
    });

    container.querySelectorAll('.masked').forEach((el) => {
      el.addEventListener('click', () => el.classList.toggle('revealed'));
    });

    if (viewMode === 'card' && list.length > 0) {
      const cardEl = container.querySelector('#flashcard');
      const bodyEl = container.querySelector('#flashcard-body');

      bodyEl.addEventListener('click', () => {
        cardFlipped = !cardFlipped;
        render();
      });

      const moveCard = (delta) => {
        cardIdx = (cardIdx + delta + list.length) % list.length;
        cardFlipped = false;
        render();
      };

      container.querySelector('#card-prev').addEventListener('click', () => moveCard(-1));
      container.querySelector('#card-next').addEventListener('click', () => moveCard(1));

      let startX = 0;
      let startY = 0;
      cardEl.addEventListener('touchstart', (e) => {
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
      }, { passive: true });

      cardEl.addEventListener('touchend', (e) => {
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
          moveCard(dx < 0 ? 1 : -1);
        }
      }, { passive: true });
    }
  }

  function renderListHtml(list) {
    return `
      <section class="card">
        <div style="font-size:12px;color:var(--muted);margin-bottom:6px;">${list.length}語（隠れた部分はタップで表示）</div>
        ${list.map((w) => {
          const miss = getMistakeCount(w.key);
          return `
            <div class="word-row">
              <div class="word-main">
                <div class="word-meta">
                  <span class="badge">No.${escapeHtml(w.no)}</span>
                  <span class="badge badge-${w.dir}">${w.dirLabel}</span>
                  ${importanceBadgeHtml(w.imp)}
                  ${miss > 0 ? `<span class="badge badge-miss">ミス ${miss}回</span>` : ''}
                </div>
                <div class="word-en ${maskMode === 'en' ? 'masked' : ''}">${escapeHtml(w.en)}</div>
                <div class="word-ja ${maskMode === 'ja' ? 'masked' : ''}">${formatJaHtml(w.ja)}</div>
              </div>
              <div class="word-actions">
                <button type="button" class="icon-btn" data-speak="${escapeHtml(w.en)}" aria-label="発音を聞く">🔊</button>
                <button type="button" class="icon-btn ${isStarred(w.key) ? 'starred' : ''}" data-star="${escapeHtml(w.key)}" aria-label="要復習">★</button>
              </div>
            </div>
          `;
        }).join('')}
      </section>
    `;
  }

  function renderCardHtml(w) {
    const miss = getMistakeCount(w.key);
    const front = w.dir === 'ej' ? escapeHtml(w.en) : formatJaHtml(w.ja);
    const back = w.dir === 'ej' ? formatJaHtml(w.ja) : escapeHtml(w.en);

    return `
      <section class="flashcard" id="flashcard">
        <div class="flex-between">
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <span class="badge">No.${escapeHtml(w.no)}</span>
            <span class="badge badge-${w.dir}">${w.dirLabel}</span>
            ${importanceBadgeHtml(w.imp)}
            ${miss > 0 ? `<span class="badge badge-miss">ミス ${miss}回</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="icon-btn" data-speak="${escapeHtml(w.en)}">🔊</button>
            <button type="button" class="icon-btn ${isStarred(w.key) ? 'starred' : ''}" data-star="${escapeHtml(w.key)}">★</button>
          </div>
        </div>

        <div class="flashcard-body" id="flashcard-body">
          <div class="flashcard-word">${front}</div>
          ${cardFlipped
            ? `<div class="flashcard-sub">${back}</div>`
            : `<div class="flashcard-hint">タップで答えを表示 ／ 左右スワイプで切替</div>`
          }
        </div>

        <div class="grid-2">
          <button type="button" class="btn" id="card-prev">← 前へ</button>
          <button type="button" class="btn btn-primary" id="card-next">次へ →</button>
        </div>
      </section>
    `;
  }

  render();
}

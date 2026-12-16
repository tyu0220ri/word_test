import {
  store,
  getWordByKey,
  getMistakeCount,
  isStarred,
  toggleStar,
  addStars,
  recordQaAnswer,
  recordTestResult,
} from './store.js';
import {
  escapeHtml,
  formatJaHtml,
  formatJaInline,
  importanceBadgeHtml,
  shuffle,
  checkEnglishAnswer,
  formatDuration,
  speakEnglish,
} from './utils.js';

const DONT_KNOW_VALUE = '__DONT_KNOW__';
let customTestConfig = null;

export function setCustomTest(keys, label) {
  customTestConfig = { keys: [...keys], label };
}

// 3択（正解1＋ダミー2）＋「わからない」を生成
function buildChoices(targetWord) {
  const pool = shuffle(
    store.words.filter((w) => w.key !== targetWord.key && w.ja !== targetWord.ja)
  );
  const distractors = [];
  const seen = new Set([targetWord.ja]);

  for (const w of pool) {
    if (!seen.has(w.ja)) {
      seen.add(w.ja);
      distractors.push(w.ja);
      if (distractors.length === 2) break;
    }
  }
  return [...shuffle([targetWord.ja, ...distractors]), DONT_KNOW_VALUE];
}

function formatChoiceLabel(choice) {
  return choice === DONT_KNOW_VALUE ? 'わからない' : formatJaInline(choice);
}

function formatUserAnswer(ans) {
  if (ans === DONT_KNOW_VALUE) return 'わからない';
  return ans || '（未解答）';
}

/* =========================================
 * テスト選択メニュー (#test)
 * ========================================= */
export function renderTestMenu(container) {
  const ejWords = store.words.filter((w) => w.dir === 'ej');
  const jeWords = store.words.filter((w) => w.dir === 'je');

  const ejImp3 = ejWords.filter((w) => w.imp === 3);
  const jeImp3 = jeWords.filter((w) => w.imp === 3);
  const ejImp2Plus = ejWords.filter((w) => w.imp >= 2);
  const jeImp2Plus = jeWords.filter((w) => w.imp >= 2);

  const missWords = store.words.filter((w) => getMistakeCount(w.key) > 0);
  const starWords = store.words.filter((w) => isStarred(w.key));

  container.innerHTML = `
    <section class="card">
      <h2 class="section-title">英和テスト（3択＋わからない）</h2>
      <p style="margin:0 0 10px;font-size:13px;color:var(--muted);">登録数：${ejWords.length}語</p>
      <div class="grid-2">
        <a href="#test-ej-50" class="btn btn-primary">英和 50問</a>
        <a href="#test-ej-100" class="btn btn-soft">英和 100問</a>
      </div>
    </section>

    <section class="card">
      <h2 class="section-title">和英テスト（記述）</h2>
      <p style="margin:0 0 10px;font-size:13px;color:var(--muted);">登録数：${jeWords.length}語</p>
      <div class="grid-2">
        <a href="#test-je-50" class="btn btn-primary">和英 50問</a>
        <a href="#test-je-100" class="btn btn-soft">和英 100問</a>
      </div>
    </section>

    <section class="card">
      <h2 class="section-title">重要度別テスト（最大50問）</h2>
      <div class="grid-2">
        <button type="button" class="btn" id="btn-ej-imp3" ${ejImp3.length === 0 ? 'disabled' : ''}>
          英和 重要3（${ejImp3.length}語）
        </button>
        <button type="button" class="btn" id="btn-je-imp3" ${jeImp3.length === 0 ? 'disabled' : ''}>
          和英 重要3（${jeImp3.length}語）
        </button>
        <button type="button" class="btn" id="btn-ej-imp2" ${ejImp2Plus.length === 0 ? 'disabled' : ''}>
          英和 重要2以上（${Math.min(50, ejImp2Plus.length)}問）
        </button>
        <button type="button" class="btn" id="btn-je-imp2" ${jeImp2Plus.length === 0 ? 'disabled' : ''}>
          和英 重要2以上（${Math.min(50, jeImp2Plus.length)}問）
        </button>
      </div>
    </section>

    <section class="card">
      <h2 class="section-title">苦手・要復習テスト</h2>
      <div class="grid-2">
        <button type="button" class="btn" id="btn-test-miss" ${missWords.length === 0 ? 'disabled' : ''}>
          ミス単語（${missWords.length}語）
        </button>
        <button type="button" class="btn" id="btn-test-star" ${starWords.length === 0 ? 'disabled' : ''}>
          要復習★（${starWords.length}語）
        </button>
      </div>
    </section>
  `;

  const startSubset = (list, label) => {
    setCustomTest(shuffle(list).slice(0, 50).map((w) => w.key), label);
    location.hash = '#test-custom';
  };

  container.querySelector('#btn-ej-imp3')?.addEventListener('click', () => startSubset(ejImp3, '英和 重要3テスト'));
  container.querySelector('#btn-je-imp3')?.addEventListener('click', () => startSubset(jeImp3, '和英 重要3テスト'));
  container.querySelector('#btn-ej-imp2')?.addEventListener('click', () => startSubset(ejImp2Plus, '英和 重要2以上テスト'));
  container.querySelector('#btn-je-imp2')?.addEventListener('click', () => startSubset(jeImp2Plus, '和英 重要2以上テスト'));
  container.querySelector('#btn-test-miss')?.addEventListener('click', () => startSubset(missWords, 'ミス単語 復習テスト'));
  container.querySelector('#btn-test-star')?.addEventListener('click', () => startSubset(starWords, '要復習★ テスト'));
}

/* =========================================
 * 1問1答モード (#qa)
 * ========================================= */
export function renderQA(container) {
  let filter = 'all';    // all | ej | je | star | miss
  let impFilter = 'all'; // all | 3 | 2plus | 1
  let queue = [];
  let currentIndex = 0;
  let answered = false;
  let currentChoices = [];
  let lastResult = null;
  let questionShownAt = Date.now();

  function buildQueue() {
    let list = store.words;
    if (filter === 'ej') list = list.filter((w) => w.dir === 'ej');
    if (filter === 'je') list = list.filter((w) => w.dir === 'je');
    if (filter === 'star') list = list.filter((w) => isStarred(w.key));
    if (filter === 'miss') list = list.filter((w) => getMistakeCount(w.key) > 0);

    if (impFilter === '3') list = list.filter((w) => w.imp === 3);
    if (impFilter === '2plus') list = list.filter((w) => w.imp >= 2);
    if (impFilter === '1') list = list.filter((w) => w.imp === 1);

    queue = shuffle(list);
    currentIndex = 0;
    prepareQuestion();
  }

  function prepareQuestion() {
    answered = false;
    lastResult = null;
    questionShownAt = Date.now();
    const word = queue[currentIndex];
    currentChoices = word && word.dir === 'ej' ? buildChoices(word) : [];
  }

  function submitAnswer(userAnswer) {
    if (answered) return;
    const word = queue[currentIndex];
    const ok =
      word.dir === 'ej'
        ? userAnswer === word.ja
        : checkEnglishAnswer(userAnswer, word.en);

    const elapsedSec = (Date.now() - questionShownAt) / 1000;
    answered = true;
    lastResult = { ok, userAnswer };
    recordQaAnswer(word.key, ok, elapsedSec);
    render();
  }

  function nextQuestion() {
    if (currentIndex + 1 < queue.length) {
      currentIndex++;
    } else {
      queue = shuffle(queue);
      currentIndex = 0;
    }
    prepareQuestion();
    render();
  }

  function render() {
    const word = queue[currentIndex];
    const missCount = word ? getMistakeCount(word.key) : 0;

    container.innerHTML = `
      <div class="chip-row">
        ${[
          ['all', 'すべて'],
          ['ej', '英和'],
          ['je', '和英'],
          ['star', '要復習★'],
          ['miss', 'ミスあり'],
        ].map(([val, label]) => `
          <button type="button" class="chip ${filter === val ? 'active' : ''}" data-filter="${val}">${label}</button>
        `).join('')}
      </div>

      <div class="chip-row">
        ${[
          ['all', '全重要度'],
          ['3', '重要3'],
          ['2plus', '重要2以上'],
          ['1', '重要1'],
        ].map(([val, label]) => `
          <button type="button" class="chip ${impFilter === val ? 'active' : ''}" data-imp="${val}">${label}</button>
        `).join('')}
      </div>

      ${!word ? `<div class="card"><div class="empty-text">該当する単語がありません</div></div>` : `
        <div class="question-box">
          <div class="flex-between">
            <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap;">
              <span class="badge badge-${word.dir}">${word.dirLabel}</span>
              ${importanceBadgeHtml(word.imp)}
              <span class="badge">No.${escapeHtml(word.no)}</span>
              ${missCount > 0 ? `<span class="badge badge-miss">ミス ${missCount}回</span>` : ''}
            </div>
            <div style="display:flex;gap:6px;">
              ${word.dir === 'ej' || answered ? `<button type="button" class="icon-btn" id="qa-speak">🔊</button>` : ''}
              <button type="button" class="icon-btn ${isStarred(word.key) ? 'starred' : ''}" id="qa-star">★</button>
            </div>
          </div>

          <div class="question-text">${word.dir === 'ej' ? escapeHtml(word.en) : formatJaHtml(word.ja)}</div>
          <div style="font-size:12px;color:var(--muted);">${currentIndex + 1} / ${queue.length} 問目</div>
        </div>

        ${word.dir === 'ej' ? `
          <div class="choice-list">
            ${currentChoices.map((choice, idx) => {
              const isDontKnow = choice === DONT_KNOW_VALUE;
              let cls = 'choice-btn';
              if (answered) {
                if (choice === word.ja) cls += ' correct';
                else if (choice === lastResult.userAnswer) cls += ' wrong';
              }
              return `
                <button type="button" class="${cls}" data-choice="${idx}" ${answered ? 'disabled' : ''} ${isDontKnow ? 'style="margin-top:4px;"' : ''}>
                  <span class="choice-num">${isDontKnow ? '?' : idx + 1}</span>
                  <span>${escapeHtml(formatChoiceLabel(choice))}</span>
                </button>
              `;
            }).join('')}
          </div>
        ` : `
          <form id="qa-form" class="card">
            <input
              type="text"
              id="qa-input"
              name="qa-answer"
              class="input"
              placeholder="英語を入力..."
              autocomplete="off"
              autocorrect="off"
              autocapitalize="off"
              spellcheck="false"
              enterkeyhint="done"
              value="${answered ? escapeHtml(lastResult.userAnswer) : ''}"
              ${answered ? 'disabled' : ''}
            />
            ${!answered ? `<button type="submit" class="btn btn-primary btn-full mt-8">解答する</button>` : ''}
          </form>
        `}

        ${answered ? `
          <div class="judge-box ${lastResult.ok ? 'judge-ok' : 'judge-ng'}">
            <div style="font-weight:700;font-size:15px;">
              ${lastResult.ok ? '⭕ 正解！' : lastResult.userAnswer === DONT_KNOW_VALUE ? '❌ わからない（不正解）' : '❌ 不正解'}
            </div>
            <div style="margin-top:4px;font-size:14px;">
              <strong>${escapeHtml(word.en)}</strong> ＝ ${escapeHtml(formatJaInline(word.ja))}
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-full" id="qa-next">次の問題へ →</button>
        ` : ''}
      `}
    `;

    container.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filter = btn.dataset.filter;
        buildQueue();
        render();
      });
    });

    container.querySelectorAll('[data-imp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        impFilter = btn.dataset.imp;
        buildQueue();
        render();
      });
    });

    if (!word) return;

    container.querySelector('#qa-speak')?.addEventListener('click', () => speakEnglish(word.en));
    container.querySelector('#qa-star')?.addEventListener('click', (e) => {
      const on = toggleStar(word.key);
      e.currentTarget.classList.toggle('starred', on);
    });

    if (word.dir === 'ej') {
      container.querySelectorAll('[data-choice]').forEach((btn) => {
        btn.addEventListener('click', () => {
          submitAnswer(currentChoices[Number(btn.dataset.choice)]);
        });
      });
    } else {
      const form = container.querySelector('#qa-form');
      const input = container.querySelector('#qa-input');
      if (input && !answered) input.focus();
      form?.addEventListener('submit', (e) => {
        e.preventDefault();
        submitAnswer(input.value);
      });
    }

    container.querySelector('#qa-next')?.addEventListener('click', nextQuestion);
  }

  buildQueue();
  render();
}

/* =========================================
 * 50問 / 100問 / カスタムテスト
 * ========================================= */
export function renderTest(container, mode) {
  let words = [];
  let label = '';
  let dir = 'mix';

  if (mode === 'custom' && customTestConfig) {
    words = customTestConfig.keys.map(getWordByKey).filter(Boolean);
    label = customTestConfig.label;
  } else {
    const map = {
      'ej-50': { dir: 'ej', count: 50, label: '英和 50問テスト' },
      'je-50': { dir: 'je', count: 50, label: '和英 50問テスト' },
      'ej-100': { dir: 'ej', count: 100, label: '英和 100問テスト' },
      'je-100': { dir: 'je', count: 100, label: '和英 100問テスト' },
    };
    const cfg = map[mode];
    if (!cfg) {
      renderTestMenu(container);
      return;
    }
    dir = cfg.dir;
    label = cfg.label;
    words = shuffle(store.words.filter((w) => w.dir === cfg.dir)).slice(0, cfg.count);
  }

  if (words.length === 0) {
    container.innerHTML = `
      <div class="card">
        <div class="empty-text">出題できる単語がありません。</div>
        <a href="#test" class="btn btn-full">テスト選択へ戻る</a>
      </div>
    `;
    return;
  }

  const questions = words.map((w) => ({
    word: w,
    choices: w.dir === 'ej' ? buildChoices(w) : [],
    answer: '',
  }));

  let idx = 0;
  let showGrid = false;
  let finished = false;
  let resultSummary = null;
  const startTime = Date.now();

  function finishTest() {
    const durationSec = (Date.now() - startTime) / 1000;
    const wrongKeys = [];
    let correct = 0;

    const details = questions.map((q) => {
      const ok =
        q.word.dir === 'ej'
          ? q.answer === q.word.ja
          : checkEnglishAnswer(q.answer, q.word.en);
      if (ok) correct++;
      else wrongKeys.push(q.word.key);
      return { ...q, ok };
    });

    recordTestResult({
      label,
      dir,
      total: questions.length,
      correct,
      durationSec,
      wrongKeys,
    });

    finished = true;
    resultSummary = { correct, total: questions.length, durationSec, wrongKeys, details };
    render();
    window.scrollTo(0, 0);
  }

  function renderResult() {
    const { correct, total, durationSec, wrongKeys, details } = resultSummary;
    const pct = Math.round((correct / total) * 100);
    const wrongDetails = details.filter((d) => !d.ok);

    container.innerHTML = `
      <section class="card" style="text-align:center;">
        <div style="font-size:13px;color:var(--muted);">${escapeHtml(label)}</div>
        <div style="font-size:34px;font-weight:700;color:var(--primary);margin:6px 0;">
          ${correct} / ${total} <span style="font-size:18px;">(${pct}%)</span>
        </div>
        <div style="font-size:13px;color:var(--muted);">所要時間：${formatDuration(durationSec)}</div>

        <div class="grid-2 mt-12">
          ${wrongKeys.length > 0
            ? `<button type="button" class="btn btn-primary" id="res-retry">間違えた${wrongKeys.length}問を再テスト</button>`
            : `<a href="#test" class="btn btn-primary">別のテストへ</a>`
          }
          <a href="#home" class="btn">ホームへ</a>
        </div>

        ${wrongKeys.length > 0 ? `
          <button type="button" class="btn btn-soft btn-full mt-8" id="res-star-all">
            ★ 間違えた問題をまとめて要復習に追加
          </button>
        ` : ''}
      </section>

      <section class="card">
        <h2 class="section-title">間違えた問題（${wrongDetails.length}問）</h2>
        ${wrongDetails.length === 0 ? `<div class="empty-text" style="color:var(--ok);font-weight:700;">全問正解です！</div>` : `
          ${wrongDetails.map((d) => `
            <div class="word-row">
              <div class="word-main">
                <div class="word-meta">
                  <span class="badge badge-${d.word.dir}">${d.word.dirLabel}</span>
                  ${importanceBadgeHtml(d.word.imp)}
                  <span class="badge badge-miss">累計ミス ${getMistakeCount(d.word.key)}回</span>
                </div>
                <div class="word-en">${escapeHtml(d.word.en)}</div>
                <div class="word-ja">${formatJaHtml(d.word.ja)}</div>
                <div style="font-size:12px;color:var(--ng);margin-top:2px;">
                  あなたの解答：${escapeHtml(formatUserAnswer(d.answer))}
                </div>
              </div>
              <div class="word-actions">
                <button type="button" class="icon-btn" data-speak="${escapeHtml(d.word.en)}">🔊</button>
                <button type="button" class="icon-btn ${isStarred(d.word.key) ? 'starred' : ''}" data-star="${escapeHtml(d.word.key)}">★</button>
              </div>
            </div>
          `).join('')}
        `}
      </section>
    `;

    container.querySelector('#res-retry')?.addEventListener('click', () => {
      setCustomTest(wrongKeys, `${label}（間違い復習）`);
      renderTest(container, 'custom');
    });

    container.querySelector('#res-star-all')?.addEventListener('click', (e) => {
      addStars(wrongKeys);
      e.currentTarget.textContent = '★ すべて要復習に追加しました';
      e.currentTarget.disabled = true;
      container.querySelectorAll('[data-star]').forEach((b) => b.classList.add('starred'));
    });

    container.querySelectorAll('[data-speak]').forEach((btn) => {
      btn.addEventListener('click', () => speakEnglish(btn.dataset.speak));
    });

    container.querySelectorAll('[data-star]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const on = toggleStar(btn.dataset.star);
        btn.classList.toggle('starred', on);
      });
    });
  }

  function render() {
    if (finished) {
      renderResult();
      return;
    }

    const q = questions[idx];
    const answeredCount = questions.filter((item) => item.answer !== '').length;
    const pct = Math.round(((idx + 1) / questions.length) * 100);
    const missCount = getMistakeCount(q.word.key);

    container.innerHTML = `
      <div class="flex-between" style="margin-bottom:6px;font-size:13px;">
        <strong>${escapeHtml(label)}</strong>
        <span>${idx + 1} / ${questions.length}（解答済 ${answeredCount}）</span>
      </div>
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>

      <div class="question-box">
        <div class="flex-between">
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <span class="badge badge-${q.word.dir}">${q.word.dirLabel}</span>
            ${importanceBadgeHtml(q.word.imp)}
            ${missCount > 0 ? `<span class="badge badge-miss">ミス ${missCount}回</span>` : ''}
          </div>
          ${q.word.dir === 'ej' ? `<button type="button" class="icon-btn" id="test-speak">🔊</button>` : ''}
        </div>
        <div class="question-text">${q.word.dir === 'ej' ? escapeHtml(q.word.en) : formatJaHtml(q.word.ja)}</div>
      </div>

      ${q.word.dir === 'ej' ? `
        <div class="choice-list">
          ${q.choices.map((c, cIdx) => {
            const isDontKnow = c === DONT_KNOW_VALUE;
            return `
              <button type="button" class="choice-btn ${q.answer === c ? 'selected' : ''}" data-tchoice="${cIdx}" ${isDontKnow ? 'style="margin-top:4px;"' : ''}>
                <span class="choice-num">${isDontKnow ? '?' : cIdx + 1}</span>
                <span>${escapeHtml(formatChoiceLabel(c))}</span>
              </button>
            `;
          }).join('')}
        </div>
      ` : `
        <div class="card">
          <input
            type="text"
            id="test-input"
            name="test-answer"
            class="input"
            placeholder="英語を入力してEnterで次へ"
            autocomplete="off"
            autocorrect="off"
            autocapitalize="off"
            spellcheck="false"
            enterkeyhint="${idx + 1 < questions.length ? 'next' : 'done'}"
            value="${escapeHtml(q.answer)}"
          />
        </div>
      `}

      <div class="grid-2">
        <button type="button" class="btn" id="btn-prev" ${idx === 0 ? 'disabled' : ''}>← 前の問題</button>
        ${idx + 1 < questions.length
          ? `<button type="button" class="btn btn-primary" id="btn-next">次の問題 →</button>`
          : `<button type="button" class="btn btn-primary" id="btn-finish">採点する</button>`
        }
      </div>

      <div class="card mt-12">
        <div class="flex-between">
          <button type="button" class="btn btn-sm" id="btn-toggle-grid">${showGrid ? '一覧を閉じる' : '問題一覧から移動'}</button>
          <button type="button" class="btn btn-sm btn-soft" id="btn-finish-now">ここで採点</button>
        </div>
        ${showGrid ? `
          <div class="q-grid">
            ${questions.map((item, i) => `
              <button type="button" class="q-num-btn ${i === idx ? 'current' : item.answer ? 'answered' : ''}" data-jump="${i}">${i + 1}</button>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;

    container.querySelector('#test-speak')?.addEventListener('click', () => speakEnglish(q.word.en));

    if (q.word.dir === 'ej') {
      container.querySelectorAll('[data-tchoice]').forEach((btn) => {
        btn.addEventListener('click', () => {
          q.answer = q.choices[Number(btn.dataset.tchoice)];
          if (idx + 1 < questions.length) {
            idx++;
          }
          render();
        });
      });
    } else {
      const input = container.querySelector('#test-input');
      if (input) {
        input.focus();
        input.addEventListener('input', () => {
          q.answer = input.value;
        });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            if (idx + 1 < questions.length) {
              idx++;
              render();
            } else {
              finishTest();
            }
          }
        });
      }
    }

    container.querySelector('#btn-prev')?.addEventListener('click', () => {
      if (idx > 0) {
        idx--;
        render();
      }
    });

    container.querySelector('#btn-next')?.addEventListener('click', () => {
      if (idx + 1 < questions.length) {
        idx++;
        render();
      }
    });

    container.querySelector('#btn-finish')?.addEventListener('click', finishTest);
    container.querySelector('#btn-finish-now')?.addEventListener('click', () => {
      const unanswered = questions.length - answeredCount;
      if (unanswered === 0 || confirm(`未解答が${unanswered}問あります。採点しますか？`)) {
        finishTest();
      }
    });

    container.querySelector('#btn-toggle-grid')?.addEventListener('click', () => {
      showGrid = !showGrid;
      render();
    });

    container.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        idx = Number(btn.dataset.jump);
        render();
      });
    });
  }

  render();
}

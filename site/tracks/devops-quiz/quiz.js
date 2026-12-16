// DevOps Practice Quiz UI. Logic lives in quiz-core.js; this file renders screens.
(function () {
  const C = window.QuizCore;
  const BANK = C.buildBank(window.DEVOPS_QUIZ || []);
  const TOPICS = C.topics(BANK);
  const BY_ID = Object.fromEntries(BANK.map((q) => [q.id, q]));
  const app = document.getElementById('app');
  const SESSION_SIZES = [10, 20, 0]; // 0 = all
  const EXAM_N = 20;
  const EXAM_MS = 15 * 60 * 1000;

  let P = load();
  let view = { name: 'home' };
  let timer = null;
  let prefs = { size: 10 };

  // ---------- storage ----------
  function load() {
    try {
      return C.clean(JSON.parse(localStorage.getItem(C.STORE_KEY) || 'null')) || C.emptyProgress();
    } catch {
      return C.emptyProgress();
    }
  }
  function save() {
    try { localStorage.setItem(C.STORE_KEY, JSON.stringify(P)); } catch {}
  }

  // ---------- helpers ----------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  // Escape first, then allow `code` and **bold** from the bank.
  function md(s) {
    return esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }
  const LETTERS = ['A', 'B', 'C', 'D'];
  function listFor(topic) {
    return topic ? BANK.filter((q) => q.topic === topic) : BANK;
  }
  function bar(s) {
    const pct = (n) => (s.total ? (n / s.total) * 100 : 0);
    return `<div class="qz-bar"><i class="m" style="width:${pct(s.mastered)}%"></i><i class="l" style="width:${pct(s.learning)}%"></i><i class="w" style="width:${pct(s.weak)}%"></i></div>`;
  }
  function bottom(html) {
    return `<div class="qz-bottom"><div class="qz-bottom-inner">${html}</div></div>`;
  }
  function go(next, push) {
    stopTimer();
    view = next;
    if (push !== false) {
      const hash = '#' + next.name;
      if (location.hash !== hash) history.pushState(null, '', hash);
    }
    render();
    window.scrollTo(0, 0);
  }
  function stopTimer() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  // ---------- home ----------
  function renderHome() {
    const s = C.summary(P, BANK);
    const review = C.reviewList(P, BANK).length;
    const acc = s.tries ? Math.round((s.right / s.tries) * 100) + '%' : '-';
    const last = P.exams.length ? P.exams[P.exams.length - 1] : null;
    let html = `
      <div class="ed-kicker">DevOps / Practice</div>
      <h1 class="qz-h1">DevOps Practice Quiz</h1>
      <p class="qz-small">${BANK.length} câu, ${TOPICS.length} chủ đề. Tiến độ lưu trên máy này.</p>
      <div class="qz-stats">
        <div class="qz-stat"><b>${s.mastered}</b><span>Đã thuộc</span></div>
        <div class="qz-stat"><b>${s.learning + s.weak}</b><span>Đang học</span></div>
        <div class="qz-stat"><b>${s.new}</b><span>Chưa làm</span></div>
        <div class="qz-stat"><b>${acc}</b><span>Chắc đúng</span></div>
      </div>
      ${bar(s)}
      <div class="qz-legend">
        <span><i class="qz-dot" style="background:var(--ok)"></i>Thuộc (đúng chắc 3 lần liền)</span>
        <span><i class="qz-dot" style="background:var(--warn)"></i>Đang học</span>
        <span><i class="qz-dot" style="background:var(--danger)"></i>Sai / đoán</span>
      </div>

      <h2 class="qz-h2">Chế độ</h2>
      <div class="qz-modes">
        <button class="qz-mode primary" data-act="practice" data-topic="">
          <b>Luyện tập</b><span>Trả lời, xem giải thích ngay. Câu sai ra trước.</span></button>
        <button class="qz-mode" data-act="review" ${review ? '' : 'disabled'}>
          <b>Ôn câu yếu (${review})</b><span>Câu sai, câu đoán, câu chưa thuộc.</span></button>
        <button class="qz-mode" data-act="exam">
          <b>Thi thử 20 câu / 15 phút</b><span>${last ? `Lần trước: ${last.score}/${last.n}` : 'Giống bài quiz thật, chấm cuối bài.'}</span></button>
        <button class="qz-mode" data-act="browse">
          <b>Đọc hiểu</b><span>Xem đáp án và giải thích, tìm theo từ khóa.</span></button>
      </div>

      <h2 class="qz-h2">Số câu mỗi lượt</h2>
      <div class="qz-seg">${SESSION_SIZES.map((n) => `<button data-size="${n}" class="${prefs.size === n ? 'on' : ''}">${n || 'Tất cả'}</button>`).join('')}</div>

      <h2 class="qz-h2">Theo chủ đề</h2>`;
    TOPICS.forEach((t) => {
      const ts = C.summary(P, listFor(t));
      html += `
        <button class="qz-topic" data-act="practice" data-topic="${esc(t)}">
          <div class="qz-topic-main">
            <div class="qz-topic-name">${esc(t)}</div>
            ${bar(ts)}
            <div class="qz-small">${ts.mastered}/${ts.total} thuộc${ts.weak ? ` · ${ts.weak} yếu` : ''}${ts.new ? ` · ${ts.new} mới` : ''}</div>
          </div>
          <span class="qz-topic-go">Học</span>
        </button>`;
    });
    html += `
      <h2 class="qz-h2">Điện thoại và iPad</h2>
      <div class="qz-card">
        <p class="qz-small" style="margin-top:0">Mỗi máy lưu tiến độ riêng. Sao chép mã ở máy này, dán vào máy kia để gộp.</p>
        <div class="qz-tags">
          <button class="qz-btn-sm" data-act="copy">Sao chép mã tiến độ</button>
          <button class="qz-btn-sm" data-act="paste">Dán mã</button>
          <button class="qz-btn-sm" data-act="reset">Xóa tiến độ</button>
        </div>
      </div>`;
    app.innerHTML = html;
  }

  // ---------- practice ----------
  function startPractice(list, title) {
    const n = prefs.size || list.length;
    const qs = C.pickPractice(P, list, n);
    if (!qs.length) return;
    go({ name: 'practice', title, qs, i: 0, opts: C.options(qs[0]), picked: -1, log: [] });
  }

  function renderPractice() {
    const v = view;
    const q = v.qs[v.i];
    const done = v.picked >= 0;
    const ok = done && v.opts[v.picked].ok;
    const e = C.entry(P, q.id);
    let html = `
      <div class="qz-head">
        <span class="qz-small">${esc(v.title)} · ${v.i + 1}/${v.qs.length}</span>
        <span class="qz-tags">
          <button class="qz-btn-sm ${e.f ? 'on' : ''}" data-act="flag">${e.f ? 'Đã đánh dấu' : 'Đánh dấu'}</button>
          <button class="qz-btn-sm" data-act="quit">Thoát</button>
        </span>
      </div>
      <div class="qz-progress"><i style="width:${(v.i / v.qs.length) * 100}%"></i></div>
      <div class="qz-small">${esc(q.topic)}${e.s ? ` · đã làm ${e.s} lần, sai ${e.w}` : ' · câu mới'}</div>
      <div class="qz-q">${md(q.question)}</div>`;
    v.opts.forEach((o, k) => {
      let cls = '';
      if (done) {
        if (o.ok) cls = 'right';
        else if (k === v.picked) cls = 'wrong';
      }
      const why = done && !o.ok && o.why ? `<span class="qz-why">${md(o.why)}</span>` : '';
      html += `<button class="qz-opt ${cls}" data-pick="${k}" ${done ? 'disabled' : ''}><span class="k">${LETTERS[k]}</span><span>${md(o.text)}${why}</span></button>`;
    });
    if (done) {
      html += `
        <div class="qz-expl ${ok ? 'ok' : 'bad'}">
          <div class="qz-expl-title">${ok ? 'Đúng' : `Sai. Đáp án đúng: ${LETTERS[v.opts.findIndex((o) => o.ok)]}`}</div>
          ${md(q.expl)}
        </div>`;
      html += ok
        ? bottom(`<button class="qz-btn warn" data-act="next" data-r="guess">Đoán trúng</button><button class="qz-btn ok" data-act="next" data-r="sure">Chắc chắn</button>`)
        : bottom(`<button class="qz-btn primary" data-act="next" data-r="wrong">Tiếp</button>`);
    } else {
      html += `<p class="qz-small">Phím tắt: 1-4 hoặc A-D để chọn.</p>`;
    }
    app.innerHTML = html;
  }

  function nextPractice(result) {
    const v = view;
    const q = v.qs[v.i];
    C.record(P, q.id, result);
    save();
    v.log.push({ id: q.id, result });
    if (v.i + 1 >= v.qs.length) {
      go({ name: 'done', title: v.title, log: v.log }, false);
      return;
    }
    v.i += 1;
    v.opts = C.options(v.qs[v.i]);
    v.picked = -1;
    render();
    window.scrollTo(0, 0);
  }

  function renderDone() {
    const v = view;
    const sure = v.log.filter((x) => x.result === 'sure').length;
    const guess = v.log.filter((x) => x.result === 'guess').length;
    const wrong = v.log.filter((x) => x.result === 'wrong');
    let html = `
      <div class="ed-kicker">Xong lượt</div>
      <h1 class="qz-h1">${esc(v.title)}</h1>
      <div class="qz-stats">
        <div class="qz-stat"><b>${sure}</b><span>Chắc đúng</span></div>
        <div class="qz-stat"><b>${guess}</b><span>Đoán trúng</span></div>
        <div class="qz-stat"><b>${wrong.length}</b><span>Sai</span></div>
        <div class="qz-stat"><b>${v.log.length}</b><span>Tổng</span></div>
      </div>`;
    if (wrong.length || guess) {
      html += `<h2 class="qz-h2">Xem lại câu sai và câu đoán</h2>`;
      v.log.filter((x) => x.result !== 'sure').forEach((x) => { html += itemCard(BY_ID[x.id], true); });
    }
    html += bottom(`<button class="qz-btn" data-act="home">Trang chính</button><button class="qz-btn primary" data-act="again">Lượt tiếp</button>`);
    app.innerHTML = html;
  }

  // ---------- exam ----------
  function startExam() {
    const qs = C.pickExam(BANK, EXAM_N);
    if (!qs.length) return;
    go({ name: 'exam', qs, opts: qs.map((q) => C.options(q)), ans: qs.map(() => -1), i: 0, end: Date.now() + EXAM_MS });
  }

  function examLeft() {
    return Math.max(0, view.end - Date.now());
  }
  function fmt(ms) {
    const s = Math.ceil(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function renderExam() {
    const v = view;
    const q = v.qs[v.i];
    const left = examLeft();
    const answered = v.ans.filter((a) => a >= 0).length;
    let html = `
      <div class="qz-head">
        <span class="qz-small">Câu ${v.i + 1}/${v.qs.length} · đã chọn ${answered}</span>
        <span id="qz-timer" class="qz-timer ${left < 120000 ? 'low' : ''}">${fmt(left)}</span>
      </div>
      <div class="qz-grid">${v.qs.map((_, k) => `<button data-jump="${k}" class="${v.ans[k] >= 0 ? 'done' : ''} ${k === v.i ? 'cur' : ''}">${k + 1}</button>`).join('')}</div>
      <div class="qz-small" style="margin-top:12px">${esc(q.topic)}</div>
      <div class="qz-q">${md(q.question)}</div>`;
    v.opts[v.i].forEach((o, k) => {
      html += `<button class="qz-opt ${v.ans[v.i] === k ? 'picked' : ''}" data-pick="${k}"><span class="k">${LETTERS[k]}</span><span>${md(o.text)}</span></button>`;
    });
    html += `<p class="qz-small"><button class="qz-link" data-act="submit">Nộp bài</button> · <button class="qz-link" data-act="quit">Bỏ bài thi</button></p>`;
    html += bottom(`<button class="qz-btn" data-act="prev" ${v.i ? '' : 'disabled'}>Câu trước</button>` +
      (v.i + 1 < v.qs.length
        ? `<button class="qz-btn primary" data-act="nextq">Câu sau</button>`
        : `<button class="qz-btn primary" data-act="submit">Nộp bài</button>`));
    app.innerHTML = html;
    if (!timer) {
      timer = setInterval(() => {
        const el = document.getElementById('qz-timer');
        const l = examLeft();
        if (el) { el.textContent = fmt(l); el.classList.toggle('low', l < 120000); }
        if (l <= 0) submitExam(true);
      }, 1000);
    }
  }

  function submitExam(timeUp) {
    const v = view;
    if (!timeUp) {
      const blank = v.ans.filter((a) => a < 0).length;
      if (blank && !confirm(`Còn ${blank} câu chưa chọn. Nộp bài?`)) return;
    }
    stopTimer();
    let score = 0;
    const rows = v.qs.map((q, k) => {
      const ok = v.ans[k] >= 0 && v.opts[k][v.ans[k]].ok;
      if (ok) score += 1;
      C.record(P, q.id, ok ? 'right' : 'wrong');
      return { q, ok, pick: v.ans[k], opts: v.opts[k] };
    });
    const used = EXAM_MS - examLeft();
    P.exams.push({ t: Date.now(), score, n: v.qs.length, ms: used });
    P.exams = P.exams.slice(-30);
    save();
    go({ name: 'result', rows, score, used, timeUp }, false);
  }

  function renderResult() {
    const v = view;
    const byTopic = {};
    v.rows.forEach((r) => {
      const t = (byTopic[r.q.topic] = byTopic[r.q.topic] || { n: 0, ok: 0 });
      t.n += 1;
      if (r.ok) t.ok += 1;
    });
    let html = `
      <div class="ed-kicker">Kết quả thi thử${v.timeUp ? ' · hết giờ' : ''}</div>
      <div class="qz-score">${v.score}/${v.rows.length}</div>
      <p class="qz-small">${Math.round((v.score / v.rows.length) * 100)}% · làm trong ${fmt(v.used)}</p>
      <div class="qz-card"><table class="ed-table" style="width:100%"><tbody>
        ${Object.keys(byTopic).map((t) => `<tr><td>${esc(t)}</td><td style="text-align:right">${byTopic[t].ok}/${byTopic[t].n}</td></tr>`).join('')}
      </tbody></table></div>
      <h2 class="qz-h2">Xem lại từng câu</h2>`;
    v.rows.forEach((r, k) => {
      html += `<div class="qz-card">
        <div class="qz-small">${k + 1}. ${esc(r.q.topic)} · <b style="color:var(${r.ok ? '--ok' : '--danger'})">${r.ok ? 'Đúng' : r.pick < 0 ? 'Bỏ trống' : 'Sai'}</b></div>
        <div class="qz-q">${md(r.q.question)}</div>
        ${r.opts.map((o, j) => `<div class="qz-opt ${o.ok ? 'right' : j === r.pick ? 'wrong' : ''}"><span class="k">${LETTERS[j]}</span><span>${md(o.text)}${!o.ok && o.why ? `<span class="qz-why">${md(o.why)}</span>` : ''}</span></div>`).join('')}
        <div class="qz-expl ${r.ok ? 'ok' : 'bad'}">${md(r.q.expl)}</div>
      </div>`;
    });
    html += bottom(`<button class="qz-btn" data-act="home">Trang chính</button><button class="qz-btn primary" data-act="exam">Thi lại</button>`);
    app.innerHTML = html;
  }

  // ---------- browse ----------
  function itemCard(q, open) {
    const e = C.entry(P, q.id);
    const st = C.status(P, q.id);
    const label = { new: 'mới', weak: 'yếu', learning: 'đang học', mastered: 'thuộc' }[st];
    return `<details class="qz-card qz-item" ${open ? 'open' : ''}>
      <summary>
        <div class="qz-tags"><span class="qz-small">${esc(q.topic)} · ${label}</span>${e.f ? '<span class="ed-badge ed-badge-warn">đánh dấu</span>' : ''}</div>
        <div class="qz-q">${md(q.question)}</div>
        ${open ? '' : '<div class="qz-small">Nghĩ đáp án trước, rồi chạm để xem.</div>'}
      </summary>
      <div class="qz-ans">${md(q.correct)}</div>
      <ul class="qz-wrongs">${q.wrongs.map((w, j) => `<li>${md(w)}${q.why[j] ? `<span class="qz-why">${md(q.why[j])}</span>` : ''}</li>`).join('')}</ul>
      <div class="qz-expl">${md(q.expl)}</div>
      <button class="qz-btn-sm ${e.f ? 'on' : ''}" data-flag="${q.id}">${e.f ? 'Bỏ đánh dấu' : 'Đánh dấu'}</button>
    </details>`;
  }

  function browseMatches() {
    const v = view;
    const needle = (v.query || '').trim().toLowerCase();
    return listFor(v.topic).filter((q) => {
      if (v.filter === 'flag' && !C.entry(P, q.id).f) return false;
      if (v.filter === 'weak' && C.status(P, q.id) !== 'weak') return false;
      if (!needle) return true;
      return [q.question, q.correct, q.expl].concat(q.wrongs, q.why).join(' ').toLowerCase().includes(needle);
    });
  }

  function renderBrowse() {
    const v = view;
    const list = browseMatches();
    app.innerHTML = `
      <div class="qz-head"><h1 class="qz-h1" style="margin:0">Đọc hiểu</h1><button class="qz-btn-sm" data-act="home">Trang chính</button></div>
      <input id="qz-q" class="qz-search" type="search" placeholder="Tìm: dns, iam, rollback..." value="${esc(v.query || '')}" />
      <div class="qz-seg">
        <button data-topic-f="" class="${!v.topic ? 'on' : ''}">Tất cả</button>
        ${TOPICS.map((t) => `<button data-topic-f="${esc(t)}" class="${v.topic === t ? 'on' : ''}">${esc(t)}</button>`).join('')}
      </div>
      <div class="qz-seg">
        <button data-filter="" class="${!v.filter ? 'on' : ''}">Mọi câu</button>
        <button data-filter="weak" class="${v.filter === 'weak' ? 'on' : ''}">Câu yếu</button>
        <button data-filter="flag" class="${v.filter === 'flag' ? 'on' : ''}">Đã đánh dấu</button>
      </div>
      <p class="qz-small">${list.length} câu${list.length ? '' : '. Đổi bộ lọc để xem thêm.'}</p>
      <div id="qz-list">${list.map((q) => itemCard(q, false)).join('')}</div>`;
  }

  // ---------- render + events ----------
  function render() {
    const fn = { home: renderHome, practice: renderPractice, done: renderDone, exam: renderExam, result: renderResult, browse: renderBrowse }[view.name];
    (fn || renderHome)();
  }

  app.addEventListener('click', (ev) => {
    const el = ev.target.closest('button');
    if (!el || el.disabled) return;
    const d = el.dataset;

    if (d.size !== undefined) { prefs.size = Number(d.size); render(); return; }
    if (d.pick !== undefined) {
      if (view.name === 'practice' && view.picked < 0) { view.picked = Number(d.pick); render(); }
      else if (view.name === 'exam') { view.ans[view.i] = Number(d.pick); render(); }
      return;
    }
    if (d.jump !== undefined) { view.i = Number(d.jump); render(); return; }
    if (d.topicF !== undefined) { view.topic = d.topicF || null; render(); return; }
    if (d.filter !== undefined) { view.filter = d.filter || null; render(); return; }
    if (d.flag) {
      C.toggleFlag(P, d.flag);
      save();
      const det = el.closest('details');
      const wasOpen = det && det.open;
      render();
      if (wasOpen) {
        const again = app.querySelector(`[data-flag="${d.flag}"]`);
        if (again) again.closest('details').open = true;
      }
      return;
    }

    switch (d.act) {
      case 'practice':
        startPractice(listFor(d.topic || null), d.topic || 'Tất cả');
        break;
      case 'review':
        startPractice(C.reviewList(P, BANK), 'Ôn câu yếu');
        break;
      case 'again':
        if (view.title === 'Ôn câu yếu') startPractice(C.reviewList(P, BANK), 'Ôn câu yếu');
        else startPractice(listFor(TOPICS.includes(view.title) ? view.title : null), view.title);
        if (view.name === 'done') go({ name: 'home' });
        break;
      case 'exam': startExam(); break;
      case 'browse': go({ name: 'browse', topic: null, filter: null, query: '' }); break;
      case 'home': go({ name: 'home' }); break;
      case 'quit':
        if (view.name === 'exam' && !confirm('Bỏ bài thi này?')) return;
        go({ name: 'home' });
        break;
      case 'next': nextPractice(d.r); break;
      case 'flag': C.toggleFlag(P, view.qs[view.i].id); save(); render(); break;
      case 'prev': view.i -= 1; render(); break;
      case 'nextq': view.i += 1; render(); window.scrollTo(0, 0); break;
      case 'submit': submitExam(false); break;
      case 'copy': copyCode(); break;
      case 'paste': pasteCode(); break;
      case 'reset':
        if (confirm('Xóa toàn bộ tiến độ trên máy này? Không hoàn tác được.')) { P = C.emptyProgress(); save(); render(); }
        break;
    }
  });

  app.addEventListener('input', (ev) => {
    if (ev.target.id !== 'qz-q') return;
    view.query = ev.target.value;
    const list = browseMatches();
    document.getElementById('qz-list').innerHTML = list.map((q) => itemCard(q, false)).join('');
    const count = app.querySelector('#qz-list').previousElementSibling;
    if (count) count.textContent = `${list.length} câu`;
  });

  function copyCode() {
    const code = C.encode(P);
    if (window.edCopy) window.edCopy(code, 'Đã sao chép mã tiến độ');
    else prompt('Mã tiến độ:', code);
  }
  function pasteCode() {
    const code = prompt('Dán mã tiến độ từ máy kia:');
    if (!code) return;
    try {
      P = C.merge(P, C.decode(code));
      save();
      render();
      if (window.edToast) window.edToast('Đã gộp tiến độ');
    } catch {
      alert('Mã không hợp lệ.');
    }
  }

  // Keyboard for iPad with a keyboard: 1-4 / A-D to pick, Enter for next.
  document.addEventListener('keydown', (ev) => {
    if (ev.target.tagName === 'INPUT' || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const k = ev.key.toLowerCase();
    // A focused button handles Enter itself (for example "Đoán trúng").
    if (k === 'enter' && ev.target.closest && ev.target.closest('button')) return;
    const opts = view.name === 'practice' ? view.opts : view.name === 'exam' ? view.opts[view.i] : [];
    let idx = '1234'.indexOf(k) >= 0 ? '1234'.indexOf(k) : 'abcd'.indexOf(k);
    if (k.length !== 1 || idx >= opts.length) idx = -1;
    if (view.name === 'practice') {
      if (view.picked < 0 && idx >= 0) { view.picked = idx; render(); }
      else if (view.picked >= 0 && k === 'enter') nextPractice(view.opts[view.picked].ok ? 'sure' : 'wrong');
    } else if (view.name === 'exam') {
      if (idx >= 0) { view.ans[view.i] = idx; render(); }
      else if (k === 'arrowright' && view.i + 1 < view.qs.length) { view.i += 1; render(); }
      else if (k === 'arrowleft' && view.i > 0) { view.i -= 1; render(); }
    }
  });

  // Browser back button returns to the home screen.
  window.addEventListener('popstate', () => {
    if (view.name === 'exam' && !confirm('Bỏ bài thi này?')) {
      history.pushState(null, '', '#exam');
      return;
    }
    go({ name: location.hash === '#browse' ? 'browse' : 'home', topic: null, filter: null, query: '' }, false);
  });

  if (location.hash === '#browse') view = { name: 'browse', topic: null, filter: null, query: '' };
  if (location.hash && location.hash !== '#browse') history.replaceState(null, '', location.pathname);
  render();
})();

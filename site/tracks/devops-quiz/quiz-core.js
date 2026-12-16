// Pure quiz logic: question ids, progress store, Leitner boxes and question picking.
// No DOM here, so it can be tested with plain node (see quiz-core.test.js).
(function (root) {
  const STORE_KEY = 'devops_quiz_progress_v1';
  const MASTERED_BOX = 3; // 3 sure, correct answers in a row
  const TOPIC_ORDER = [
    'Kubernetes', 'Linux', 'Networking', 'Docker', 'Terraform / IaC',
    'AWS', 'CI/CD & Git', 'Observability / SRE', 'Security', 'Scripting', 'DevOps General',
  ];

  // FNV-1a over the question text: stable ids, so progress survives reordering.
  function qid(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
  }

  function buildBank(raw) {
    return raw.map((q, i) => ({
      id: qid(q[1]),
      idx: i,
      topic: q[0],
      question: q[1],
      correct: q[2][0],
      wrongs: q[2].slice(1),
      expl: q[4] || '',
      why: Array.isArray(q[5]) ? q[5] : [], // why[j] explains wrongs[j]
    }));
  }

  function topics(bank) {
    const seen = new Set(bank.map((q) => q.topic));
    const ordered = TOPIC_ORDER.filter((t) => seen.has(t));
    seen.forEach((t) => { if (!ordered.includes(t)) ordered.push(t); });
    return ordered;
  }

  function emptyProgress() {
    return { v: 1, q: {}, exams: [] };
  }

  const FIELDS = ['b', 's', 'c', 'w', 'g', 'f', 't', 'ft'];

  function entry(p, id) {
    return p.q[id] || { b: 0, s: 0, c: 0, w: 0, g: 0, f: 0, t: 0, ft: 0 };
  }

  function num(x) {
    const n = Number(x);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  // Progress comes from localStorage or a pasted code: keep only known numeric fields,
  // so nothing from outside can reach the page as HTML.
  function clean(raw) {
    const out = emptyProgress();
    if (!raw || raw.v !== 1 || !raw.q || typeof raw.q !== 'object' || Array.isArray(raw.q)) return null;
    Object.keys(raw.q).forEach((id) => {
      const e = raw.q[id];
      if (!/^[0-9a-z]{1,8}$/.test(id) || !e || typeof e !== 'object') return;
      const c = {};
      FIELDS.forEach((k) => { c[k] = num(e[k]); });
      c.b = Math.min(Math.floor(c.b), MASTERED_BOX + 1);
      c.f = c.f ? 1 : 0;
      out.q[id] = c;
    });
    (Array.isArray(raw.exams) ? raw.exams : []).forEach((x) => {
      if (x && typeof x === 'object') out.exams.push({ t: num(x.t), score: num(x.score), n: num(x.n), ms: num(x.ms) });
    });
    out.exams = out.exams.slice(-30);
    return out;
  }

  // State of one question: new, weak (last try wrong or guessed), learning, mastered.
  function status(p, id) {
    const e = p.q[id];
    if (!e || !e.s) return 'new';
    if (e.b >= MASTERED_BOX) return 'mastered';
    if (e.b === 0) return 'weak';
    return 'learning';
  }

  // result: 'sure' | 'guess' | 'wrong' | 'right' (exam: no confidence asked)
  function record(p, id, result, now) {
    const e = Object.assign({}, entry(p, id));
    e.s += 1;
    e.t = now || Date.now();
    if (result === 'wrong') {
      e.w += 1;
      e.b = 0;
    } else if (result === 'guess') {
      e.c += 1;
      e.g += 1;
      e.b = 0;
    } else {
      e.c += 1;
      e.b = Math.min(e.b + 1, MASTERED_BOX + 1);
    }
    p.q[id] = e;
    return e;
  }

  function toggleFlag(p, id, now) {
    const e = Object.assign({}, entry(p, id));
    e.f = e.f ? 0 : 1;
    e.ft = now || Date.now();
    p.q[id] = e;
    return e.f;
  }

  function summary(p, list) {
    const out = { total: list.length, new: 0, weak: 0, learning: 0, mastered: 0, flagged: 0, tries: 0, right: 0 };
    list.forEach((q) => {
      out[status(p, q.id)] += 1;
      const e = p.q[q.id];
      if (e) {
        out.tries += e.s;
        out.right += e.c - e.g;
        if (e.f) out.flagged += 1;
      }
    });
    return out;
  }

  function shuffle(arr, rnd) {
    const a = arr.slice();
    const r = rnd || Math.random;
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Practice order: weak first, then new, then learning (oldest first), then mastered.
  function pickPractice(p, list, n, rnd) {
    const rank = { weak: 0, new: 1, learning: 2, mastered: 3 };
    const mixed = shuffle(list, rnd);
    mixed.sort((a, b) => {
      const d = rank[status(p, a.id)] - rank[status(p, b.id)];
      if (d) return d;
      return entry(p, a.id).t - entry(p, b.id).t;
    });
    return mixed.slice(0, n);
  }

  function reviewList(p, list) {
    return list.filter((q) => {
      const s = status(p, q.id);
      return s === 'weak' || s === 'learning';
    });
  }

  // Exam: n questions spread over topics in proportion to their size.
  function pickExam(list, n, rnd) {
    const byTopic = {};
    list.forEach((q) => { (byTopic[q.topic] = byTopic[q.topic] || []).push(q); });
    const names = Object.keys(byTopic);
    const quota = {};
    let used = 0;
    names.forEach((t) => {
      quota[t] = Math.floor((byTopic[t].length / list.length) * n);
      used += quota[t];
    });
    shuffle(names, rnd).forEach((t) => {
      if (used < n && quota[t] < byTopic[t].length) { quota[t] += 1; used += 1; }
    });
    let picked = [];
    names.forEach((t) => { picked = picked.concat(shuffle(byTopic[t], rnd).slice(0, quota[t])); });
    return shuffle(picked, rnd).slice(0, n);
  }

  // Options shown in random order; returns [{text, ok, why}].
  function options(q, rnd) {
    const wrong = q.wrongs.map((t, j) => ({ text: t, ok: false, why: (q.why || [])[j] || '' }));
    return shuffle([{ text: q.correct, ok: true, why: '' }].concat(wrong), rnd);
  }

  // Merge two progress objects (phone and iPad). Per question, the newer answer history
  // wins (by t) and the newer flag change wins (by ft), independently.
  function merge(a, b) {
    const out = { v: 1, q: Object.assign({}, a.q), exams: [] };
    Object.keys(b.q || {}).forEach((id) => {
      const x = out.q[id];
      const y = b.q[id];
      if (!x) { out.q[id] = y; return; }
      const m = (y.t || 0) > (x.t || 0) ? Object.assign({}, y) : Object.assign({}, x);
      const flagFrom = (y.ft || 0) > (x.ft || 0) ? y : x;
      m.f = flagFrom.f ? 1 : 0;
      m.ft = flagFrom.ft || 0;
      out.q[id] = m;
    });
    const seen = new Set();
    (a.exams || []).concat(b.exams || []).forEach((e) => {
      const k = e.t + ':' + e.score;
      if (!seen.has(k)) { seen.add(k); out.exams.push(e); }
    });
    out.exams.sort((x, y) => x.t - y.t);
    out.exams = out.exams.slice(-30);
    return out;
  }

  function encode(p) {
    return btoa(unescape(encodeURIComponent(JSON.stringify(p))));
  }

  function decode(code) {
    const p = clean(JSON.parse(decodeURIComponent(escape(atob(code.trim())))));
    if (!p) throw new Error('Not a progress code');
    return p;
  }

  const api = {
    STORE_KEY, MASTERED_BOX, qid, clean, buildBank, topics, emptyProgress, entry, status, record,
    toggleFlag, summary, shuffle, pickPractice, reviewList, pickExam, options, merge, encode, decode,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QuizCore = api;
})(typeof window !== 'undefined' ? window : globalThis);

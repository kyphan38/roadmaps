// Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../site/tracks/devops-quiz/quiz-core.js');

global.window = {};
require('../site/tracks/devops-quiz/quiz-data.js');
const BANK = C.buildBank(window.DEVOPS_QUIZ);

test('bank has unique ids and four options each', () => {
  assert.ok(BANK.length > 200);
  assert.equal(new Set(BANK.map((q) => q.id)).size, BANK.length);
  BANK.forEach((q) => assert.equal(q.wrongs.length, 3));
});

test('topics follow the fixed order', () => {
  assert.deepEqual(C.topics(BANK).slice(0, 2), ['Kubernetes', 'Linux']);
});

test('three sure answers in a row make a question mastered', () => {
  const p = C.emptyProgress();
  const id = BANK[0].id;
  assert.equal(C.status(p, id), 'new');
  C.record(p, id, 'sure');
  assert.equal(C.status(p, id), 'learning');
  C.record(p, id, 'sure');
  C.record(p, id, 'sure');
  assert.equal(C.status(p, id), 'mastered');
});

test('a guess or a wrong answer sends the question back to weak', () => {
  const p = C.emptyProgress();
  const id = BANK[0].id;
  C.record(p, id, 'sure');
  C.record(p, id, 'guess');
  assert.equal(C.status(p, id), 'weak');
  C.record(p, id, 'sure');
  C.record(p, id, 'wrong');
  assert.equal(C.status(p, id), 'weak');
  assert.equal(C.entry(p, id).w, 1);
});

test('practice puts weak questions first', () => {
  const p = C.emptyProgress();
  const weak = BANK[5].id;
  C.record(p, weak, 'wrong');
  const picked = C.pickPractice(p, BANK, 10);
  assert.equal(picked[0].id, weak);
  assert.equal(picked.length, 10);
});

test('exam picks 20 distinct questions across topics', () => {
  const qs = C.pickExam(BANK, 20);
  assert.equal(qs.length, 20);
  assert.equal(new Set(qs.map((q) => q.id)).size, 20);
  assert.ok(new Set(qs.map((q) => q.topic)).size >= 8);
});

test('options keep exactly one correct answer', () => {
  const opts = C.options(BANK[0]);
  assert.equal(opts.length, 4);
  assert.equal(opts.filter((o) => o.ok).length, 1);
});

test('progress code round-trips and merge keeps the newer entry', () => {
  global.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
  global.atob = (s) => Buffer.from(s, 'base64').toString('binary');
  const a = C.emptyProgress();
  const b = C.emptyProgress();
  const id = BANK[0].id;
  C.record(a, id, 'wrong', 100);
  C.record(b, id, 'sure', 200);
  C.record(b, BANK[1].id, 'sure', 50);
  b.exams.push({ t: 1, score: 15, n: 20 });
  const merged = C.merge(a, C.decode(C.encode(b)));
  assert.equal(merged.q[id].t, 200);
  assert.ok(merged.q[BANK[1].id]);
  assert.equal(merged.exams.length, 1);
});

test('clean drops bad shapes and turns every field into a number', () => {
  assert.equal(C.clean({ v: 1, q: null }), null);
  assert.equal(C.clean({ v: 1, q: [] }), null);
  assert.equal(C.clean({ v: 2, q: {} }), null);
  const p = C.clean({
    v: 1,
    q: { abc: { s: '<img src=x onerror=alert(1)>', b: 99, f: 'yes' }, '<bad>': { s: 1 } },
    exams: [{ t: 1, score: '<b>', n: 20 }, 'junk'],
  });
  assert.deepEqual(Object.keys(p.q), ['abc']);
  assert.equal(p.q.abc.s, 0);
  assert.equal(p.q.abc.b, C.MASTERED_BOX + 1);
  assert.equal(p.q.abc.f, 0); // not a number, so not flagged
  assert.deepEqual(p.exams, [{ t: 1, score: 0, n: 20, ms: 0 }]);
});

test('merge keeps the newer flag change even when answers are older', () => {
  const id = BANK[0].id;
  const a = C.emptyProgress();
  C.record(a, id, 'sure', 500);
  const b = C.clean(JSON.parse(JSON.stringify(a)));
  C.toggleFlag(b, id, 900);
  assert.equal(C.merge(a, b).q[id].f, 1);
  C.toggleFlag(a, id, 1000);
  C.toggleFlag(a, id, 1100);
  assert.equal(C.merge(a, b).q[id].f, 0);
});

test('every wrong option carries its own reason', () => {
  BANK.forEach((q) => assert.equal(q.why.length, 3, q.question));
  const q = BANK[0];
  C.options(q).forEach((o) => {
    if (o.ok) assert.equal(o.why, '');
    else assert.equal(o.why, q.why[q.wrongs.indexOf(o.text)]);
  });
});

// 🟠 ばらばら（うら）の記録の保存テスト：node tests/ura-store-test.js
// 本物の js/data.js と js/store.js を、にせの localStorage の上で 何度も「起動」して確かめる。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '..', 'js');
const src = ['data.js', 'store.js'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n') + '\n;Store';
const KEY = 'kuku-renshu-v1';
function makeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
function boot(storage) {
  const ctx = { localStorage: storage, console, Date, Math, JSON };
  vm.createContext(ctx);
  return vm.runInContext(src, ctx);
}
const clone = (o) => JSON.parse(JSON.stringify(o));
const raw = (st) => JSON.parse(st.getItem(KEY));
let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) pass++; else { fail++; console.log('NG ', msg); } }
function eq(a, b, msg) { ok(JSON.stringify(a) === JSON.stringify(b), `${msg}\n     got ${JSON.stringify(a)}\n    want ${JSON.stringify(b)}`); }

// ---------- 1) はじめて ----------
{
  const S = boot(makeStorage());
  eq(clone(S.ura), { problems: {}, done: {} }, 'はじめて：うらの記録は 空');
  eq(clone(S.uraOf(7, 6)), { attempts: 0, correct: 0, correctWithoutHint: 0, correctWithHint: 0, correctWithExternalHint: 0, manualCorrect: 0, padCorrect: 0, recognitionErrors: 0, readNumber: 0, lastPracticed: null }, 'はじめて：問題ごとの記録は 0');
}

// ---------- 2) 古い記録（うら なし）からの読みこみ：ほかは そのまま ----------
{
  const old = {
    version: 2, settings: { dan: 7, micMode: 'B' },
    multiplication: { 7: { 6: { attempts: 5, correct: 4, growthLevel: 2 } } },
    chain: { 7: { 9: true, '9-down': true, '9-random': true } }, recitation: { a: 1 }, recital: { 7: { count: 2 } },
    sessions: [{ sessionId: 's1', mode: 'chain', order: 'random', events: [] }],
    shops: { 1: { deliveries: 7, selected: 'gold', history: [], introSeen: true } },
    town: { placed: [{ id: 'x', kind: 'flower', c: 0, r: 0 }], stock: { flower: 2, tree: 3, bench: 3 } },
  };
  const before = JSON.stringify(old);
  const st = makeStorage({ [KEY]: before });
  const S = boot(st);
  eq(clone(S.ura), { problems: {}, done: {} }, '古い記録：うらは 空から');
  ok(st.getItem(KEY) === before, '古い記録：読むだけでは 書きかえない');
  S.recordUraCorrect(7, 6, { hint: 'none', seconds: 2.34, retries: 0 });
  const r = raw(st);
  eq([r.multiplication['7']['6'].correct, r.chain['7'], r.recitation, r.recital['7'].count, r.shops['1'].deliveries, r.town.placed.length, r.settings.micMode],
    [4, { 9: true, '9-down': true, '9-random': true }, { a: 1 }, 2, 7, 1, 'B'], '保存後：表面の記録・ばらばら（おもて）の完走・本番暗唱・お店・町・設定は そのまま');
  eq(r.ura.problems['7']['6'].correct, 1, '保存後：うらの記録が 入る');
  eq(r.multiplication['7']['6'].correct, 4, 'うらの正解は 表面の成長記録を ふやさない');
}

// ---------- 3) 記録のしかた ----------
{
  const st = makeStorage();
  const S = boot(st);
  S.beginSession({ dan: 7, mode: 'ura', level: null, order: 'random' });
  S.recordUraCorrect(7, 6, { hint: 'none', seconds: 1.5, retries: 1 });
  S.recordUraCorrect(7, 6, { hint: 'app', seconds: 4, retries: 0 });
  S.recordUraCorrect(7, 2, { hint: 'none', manual: true });
  S.recordUraOther(7, 6, { pair: [6, 7], reason: 'reversed', heard: 'ろくしち' });
  S.recordUraUnheard(7, 6, { heard: 'しじゅうに', reason: 'read-number' });
  S.recordUraUnheard(7, 6, { heard: 'しち', reason: 'partial' });
  S.recordHint(7, 6, 'clue');
  S.recordHint(7, 6, 'answer');
  S.recordUraDone(7, { completed: true, clean: false });
  S.recordUraDone(7, { completed: true, clean: true });
  S.recordUraDone(7, { completed: false, count: 3 });
  S.endSession();
  const q = S.uraOf(7, 6);
  eq([q.attempts, q.correct, q.correctWithoutHint, q.correctWithHint, q.recognitionErrors, q.readNumber], [3, 2, 1, 1, 1, 1], '問題ごと：正解・ヒントあり/なし・ちがう九九・聞き取れない・答えの数字');
  eq([S.uraOf(7, 2).correct, S.uraOf(7, 2).manualCorrect], [1, 1], 'おうちのひとの ○');
  eq([S.ura.done['7'].count, S.ura.done['7'].clean], [2, 1], '9もん さいごまで：2回（ヒントなし・まちがいなし 1回）');
  const ses = raw(st).sessions;
  const s = ses[ses.length - 1];
  eq([s.mode, s.order, s.dan], ['ura', 'random', 7], 'セッション：mode ura');
  eq(s.events.map((e) => e.event), ['correct', 'correct', 'correct', 'other_answer', 'read_number', 'recognition_failed', 'hint', 'hint', 'chain_complete', 'chain_complete', 'chain_stop'], 'セッション：出来事');
  eq([s.events[3].said, s.events[3].reason], ['6×7', 'reversed'], 'セッション：ちがう九九の中身');
  eq(clone(boot(st).ura), clone(S.ura), '再読みこみ後も そのまま');
}

// 3b) おうちのひとの「👋 ヒント」：うらのセッションでは うらの記録だけ かわる
{
  const st = makeStorage();
  const S = boot(st);
  S.recordCorrect(7, 6, { hint: 'none', seconds: 2 });
  const front = JSON.stringify(S.problem(7, 6));
  S.endSession();
  S.beginSession({ dan: 7, mode: 'ura', level: null, order: 'random' });
  S.recordUraCorrect(7, 6, { hint: 'none', seconds: 1 });
  const ses = S.data.sessions[S.data.sessions.length - 1];
  ok(S.setExternalHint(ses.sessionId, 0, true), '👋：うらのセッションでも つけられる');
  eq([S.uraOf(7, 6).correctWithoutHint, S.uraOf(7, 6).correctWithExternalHint], [0, 1], '👋：うらの記録が かわる');
  ok(JSON.stringify(S.problem(7, 6)) === front, '👋：表面の成長記録は かわらない');
  S.setExternalHint(ses.sessionId, 0, false);
  eq([S.uraOf(7, 6).correctWithoutHint, S.uraOf(7, 6).correctWithExternalHint], [1, 0], '👋：はずすと もどる');
}

// ---------- 4) テストモード ----------
{
  const st = makeStorage();
  const S = boot(st);
  S.recordUraCorrect(3, 4, { hint: 'none' });
  const before = st.getItem(KEY);
  S.setSetting('testMode', true);
  const b2 = JSON.parse(st.getItem(KEY)).ura;
  S.recordUraCorrect(3, 4, { hint: 'none' }); S.recordUraOther(3, 4, { pair: [3, 3] }); S.recordUraUnheard(3, 4, { reason: 'x' }); S.recordUraDone(3, { completed: true, clean: true });
  eq(JSON.parse(st.getItem(KEY)).ura, b2, 'テストモード：うらの記録は 保存しない');
  S.setSetting('testMode', false);
  eq(S.uraOf(3, 4).correct, 1, 'テストモード中の正解は 数えない');
  void before;
}

// ---------- 5) こわれたデータ ----------
{
  const st = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: {}, multiplication: {}, ura: { problems: { 7: { 6: { correct: 3, attempts: -2, readNumber: 'x', lastPracticed: 5 } }, 10: { 1: { correct: 9 } } }, done: { 7: { count: 2, clean: 'a' }, 0: { count: 1 } } } }) });
  const S = boot(st);
  eq([S.uraOf(7, 6).correct, S.uraOf(7, 6).attempts, S.uraOf(7, 6).readNumber, S.uraOf(7, 6).lastPracticed], [3, 0, 0, null], 'こわれたデータ：数を 0 以上の整数に');
  eq(Object.keys(S.ura.problems), ['7'], 'こわれたデータ：ない段は すてる');
  eq(clone(S.ura.done), { 7: { count: 2, clean: 0, last: null } }, 'こわれたデータ：完走の記録');
  const S2 = boot(makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: {}, multiplication: {}, ura: 'broken' }) }));
  eq(clone(S2.ura), { problems: {}, done: {} }, 'こわれたデータ：うらが こわれていたら 空から');
}

// ---------- 6) 書き出し・読みこみ ----------
{
  const st = makeStorage();
  const S = boot(st);
  S.recordUraCorrect(8, 8, { hint: 'none' }); S.recordUraDone(8, { completed: true, clean: true });
  const file = S.exportJSON();
  ok(JSON.parse(file).data.ura.problems['8']['8'].correct === 1, '書き出し：うらの記録が ふくまれる');
  const S2 = boot(makeStorage());
  ok(S2.importJSON(file).ok, '読みこみ：成功');
  eq(clone(S2.ura), clone(S.ura), '読みこみ：うらの記録が もどる');
  const oldFile = JSON.stringify({ app: 'kuku-renshu', data: { version: 2, settings: {}, multiplication: { 5: { 3: { correct: 2 } } } } });
  const S3 = boot(makeStorage());
  S3.recordUraCorrect(1, 1, { hint: 'none' });
  ok(S3.importJSON(oldFile).ok && JSON.stringify(S3.ura) === JSON.stringify({ problems: {}, done: {} }) && S3.problem(5, 3).correct === 2, '読みこみ：うらのない 古いファイルも 読める');
}

// ---------- 7) リセット ----------
{
  const st = makeStorage();
  const S = boot(st);
  S.recordUraCorrect(2, 3, { hint: 'none' }); S.recordUraDone(2, { completed: true, clean: true });
  S.resetRecords();
  eq(raw(st).ura, { problems: {}, done: {} }, 'リセット：うらの記録も 消える');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

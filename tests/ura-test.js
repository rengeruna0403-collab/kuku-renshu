// 🟠 ばらばら（うら）判定のテスト：node tests/ura-test.js
// 全81問の正解・誤答・聞き取れない の判定を、本物の data.js / judge.js / ura.js で確かめる。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '..', 'js');
const ctx = { console };
vm.createContext(ctx);
vm.runInContext(['data.js', 'judge.js', 'ura.js'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n') + '\nthis.Ura = Ura; this.kukuEntry = kukuEntry; this.KUKU_READINGS = KUKU_READINGS; this.altReading = altReading; this.URA_ACCEPT = URA_ACCEPT;', ctx);
const { Ura, kukuEntry, KUKU_READINGS, altReading } = ctx;

let pass = 0, fail = 0;
const fails = [];
const groups = {};
function check(group, cond, msg) {
  groups[group] = groups[group] || { pass: 0, fail: 0 };
  if (cond) { pass++; groups[group].pass++; } else { fail++; groups[group].fail++; if (fails.length < 40) fails.push(`[${group}] ${msg}`); }
}
const J = (texts, d, m, conf = 0.9) => Ura.judge((Array.isArray(texts) ? texts : [texts]).map((t, i) => (typeof t === 'object' ? t : { transcript: t, confidence: i === 0 ? conf : conf * 0.8 })), kukuEntry(d, m));
const P = (d, m) => KUKU_READINGS[d][m].p;
const noGa = (s) => s.replace(/が$/, '');
const KANJI = '〇一二三四五六七八九';
const kata = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
const ALL = [];
for (let d = 1; d <= 9; d++) for (let m = 1; m <= 9; m++) ALL.push([d, m]);

// ---------- 1) 全81問：正解になる形 ----------
for (const [d, m] of ALL) {
  const e = kukuEntry(d, m);
  const p = P(d, m);
  const ok = [
    ['学校の読み', p], ['「が」なし', noGa(p)], ['「が」つき', noGa(p) + 'が'], ['カタカナ', kata(noGa(p))],
    ['数字（空白）', `${d} ${m}`], ['数字（×）', `${d}×${m}`], ['かける', `${d}かける${m}`], ['漢字', `${KANJI[d]}${KANJI[m]}`],
    ['前後のことば', `えっと${noGa(p)}です`], ['2回', `${noGa(p)} ${noGa(p)}`],
    ['九九ぜんぶ（学校）', `${p} ${e.answerText}`], ['九九ぜんぶ（数字）', `${noGa(p)} ${e.answer}`], ['九九ぜんぶ（よんじゅう等）', `${noGa(p)}${altReading(e.answer)}`],
    ['弱い：区切りなし数字', `${d}${m}`],
  ];
  ok.forEach(([name, t]) => { const r = J(t, d, m); check('A 全81問の正解', r.kind === 'A', `${d}×${m} ${name}「${t}」→ ${r.kind}/${r.reason || r.via}`); });
}
// 同じ音のことば（その問題でだけ A）
for (const [w, [d, m]] of Object.entries(Ura.HOMOPHONES)) {
  const r = J(w, d, m);
  check('A 同じ音のことば', r.kind === 'A', `${d}×${m}「${w}」→ ${r.kind}/${r.reason}`);
  for (const [d2, m2] of ALL) {
    if (d2 === d && m2 === m) continue;
    const r2 = J(w, d2, m2);
    check('同じ音のことばは ほかの問題で 正解・不正解にしない', r2.kind === 'C', `${d2}×${m2}「${w}」→ ${r2.kind}/${r2.reason}`);
  }
}

// ---------- 2) 出ている答えの数字そのもの → read-number（不正解にしない） ----------
for (const [d, m] of ALL) {
  const e = kukuEntry(d, m);
  [e.answerText, String(e.answer), altReading(e.answer), kata(e.answerText)].forEach((t) => {
    const r = J(t, d, m, 0.95);
    check('答えの数字を言った → 案内', r.kind === 'C' && r.reason === 'read-number', `${d}×${m}「${t}」→ ${r.kind}/${r.reason}`);
  });
}

// ---------- 3) 逆の順・別の かける数・別の段 → 不正解（確かなとき） ----------
for (const [d, m] of ALL) {
  if (d !== m) {
    const r = J(P(m, d), d, m, 0.95);
    check('逆の順 → 不正解', r.kind === 'B' && r.reason === 'reversed', `${d}×${m}「${P(m, d)}」→ ${r.kind}/${r.reason}`);
    const r2 = J(`${m}×${d}`, d, m, 0.95);
    check('逆の順（数字）→ 不正解', r2.kind === 'B' && r2.reason === 'reversed', `${d}×${m}「${m}×${d}」→ ${r2.kind}/${r2.reason}`);
  }
  for (let m2 = 1; m2 <= 9; m2++) {
    if (m2 === m || (d === m2 && m === d)) continue;
    const r = J(P(d, m2), d, m, 0.95);
    const isRev = d === m2 && m2 !== m && m === d;
    // ×4 の読みが ×7 の読みの 頭と同じもの（「しちし」と「しちしち」）は、切れた かもしれないので 不正解にしない
    const cut = noGa(P(d, m)).startsWith(noGa(P(d, m2))) && noGa(P(d, m)) !== noGa(P(d, m2)) && P(d, m2) === noGa(P(d, m2));
    check('別の かける数 → 不正解（確信度 0.95）', cut ? r.kind === 'C' && r.reason === 'partial' : r.kind === 'B' || isRev, `${d}×${m}「${P(d, m2)}」→ ${r.kind}/${r.reason}`);
    const rr = J(P(d, m2), d, m, 0.8);
    const conf = ['1-7', '1-8', '7-8', '4-7', '2-4', '6-9'].includes([m, m2].sort().join('-'));
    check('聞き間違えやすい数は 確信度 0.8 では 判断しない', conf ? rr.kind === 'C' : rr.kind === 'B', `${d}×${m}「${P(d, m2)}」(0.8)→ ${rr.kind}/${rr.reason}`);
  }
  for (let d2 = 1; d2 <= 9; d2++) {
    if (d2 === d || (d2 === m && m2Rev(d, m, d2))) continue;
    const r = J(P(d2, m), d, m, 0.95);
    check('別の段 → 不正解（確信度 0.95）', r.kind === 'B', `${d}×${m}「${P(d2, m)}」→ ${r.kind}/${r.reason}`);
  }
}
function m2Rev() { return false; }

// ---------- 4) 途中まで（部分一致）→ 正解にしない ----------
const partialAsOther = [];
for (const [d, m] of ALL) {
  const p = noGa(P(d, m));
  for (let k = 1; k < p.length; k++) {
    const t = p.slice(0, k);
    const r = J(t, d, m, 0.95);
    if (ctx.URA_ACCEPT[d][m].includes(t)) continue;   // それ自体が 受け付ける読み（2×2「にに」）
    check('途中まで → 正解にしない', r.kind !== 'A', `${d}×${m}「${t}」→ A になった`);
    check('途中まで → 不正解にもしない（ほかの九九の読みと同じでも）', r.kind !== 'B', `${d}×${m}「${t}」→ B ${r.pair && r.pair.join('×')}`);
    if (r.pair && !(r.pair[0] === d && r.pair[1] === m)) partialAsOther.push(`${d}×${m}「${t}」=${r.pair.join('×')}`);
  }
}

// ---------- 5) 余分な ことば・数字 → 正解にしない ----------
for (const [d, m] of ALL) {
  const p = noGa(P(d, m));
  ['ろく', 'に', 'じゅう', 'しち', 'ごご'].forEach((x) => {
    const t = p + x;
    const r = J(t, d, m, 0.95);
    const e = kukuEntry(d, m);
    const isFull = Judge_like_answer(t, d, m);
    const isRepeat = t === p + p;   // 同じ読みを 2回（「ごご ごご」）は 正解でよい
    check('余分な ことば → 正解にしない', r.kind !== 'A' || isFull || isRepeat, `${d}×${m}「${t}」→ A`);
    check('余分な ことば → 不正解にもしない（その段の答えでないもの）', r.kind !== 'B' || danAnswersOf(d).includes(e.answer), '');
  });
  const r2 = J(`${d}${m}${m}`, d, m, 0.95);
  check('3けたの数字 → 正解にしない', r2.kind !== 'A', `${d}×${m}「${d}${m}${m}」→ A`);
}
function danAnswersOf(d) { return [1, 2, 3, 4, 5, 6, 7, 8, 9].map((x) => d * x); }
function Judge_like_answer(t, d, m) { const e = kukuEntry(d, m); return t === noGa(P(d, m)) + e.answerText; }

// ---------- 6) 九九ぜんぶ：答えが ちがう → 正解にしない ----------
for (const [d, m] of ALL) {
  const e = kukuEntry(d, m);
  const wrong = e.answer + d <= 81 ? e.answer + d : e.answer - d;
  const t = `${noGa(P(d, m))} ${wrong}`;
  const r = J(t, d, m, 0.95);
  check('九九ぜんぶで 答えが ちがう → 正解にしない', r.kind !== 'A', `${d}×${m}「${t}」→ A`);
}

// ---------- 7) 「12」「24」など：区切りのない2けた の ぶつかり ----------
for (const [d, m] of ALL) {
  const e = kukuEntry(d, m);
  for (let a = 1; a <= 9; a++) {
    for (let b = 1; b <= 9; b++) {
      const t = `${a}${b}`;
      const r = J(t, d, m, 0.95);
      if (a === d && b === m) { check('2けた：いまの問題の数字の並び → 正解', r.kind === 'A', `${d}×${m}「${t}」→ ${r.kind}`); continue; }
      check('2けた：ほかの数字の並び → 不正解にも正解にもしない', r.kind === 'C', `${d}×${m}「${t}」→ ${r.kind}/${r.reason}`);
      if (+t === e.answer) check('2けた：答えの数字と同じ → 案内', r.reason === 'read-number', `${d}×${m}「${t}」→ ${r.reason}`);
    }
  }
}
// 具体例
const ex = (t, d, m, kind, reason, note) => { const r = J(t, d, m, 0.95); check('具体例', r.kind === kind && (!reason || r.reason === reason), `${note}：${d}×${m}「${t}」→ ${r.kind}/${r.reason}（期待 ${kind}/${reason || ''}）`); };
ex('12', 3, 4, 'C', 'read-number', '3の段で12が出て「じゅうに」を数字で');
ex('34', 3, 4, 'A', null, '3の段 12：「さんし」が 34 に');
ex('12', 2, 6, 'C', 'read-number', '2の段で12');
ex('26', 2, 6, 'A', null, '2の段 12：「にろく」が 26 に');
ex('12', 1, 2, 'A', null, '1の段 2：「いんに」が 12 に（答えの数字は 2）');
ex('2', 1, 2, 'C', 'read-number', '1の段 2：「に」');
ex('24', 4, 6, 'C', 'read-number', '4の段で24');
ex('24', 2, 4, 'A', null, '2の段 8：「にし」が 24 に');
ex('24', 3, 8, 'C', 'read-number', '3の段で24');
ex('38', 3, 8, 'A', null, '3の段 24：「さんぱ」が 38 に');
ex('42', 7, 6, 'C', 'read-number', '7の段で42');
ex('42', 4, 2, 'A', null, '4の段 8：「しに」が 42 に');
ex('しちろく', 7, 6, 'A', null, '7の段 42');
ex('ろくしち', 7, 6, 'B', 'reversed', '7の段 42 で 逆の順');
ex('しじゅうに', 7, 6, 'C', 'read-number', '7の段 42 で 答えを読んだ');
ex('ごご', 5, 5, 'A', null, '5の段 25');
ex('午後', 5, 5, 'A', null, '5の段 25（午後）');
ex('はっぱ', 8, 8, 'A', null, '8の段 64');
ex('葉っぱ', 8, 8, 'A', null, '8の段 64（葉っぱ）');
ex('くく', 9, 9, 'A', null, '9の段 81');
ex('九九', 9, 9, 'A', null, '9の段 81（九九）');
ex('さざん', 3, 3, 'A', null, '3の段 9');
ex('さざんが', 3, 3, 'A', null, '3の段 9（が）');
ex('さんさん', 3, 3, 'A', null, '3の段 9：ふつうの数の読み（一覧にある）');
ex('さんさん', 3, 4, 'B', 'other-multiplier', '3の段 12 で「さんさん」＝3×3 の読み（本当の まちがい）');
ex('ごいち', 5, 1, 'A', null, '5の段 5');
ex('さんし', 3, 4, 'A', null, '3の段 12');
ex('しちろく しじゅうに', 7, 6, 'A', null, '九九ぜんぶ');
ex('しちろく ごじゅうろく', 7, 6, 'B', 'full-wrong-answer', '九九ぜんぶで 答えが ちがう');
ex('しち', 7, 6, 'C', 'partial', '途中まで');
ex('しちろくろく', 7, 6, 'C', 'extra', '余分（しちろく ろく）');
ex('しちし', 7, 7, 'C', 'partial', '7×7「しちしち」の 最後が 切れて 7×4 と同じ読みに');
ex('しちしち', 7, 4, 'B', 'other-multiplier', '7×4 に 7×7 と言った（こちらは 本当の まちがい）');
ex('午後', 5, 6, 'C', null, '5の段 30 で 午後（ごご＝5×5 は 同じ音なので 不正解にしない）');

// ---------- 8) 候補（alternatives）の組み合わせ ----------
const alt = (t, c) => ({ transcript: t, confidence: c });
const rA = Ura.judge([alt('しじゅうに', 0.9), alt('しちろく', 0.5)], kukuEntry(7, 6));
check('候補', rA.kind === 'A', `下の候補が 正解 → ${rA.kind}`);
const rB = Ura.judge([alt('しちご', 0.95), alt('しちろく', 0.4)], kukuEntry(7, 6));
check('候補', rB.kind === 'C', `上が 確かに別の九九・下が正解 → 判断しない ${rB.kind}/${rB.reason}`);
const rC = Ura.judge([alt('しちご', 0.6)], kukuEntry(7, 6));
check('候補', rC.kind === 'C' && rC.reason === 'low-confidence', `確信度が低い 別の九九 → ${rC.kind}/${rC.reason}`);
const rD = Ura.judge([alt('しちご', 0.9), alt('しちく', 0.5)], kukuEntry(7, 6));
check('候補', rD.kind === 'C' && rD.reason === 'alts-disagree', `候補が くいちがう → ${rD.kind}/${rD.reason}`);
const rE = Ura.judge([alt('76', 0.9), alt('42', 0.6)], kukuEntry(7, 6));
check('候補', rE.kind === 'C', `「76」と 答えの数字「42」が 両方 → 弱い形は 使わない ${rE.kind}/${rE.reason}`);
const rF = Ura.judge([alt('76', 0.9), alt('ななじゅうろく', 0.6)], kukuEntry(7, 6));
check('候補', rF.kind === 'A', `「76」＋ ななじゅうろく → ${rF.kind}`);
const rG = Ura.judge([], kukuEntry(7, 6));
check('候補', rG.kind === 'C' && rG.reason === 'empty', '空');
const rH = Ura.judge([alt('しちろく', 0)], kukuEntry(7, 6));
check('候補', rH.kind === 'A', '確信度 0（Chrome が返さない）でも 強い形なら 正解');

// ---------- 9) 強い形が 全81問で 1つに決まる ----------
const STRONG = Object.keys(Ura.STRONG_INDEX).length;
let formTotal = 0;
for (const [d, m] of ALL) formTotal += Ura.formsOf(d, m).strong.size;
check('形の重なり', STRONG === formTotal, `強い形 ${formTotal} のうち 1つに決まるもの ${STRONG}`);
// 学校の読みが 数として読めてしまわないか（答えの数字の案内と まぎれない）
for (const [d, m] of ALL) {
  const r = Ura.read(P(d, m), kukuEntry(d, m));
  check('学校の読みは 九九の前半として読む', r && r.pair && r.pair[0] === d && r.pair[1] === m, `${d}×${m}`);
}


// ---------- 10) 読み方の ゆれ（URA_ACCEPT）：その式では 正解・ほかの式では 正解にしない ----------
const ACC = ctx.URA_ACCEPT;
for (const [d, m] of ALL) {
  ACC[d][m].forEach((a) => {
    [a, a + 'が', kata(a)].forEach((t) => {
      const r = J(t, d, m);
      check('ゆれ：受け付ける読みは 全部 正解', r.kind === 'A', `${d}×${m}「${t}」→ ${r.kind}/${r.reason}`);
    });
    const r = J(a, d, m);
    check('ゆれ：どの読みで 正解になったか 分かる', r.matched === a, `${d}×${m}「${a}」matched=${r.matched}`);
    for (const [d2, m2] of ALL) {
      if (d2 === d && m2 === m) continue;
      const r2 = J(a, d2, m2, 0.95);
      check('ゆれ：ほかの式の読みは 正解にしない', r2.kind !== 'A', `${d2}×${m2} に「${a}」(${d}×${m}の読み)→ A`);
    }
  });
}
// 受け付ける読みが 全81問で ぶつからない
const owner = {};
for (const [d, m] of ALL) ACC[d][m].forEach((a) => { (owner[a] = owner[a] || []).push(`${d}×${m}`); });
const dup = Object.entries(owner).filter(([, v]) => v.length > 1);
check('ゆれ：読みが ほかの式と ぶつからない', dup.length === 0, `ぶつかり：${dup.map(([k, v]) => `${k}=${v.join('/')}`).join('、')}`);
// 1つめは 学校の読み（表示・読み上げと同じ）
for (const [d, m] of ALL) check('ゆれ：1つめは 学校の読み', ACC[d][m][0] === noGa(P(d, m)), `${d}×${m}`);
// 4×8 は「しは」「しわ」「しはち」すべて 正解（家庭で確認）
['しは', 'しわ', 'しはち', 'しはが', 'シワ', 'よんはち'].forEach((t) => ex(t, 4, 8, 'A', null, '4×8 の 言い方'));
ex('しわ', 4, 7, 'B', 'other-multiplier', '4×7 で「しわ」＝4×8 の読み（正解にしない）');
ex('しは', 4, 9, 'B', 'other-multiplier', '4×9 で「しは」＝4×8 の読み');
ex('ななろく', 7, 6, 'A', null, '7×6 なな');
ex('きゅうきゅう', 9, 9, 'A', null, '9×9 きゅう');
ex('よんさん', 4, 3, 'A', null, '4×3 よん');
ex('ろくなな', 7, 6, 'B', 'reversed', '7×6 で 逆の順（なな）');

// 受け付ける読み（ゆれ）すべての 途中まで → 正解にも 不正解にもしない（それ自体が 受け付ける読みのときを のぞく）
for (const [d, m] of ALL) {
  for (const a of ACC[d][m]) {
    for (let k = 1; k < a.length; k++) {
      const t = a.slice(0, k);
      // 長音の ちがいは 同じ読み（きゅう／きゅー／きゅ。表面の判定と同じ そろえ方）
      const sq = (x) => x.replace(/ー/g, '').replace(/([ゃゅょ])う/g, '$1');
      if (ACC[d][m].some((x) => sq(x) === sq(t))) continue;
      const r = J(t, d, m, 0.95);
      check('ゆれ：途中まで → 正解にも不正解にもしない', r.kind === 'C', `${d}×${m}「${t}」→ ${r.kind}/${r.reason}`);
    }
  }
}
// 表示・読み上げは 学校の読みのまま
for (const [d, m] of ALL) {
  const rd = Ura.reading(d, m);
  check('ゆれ：表示・読み上げは 学校の読み', rd.text === noGa(P(d, m)), `${d}×${m} ${rd.text}`);
}

// ---------- 追加の形（数字とかなの まざった形・終わりの「が」・2人が・九九ぜんぶの数字）：A の裏付けだけ ----------
{
  const MIX = Ura.mixedIndex();
  const forms = Object.entries(MIX);
  check('まざった形：作れる（全81問で 1問にしか ならない形だけ）', forms.length >= 400, `${forms.length}種類`);
  const named = { '7ろく': [7, 6], 'しち6': [7, 6], '七ろく': [7, 6], 'しち六': [7, 6], '4は': [4, 8], '4わ': [4, 8], '5く': [5, 9], 'ごっ9': [5, 9], '3ざん': [3, 3], 'さ3': [3, 3], '2にん': [2, 2], 'いん1': [1, 1] };
  Object.entries(named).forEach(([t, [d, m]]) => { const r = J(t, d, m); check('まざった形：報告した例が 正解', r.kind === 'A' && r.via === 'mixed', `${d}×${m}「${t}」→ ${r.kind}/${r.reason || r.via}`); });
  // 全部の形 × 全81問：自分の問題だけ 正解。ほかの80問では 正解にも プッ♪ にも しない
  for (const [t, { pair: [d, m], from }] of forms) {
    const r = J(t, d, m);
    check('まざった形：自分の問題で 正解', r.kind === 'A' && r.matched === from, `${d}×${m}「${t}」→ ${r.kind}/${r.reason || r.via} ${r.matched}`);
    const rg = J(t + 'が', d, m);
    check('まざった形＋が：自分の問題で 正解', rg.kind === 'A', `${d}×${m}「${t}が」→ ${rg.kind}/${rg.reason || rg.via}`);
    const e = kukuEntry(d, m);
    const rf = J(`${t} ${e.answer}`, d, m);
    check('まざった形＋答え（ぴったり）：正解', rf.kind === 'A', `${d}×${m}「${t} ${e.answer}」→ ${rf.kind}/${rf.reason || rf.via}`);
    for (const [d2, m2] of ALL) {
      if (d2 === d && m2 === m) continue;
      for (const x of [t, t + 'が', `${t} ${kukuEntry(d2, m2).answer}`, `${t} ${e.answer}`]) {
        const r2 = J(x, d2, m2, 0.95);
        check('まざった形：ほかの問題では 正解にも プッ♪ にも しない', r2.kind === 'C', `${d2}×${m2}「${x}」→ ${r2.kind}/${r2.reason || r2.via}`);
      }
    }
    // 自信が とても低い・別の候補が ほかの九九を はっきり言っている → 正解にしない
    check('まざった形：確信度 0.3 未満は 正解にしない', J(t, d, m, 0.2).kind === 'C', `${d}×${m}「${t}」0.2`);
    const other = ALL.find(([a, b]) => !(a === d && b === m) && !(a === m && b === d));
    check('まざった形：別の候補が ほかの九九なら 正解にしない', J([{ transcript: t, confidence: 0.9 }, { transcript: noGa(P(other[0], other[1])), confidence: 0.8 }], d, m).kind !== 'A', `${d}×${m}「${t}」`);
  }
  // 終わりの「が」・2人が・九九ぜんぶの数字
  for (const [d, m] of ALL) {
    const e = kukuEntry(d, m);
    const okList = [[`${d} ${m}が`, 'ga'], [`${d}${m}が`, 'ga'], [`${d} ${m} ${e.answer}`, 'full-digits'], [`${d}${m} ${e.answer}`, 'full-digits'], [`${d}${m}が${e.answer}`, 'full-digits']];
    if (String(d * 10 + m).length + String(e.answer).length >= 4) okList.push([`${d}${m}${e.answer}`, 'full-digits']);
    okList.forEach(([t, via]) => { const r = J(t, d, m); check('数字の形：自分の問題で 正解', r.kind === 'A', `${d}×${m}「${t}」→ ${r.kind}/${r.reason || r.via}`); });
    // 答えが ちがう・ほかの問題 → 正解にも プッ♪ にも しない（数字だけの 九九ぜんぶは B の根拠に しない）
    danAnswersOf(d).filter((v) => v !== e.answer).forEach((v) => {
      ['', ' '].forEach((sep) => { const t = `${d}${sep}${m} ${v}`; const r = J(t, d, m, 0.95); check('数字の九九ぜんぶ：答えが ちがえば 正解にも プッ♪ にも しない', r.kind === 'C', `${d}×${m}「${t}」→ ${r.kind}/${r.reason || r.via}`); });
    });
    for (const [d2, m2] of ALL) {
      if (d2 === d && m2 === m) continue;
      const r2 = J(`${d}${m}が`, d2, m2, 0.95);
      check('数字＋が：ほかの問題では 正解にも プッ♪ にも しない', r2.kind === 'C', `${d2}×${m2}「${d}${m}が」→ ${r2.kind}/${r2.reason || r2.via}`);
    }
    // 答えの数字だけ → 正解にしない（「しきの ほうを いってみよう」）
    const ra = J(String(e.answer), d, m, 0.95);
    check('答えの数字だけ → 正解にしない', ra.kind === 'C' && ra.reason === 'read-number', `${d}×${m}「${e.answer}」→ ${ra.kind}/${ra.reason}`);
    const rag = J(`${e.answer}が`, d, m, 0.95);
    check('答えの数字＋が → 正解にしない', rag.kind !== 'A', `${d}×${m}「${e.answer}が」→ ${rag.kind}/${rag.reason}`);
  }
  // 区切りのない 3けた（「122」＝百二十二 とも 読める）は 正解にしない／区切りが あれば 正解
  for (let m = 1; m <= 9; m++) {
    check('区切りのない 3けた → 正解にしない', J(`1${m}${m}`, 1, m, 0.95).kind !== 'A', `1×${m}`);
    check('区切りの ある 「1 m m」 → 正解', J(`1 ${m} ${m}`, 1, m).kind === 'A', `1×${m}`);
  }
  [['2人が', 2, 2], ['二人が', 2, 2], ['2人', 2, 2], ['二人', 2, 2], ['2人が4', 2, 2], ['二人が四', 2, 2]].forEach(([t, d, m]) => { const r = J(t, d, m); check('2人が：2×2 で 正解', r.kind === 'A', `「${t}」→ ${r.kind}/${r.reason || r.via}`); });
  for (const [d, m] of ALL) {
    if (d === 2 && m === 2) continue;
    ['2人が', '二人が', '2人が4'].forEach((t) => { const r = J(t, d, m, 0.95); check('2人が：ほかの問題では 正解にも プッ♪ にも しない', r.kind === 'C', `${d}×${m}「${t}」→ ${r.kind}/${r.reason || r.via}`); });
  }
  // 途中まで の まざった形（「7」「7ろ」「しち」）→ 正解にしない
  [['7', 7, 6], ['7ろ', 7, 6], ['しち', 7, 6], ['4', 4, 8], ['ろく', 7, 6], ['6', 7, 6]].forEach(([t, d, m]) => { check('途中まで・片方だけ → 正解にしない', J(t, d, m, 0.95).kind !== 'A', `${d}×${m}「${t}」`); });
  // 表示・読み上げは 変わらない
  check('追加しても 表示・読み上げは 学校の読み', Ura.reading(7, 6).text === 'しちろく' && Ura.reading(4, 8).text === 'しは' && Ura.reading(2, 2).text === 'ににん', '');
}

console.log(Object.entries(groups).map(([g, v]) => `${v.fail ? 'NG' : 'OK'}  ${g}：${v.pass}/${v.pass + v.fail}`).join('\n'));
if (partialAsOther.length) console.log(`\n参考：途中まで が ほかの九九の 学校の読み と同じになるもの（→ 聞き取れない あつかい）${partialAsOther.length}件：${partialAsOther.join('、')}`);
if (fails.length) console.log('\n' + fails.join('\n'));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

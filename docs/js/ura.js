// 🟠 ばらばら（うら）：答えの数字を見て、九九の前半（「しちろく」）を言う練習の 判定（学校の九九がんばり表）
// 方針（表面の Judge と同じ）：正しく言えた子を「ちがう」にしない。迷ったら C（もういっかい きかせて）。
//   A = 正解（いま出している 段×かける数 の前半と一致）
//   B = はっきり別の九九の前半を言った（逆の順「ろくしち」・別の かける数・別の段）
//   C = 聞き取れない・自信がない・途中で切れた など（不正解にしない）
//   C（reason: 'read-number'）= 出ている答えの数字そのものを言った →「しきの ほうを いってみよう」と案内（不正解音なし）
//
// 読み方は、全81問それぞれの「受け付ける読みの一覧」（data.js の URA_ACCEPT。1つめは 学校の読み p）を そのまま使う。
// 数を1つずつ ばらして 組み立てる方式（「さざん」を 3 とみなす 等）は使わない。言い方の ゆれ（4×8「しは／しわ／しはち」等）は 一覧に足すだけ。
//   強い形（A・B の両方に使う）：
//     ・一覧の読み（終わりの「が」は あっても なくてもよい）
//     ・Chrome が 数字・漢字に かえた形：「7 6」（空白あり）「7×6」「7かける6」「七六」
//   弱い形（A の裏付けだけ。B には使わない）：
//     ・区切りのない 2けた「76」（「七十六」や 答えの数字と まぎれるため）
//     ・同じ音の ことば（午後＝ごご・葉っぱ＝はっぱ など。下の HOMOPHONES）
//   九九ぜんぶ（「しちろく しじゅうに」）は、前半と答えの両方が合っているときだけ A。
//   追加の形（A の裏付けだけ。B には使わない。いまの問題だけ）：
//     ・数字とかなが まざった形「7ろく」「しち6」「4は」… 一覧の読みを その問題の中で「段｜かける数」に分け、片方だけ 数字（7・七）にした形。
//       全81問で 1つの問題にしか ならない形だけ（MIXED_INDEX）。いまの判定で すでに 何かに読める形は 足さない。
//     ・終わりの「が」「3 3が」「33が」「2人が」
//     ・九九ぜんぶが 数字に なった形「7 6 42」「7642」… 前半も 答えも いまの問題と ぴったり同じ ときだけ
const Ura = (() => {
  const squash = (s) => Judge.squash(s);
  const norm = (raw) => squash(Judge.clean(raw));
  const KANJI = '〇一二三四五六七八九';
  const noGa = (s) => s.replace(/が$/, '');

  // うら面で 見せる・読み上げる 前半の読み（終わりの「が」は つけない：5×1 → ごいち）
  function reading(dan, m) {
    const d = KUKU_READINGS[dan][m];
    return { text: noGa(d.p), tts: noGa(d.pt || d.p) };
  }

  // 同じ音の ことば（その問題の正解の裏付けにだけ使う。別の九九の根拠には しない）
  // 「部分一致」には使わない：発声全体が この ことば と ぴったり同じときだけ
  const HOMOPHONES = {
    '午後': [5, 5], '葉っぱ': [8, 8], '発破': [8, 8], '獅子': [4, 4],
    '西': [2, 4], '肉': [2, 9], '国': [9, 2], '珊瑚': [3, 5], '誤算': [5, 3], '午餐': [5, 3],
    '語録': [5, 6], '白く': [4, 6], '私語': [4, 5], '死後': [4, 5], '資産': [4, 3], '試算': [4, 3],
    '櫛': [9, 4], '串': [9, 4], '敷く': [4, 9], '碌に': [6, 2],
    '2人': [2, 2], '二人': [2, 2],
  };

  // 問題ごとの形（キャッシュ）
  const cache = {};
  function formsOf(dan, m) {
    const key = `${dan}x${m}`;
    if (cache[key]) return cache[key];
    const p = squash(noGa(KUKU_READINGS[dan][m].p));
    // 受け付ける読み（一覧）：読み → 一覧のどれか（ログ用）
    const list = [noGa(KUKU_READINGS[dan][m].p), ...((typeof URA_ACCEPT !== 'undefined' && URA_ACCEPT[dan] && URA_ACCEPT[dan][m]) || []).map(noGa)];
    const original = {};   // 長音などを そろえた形 → 一覧に書いてある 読み（ログ用）
    list.forEach((x) => { if (!original[squash(x)]) original[squash(x)] = x; });
    const accepted = Object.keys(original);
    const strong = new Set();
    const matchedBy = {};
    accepted.forEach((a) => { [a, a + 'が'].forEach((f) => { strong.add(f); matchedBy[f] = original[a]; }); });
    [`${dan}×${m}`, `${dan}x${m}`, `${dan}*${m}`, `${dan}かける${m}`, `${KANJI[dan]}${KANJI[m]}`, `${KANJI[dan]}かける${KANJI[m]}`].forEach((f) => { strong.add(squash(f)); matchedBy[squash(f)] = f; });
    const weak = new Set([`${dan}${m}`]);   // 区切りのない 2けた
    Object.entries(HOMOPHONES).forEach(([w, [d, n]]) => { if (d === dan && n === m) { weak.add(norm(w)); matchedBy[norm(w)] = w; } });
    matchedBy[`${dan}${m}`] = `${dan}${m}`;
    cache[key] = { strong, weak, p, accepted, matchedBy };
    return cache[key];
  }
  // 強い形 → どの問題か（全81問で 1つに決まるもの）
  const STRONG_INDEX = (() => {
    const map = {};
    for (let d = 1; d <= 9; d++) {
      for (let n = 1; n <= 9; n++) {
        formsOf(d, n).strong.forEach((f) => { (map[f] = map[f] || []).push([d, n]); });
      }
    }
    Object.keys(map).forEach((k) => { if (map[k].length > 1) delete map[k]; else map[k] = map[k][0]; });
    return map;
  })();

  // 九九の読みの中での 各数の 音（その問題の読みを「段｜かける数」に分ける 位置を さがすためだけに使う。発声の 読みとりには 使わない）
  const SOUNDS = {
    1: ['いん', 'いち', 'いっ'], 2: ['に', 'にん'], 3: ['さ', 'さん', 'ざん', 'さぶ'], 4: ['し', 'よん', 'よ'], 5: ['ご', 'ごっ'],
    6: ['ろく', 'ろっ', 'ろ'], 7: ['しち', 'なな'], 8: ['は', 'はち', 'はっ', 'ぱ', 'わ', 'ぱち'], 9: ['く', 'きゅ', 'きゅう'],
  };
  // その問題の 受け付ける読みから 作る、数字とかなが まざった形（形 → 元の読み）
  function mixedCandidates(dan, m) {
    const f = formsOf(dan, m);
    const has = (n, x) => SOUNDS[n].some((v) => squash(v) === x);
    const out = {};
    f.accepted.forEach((a) => {
      for (let k = 1; k < a.length; k++) {
        const x = a.slice(0, k), y = a.slice(k);
        if (!has(dan, x) || !has(m, y)) continue;
        [String(dan) + y, KANJI[dan] + y, x + String(m), x + KANJI[m]].forEach((w) => { const q = squash(w); if (!out[q]) out[q] = f.matchedBy[a] || a; });
      }
    });
    return out;
  }
  // 全81問で 1つの問題にしか ならない まざった形（形 → { pair, from }）。はじめて使うときに作る
  let MIXED = null;
  function mixedIndex() {
    if (MIXED) return MIXED;
    const all = {};
    for (let d = 1; d <= 9; d++) {
      for (let n = 1; n <= 9; n++) {
        Object.entries(mixedCandidates(d, n)).forEach(([w, from]) => { (all[w] = all[w] || []).push({ pair: [d, n], from }); });
      }
    }
    MIXED = {};
    Object.entries(all).forEach(([w, list]) => {
      if (list.length !== 1) return;                         // 2問以上に なる形は 使わない
      const [d, n] = list[0].pair;
      if (read(w, kukuEntry(d, n), true) !== null) return;   // いまの判定で すでに 何かに読める形は 足さない
      if (Judge.parseLoose(w) !== null) return;              // 数（同じ音の 補正を ふくむ）と まぎれる形も 足さない
      MIXED[w] = list[0];
    });
    return MIXED;
  }

  // 追加の形（いまの問題だけ。A の裏付けだけ）
  function extraForm(raw, s, entry) {
    const d = entry.dan, n = entry.multiplier, dn = `${d}${n}`;
    const cur = formsOf(d, n);
    const mix = mixedIndex();
    const mine = (w) => mix[w] && mix[w].pair[0] === d && mix[w].pair[1] === n;
    // 「3 3が」：空白で区切った 1けた2つ ＋ が
    const sepGa = String(raw || '').normalize('NFKC').trim().match(/^(\d)\s+(\d)\s*が$/);
    if (sepGa && +sepGa[1] === d && +sepGa[2] === n) return { form: `${d} ${n}が`, tier: 'ga' };
    const bases = [s];
    if (s.length > 1 && s.endsWith('が')) bases.push(s.slice(0, -1));
    for (const b of bases) {
      if (mine(b)) return { form: b, tier: 'mixed', from: mix[b].from };
      if (b !== s && (cur.strong.has(b) || cur.weak.has(b) || b === dn)) return { form: b, tier: 'ga' };
    }
    // 九九ぜんぶが 数字・まざった形に なった（前半も 答えも ぴったり同じ）。
    // ただし 区切りのない 3けた以下の数字（「122」＝1×2＝2 とも 百二十二 とも 読める）は 数と まぎれるので つかわない
    if (/^\d{1,3}$/.test(String(raw || '').normalize('NFKC').trim())) return null;
    const heads = [...Object.keys(mix).filter(mine), ...cur.weak, dn];
    for (const h of heads) {
      if (h.length < s.length && s.startsWith(h)) {
        const rest = s.slice(h.length).replace(/^が/, '');
        if (answerMatches(rest, entry)) return { form: h, tier: 'full-digits', full: true, from: mine(h) ? mix[h].from : undefined };
      }
    }
    return null;
  }

  // 「7 6」のように 空白で区切った 1けた＋1けた（clean は空白を消すので、その前に見る）
  function separatedPair(raw) {
    const t = String(raw || '').normalize('NFKC').trim().match(/^(\d)\s+(\d)$/);
    return t ? [+t[1], +t[2]] : null;
  }

  // 答えの読み（その問題の 学校の読み・よんじゅう 等・数字）
  function answerMatches(rest, entry) {
    if (!rest) return false;
    if ((entry.acceptedReadings || []).map(squash).includes(rest)) return true;
    return Judge.parseNumber(rest) === entry.answer;
  }

  // 1つの候補（文字列）を読む。返すもの：
  //   { pair:[d,n], strength:'strong'|'weak', full:bool, fullOk:bool }  … 九九の前半（または ぜんぶ）
  //   { number:v }  … 数として読めた（答えの数字を言った など）
  //   null
  function read(raw, entry, noExtra) {
    const s = norm(raw);
    if (!s) return null;
    const sep = separatedPair(raw);
    if (sep && sep.every((v) => v >= 1 && v <= 9)) return { pair: sep, strength: 'strong', full: false, form: `${sep[0]} ${sep[1]}` };
    if (STRONG_INDEX[s]) return { pair: STRONG_INDEX[s], strength: 'strong', full: false, form: s };
    // 同じ形を 2回（「しちろく しちろく」）
    if (s.length % 2 === 0 && STRONG_INDEX[s.slice(0, s.length / 2)] && s.slice(0, s.length / 2) === s.slice(s.length / 2)) {
      return { pair: STRONG_INDEX[s.slice(0, s.length / 2)], strength: 'strong', full: false, form: s.slice(0, s.length / 2) };
    }
    // 九九ぜんぶ（前半＋答え）：前半が強い形で、のこりが その九九の答え
    for (const [f, pair] of Object.entries(STRONG_INDEX)) {
      if (f.length < s.length && s.startsWith(f)) {
        const rest = s.slice(f.length);
        const e = kukuEntry(pair[0], pair[1]);
        if (answerMatches(rest, e)) return { pair, strength: 'strong', full: true, fullOk: true, form: f };
      }
    }
    // いまの問題の前半＋ちがう答え（「しちろく ごじゅうろく」）
    const cur = formsOf(entry.dan, entry.multiplier);
    for (const f of cur.strong) {
      if (f.length < s.length && s.startsWith(f)) {
        const v = Judge.parseNumber(s.slice(f.length));
        if (v !== null) return { pair: [entry.dan, entry.multiplier], strength: 'strong', full: true, fullOk: false, value: v, form: f };
      }
    }
    // 弱い形（いまの問題だけ）
    if (cur.weak.has(s) || s === `${entry.dan}${entry.multiplier}`) return { pair: [entry.dan, entry.multiplier], strength: 'weak', full: false, form: s };
    // 追加の形（いまの問題だけ・A の裏付けだけ）
    if (!noExtra) {
      const ex = extraForm(raw, s, entry);
      if (ex) return { pair: [entry.dan, entry.multiplier], strength: 'weak', full: !!ex.full, fullOk: ex.full ? true : undefined, form: ex.form, tier: ex.tier, from: ex.from };
    }
    // 数として読める（答えの数字・ほかの数）
    if ((entry.acceptedReadings || []).map(squash).includes(s)) return { number: entry.answer };
    const v = Judge.parseNumber(raw);
    if (v !== null) return { number: v };
    const lv = Judge.parseLoose(raw);
    if (lv !== null && lv === entry.answer) return { number: lv, loose: true };
    return null;
  }

  // いまの問題の前半の 途中まで（「しち」「しちろ」）か
  function partial(raw, entry) {
    const s = norm(raw);
    const f = formsOf(entry.dan, entry.multiplier);
    if (!s || f.strong.has(s)) return false;
    return f.accepted.some((a) => s.length < a.length && a.startsWith(s));
  }

  // 聞き間違えやすい数（いち/しち/はち、し/しち、に/し、く/ろく）
  const CONFUSABLE = new Set(['1-7', '1-8', '7-8', '4-7', '2-4', '6-9']);
  const confusable = (a, b) => CONFUSABLE.has([a, b].sort().join('-'));
  const confOf = (alt) => (alt && typeof alt.confidence === 'number' && alt.confidence > 0 ? alt.confidence : null);
  const same = (p, q) => p && q && p[0] === q[0] && p[1] === q[1];

  // alts: [{transcript, confidence}]、entry: kukuEntry(段, かける数)
  function judge(alts, entry) {
    alts = (alts || []).filter((a) => a && typeof a.transcript === 'string');
    if (!alts.length) return { kind: 'C', reason: 'empty', heard: '' };
    const want = [entry.dan, entry.multiplier];
    const reads = alts.map((a) => read(a.transcript, entry));
    const top = alts[0], r0 = reads[0], c0 = confOf(top);
    const isOk = (r) => r && r.pair && same(r.pair, want) && (!r.full || r.fullOk);
    const strongOther = (r) => r && r.pair && r.strength === 'strong' && !same(r.pair, want);
    const isNumber = (r) => r && r.number !== undefined;

    // A-1：いちばん上の候補が 強い形で 正解
    const ok = (r, alt, via) => ({ kind: 'A', heard: alt.transcript, via, matched: r.from || formsOf(entry.dan, entry.multiplier).matchedBy[r.form] || r.form });
    if (isOk(r0) && r0.strength === 'strong') return ok(r0, top, r0.full ? 'full' : 'strong');
    // A-2：下の候補が 強い形で 正解（いちばん上が 高い確信度で 別の九九でなければ）
    const topIsSureOther = strongOther(r0) && c0 !== null && c0 >= 0.85;
    if (!topIsSureOther) {
      for (let i = 1; i < alts.length; i++) {
        if (isOk(reads[i]) && reads[i].strength === 'strong') return ok(reads[i], alts[i], 'strong-alt');
      }
    }
    // A-3：弱い形（「76」・同じ音のことば）。どの候補も 別の九九・答えの数字 を はっきり言っていないときだけ
    const anyOther = reads.some((r) => strongOther(r) || (r && r.full && !r.fullOk));
    const anyAnswerNumber = reads.some((r) => isNumber(r) && r.number === entry.answer);
    if (!anyOther && !anyAnswerNumber) {
      for (let i = 0; i < alts.length; i++) {
        const c = confOf(alts[i]);
        if (c !== null && c < 0.3) continue;
        if (isOk(reads[i]) && reads[i].strength === 'weak') return ok(reads[i], alts[i], reads[i].tier || 'weak');
      }
    }

    const C = (reason, extra = {}) => ({ kind: 'C', reason, heard: top.transcript, ...extra });
    // 出ている 答えの数字そのものを言った → 正解にも不正解にもしない（「しきの ほうを いってみよう」）
    if (isNumber(r0) && r0.number === entry.answer) return C('read-number');
    // いまの問題の前半の 途中まで（「しち」）。ほかの九九の読みと同じでも（7×7「しちしち」→「しちし」＝7×4）切れた かもしれないので 不正解にしない
    if (partial(top.transcript, entry)) return C('partial', r0 && r0.pair ? { pair: r0.pair } : {});
    if (!r0) return C('unparsed');
    if (isNumber(r0)) return C('number');
    if (r0.strength !== 'strong') return C('weak-other');

    // ここからは いちばん上の候補が 強い形で「正解ではない九九」
    const pair = r0.pair;
    // いまの問題の前半＋ちがう答え（九九ぜんぶを言って 答えだけ ちがう）。
    // のこりが その段の ほかの答え（正解の読みの一部でない）のときだけ。「しちろく ろく」のような 余分は 判断しない
    if (r0.full && same(pair, want) && !r0.fullOk) {
      if (!danAnswers(entry.dan).includes(r0.value) || Judge.partOfAnswer(r0.value, entry)) return C('extra');
      if (c0 !== null && c0 < 0.7) return C('low-confidence');
      if (alts.slice(1).some((a, i) => reads[i + 1] && !(reads[i + 1].full && !reads[i + 1].fullOk))) return C('alts-disagree');
      return { kind: 'B', reason: 'full-wrong-answer', value: r0.value, pair, heard: top.transcript };
    }
    if (c0 !== null && c0 < 0.7) return C('low-confidence', { pair });
    // 下の候補が ちがう九九・正解・答えの数字 を言っている → 判断しない
    if (reads.slice(1).some((r) => r && (r.pair ? !same(r.pair, pair) : isNumber(r)))) return C('alts-disagree', { pair });
    const reversed = pair[0] === want[1] && pair[1] === want[0];
    if (!reversed) {
      // 1か所だけ ちがって、それが 聞き間違えやすい数 なら、よほど確かなとき以外は C
      const diffDan = pair[0] !== want[0], diffMul = pair[1] !== want[1];
      if (diffDan !== diffMul) {
        const [a, b] = diffDan ? [pair[0], want[0]] : [pair[1], want[1]];
        if (confusable(a, b) && !(c0 !== null && c0 >= 0.9)) return C('similar-sound', { pair });
      }
    }
    return { kind: 'B', reason: reversed ? 'reversed' : pair[0] !== want[0] ? 'other-dan' : 'other-multiplier', pair, heard: top.transcript };
  }

  // 開発ログ用
  function explain(alts, entry) {
    return (alts || []).map((a) => ({ transcript: a.transcript, confidence: a.confidence, normalized: norm(a.transcript), read: read(a.transcript, entry), partial: partial(a.transcript, entry) }));
  }

  return { judge, explain, reading, formsOf, read, mixedIndex, HOMOPHONES, STRONG_INDEX };
})();

if (typeof module !== 'undefined') module.exports = { Ura };

// localStorage への記録
//   multiplication[段][かける数] … 問題ごとの累計（成長表示に使う）
//   sessions[]                   … 1回の練習ごとのイベント記録（親画面で確認・外部ヒントの付け外し）
// 旧形式（multiplication5 / log）は読み込み時に自動で移行し、移行前のデータは別キーに退避する。
// 動作テストモード中は、設定以外の記録を一切書き込まない。
const Store = (() => {
  const KEY = 'kuku-renshu-v1';          // キー名は旧版と共通（既存データをそのまま引き継ぐため）
  const BACKUP_KEY = 'kuku-renshu-v1-backup';
  const VERSION = 2;
  const MAX_TIMES = 10;
  const MAX_SESSIONS = 300;
  const SESSION_GAP_MS = 15 * 60 * 1000;  // これ以上あいたら別セッション

  const defaultSettings = () => ({
    voiceEnabled: true,
    soundEnabled: true,
    speechRate: 0.85,
    voiceName: '',      // 空 = 自動選択
    level: 2,           // 子どもが最後に選んだ練習レベル
    dan: 5,             // 子どもが最後に選んだ段
    testMode: false,    // 🧪 動作テストモード
    devTools: false,    // 🛠 開発用ツールの表示（OFF のときは開発用ログも残さない）
    micMode: 'A',       // 🛠 開発用：マイク受付方式の比較（A=読み上げ中から受付 / B=読み上げ後すぐ開始 / C=読み上げ後すぐ・テストと同じ単発設定）
  });

  const defaultProblem = () => ({
    attempts: 0,                 // 判定できた回答の回数（A/B/手動）
    correct: 0,
    correctWithoutHint: 0,
    correctWithHint: 0,          // アプリのヒントあり
    correctWithExternalHint: 0,  // おうちのひと等のヒントあり（親画面で後から付ける）
    manualCorrect: 0,            // 親の「○ いえた」
    recognitionErrors: 0,        // 聞き取れず（C）の回数
    lastPracticed: null,
    recentResponseTimes: [],     // 秒。新しいものが末尾
    noHintDays: [],              // ヒントなしで言えた日（YYYY-MM-DD）
    growthLevel: 0,              // 0🌱 1🌿 2🌷 3⭐
  });

  const dayOf = (iso) => {
    const t = new Date(iso);
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  };
  const nowIso = () => new Date().toISOString();
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // 🏪 九九のおみせタウン の進行状況（お店ごとに独立）。暗唱練習の記録とは別。
  //   shops[段] = { deliveries：おとどけ回数（商品の解放に使う）, selected：選んでいる商品, history：最近のおとどけ, introSeen：紹介を見たか }
  //   ※ 将来の「ごちゃまぜやさん」は、deliveries > 0 のお店（＝遊んだ段）と全商品の解放状況から判定する想定
  const defaultShop = () => ({ deliveries: 0, selected: null, history: [], introSeen: false });

  // 旧形式：ごちそうやさん（5の段だけ・shop キー・料理 rice/onigiri/tamago/dango）→ ごはんやさん（shops["5"]）
  // おとどけ回数をそのまま引き継ぐので解放段階は変わらない。選んでいた料理は同じ段階の新しい料理へ。
  const OLD_FOOD_TO_GOHAN = { rice: 'rice', onigiri: 'furikake', tamago: 'takikomi', dango: 'curry' };
  function migrateShops(saved) {
    const shops = {};
    if (saved && saved.shops && typeof saved.shops === 'object') {
      Object.keys(saved.shops).forEach((k) => { shops[k] = { ...defaultShop(), ...saved.shops[k] }; });
    }
    if (saved && saved.shop && !shops['5']) {
      const old = saved.shop;
      shops['5'] = {
        ...defaultShop(),
        deliveries: old.deliveries || 0,
        selected: OLD_FOOD_TO_GOHAN[old.selected] || 'rice',
        history: (old.history || []).map((h) => ({ ...h, food: OLD_FOOD_TO_GOHAN[h.food] || h.food })),
        migratedFrom: 'gochisouya',
      };
    }
    return shops;
  }

  // 🏡 わたしの まち（Phase 3）。お店の記録（shops）とは別。お店の進み具合は読むだけで変えない。
  //   town = {
  //     placed:   [{ id, kind, c, r }] … 置いてある建物・かざり（1マスに1つ。c=列 0〜7, r=行 0〜4）
  //     stock:    { 種類: こ数 }       … まだ置いていない かざり
  //     unlocked: [種類]               … つかえる かざり
  //     buildings: [shop1 …]           … もっている お店の建物（お店で 6回おとどけしたら もらえる。一度もらったら なくならない）
  //     mix:      { small, special, byDan: { 段: 回数 }, smallByDan: { 段: 回数 } } … ごちゃまぜやさんの おとどけ回数
  //               （byDan＝両方あわせた回数、smallByDan＝ちいさな ごちゃまぜやさん だけの回数＝段の かざり に つかう）
  //     history:  [...]                … ごちゃまぜやさんの さいきんの おとどけ（50件まで）
  //   }
  //   かざりは 置いてある数＋しまってある数 で 1種類 40こまで。建物は 各1つ。
  //   建物は 読みこみ時・おとどけ時に お店の記録を見て ふやすだけ（へらさない）。なくなるのは 記録のリセットだけ。
  const TOWN_COLS = 8, TOWN_ROWS = 5;
  const TOWN_KIND_MAX = 40;
  const TOWN_STARTER = ['flower', 'tree', 'bench'];   // さいしょから 各3こ
  const TOWN_STARTER_COUNT = 3;
  const TOWN_DECOR = [...TOWN_STARTER, ...DANS.map((d) => `decor${d}`), 'rainbow', 'fountain', 'ferris'];
  const TOWN_BUILDINGS = DANS.map((d) => `shop${d}`);
  const SHOP_COMPLETE_AT = 6;   // 4つめの商品が解放される おとどけ回数（shop.js の UNLOCK_AT の最後）
  const defaultTown = () => ({
    placed: [],
    stock: Object.fromEntries(TOWN_STARTER.map((k) => [k, TOWN_STARTER_COUNT])),
    unlocked: [...TOWN_STARTER],
    buildings: [],
    mix: { small: 0, special: 0, byDan: {}, smallByDan: {} },
    history: [],
  });
  const isTownKind = (k) => TOWN_DECOR.includes(k) || TOWN_BUILDINGS.includes(k);
  const intIn = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

  // お店の記録を見て、コンプリート（6回おとどけ）したお店の建物を もっている建物に加える（へらすことはしない）
  function syncBuildings(t, shops) {
    let added = false;
    DANS.forEach((d) => {
      const k = `shop${d}`;
      const sh = shops && shops[String(d)];
      if (sh && sh.deliveries >= SHOP_COMPLETE_AT && !t.buildings.includes(k)) { t.buildings.push(k); added = true; }
    });
    if (added) t.buildings.sort((a, b) => TOWN_BUILDINGS.indexOf(a) - TOWN_BUILDINGS.indexOf(b));
    return added;
  }

  // 保存されていた町を点検して読み込む（こわれた値・はみ出し・重なり・知らない種類は すてる）
  function normalizeTown(saved, shops) {
    const t = defaultTown();
    if (!saved || typeof saved !== 'object') { syncBuildings(t, shops); return t; }
    if (Array.isArray(saved.buildings)) t.buildings = TOWN_BUILDINGS.filter((k) => saved.buildings.includes(k));
    if (Array.isArray(saved.unlocked)) t.unlocked = [...new Set([...TOWN_STARTER, ...saved.unlocked.filter((k) => TOWN_DECOR.includes(k))])];
    if (saved.stock && typeof saved.stock === 'object') {
      t.stock = {};
      t.unlocked.forEach((k) => { const n = saved.stock[k]; t.stock[k] = Number.isInteger(n) && n > 0 ? Math.min(n, TOWN_KIND_MAX) : 0; });
    }
    const used = new Set(), ids = new Set(), perKind = {};
    (Array.isArray(saved.placed) ? saved.placed : []).forEach((p) => {
      if (!p || !isTownKind(p.kind) || !intIn(p.c, 0, TOWN_COLS - 1) || !intIn(p.r, 0, TOWN_ROWS - 1)) return;
      if (TOWN_DECOR.includes(p.kind) && !t.unlocked.includes(p.kind)) return;
      // 置いてある建物は「もっている」ものとして あつかう（勝手に消さない）
      const cell = `${p.c},${p.r}`;
      const max = TOWN_BUILDINGS.includes(p.kind) ? 1 : TOWN_KIND_MAX;
      if (used.has(cell) || (perKind[p.kind] || 0) >= max) return;
      const id = typeof p.id === 'string' && p.id && !ids.has(p.id) ? p.id : newId();
      used.add(cell); ids.add(id); perKind[p.kind] = (perKind[p.kind] || 0) + 1;
      t.placed.push({ id, kind: p.kind, c: p.c, r: p.r });
      if (TOWN_BUILDINGS.includes(p.kind) && !t.buildings.includes(p.kind)) t.buildings.push(p.kind);
    });
    syncBuildings(t, shops);
    t.buildings.sort((a, b) => TOWN_BUILDINGS.indexOf(a) - TOWN_BUILDINGS.indexOf(b));
    // 置いてある数＋しまってある数 が 40 をこえないように
    Object.keys(t.stock).forEach((k) => { t.stock[k] = Math.max(0, Math.min(t.stock[k], TOWN_KIND_MAX - (perKind[k] || 0))); });
    const m = saved.mix || {};
    t.mix.small = Number.isInteger(m.small) && m.small > 0 ? m.small : 0;
    t.mix.special = Number.isInteger(m.special) && m.special > 0 ? m.special : 0;
    DANS.forEach((d) => { const n = m.byDan && m.byDan[d]; if (Number.isInteger(n) && n > 0) t.mix.byDan[d] = n; });
    DANS.forEach((d) => { const n = m.smallByDan && m.smallByDan[d]; if (Number.isInteger(n) && n > 0) t.mix.smallByDan[d] = n; });
    t.history = Array.isArray(saved.history) ? saved.history.slice(-50) : [];
    return t;
  }

  // 🟠 ばらばら（うら）の記録（学校の九九がんばり表：答えの数字を見て 前半「しちろく」を言う）。表面の成長記録（multiplication）とは別。
  //   ura.problems[段][かける数] = { attempts, correct, correctWithoutHint, correctWithHint, correctWithExternalHint, manualCorrect, recognitionErrors, readNumber, lastPracticed }
  //   ura.done[段] = { count：9もん さいごまで, clean：ヒントなし・まちがいなしで さいごまで, last：最後に さいごまで できた時刻 }
  const defaultUraProblem = () => ({ attempts: 0, correct: 0, correctWithoutHint: 0, correctWithHint: 0, correctWithExternalHint: 0, manualCorrect: 0, padCorrect: 0, recognitionErrors: 0, readNumber: 0, lastPracticed: null });
  const defaultUra = () => ({ problems: {}, done: {} });
  const nonNeg = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
  // 保存されていた うらの記録を点検して読み込む（ない・こわれている → 空から）
  function normalizeUra(saved) {
    const u = defaultUra();
    if (!saved || typeof saved !== 'object') return u;
    DANS.forEach((d) => MULTIPLIERS.forEach((m) => {
      const q = saved.problems && saved.problems[d] && saved.problems[d][m];
      if (!q || typeof q !== 'object') return;
      const x = defaultUraProblem();
      Object.keys(x).forEach((k) => { if (k === 'lastPracticed') x[k] = typeof q[k] === 'string' ? q[k] : null; else x[k] = nonNeg(q[k]); });
      (u.problems[d] = u.problems[d] || {})[m] = x;
    }));
    DANS.forEach((d) => {
      const r = saved.done && saved.done[d];
      if (r && typeof r === 'object') u.done[d] = { count: nonNeg(r.count), clean: nonNeg(r.clean), last: typeof r.last === 'string' ? r.last : null };
    });
    return u;
  }

  function emptyData(settings) {
    const multiplication = {};
    DANS.forEach((d) => {
      multiplication[d] = {};
      MULTIPLIERS.forEach((m) => { multiplication[d][m] = defaultProblem(); });
    });
    return { version: VERSION, settings: { ...defaultSettings(), ...settings }, multiplication, chain: {}, recitation: {}, recital: {}, ura: defaultUra(), shops: {}, town: defaultTown(), sessions: [] };
  }

  // ---------- 旧形式（v1：multiplication5 + log）からの移行 ----------
  function migrateV1(saved) {
    const d = emptyData({ ...saved.settings, dan: 5 });
    Object.keys(saved).forEach((k) => {
      const m = k.match(/^multiplication(\d)$/);
      if (!m) return;
      Object.keys(saved[k] || {}).forEach((n) => {
        if (d.multiplication[m[1]] && d.multiplication[m[1]][n]) {
          d.multiplication[m[1]][n] = { ...defaultProblem(), ...saved[k][n] };
        }
      });
    });
    d.chain = { ...(saved.chain || {}) };
    d.recitation = { ...(saved.recitation || {}) };
    d.sessions = logToSessions(Array.isArray(saved.log) ? saved.log : []);
    return d;
  }

  // 旧ログ（1行1件）を、時間・モードのまとまりでセッションに変換する
  function logToSessions(log) {
    const sessions = [];
    let cur = null;
    log.forEach((l) => {
      const time = new Date(l.t).toISOString();
      const mode = l.mode || 'single';
      if (!cur || cur.mode !== mode || cur.level !== l.level || l.t - cur._last > SESSION_GAP_MS) {
        cur = { sessionId: 'legacy-' + l.t, startedAt: time, endedAt: time, dan: l.dan || 5, mode, level: l.level, legacy: true, events: [], _last: l.t };
        sessions.push(cur);
      }
      cur._last = l.t;
      cur.endedAt = time;
      const base = { time, multiplier: l.n };
      if (mode === 'recite') cur.events.push({ time, event: 'recite_done', hint: l.hint ? 'app' : 'none' });
      else if (l.result === 'correct' || l.result === 'manual') {
        const retries = countRetries(cur.events, l.n);
        cur.events.push({ ...base, event: 'correct', via: l.result === 'manual' ? 'parent' : 'voice', hint: l.hint ? 'app' : 'none', responseTime: typeof l.sec === 'number' ? Math.round(l.sec * 10) / 10 : null, retries });
      } else if (l.result === 'other') cur.events.push({ ...base, event: 'other_answer', transcript: l.heard || '' });
      else if (l.result === 'unheard') cur.events.push({ ...base, event: 'recognition_failed', transcript: l.heard || '' });
      else if (l.result === 'chain-clean' || l.result === 'chain-done') cur.events.push({ time, event: 'chain_complete', size: l.size });
      else if (l.result === 'chain-stop') cur.events.push({ time, event: 'chain_stop', size: l.size, count: l.count });
    });
    sessions.forEach((s) => delete s._last);
    return sessions;
  }

  // 直前の正解・別答えより後の「聞き取り直し」の回数
  function countRetries(events, multiplier) {
    let n = 0;
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      if (e.multiplier !== multiplier) continue;
      if (e.event === 'correct' || e.event === 'other_answer') break;
      if (e.event === 'recognition_failed' || e.event === 'no_speech') n++;
    }
    return n;
  }

  function load() {
    let raw = null, saved = null;
    try { raw = localStorage.getItem(KEY); saved = JSON.parse(raw || 'null'); } catch (e) { saved = null; }
    if (!saved) return emptyData();
    if (!saved.version || saved.version < 2) {
      try { if (!localStorage.getItem(BACKUP_KEY)) localStorage.setItem(BACKUP_KEY, raw); } catch (e) { /* noop */ }
      const d = migrateV1(saved);
      persist(d);
      return d;
    }
    // v2：足りない段・項目を補う
    const d = emptyData(saved.settings);
    DANS.forEach((dan) => MULTIPLIERS.forEach((m) => {
      const p = saved.multiplication && saved.multiplication[dan] && saved.multiplication[dan][m];
      if (p) d.multiplication[dan][m] = { ...defaultProblem(), ...p };
    }));
    d.chain = saved.chain || {};
    d.recitation = saved.recitation || {};
    d.recital = saved.recital || {};
    d.ura = normalizeUra(saved.ura);   // まだ うらの記録がない古いデータは 空から
    d.shops = migrateShops(saved);
    d.town = normalizeTown(saved.town, d.shops);   // まだ町のない記録は「空の町＋お花・木・ベンチ 各3こ」から。コンプリートしたお店の建物も もらう
    d.sessions = Array.isArray(saved.sessions) ? saved.sessions : [];
    return d;
  }

  function persist(d) {
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* 保存できなくても練習は続ける */ }
  }

  let data = load();
  let current = null;   // 進行中のセッション

  const testing = () => !!data.settings.testMode;
  const save = () => persist(data);

  function problem(dan, m) { return data.multiplication[dan][m]; }

  function computeGrowth(p) {
    if (p.noHintDays.length >= 2) return 3;
    if (p.correctWithoutHint > 0) return 2;
    if (p.correct > 0) return 1;
    return 0;
  }

  // ---------- セッション ----------
  // 同じ段・モード・レベルで続けて練習している間は1つのセッションにまとめる
  // mode: 'single' | 'chain'（order: up/down/random）| 'recital'（本番暗唱。order: up/down）| 'ura'（ばらばら（うら）。order: random）
  function beginSession({ dan, mode, level, order }) {
    if (testing()) { current = null; return; }
    const last = current && current.events.length ? Date.parse(current.endedAt) : current ? Date.parse(current.startedAt) : 0;
    if (current && current.dan === dan && current.mode === mode && current.level === level && current.order === order && Date.now() - last < SESSION_GAP_MS) return;
    endSession();
    current = { sessionId: newId(), startedAt: nowIso(), endedAt: nowIso(), dan, mode, level, order, events: [] };
  }

  function endSession() {
    if (!current) return;
    if (current.events.length) { current.endedAt = current.events[current.events.length - 1].time; save(); }
    current = null;
  }

  function addEvent(ev) {
    if (testing() || !current) return null;
    const e = { time: nowIso(), ...ev };
    if (!data.sessions.includes(current)) {
      data.sessions.push(current);
      if (data.sessions.length > MAX_SESSIONS) data.sessions.splice(0, data.sessions.length - MAX_SESSIONS);
    }
    current.events.push(e);
    current.endedAt = e.time;
    return e;
  }

  // ---------- 記録 ----------
  // 正解（音声 or 手動）。hint: 'none' | 'app'。戻り値：成長段階が上がったら新しい段階、それ以外は null
  function recordCorrect(dan, m, { hint, seconds, retries, manual }) {
    if (testing()) return null;
    const p = problem(dan, m);
    const before = p.growthLevel;
    p.attempts++;
    p.correct++;
    if (hint === 'app') p.correctWithHint++; else p.correctWithoutHint++;
    if (manual) p.manualCorrect++;
    p.lastPracticed = nowIso();
    const sec = typeof seconds === 'number' && !manual ? Math.round(seconds * 10) / 10 : null;
    if (sec !== null) {
      p.recentResponseTimes.push(sec);
      if (p.recentResponseTimes.length > MAX_TIMES) p.recentResponseTimes.shift();
    }
    const today = dayOf(nowIso());
    if (hint === 'none' && !p.noHintDays.includes(today)) {
      p.noHintDays.push(today);
      if (p.noHintDays.length > 10) p.noHintDays.shift();
    }
    p.growthLevel = Math.max(before, computeGrowth(p));
    addEvent({ multiplier: m, event: 'correct', via: manual ? 'parent' : 'voice', hint, responseTime: sec, retries: retries || 0 });
    save();
    return p.growthLevel > before ? p.growthLevel : null;
  }

  function recordOther(dan, m, { value, heard }) {
    if (testing()) return;
    const p = problem(dan, m);
    p.attempts++;
    p.lastPracticed = nowIso();
    addEvent({ multiplier: m, event: 'other_answer', value, transcript: heard || '' });
    save();
  }

  function recordUnheard(dan, m, { heard, reason }) {
    if (testing()) return;
    problem(dan, m).recognitionErrors++;
    addEvent({ multiplier: m, event: 'recognition_failed', transcript: heard || '', reason });
    save();
  }

  function recordSilence(dan, m) {
    if (testing()) return;
    addEvent({ multiplier: m, event: 'no_speech' });
    save();
  }

  function recordHint(dan, m, stage) {
    if (testing()) return;
    addEvent({ multiplier: m, event: 'hint', stage });
    save();
  }

  // 完走の記録。のぼりは従来どおり size、くだり・ばらばらは "9-down" / "9-random"
  function recordChain(dan, size, { completed, clean, count, order = 'up' }) {
    if (testing()) return;
    if (completed) {
      data.chain[dan] = data.chain[dan] || {};
      data.chain[dan][order === 'up' ? size : `${size}-${order}`] = true;
    }
    addEvent(completed ? { event: 'chain_complete', size, clean, order } : { event: 'chain_stop', size, count, order });
    save();
  }

  // ---------- 🟠 ばらばら（うら） ----------
  function uraProblem(dan, m) {
    const u = data.ura.problems;
    u[dan] = u[dan] || {};
    u[dan][m] = u[dan][m] || defaultUraProblem();
    return u[dan][m];
  }
  // 正解（音声 or おうちのひとの ○）。hint: 'none' | 'app'
  // pad：数字ボタンで こたえた（練習の実績には数える。声の成功〔ヒントなし／ヒントあり〕には 数えない）
  function recordUraCorrect(dan, m, { hint, seconds, retries, manual, pad }) {
    if (testing()) return;
    const q = uraProblem(dan, m);
    q.attempts++;
    q.correct++;
    if (pad) q.padCorrect++;
    else if (hint === 'app') q.correctWithHint++; else q.correctWithoutHint++;
    if (manual) q.manualCorrect++;
    q.lastPracticed = nowIso();
    const sec = typeof seconds === 'number' && !manual ? Math.round(seconds * 10) / 10 : null;
    addEvent({ multiplier: m, event: 'correct', via: manual ? 'parent' : pad ? 'pad' : 'voice', hint, responseTime: sec, retries: retries || 0 });
    save();
  }
  // ちがう九九を言った（逆の順・別の かける数・別の段・九九ぜんぶで答えがちがう）
  function recordUraOther(dan, m, { pair, value, reason, heard }) {
    if (testing()) return;
    const q = uraProblem(dan, m);
    q.attempts++;
    q.lastPracticed = nowIso();
    addEvent({ multiplier: m, event: 'other_answer', said: pair ? `${pair[0]}×${pair[1]}` : null, value: value ?? null, reason, transcript: heard || '' });
    save();
  }
  // 聞き取れない（C）。答えの数字そのものを言ったときは readNumber も数える
  function recordUraUnheard(dan, m, { heard, reason }) {
    if (testing()) return;
    const q = uraProblem(dan, m);
    if (reason === 'read-number') q.readNumber++; else q.recognitionErrors++;
    addEvent({ multiplier: m, event: reason === 'read-number' ? 'read_number' : 'recognition_failed', transcript: heard || '', reason });
    save();
  }
  // 9もん：さいごまで／とちゅうで おしまい
  function recordUraDone(dan, { completed, clean, count }) {
    if (testing()) return;
    if (completed) {
      const r = data.ura.done[dan] || { count: 0, clean: 0, last: null };
      r.count++;
      if (clean) r.clean++;
      r.last = nowIso();
      data.ura.done[dan] = r;
    }
    addEvent(completed ? { event: 'chain_complete', size: MULTIPLIERS.length, clean, order: 'random' } : { event: 'chain_stop', size: MULTIPLIERS.length, count, order: 'random' });
    save();
  }
  const uraOf = (dan, m) => (data.ura.problems[dan] && data.ura.problems[dan][m]) || defaultUraProblem();

  // ⭐ 本番暗唱の記録（認識の追跡結果・時間・再起動回数・transcript）。親が後から ○／△ を付けられる
  function recordRecital(dan, summary) {
    if (testing()) return;
    const r = data.recital[dan] || { count: 0, autoComplete: 0, last: null };
    if (summary.endedBy !== 'stopped') r.count++;
    if (summary.matched.length === MULTIPLIERS.length) r.autoComplete++;
    r.last = nowIso();
    data.recital[dan] = r;
    addEvent({ event: 'recital', ...summary });
    save();
  }

  // 親の判定：'full'（○ ぜんぶ言えていた）| 'helped'（△ 手助けあり）| null（未記録）。音声認識より優先する
  function setRecitalJudge(sessionId, index, value) {
    const s = data.sessions.find((x) => x.sessionId === sessionId);
    const e = s && s.events[index];
    if (!e || e.event !== 'recital') return false;
    e.parentJudge = value;
    save();
    return true;
  }

  function recordRecitation(dan, { hint }) {
    if (testing()) return;
    const r = data.recitation[dan] || { done: 0, withHint: 0, last: null };
    r.done++;
    if (hint) r.withHint++;
    r.last = nowIso();
    data.recitation[dan] = r;
    addEvent({ event: 'recite_done', hint: hint ? 'app' : 'none' });
    save();
  }

  // ---------- 親画面：外部ヒントの付け外し ----------
  // none ⇄ external のみ。成長・累計もあわせて直す（external は「ヒントなし成功」に数えない）
  function setExternalHint(sessionId, index, on) {
    const s = data.sessions.find((x) => x.sessionId === sessionId);
    const e = s && s.events[index];
    if (!e || e.event !== 'correct' || e.hint === 'app') return false;
    const to = on ? 'external' : 'none';
    if (e.hint === to) return true;
    // 🟠 ばらばら（うら）の記録は うら側だけ かえる（表面の成長記録には さわらない）
    if (s.mode === 'ura') {
      const q = uraProblem(s.dan, e.multiplier);
      if (on) { q.correctWithoutHint = Math.max(0, q.correctWithoutHint - 1); q.correctWithExternalHint++; }
      else { q.correctWithExternalHint = Math.max(0, q.correctWithExternalHint - 1); q.correctWithoutHint++; }
      e.hint = to;
      save();
      return true;
    }
    const p = problem(s.dan, e.multiplier);
    const day = dayOf(e.time);
    if (on) {
      p.correctWithoutHint = Math.max(0, p.correctWithoutHint - 1);
      p.correctWithExternalHint++;
      e.hint = 'external';
      const stillNone = data.sessions.some((x) => x.dan === s.dan && x.mode !== 'ura' && x.events.some((y) =>
        y !== e && y.event === 'correct' && y.multiplier === e.multiplier && y.hint === 'none' && dayOf(y.time) === day));
      if (!stillNone) p.noHintDays = p.noHintDays.filter((d) => d !== day);
    } else {
      p.correctWithExternalHint = Math.max(0, p.correctWithExternalHint - 1);
      p.correctWithoutHint++;
      e.hint = 'none';
      if (!p.noHintDays.includes(day)) p.noHintDays.push(day);
    }
    p.growthLevel = computeGrowth(p);
    save();
    return true;
  }

  // ---------- 🏪 おみせ（お店ごと） ----------
  // テストモード中は端末に保存しない（その場かぎりのコピーで遊べる）
  let shopsTemp = null;
  const shopData = (dan) => {
    const key = String(dan);
    let shops;
    if (!testing()) { shopsTemp = null; shops = data.shops; } else {
      if (!shopsTemp) shopsTemp = JSON.parse(JSON.stringify(data.shops));
      shops = shopsTemp;
    }
    if (!shops[key]) shops[key] = defaultShop();
    return shops[key];
  };
  function setShop(dan, patch) {
    Object.assign(shopData(dan), patch);
    if (!testing()) save();
  }
  function recordShopDelivery(dan, entry) {
    const sh = shopData(dan);
    sh.deliveries++;
    sh.history.push({ time: nowIso(), ...entry });
    if (sh.history.length > 50) sh.history.splice(0, sh.history.length - 50);
    // お店をコンプリートしたら、そのお店の建物を 町に もらう（テストモード中は その場かぎりの町に）
    syncBuildings(townData(), { [String(dan)]: sh });
    if (!testing()) save();
  }

  // ---------- 🏡 わたしの まち ----------
  // テストモード中は お店と同じく その場かぎりのコピーで動かす（端末には保存しない）
  let townTemp = null;
  const townData = () => {
    if (!testing()) { townTemp = null; return data.town; }
    if (!townTemp) townTemp = JSON.parse(JSON.stringify(data.town));
    return townTemp;
  };
  const saveTown = () => { if (!testing()) save(); };
  const townAt = (c, r) => townData().placed.find((p) => p.c === c && p.r === r) || null;
  const placedCount = (kind) => townData().placed.filter((p) => p.kind === kind).length;
  // 建物：もっていれば 1つ置ける（もらったあとは お店の記録が変わっても なくならない）
  const buildingOpen = (kind) => TOWN_BUILDINGS.includes(kind) && townData().buildings.includes(kind);
  // 今 置けるこ数（かざり＝しまってある数、建物＝まだ置いていなければ 1）
  function townAvailable(kind) {
    if (TOWN_BUILDINGS.includes(kind)) return buildingOpen(kind) && placedCount(kind) === 0 ? 1 : 0;
    const t = townData();
    return t.unlocked.includes(kind) ? (t.stock[kind] || 0) : 0;
  }
  const cellOk = (c, r) => intIn(c, 0, TOWN_COLS - 1) && intIn(r, 0, TOWN_ROWS - 1);

  // 置く：空いているマスにだけ。うまくいかなくても何も変えない
  function placeTown(kind, c, r) {
    if (!isTownKind(kind)) return { ok: false, reason: 'kind' };
    if (!cellOk(c, r)) return { ok: false, reason: 'cell' };
    if (townAt(c, r)) return { ok: false, reason: 'occupied' };
    if (townAvailable(kind) < 1) return { ok: false, reason: 'none' };
    const t = townData();
    const p = { id: newId(), kind, c, r };
    t.placed.push(p);
    if (!TOWN_BUILDINGS.includes(kind)) t.stock[kind]--;
    saveTown();
    return { ok: true, item: { ...p } };
  }
  // うごかす：空いているマスへ（同じマスなら そのまま）
  function moveTown(id, c, r) {
    const p = townData().placed.find((x) => x.id === id);
    if (!p) return { ok: false, reason: 'id' };
    if (!cellOk(c, r)) return { ok: false, reason: 'cell' };
    const there = townAt(c, r);
    if (there && there !== p) return { ok: false, reason: 'occupied' };
    p.c = c; p.r = r;
    saveTown();
    return { ok: true, item: { ...p } };
  }
  // しまう：かざりは しまってある数に もどる。建物は また置けるようになる
  function storeTown(id) {
    const t = townData();
    const i = t.placed.findIndex((x) => x.id === id);
    if (i < 0) return { ok: false, reason: 'id' };
    const [p] = t.placed.splice(i, 1);
    if (!TOWN_BUILDINGS.includes(p.kind)) t.stock[p.kind] = (t.stock[p.kind] || 0) + 1;
    saveTown();
    return { ok: true, item: { ...p } };
  }
  // かざりを もらう（はじめての種類なら つかえるようになる）。1種類 40こ（置いてある数もふくむ）まで
  function grantTown(kind, n = 1) {
    if (!TOWN_DECOR.includes(kind)) return { ok: false, reason: 'kind', added: 0 };
    const t = townData();
    const isNew = !t.unlocked.includes(kind);
    if (isNew) { t.unlocked.push(kind); t.stock[kind] = 0; }
    const room = TOWN_KIND_MAX - placedCount(kind) - (t.stock[kind] || 0);
    const added = Math.max(0, Math.min(n, room));
    t.stock[kind] = (t.stock[kind] || 0) + added;
    saveTown();
    return { ok: true, isNew, added };
  }
  // ごちゃまぜやさんの おとどけ（お店ごとの記録 shops は ふやさない）
  function recordMixDelivery(kind, dan, entry = {}) {
    if (kind !== 'small' && kind !== 'special') return null;
    const m = townData().mix;
    m[kind]++;
    m.byDan[dan] = (m.byDan[dan] || 0) + 1;
    if (kind === 'small') m.smallByDan[dan] = (m.smallByDan[dan] || 0) + 1;
    const h = townData().history;
    h.push({ time: nowIso(), mix: kind, dan, ...entry });
    if (h.length > 50) h.splice(0, h.length - 50);
    saveTown();
    return { small: m.small, special: m.special, byDan: m.byDan[dan], smallByDan: m.smallByDan[dan] || 0 };
  }

  // 記録の書き出し（設定・成長・セッションをそのまま JSON に）
  function exportJSON() {
    return JSON.stringify({ app: 'kuku-renshu', exportedAt: nowIso(), data }, null, 1);
  }

  // 記録の読み込み：中身を確認してから保存し直す（旧形式でも load() が移行する）
  function importJSON(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { return { ok: false, reason: 'JSON として読めません' }; }
    const d = parsed && parsed.app === 'kuku-renshu' ? parsed.data : parsed;
    if (!d || typeof d !== 'object' || !(d.multiplication || d.multiplication5)) return { ok: false, reason: 'くく れんしゅう の記録ファイルではありません' };
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { return { ok: false, reason: '保存できませんでした' }; }
    current = null;
    data = load();
    return { ok: true, sessions: data.sessions.length };
  }

  function resetRecords() {
    current = null;
    data = emptyData(data.settings);
    save();
  }

  return {
    get data() { return data; },
    get settings() { return data.settings; },
    get testMode() { return testing(); },
    setSetting(k, v) { data.settings[k] = v; save(); },
    problem, beginSession, endSession, countRetries,
    recordCorrect, recordOther, recordUnheard, recordSilence, recordHint, recordChain, recordRecitation, recordRecital,
    // 🟠 ばらばら（うら）
    recordUraCorrect, recordUraOther, recordUraUnheard, recordUraDone, uraOf, get ura() { return data.ura; },
    setExternalHint, setRecitalJudge, exportJSON, importJSON,
    shopOf: shopData, setShop, recordShopDelivery, resetRecords, dayOf,
    // 🏡 わたしの まち
    get town() { return townData(); },
    TOWN: { COLS: TOWN_COLS, ROWS: TOWN_ROWS, KIND_MAX: TOWN_KIND_MAX, STARTER: TOWN_STARTER, DECOR: TOWN_DECOR, BUILDINGS: TOWN_BUILDINGS, SHOP_COMPLETE_AT },
    townAt, townAvailable, placeTown, moveTown, storeTown, grantTown, recordMixDelivery,
  };
})();

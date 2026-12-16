// 🏡 わたしの まち（Phase 3a）保存データのテスト：node tests/town-store-test.js
// 本物の js/data.js と js/store.js を、にせの localStorage の上で何度も「起動」して確かめる。
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '..', 'js');
const src = ['data.js', 'store.js'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n') + '\n;Store';
const KEY = 'kuku-renshu-v1';

function makeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    _map: m,
  };
}
// アプリを1回 起動する（同じ storage を渡せば「再読みこみ」）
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

const STARTER = { flower: 3, tree: 3, bench: 3 };
const fullShops = () => Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => [d, { deliveries: 7, selected: null, history: [], introSeen: true }]));

// ---------- 1) はじめての起動 ----------
{
  const st = makeStorage();
  const S = boot(st);
  eq(clone(S.town.placed), [], 'はじめて：町は空');
  eq(clone(S.town.stock), STARTER, 'はじめて：お花・木・ベンチ 各3こ');
  eq(clone(S.town.unlocked), ['flower', 'tree', 'bench'], 'はじめて：つかえるのは 3種類');
  eq(S.TOWN.COLS * S.TOWN.ROWS, 40, '8列×5行＝40マス');
  ok(S.TOWN.BUILDINGS.every((k) => S.townAvailable(k) === 0), 'はじめて：建物は まだ置けない（お店をコンプリートしていない）');
}

// ---------- 2) Phase 2 の記録（town なし）からの移行 ----------
{
  const shops = fullShops();
  shops[3] = { deliveries: 5, selected: 'mix', history: [{ time: 't', food: 'mix' }], introSeen: true };   // サンドだけ あと1回
  const old = { version: 2, settings: { dan: 7, micMode: 'B' }, multiplication: { 7: { 3: { attempts: 4, correct: 3 } } }, chain: { x: 1 }, recitation: { y: 2 }, recital: { z: 3 }, sessions: [{ sessionId: 's1', events: [] }], shops };
  const before = JSON.stringify(old);
  const st = makeStorage({ [KEY]: before });
  const S = boot(st);
  eq(clone(S.town.placed), [], '移行：町は空から');
  eq(clone(S.town.stock), STARTER, '移行：お花・木・ベンチ 各3こ');
  ok(st.getItem(KEY) === before, '移行：読むだけでは 保存データを書きかえない');
  eq(clone(S.shopOf(1)), shops[1], '移行：お店の記録（いちご）は そのまま');
  eq(clone(S.shopOf(3)), shops[3], '移行：お店の記録（サンド・おとどけ5回）は そのまま');
  eq(S.problem(7, 3).correct, 3, '移行：九九の記録は そのまま');
  eq([S.settings.dan, S.settings.micMode], [7, 'B'], '移行：設定は そのまま');
  eq(S.TOWN.BUILDINGS.map((k) => S.townAvailable(k)), [1, 1, 0, 1, 1, 1, 1, 1, 1], '移行：コンプリートしたお店の建物だけ 置ける（サンドは まだ）');
  // 何か1つ置くと保存され、ほかの記録は変わらない
  S.placeTown('flower', 2, 1);
  const r = raw(st);
  eq(r.shops, shops, '保存後：shops は 1文字も変わらない');
  eq([r.multiplication['7']['3'].correct, r.chain, r.recitation, r.recital, r.sessions.length], [3, { x: 1 }, { y: 2 }, { z: 3 }, 1], '保存後：九九・暗唱の記録は そのまま');
  eq(r.town.placed.map((p) => [p.kind, p.c, p.r]), [['flower', 2, 1]], '保存後：町が保存される');
}

// ---------- 3) もっと古い記録（v1・ごちそうやさん）からも ----------
{
  const st = makeStorage({ [KEY]: JSON.stringify({ multiplication5: { 3: { attempts: 2, correct: 1 } }, log: [] }) });
  const S = boot(st);
  eq(clone(S.town.stock), STARTER, 'v1 からの移行：町は はじめの状態');
  eq(S.problem(5, 3).correct, 1, 'v1 からの移行：5の段の記録は そのまま');
  ok(st.getItem(KEY + '-backup'), 'v1 からの移行：もとの記録は 退避される');
  const st2 = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: {}, multiplication: {}, shop: { deliveries: 6, selected: 'dango', history: [] } }) });
  const S2 = boot(st2);
  eq([S2.shopOf(5).deliveries, S2.shopOf(5).selected], [6, 'curry'], 'ごちそうやさん → ごはんやさん の引き継ぎは これまでどおり');
  eq(S2.townAvailable('shop5'), 1, 'ごはんやさん（6回）の建物は 置ける');
}

// ---------- 4) 置く・うごかす・しまう ----------
{
  const st = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: {}, multiplication: {}, shops: fullShops() }) });
  const S = boot(st);
  const a = S.placeTown('flower', 0, 0);
  ok(a.ok && S.town.stock.flower === 2, '置く：お花を (0,0) に → のこり 2');
  const snap = JSON.stringify(S.town);
  eq(S.placeTown('tree', 0, 0).reason, 'occupied', '置く：うまっているマスには置けない');
  eq(S.placeTown('tree', 8, 0).reason, 'cell', '置く：8列めより外には置けない');
  eq(S.placeTown('tree', 0, 5).reason, 'cell', '置く：5行めより外には置けない');
  eq(S.placeTown('tree', 1.5, 0).reason, 'cell', '置く：はんぱな位置には置けない');
  eq(S.placeTown('decor4', 1, 0).reason, 'none', '置く：まだ もらっていない かざりは置けない');
  eq(S.placeTown('castle', 1, 0).reason, 'kind', '置く：知らない種類は置けない');
  ok(JSON.stringify(S.town) === snap, '置けなかったときは 何も変わらない');
  S.placeTown('flower', 1, 0); S.placeTown('flower', 2, 0);
  eq(S.placeTown('flower', 3, 0).reason, 'none', '置く：のこり 0 なら置けない');
  ok(S.placeTown('shop9', 4, 4).ok, '置く：クッキーやさんの建物');
  eq(S.placeTown('shop9', 5, 4).reason, 'none', '置く：同じ建物は 1つだけ');
  // うごかす
  eq(S.moveTown(a.item.id, 1, 0).reason, 'occupied', 'うごかす：うまっているマスへは だめ');
  ok(S.moveTown(a.item.id, 0, 0).ok, 'うごかす：同じマスなら そのまま');
  ok(S.moveTown(a.item.id, 7, 4).ok && S.townAt(7, 4).id === a.item.id && !S.townAt(0, 0), 'うごかす：(0,0) → (7,4)');
  eq(S.moveTown('nope', 3, 3).reason, 'id', 'うごかす：ない かざりは だめ');
  eq(S.moveTown(a.item.id, -1, 0).reason, 'cell', 'うごかす：外へは だめ');
  // しまう
  ok(S.storeTown(a.item.id).ok && S.town.stock.flower === 1 && !S.townAt(7, 4), 'しまう：お花が もどる（のこり 1）');
  const shop9 = S.townAt(4, 4);
  ok(S.storeTown(shop9.id).ok && S.townAvailable('shop9') === 1, 'しまう：建物は また置ける');
  eq(S.storeTown('nope').reason, 'id', 'しまう：ない かざりは だめ');
  // 再読みこみ
  const S2 = boot(st);
  eq(clone(S2.town), clone(S.town), '再読みこみ：町の配置・のこり数が そのまま');
}

// ---------- 5) 40マスが うまっても 模様替えできる ----------
{
  const st = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: {}, multiplication: {}, shops: fullShops() }) });
  const S = boot(st);
  S.grantTown('flower', 40);
  let placed = 0;
  eq(S.town.stock.flower, 40, '40マス：お花を もらって 40こ（はじめの3こ＋37こ）');
  for (let r = 0; r < 5; r++) for (let c = 0; c < 8; c++) if (placed < 37 && S.placeTown('flower', c, r).ok) placed++;
  eq(placed, 37, '40マス：お花を 37こ 置く');
  eq([S.town.stock.flower, S.town.placed.length], [3, 37], '40マス：置いてある37こ＋のこり3こ＝40こ');
  S.placeTown('tree', 5, 4); S.placeTown('tree', 6, 4); S.placeTown('tree', 7, 4);
  eq(S.town.placed.length, 40, '40マス：ぜんぶ うまった');
  eq(S.placeTown('bench', 0, 0).reason, 'occupied', '40マス：もう置けない');
  const first = S.townAt(0, 0);
  ok(S.storeTown(first.id).ok && S.placeTown('bench', 0, 0).ok, '40マス：1つ しまえば、別のかざりを置ける');
  const b = S.townAt(0, 0), f = S.townAt(1, 0);
  ok(S.storeTown(f.id).ok && S.moveTown(b.id, 1, 0).ok, '40マス：しまって あけたマスへ うごかせる');
}

// ---------- 6) かざりを もらう（3d で使う） ----------
{
  const st = makeStorage();
  const S = boot(st);
  const g = S.grantTown('decor7', 2);
  ok(g.ok && g.isNew && g.added === 2 && S.town.unlocked.includes('decor7') && S.townAvailable('decor7') === 2, 'もらう：はじめての かざり（インコの とまり木）2こ');
  const g2 = S.grantTown('decor7', 1);
  ok(!g2.isNew && g2.added === 1 && S.town.stock.decor7 === 3, 'もらう：2回めからは 1こ ふえる');
  for (let i = 0; i < 3; i++) S.placeTown('decor7', i, 0);
  const g3 = S.grantTown('decor7', 50);
  eq([g3.added, S.town.stock.decor7, S.town.placed.length], [37, 37, 3], 'もらう：置いてある3こ＋のこりで 40こまで');
  eq(S.grantTown('decor7', 1).added, 0, 'もらう：40こなら もう ふえない');
  eq(S.grantTown('shop1', 1).reason, 'kind', 'もらう：建物は もらうものではない');
  eq(S.grantTown('nope', 1).reason, 'kind', 'もらう：知らない種類は だめ');
  ok(['rainbow', 'fountain', 'ferris'].every((k) => S.grantTown(k, 1).isNew), 'もらう：スペシャルの かざり 3種類');
  eq(clone(boot(st).town), clone(S.town), 'もらう：再読みこみ後も のこる');
}

// ---------- 7) ごちゃまぜやさんの おとどけ ----------
{
  const shops = fullShops();
  const st = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: {}, multiplication: {}, shops }) });
  const S = boot(st);
  S.recordMixDelivery('small', 7, { plates: 3, total: 21, food: 'normal' });
  S.recordMixDelivery('small', 7, { plates: 2, total: 14 });
  const r = S.recordMixDelivery('special', 4, { plates: 5, total: 20 });
  eq(clone(S.town.mix), { small: 2, special: 1, byDan: { 4: 1, 7: 2 }, smallByDan: { 7: 2 } }, 'ごちゃまぜ：回数を 町に記録（ちいさな だけの段別回数も）');
  eq(r, { small: 2, special: 1, byDan: 1, smallByDan: 0 }, 'ごちゃまぜ：記録のあとの回数を返す');
  eq(S.town.history.length, 3, 'ごちゃまぜ：おとどけの記録');
  eq(raw(st).shops, shops, 'ごちゃまぜ：お店の記録（おとどけ回数・解放）は 変えない');
  eq(S.recordMixDelivery('big', 1), null, 'ごちゃまぜ：知らない種類は 記録しない');
  for (let i = 0; i < 60; i++) S.recordMixDelivery('small', 1);
  eq(S.town.history.length, 50, 'ごちゃまぜ：記録は 50件まで');
}

// ---------- 8) こわれた町のデータ ----------
{
  const bad = {
    placed: [
      { id: 'a', kind: 'flower', c: 0, r: 0 },
      { id: 'b', kind: 'tree', c: 0, r: 0 },          // 重なり
      { id: 'c', kind: 'bench', c: 8, r: 0 },         // はみ出し
      { id: 'd', kind: 'castle', c: 1, r: 0 },        // 知らない種類
      { id: 'e', kind: 'decor2', c: 2, r: 0 },        // もらっていない かざり
      { id: 'f', kind: 'shop1', c: 3, r: 0 },
      { id: 'g', kind: 'shop1', c: 4, r: 0 },         // 同じ建物 2つめ
      { id: 'a', kind: 'tree', c: 5, r: 0 },          // id が重なる → 新しい id
      { kind: 'bench', c: '6', r: 0 },               // 文字の位置
      null,
    ],
    stock: { flower: 99, tree: -3, bench: 'x', decor9: 5 },
    unlocked: ['decor9', 'castle'],
    mix: { small: 3, special: -1, byDan: { 2: 2, 10: 4, 3: 'x' } },
    history: 'x',
  };
  const st = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: {}, multiplication: {}, shops: {}, town: bad }) });
  const S = boot(st);
  eq(S.town.placed.map((p) => `${p.kind}@${p.c},${p.r}`), ['flower@0,0', 'shop1@3,0', 'tree@5,0'], 'こわれたデータ：重なり・はみ出し・知らない種類は すてる');
  ok(new Set(S.town.placed.map((p) => p.id)).size === 3, 'こわれたデータ：id は かさならない');
  eq(clone(S.town.unlocked), ['flower', 'tree', 'bench', 'decor9'], 'こわれたデータ：つかえる かざり');
  eq(clone(S.town.stock), { flower: 39, tree: 0, bench: 0, decor9: 5 }, 'こわれたデータ：のこり数を 0〜40 に（置いてある分もふくめて40）');
  eq(clone(S.town.mix), { small: 3, special: 0, byDan: { 2: 2 }, smallByDan: {} }, 'こわれたデータ：ごちゃまぜの回数');
  eq(clone(S.town.history), [], 'こわれたデータ：記録');
  ok(S.town.buildings.includes('shop1') && S.storeTown(S.townAt(3, 0).id).ok && S.townAvailable('shop1') === 1, 'こわれたデータ：置いてあった建物は もっている（お店の記録がなくても しまって また置ける）');
  const st2 = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: {}, multiplication: {}, town: 'broken' }) });
  eq(clone(boot(st2).town.stock), STARTER, 'こわれたデータ：町が こわれていたら はじめの状態');
}

// ---------- 9) 書き出し・読みこみ ----------
{
  const st = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: { dan: 4 }, multiplication: { 4: { 2: { correct: 5 } } }, shops: fullShops() }) });
  const S = boot(st);
  S.placeTown('shop7', 3, 2); S.placeTown('tree', 0, 4); S.grantTown('decor7', 2); S.recordMixDelivery('small', 7);
  const file = S.exportJSON();
  ok(JSON.parse(file).data.town.placed.length === 2, '書き出し：町が ふくまれる');
  const other = makeStorage();
  const S2 = boot(other);
  const res = S2.importJSON(file);
  ok(res.ok, '読みこみ：成功');
  eq(clone(S2.town), clone(S.town), '読みこみ：町が そのまま もどる');
  eq(clone(S2.shopOf(7)), clone(S.shopOf(7)), '読みこみ：お店の記録も もどる');
  eq(S2.problem(4, 2).correct, 5, '読みこみ：九九の記録も もどる');
  eq(clone(boot(other).town), clone(S.town), '読みこみ後の再読みこみでも のこる');
  // Phase 2 までの書き出しファイル（town なし）
  const oldFile = JSON.stringify({ app: 'kuku-renshu', exportedAt: 'x', data: { version: 2, settings: {}, multiplication: { 1: {} }, shops: { 2: { deliveries: 6, selected: 'sparkle' } } } });
  const S3 = boot(makeStorage());
  S3.placeTown('flower', 0, 0);
  ok(S3.importJSON(oldFile).ok, '読みこみ：町のない古いファイルも 読める');
  eq([clone(S3.town.placed), clone(S3.town.stock), S3.shopOf(2).selected], [[], STARTER, 'sparkle'], '読みこみ：古いファイルなら 町は はじめの状態・お店の記録は もどる');
}

// ---------- 10) テストモードでは 町を保存しない ----------
{
  const st = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: {}, multiplication: {}, shops: fullShops() }) });
  const S = boot(st);
  S.placeTown('bench', 1, 1);
  S.setSetting('testMode', true);
  const saved = JSON.parse(st.getItem(KEY)).town;
  S.placeTown('flower', 2, 2); S.moveTown(S.townAt(1, 1).id, 3, 3); S.grantTown('decor1', 2); S.recordMixDelivery('special', 9);
  ok(S.town.placed.length === 2 && S.townAt(3, 3) && S.town.mix.special === 1, 'テストモード：その場では 置ける・うごかせる');
  eq(JSON.parse(st.getItem(KEY)).town, saved, 'テストモード：端末の町は 変わらない');
  S.setSetting('testMode', false);
  eq([S.town.placed.length, !!S.townAt(1, 1), S.town.mix.special, S.town.unlocked.includes('decor1')], [1, true, 0, false], 'テストモードを やめると もとの町');
  eq(clone(boot(st).town.placed.map((p) => [p.kind, p.c, p.r])), [['bench', 1, 1]], 'テストモード：再読みこみ後も もとの町');
  // テストモード中の お店の記録も これまでどおり 保存しない
  S.setSetting('testMode', true); S.recordShopDelivery(1, { dan: 1 }); S.setSetting('testMode', false);
  eq(raw(st).shops['1'].deliveries, 7, 'テストモード：お店の記録も これまでどおり 保存しない');
}

// ---------- 11) 記録のリセット ----------
{
  const st = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: { dan: 8, micMode: 'C' }, multiplication: { 8: { 1: { correct: 2 } } }, shops: fullShops() }) });
  const S = boot(st);
  S.placeTown('shop8', 0, 0); S.grantTown('decor8', 3); S.recordMixDelivery('small', 8);
  S.resetRecords();
  const r = raw(st);
  eq([r.town.placed, r.town.stock, r.town.unlocked, r.town.mix], [[], STARTER, ['flower', 'tree', 'bench'], { small: 0, special: 0, byDan: {}, smallByDan: {} }], 'リセット：町も はじめの状態');
  eq([r.shops, r.multiplication['8']['1'].correct], [{}, 0], 'リセット：お店・九九の記録も消える（これまでどおり）');
  eq([r.settings.dan, r.settings.micMode], [8, 'C'], 'リセット：設定は のこる');
}

// ---------- 12) これまでの お店の記録の しくみは そのまま ----------
{
  const st = makeStorage();
  const S = boot(st);
  S.recordShopDelivery(4, { dan: 4, plates: 3 });
  S.setShop(4, { selected: 'kuro', introSeen: true });
  eq([raw(st).shops['4'].deliveries, raw(st).shops['4'].selected], [1, 'kuro'], 'お店：おとどけ・商品えらびの保存は これまでどおり');
  eq(clone(raw(st).town.placed), [], 'お店：おとどけしても 町は変わらない');
  for (let i = 0; i < 5; i++) S.recordShopDelivery(4, {});
  eq(S.townAvailable('shop4'), 1, 'お店：6回で コンプリート → しばいぬやさんの建物が 置ける');
}

// ---------- 13) 建物の もちもの（一度もらったら なくならない） ----------
{
  const shops = fullShops();
  shops[3] = { deliveries: 5, selected: null, history: [], introSeen: true };
  const st = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: {}, multiplication: {}, shops }) });
  const S = boot(st);
  eq(clone(S.town.buildings), ['shop1', 'shop2', 'shop4', 'shop5', 'shop6', 'shop7', 'shop8', 'shop9'], '建物：読みこみ時に コンプリートしたお店の建物を もらう（サンドは まだ）');
  S.placeTown('shop1', 0, 0);
  eq(raw(st).town.buildings.length, 8, '建物：もっている建物が 町に保存される');
  // サンドで 6回め → その場で もらえる
  S.recordShopDelivery(3, { dan: 3 });
  ok(S.town.buildings.includes('shop3') && raw(st).town.buildings.includes('shop3') && S.townAvailable('shop3') === 1, '建物：お店で6回め → サンドイッチやさんの建物を もらう・保存');
  // あとから お店の記録が へっても（古い記録の読みこみ など）なくならない
  const r = raw(st);
  r.shops['1'].deliveries = 0; r.shops['2'].deliveries = 2; r.shops['3'].deliveries = 1;
  st.setItem(KEY, JSON.stringify(r));
  const S2 = boot(st);
  eq(S2.town.buildings.length, 9, '建物：お店の記録が へっても 9つとも もったまま');
  ok(S2.townAt(0, 0) && S2.townAt(0, 0).kind === 'shop1', '建物：置いてある いちごやさんは 消えない');
  const id = S2.townAt(0, 0).id;
  ok(S2.storeTown(id).ok && S2.townAvailable('shop1') === 1, '建物：しまえば また置ける（お店の記録が 0 でも）');
  ok(S2.placeTown('shop1', 7, 4).ok, '建物：しまった建物を 別のマスに 置きなおす');
  eq(S2.placeTown('shop1', 6, 4).reason, 'none', '建物：同じ建物は 1つだけ');
  ok(S2.placeTown('shop2', 6, 4).ok && S2.storeTown(S2.townAt(6, 4).id).ok && S2.placeTown('shop2', 5, 4).ok, '建物：置く → しまう → 置く を くりかえせる');
  const S3 = boot(st);
  eq([S3.townAt(7, 4).kind, S3.townAt(5, 4).kind, S3.town.buildings.length], ['shop1', 'shop2', 9], '建物：再読みこみ後も 配置・もちもの そのまま');
}
// 建物の もちもの：書き出し・読みこみ
{
  const st = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: {}, multiplication: {}, shops: fullShops() }) });
  const S = boot(st);
  S.placeTown('shop7', 2, 2);
  const file = JSON.parse(S.exportJSON());
  ok(file.data.town.buildings.length === 9, '書き出し：もっている建物が ふくまれる');
  // お店の記録が少ない ファイルでも、町に もっている建物が あれば そのまま
  file.data.shops = { 1: { deliveries: 1 } };
  const S2 = boot(makeStorage());
  ok(S2.importJSON(JSON.stringify(file)).ok, '読みこみ：成功');
  eq([S2.town.buildings.length, S2.townAt(2, 2).kind, S2.townAvailable('shop9'), S2.shopOf(9).deliveries], [9, 'shop7', 1, 0], '読みこみ：お店の記録が少なくても 建物は もったまま・置ける');
  // 町のない古いファイル：お店の記録から 建物を もらう
  const S3 = boot(makeStorage());
  const shops = fullShops(); delete shops[6];
  ok(S3.importJSON(JSON.stringify({ app: 'kuku-renshu', data: { version: 2, settings: {}, multiplication: {}, shops } })).ok, '読みこみ：町のない古いファイル');
  eq(clone(S3.town.buildings), ['shop1', 'shop2', 'shop3', 'shop4', 'shop5', 'shop7', 'shop8', 'shop9'], '読みこみ：町のない古いファイルでも コンプリートしたお店の建物を もらう');
  // こわれた もちもの
  const st4 = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: {}, multiplication: {}, shops: {}, town: { buildings: ['shop2', 'castle', 'shop2', 'flower'] } }) });
  eq(clone(boot(st4).town.buildings), ['shop2'], 'こわれたデータ：知らない建物・重なりは すてる');
}
// 建物の もちもの：テストモード・リセット
{
  const shops = fullShops(); shops[8] = { deliveries: 5, selected: null, history: [], introSeen: true };
  const st = makeStorage({ [KEY]: JSON.stringify({ version: 2, settings: {}, multiplication: {}, shops }) });
  const S = boot(st);
  S.setSetting('testMode', true);
  S.recordShopDelivery(8, {});
  ok(S.town.buildings.includes('shop8'), 'テストモード：6回めで その場の町では もらえる');
  S.setSetting('testMode', false);
  ok(!S.town.buildings.includes('shop8') && !raw(st).town.buildings.includes('shop8'), 'テストモード：やめると もらっていない・保存もしない');
  S.resetRecords();
  eq(clone(raw(st).town.buildings), [], 'リセット：建物の もちものも はじめの状態');
  eq(clone(boot(st).town.buildings), [], 'リセット：再読みこみ後も 建物は なし');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

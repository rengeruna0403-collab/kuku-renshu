// 🏡 わたしの まち（Phase 3b）：8列×5行の町に、建物やかざりを 自由に置く箱庭。
// マイク（音声認識）は使わない。ドラッグは使わず、タップだけで あそべる：
//   ・かざりばこ で えらぶ → 空いているマスを タップ → 置ける（のこりがあれば つづけて置ける）
//   ・置いたものを タップ → 「うごかす」（行き先のマスを タップ）／「しまう」（かざりばこに もどる）
// 置く・うごかす・しまう たびに 自動で保存する（保存の中身は Store.town / Phase 3a）。
// 🎁 かざりの プレゼント（Phase 3d）：ごちゃまぜやさんで おとどけすると もらえる（ふつうの お店では もらえない）
//   ・ちいさな ごちゃまぜやさん：その段の注文を 2回 おとどけ → その段の かざり（decor1〜9）を はじめて もらう。そのあとは 1回ごとに 1こ
//   ・スペシャル ごちゃまぜやさん：1回め にじ／4回め ふんすい／8回め かんらんしゃ。ぜんぶ もらったあとは 1回ごとに どれか 1こ
//   ・1種類 40こ（置いてある数も ふくむ）まで。保存は Store.town（Phase 3a）
const Machi = (() => {
  // ---------- え（SVG・viewBox 0 0 100 100） ----------
  const FLOWER = (x, y, petal, s = 1) => {
    const p = [0, 72, 144, 216, 288].map((a) => {
      const r = (a * Math.PI) / 180;
      return `<circle cx="${(x + Math.cos(r) * 7 * s).toFixed(1)}" cy="${(y + Math.sin(r) * 7 * s).toFixed(1)}" r="${(6 * s).toFixed(1)}" fill="${petal}"/>`;
    }).join('');
    return `${p}<circle cx="${x}" cy="${y}" r="${(4.5 * s).toFixed(1)}" fill="#ffd34d"/>`;
  };
  const DECOR_SVG = {
    flower: '<ellipse cx="50" cy="88" rx="34" ry="7" fill="#000" opacity=".12"/>'
      + '<path d="M30 86 Q32 66 30 52 M50 86 Q50 60 50 36 M70 86 Q68 68 71 54" stroke="#4c9b3a" stroke-width="4" fill="none" stroke-linecap="round"/>'
      + '<path d="M50 70 Q38 62 34 68 Q42 76 50 72 Z M50 62 Q62 54 66 60 Q58 68 50 64 Z" fill="#6cbf55"/>'
      + FLOWER(30, 50, '#f7a3c0', 0.9) + FLOWER(50, 32, '#ef6f86') + FLOWER(71, 52, '#b48be0', 0.9),
    tree: '<ellipse cx="50" cy="90" rx="30" ry="6" fill="#000" opacity=".12"/>'
      + '<path d="M44 90 L46 58 L54 58 L56 90 Z" fill="#a8743f"/><path d="M50 72 L40 62 M50 68 L60 60" stroke="#a8743f" stroke-width="4" stroke-linecap="round"/>'
      + '<circle cx="34" cy="46" r="18" fill="#5fae4b"/><circle cx="66" cy="46" r="18" fill="#5fae4b"/><circle cx="50" cy="30" r="22" fill="#6cbf55"/><circle cx="50" cy="52" r="18" fill="#5fae4b"/>'
      + '<ellipse cx="42" cy="22" rx="8" ry="5" fill="#fff" opacity=".3"/>'
      + '<circle cx="38" cy="40" r="4" fill="#e8504a"/><circle cx="62" cy="34" r="4" fill="#e8504a"/><circle cx="56" cy="54" r="4" fill="#e8504a"/>',
    bench: '<ellipse cx="50" cy="86" rx="40" ry="6" fill="#000" opacity=".12"/>'
      + '<rect x="16" y="64" width="6" height="22" rx="2" fill="#7a5532"/><rect x="78" y="64" width="6" height="22" rx="2" fill="#7a5532"/>'
      + '<rect x="18" y="36" width="5" height="30" rx="2" fill="#7a5532"/><rect x="77" y="36" width="5" height="30" rx="2" fill="#7a5532"/>'
      + '<rect x="12" y="34" width="76" height="9" rx="3" fill="#c98a4b" stroke="#9a6532" stroke-width="2"/>'
      + '<rect x="12" y="46" width="76" height="9" rx="3" fill="#c98a4b" stroke="#9a6532" stroke-width="2"/>'
      + '<rect x="8" y="60" width="84" height="9" rx="3" fill="#d99a58" stroke="#9a6532" stroke-width="2"/>',
  };
  // ごちゃまぜやさんで もらえる かざり（Phase 3d）。お店の絵を つかうので、使うときに描く
  const SHADOW = (rx = 42, cy = 90) => `<ellipse cx="50" cy="${cy}" rx="${rx}" ry="6" fill="#000" opacity=".12"/>`;
  const DECOR_LAZY = {
    // 1 いちごばたけ
    decor1: () => SHADOW(46) + '<path d="M4 82 Q50 56 96 82 Q50 98 4 82 Z" fill="#8a5a33"/><path d="M16 80 Q50 66 84 80" stroke="#a8743f" stroke-width="3" fill="none"/>'
      + '<path d="M20 74 l-6 -8 M24 72 l4 -9 M76 72 l6 -8 M50 66 l-4 -9" stroke="#4c9b3a" stroke-width="3" stroke-linecap="round"/>'
      + nest(1, 'normal', 6, 44, 32, 32) + nest(1, 'big', 34, 34, 34, 34) + nest(1, 'normal', 62, 44, 32, 32),
    // 2 にんじんばたけ（土から にんじんが のぞいている）
    decor2: () => SHADOW(46) + nest(2, 'leafy', 4, 18, 34, 46) + nest(2, 'leafy', 33, 8, 34, 50) + nest(2, 'leafy', 62, 18, 34, 46)
      + '<path d="M2 62 Q50 50 98 62 L96 84 Q50 98 4 84 Z" fill="#8a5a33"/><path d="M14 72 Q50 64 86 72" stroke="#a8743f" stroke-width="3" fill="none"/>',
    // 3 ピクニックシート（サンドと バスケット）
    decor3: () => SHADOW(44) + '<g transform="rotate(-6 50 66)"><rect x="8" y="48" width="84" height="38" rx="4" fill="#e8504a"/>'
      + [20, 34, 48, 62, 76].map((x) => `<rect x="${x}" y="48" width="7" height="38" fill="#fff" opacity=".75"/>`).join('')
      + [55, 69].map((y) => `<rect x="8" y="${y}" width="84" height="7" fill="#fff" opacity=".75"/>`).join('') + '</g>'
      + '<path d="M58 44 Q72 26 86 44" stroke="#a8743f" stroke-width="4" fill="none"/><rect x="56" y="42" width="32" height="22" rx="5" fill="#d99a58" stroke="#9a6532" stroke-width="2"/>'
      + '<path d="M58 50 h28 M58 56 h28" stroke="#9a6532" stroke-width="1.5"/>' + nest(3, 'mix', 12, 34, 34, 34),
    // 4 いぬごや（しばいぬが かおを出す）
    decor4: () => SHADOW(40) + '<rect x="18" y="46" width="64" height="42" rx="3" fill="#d99a58" stroke="#9a6532" stroke-width="2.5"/>'
      + '<path d="M10 50 L50 16 L90 50 Z" fill="#e8504a" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>'
      + '<path d="M34 88 V68 Q50 50 66 68 V88 Z" fill="#5a3a22"/>'
      + '<path d="M38 64 L41 50 L48 60 Z M62 64 L59 50 L52 60 Z" fill="#d9873f"/><circle cx="50" cy="70" r="12" fill="#d9873f"/><ellipse cx="50" cy="75" rx="7" ry="5" fill="#fbead2"/>'
      + '<circle cx="45" cy="68" r="1.8" fill="#3b3a36"/><circle cx="55" cy="68" r="1.8" fill="#3b3a36"/><ellipse cx="50" cy="72" rx="2" ry="1.5" fill="#3b3a36"/>'
      + '<rect x="40" y="26" width="20" height="10" rx="3" fill="#fff"/><path d="M44 31 h12" stroke="#d9873f" stroke-width="3" stroke-linecap="round"/>',
    // 5 おにぎり やたい
    decor5: () => SHADOW(42, 92) + '<rect x="14" y="54" width="72" height="28" rx="3" fill="#c98a4b" stroke="#9a6532" stroke-width="2"/>'
      + '<circle cx="26" cy="86" r="7" fill="#7a5532"/><circle cx="74" cy="86" r="7" fill="#7a5532"/><circle cx="26" cy="86" r="2.5" fill="#d9c6a2"/><circle cx="74" cy="86" r="2.5" fill="#d9c6a2"/>'
      + '<rect x="16" y="20" width="4" height="34" fill="#9a6532"/><rect x="80" y="20" width="4" height="34" fill="#9a6532"/>'
      + Array.from({ length: 6 }, (_, i) => `<rect x="${10 + i * 13.33}" y="14" width="13.4" height="12" fill="${i % 2 ? '#fff' : '#3f6fb5'}"/>`).join('')
      + Array.from({ length: 6 }, (_, i) => `<circle cx="${16.7 + i * 13.33}" cy="26" r="6.7" fill="${i % 2 ? '#fff' : '#3f6fb5'}"/>`).join('')
      + [30, 50, 70].map((x) => `<path d="M${x - 9} 54 L${x} 38 L${x + 9} 54 Z" fill="#fff" stroke="#d9c6a2" stroke-width="1.5" stroke-linejoin="round"/><rect x="${x - 6}" y="47" width="12" height="7" fill="#2f3b33"/>`).join(''),
    // 6 ロールケーキの かんばん
    decor6: () => SHADOW(26) + '<rect x="46" y="54" width="8" height="36" rx="3" fill="#a8743f"/>'
      + '<circle cx="50" cy="38" r="31" fill="#fff" stroke="#f2a7c3" stroke-width="5"/>'
      + [0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const r = (a * Math.PI) / 180; return `<circle cx="${(50 + Math.cos(r) * 31).toFixed(1)}" cy="${(38 + Math.sin(r) * 31).toFixed(1)}" r="4" fill="#fde3ee"/>`; }).join('')
      + nest(6, 'berry', 25, 13, 50, 50),
    // 7 インコの とまりぎ
    decor7: () => SHADOW(30) + '<rect x="46" y="40" width="8" height="50" rx="3" fill="#a8743f"/><rect x="8" y="46" width="84" height="7" rx="3.5" fill="#a8743f"/>'
      + '<ellipse cx="50" cy="90" rx="18" ry="5" fill="#8a5a33"/>'
      + Shop.itemSVG(7, 'normal', 0).replace('<svg ', '<svg x="6" y="16" width="30" height="34" ')
      + Shop.itemSVG(7, 'normal', 2).replace('<svg ', '<svg x="35" y="12" width="30" height="34" ')
      + Shop.itemSVG(7, 'normal', 4).replace('<svg ', '<svg x="64" y="16" width="30" height="34" '),
    // 8 たこの いけ
    decor8: () => SHADOW(46) + '<ellipse cx="50" cy="70" rx="44" ry="20" fill="#9a9a8e"/><ellipse cx="50" cy="68" rx="38" ry="15" fill="#5fb6e6"/><ellipse cx="40" cy="64" rx="14" ry="4" fill="#fff" opacity=".35"/>'
      + '<path d="M62 70 Q58 40 72 30 Q84 24 80 36 Q76 44 70 40" stroke="#e8504a" stroke-width="7" fill="none" stroke-linecap="round"/>'
      + '<circle cx="66" cy="50" r="2" fill="#f7b9a0"/><circle cx="64" cy="58" r="2" fill="#f7b9a0"/>'
      + '<circle cx="34" cy="48" r="4" fill="none" stroke="#fff" stroke-width="2"/><circle cx="28" cy="38" r="3" fill="none" stroke="#fff" stroke-width="2"/>'
      + [14, 30, 50, 70, 86].map((x, i) => `<ellipse cx="${x}" cy="${i % 2 ? 82 : 78}" rx="7" ry="4" fill="#bdbdb2"/>`).join(''),
    // 9 クッキーの おうち
    decor9: () => SHADOW(38) + '<rect x="18" y="46" width="64" height="44" rx="4" fill="#d9a05b" stroke="#a8743f" stroke-width="2.5"/>'
      + '<path d="M10 50 L50 16 L90 50 Z" fill="#b07a4f" stroke="#a8743f" stroke-width="2.5" stroke-linejoin="round"/>'
      + '<path d="M14 48 l6 5 l6 -5 l6 5 l6 -5 l6 5 l6 -5 l6 5 l6 -5 l6 5 l6 -5 l6 5 l6 -5" stroke="#fff" stroke-width="3" fill="none" stroke-linejoin="round"/>'
      + '<path d="M40 90 V70 Q50 60 60 70 V90 Z" fill="#7a5532"/><rect x="24" y="58" width="12" height="12" rx="2" fill="#fff6dc" stroke="#fff" stroke-width="2"/><rect x="64" y="58" width="12" height="12" rx="2" fill="#fff6dc" stroke="#fff" stroke-width="2"/>'
      + '<circle cx="50" cy="36" r="5" fill="#e8414f"/><circle cx="40" cy="42" r="3" fill="#4caf50"/><circle cx="60" cy="42" r="3" fill="#f2c230"/><circle cx="56" cy="78" r="1.6" fill="#f2c230"/>',
    // スペシャル：にじ・ふんすい・かんらんしゃ
    rainbow: () => SHADOW(40, 92) + ['#e8504a', '#f28c28', '#f2c230', '#4caf50', '#3a8fe0', '#3f51b5', '#8e5bd0'].map((c, i) => `<path d="M${8 + i * 4.5} 82 A${42 - i * 4.5} ${42 - i * 4.5} 0 0 1 ${92 - i * 4.5} 82" fill="none" stroke="${c}" stroke-width="4.6"/>`).join('')
      + '<ellipse cx="14" cy="82" rx="13" ry="8" fill="#fff"/><ellipse cx="24" cy="86" rx="10" ry="6" fill="#fff"/><ellipse cx="86" cy="82" rx="13" ry="8" fill="#fff"/><ellipse cx="76" cy="86" rx="10" ry="6" fill="#fff"/>',
    fountain: () => SHADOW(44, 92) + '<ellipse cx="50" cy="78" rx="42" ry="13" fill="#c9c3b5"/><ellipse cx="50" cy="75" rx="36" ry="9" fill="#7cc7ef"/>'
      + '<rect x="44" y="40" width="12" height="36" rx="3" fill="#d9d3c5"/><ellipse cx="50" cy="42" rx="18" ry="5" fill="#c9c3b5"/><ellipse cx="50" cy="40" rx="14" ry="3.5" fill="#7cc7ef"/>'
      + '<path d="M50 38 Q50 10 50 8 M50 20 Q36 16 30 36 M50 20 Q64 16 70 36 M50 30 Q38 32 26 66 M50 30 Q62 32 74 66" stroke="#9fd8f5" stroke-width="3.5" fill="none" stroke-linecap="round"/>'
      + '<circle cx="50" cy="7" r="3" fill="#9fd8f5"/><circle cx="28" cy="40" r="2.5" fill="#9fd8f5"/><circle cx="72" cy="40" r="2.5" fill="#9fd8f5"/>',
    ferris: () => SHADOW(36, 93) + '<path d="M50 48 L30 92 M50 48 L70 92" stroke="#7a766c" stroke-width="5" stroke-linecap="round"/>'
      + '<circle cx="50" cy="46" r="36" fill="none" stroke="#f0a33a" stroke-width="4"/>'
      + [0, 45, 90, 135].map((a) => { const r = (a * Math.PI) / 180, dx = Math.cos(r) * 36, dy = Math.sin(r) * 36; return `<path d="M${(50 - dx).toFixed(1)} ${(46 - dy).toFixed(1)} L${(50 + dx).toFixed(1)} ${(46 + dy).toFixed(1)}" stroke="#f6c64e" stroke-width="2.5"/>`; }).join('')
      + ['#e8504a', '#f28c28', '#f2c230', '#4caf50', '#3a8fe0', '#3f51b5', '#8e5bd0', '#ef6f86'].map((c, i) => { const r = (i * 45 * Math.PI) / 180; const x = 50 + Math.cos(r) * 36, y = 46 + Math.sin(r) * 36; return `<rect x="${(x - 6).toFixed(1)}" y="${(y - 2).toFixed(1)}" width="12" height="11" rx="3" fill="${c}" stroke="#fff" stroke-width="1.5"/>`; }).join('')
      + '<circle cx="50" cy="46" r="6" fill="#f6c64e" stroke="#fff" stroke-width="2"/>',
  };
  // お店の色（ひさし・屋根）
  // お店の色（ひさし・屋根）。にた色が とならないように（3＝たまごの黄色・5＝こん色・8＝うみの青緑）
  const SHOP_COLOR = { 1: '#ef6f86', 2: '#f28c28', 3: '#e3a92b', 4: '#d9873f', 5: '#3f6fb5', 6: '#ee8fb4', 7: null, 8: '#22a6b3', 9: '#b07a4f' };
  const RAINBOW = ['#e8504a', '#f28c28', '#f2c230', '#4caf50', '#3a8fe0', '#3f51b5', '#8e5bd0'];
  // お店の商品の絵を、建物の中の好きな位置・大きさに はめこむ
  const nest = (dan, id, x, y, w, h) => Shop.itemSVG(dan, id).replace('<svg ', `<svg x="${x}" y="${y}" width="${w}" height="${h}" `);
  // 屋根の上の 目じるし（遠くからでも どのお店か 分かるように、文字ではなく 大きな絵で）
  const ROOF_MARK = {
    1: () => nest(1, 'normal', 29, -3, 42, 42),                                        // 大きな いちご
    2: () => '<path d="M50 32 C42 18 30 10 20 4 C34 6 46 14 51 30 Z" fill="#5fae4b"/><path d="M50 32 C49 16 52 6 57 -2 C60 10 57 22 52 32 Z" fill="#4c9b3a"/>'
      + '<path d="M51 32 C58 18 70 10 82 6 C72 16 60 26 52 33 Z" fill="#6cbf55"/><path d="M50 32 C44 22 40 14 38 6 C45 12 50 22 51 31 Z" fill="#7ccc62"/>',   // にんじんの 葉っぱ
    3: () => nest(3, 'mix', 28, -2, 44, 42),                                           // 三角サンド
    4: () => '',                                                                       // しばいぬ：屋根そのものを 犬の顔に（下で描く）
    5: () => `${nest(5, 'rice', 26, -6, 48, 48)}<path d="M38 -1 q-3 -4 0 -8 M50 -3 q-3 -4 0 -8 M62 -1 q-3 -4 0 -8" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".9"/>`,   // ほかほか お茶わん
    6: () => nest(6, 'plain', 27, -4, 46, 46),                                         // うずまきの ロールケーキ
    7: () => [30, 27, 24, 21, 18, 15, 12].map((r, i) => `<path d="M${50 - r} 32 A${r} ${r} 0 0 1 ${50 + r} 32" fill="none" stroke="${RAINBOW[i]}" stroke-width="3.2"/>`).join('')
      + nest(7, 'normal', 36, 2, 28, 28),                                              // にじ ＋ インコ
    8: () => nest(8, 'red', 24, -8, 52, 52),                                           // たこ（あしが 屋根に かかる）
    9: () => `<rect x="47" y="22" width="6" height="12" fill="#8a5a33"/>${nest(9, 'chip', 29, -4, 42, 42)}`,   // クッキーの かんばん
  };
  // お店の建物：屋根の上の目じるし・しまもようの ひさし・ショーウィンドウに そのお店の商品・段の数字
  function buildingSVG(dan) {
    const c = SHOP_COLOR[dan];
    const stripe = (i) => (c ? (i % 2 ? '#fff' : c) : RAINBOW[i]);
    const stripes = Array.from({ length: 7 }, (_, i) => `<rect x="${10 + i * 11.43}" y="52" width="11.6" height="11" fill="${stripe(i)}"/>`).join('');
    const scallop = Array.from({ length: 7 }, (_, i) => `<circle cx="${15.7 + i * 11.43}" cy="63" r="5.7" fill="${stripe(i)}"/>`).join('');
    const roof = c || '#8e5bd0';
    const sh = Shop.SHOPS.find((s) => s.dan === dan);
    let roofShape = `<path d="M8 54 L50 30 L92 54 Z" fill="${roof}" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>`;
    if (dan === 4) {
      // しばいぬ：とがった耳・目・はな・白い口もと の 犬の顔の屋根
      roofShape = '<path d="M18 46 L24 16 L42 36 Z" fill="#d9873f" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M24 24 L26 38 L35 36 Z" fill="#f7b9a0"/>'
        + '<path d="M82 46 L76 16 L58 36 Z" fill="#d9873f" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M76 24 L74 38 L65 36 Z" fill="#f7b9a0"/>'
        + '<path d="M8 56 Q12 28 50 27 Q88 28 92 56 Z" fill="#d9873f" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>'
        + '<ellipse cx="50" cy="49" rx="15" ry="7" fill="#fbead2"/><circle cx="37" cy="40" r="3.4" fill="#3b3a36"/><circle cx="63" cy="40" r="3.4" fill="#3b3a36"/>'
        + '<ellipse cx="50" cy="45" rx="4" ry="3" fill="#3b3a36"/><ellipse cx="30" cy="47" rx="4" ry="2.4" fill="#f7a3b4" opacity=".8"/><ellipse cx="70" cy="47" rx="4" ry="2.4" fill="#f7a3b4" opacity=".8"/>';
    }
    if (dan === 6) roofShape += [18, 30, 42, 58, 70, 82].map((x) => `<circle cx="${x}" cy="${54 - Math.abs(x - 50) * 0.57 - 1}" r="4" fill="#fff"/>`).join('');   // 生クリームの しぼり
    return '<ellipse cx="50" cy="95" rx="42" ry="4.5" fill="#000" opacity=".13"/>'
      + `<rect x="14" y="56" width="72" height="38" rx="3" fill="#fffaf0" stroke="#d9c6a2" stroke-width="2.5"/>`
      + roofShape + (ROOF_MARK[dan] ? ROOF_MARK[dan]() : '')
      + stripes + scallop
      + '<rect x="30" y="70" width="40" height="21" rx="4" fill="#e9f5ff" stroke="#d9c6a2" stroke-width="2"/>'
      + nest(dan, sh.items[0].id, 38, 70, 24, 21)
      + `<circle cx="21" cy="81" r="6" fill="${roof}"/><text x="21" y="85" font-size="10" font-weight="700" text-anchor="middle" fill="#fff" font-family="sans-serif">${dan}</text>`;
  }
  const svg = (inner) => `<svg viewBox="0 0 100 100" aria-hidden="true">${inner}</svg>`;
  const isBuilding = (kind) => kind.startsWith('shop');
  const danOf = (kind) => Number(kind.slice(4));
  const kindSVG = (kind) => svg(isBuilding(kind) ? buildingSVG(danOf(kind)) : (DECOR_SVG[kind] || (DECOR_LAZY[kind] ? DECOR_LAZY[kind]() : '')));
  const LABEL = {
    flower: 'おはな', tree: 'き', bench: 'ベンチ',
    decor1: 'いちごばたけ', decor2: 'にんじんばたけ', decor3: 'ピクニックシート', decor4: 'いぬごや', decor5: 'おにぎり やたい',
    decor6: 'ロールケーキの かんばん', decor7: 'インコの とまりぎ', decor8: 'たこの いけ', decor9: 'クッキーの おうち',
    rainbow: 'にじ', fountain: 'ふんすい', ferris: 'かんらんしゃ',
  };
  const label = (kind) => (isBuilding(kind) ? Shop.SHOPS.find((s) => s.dan === danOf(kind)).name : (LABEL[kind] || kind));
  // かざりばこ用の みじかい名前（「いちごやさん」→「いちご」）
  const shortLabel = (kind) => label(kind).replace(/やさん$/, '');

  // ---------- 状態 ----------
  // mode: 'idle'（なにも えらんでいない）| 'hold'（かざりばこで えらんだ）| 'pick'（置いたものを えらんだ）| 'move'（うごかす先を えらぶ）
  const M = { mode: 'idle', kind: null, id: null, flash: null };
  const T = () => Store.TOWN;

  function setMode(mode, extra = {}) {
    M.mode = mode; M.kind = extra.kind || null; M.id = extra.id || null;
    render();
  }

  // ---------- 画面 ----------
  function hintText() {
    if (M.mode === 'hold') return `「${label(M.kind)}」を おく ばしょを タップしてね`;
    if (M.mode === 'move') return 'どこに うごかす？ あいている ばしょを タップしてね';
    if (M.mode === 'pick') return 'うごかす？ しまう？';
    return Store.town.placed.length ? 'おいた ものを タップすると、うごかしたり しまったり できるよ' : 'かざりばこから えらんで、すきな ところに おいてね';
  }

  function renderBoard() {
    const cells = [];
    for (let r = 0; r < T().ROWS; r++) {
      for (let c = 0; c < T().COLS; c++) {
        const p = Store.townAt(c, r);
        const cls = ['machi-cell'];
        if (p) cls.push('has', isBuilding(p.kind) ? 'building' : 'decor');
        if (!p && (M.mode === 'hold' || M.mode === 'move')) cls.push('target');
        if (p && M.id === p.id) cls.push('picked');
        if (p && M.flash === p.id) cls.push('pop');
        const name = p ? label(p.kind) : 'あいている ばしょ';
        cells.push(`<button class="${cls.join(' ')}" data-c="${c}" data-r="${r}" aria-label="${name}（${c + 1}れつ ${r + 1}だん）">${p ? `<span class="machi-item">${kindSVG(p.kind)}</span>` : ''}</button>`);
      }
    }
    $('machi-grid').innerHTML = cells.join('');
    $('machi-grid').classList.toggle('placing', M.mode === 'hold' || M.mode === 'move');
    $('machi-grid').classList.toggle('moving', M.mode === 'move');
    $('machi-grid').querySelectorAll('.machi-cell').forEach((b) => { b.onclick = () => tapCell(+b.dataset.c, +b.dataset.r); });
    M.flash = null;
    renderBubble();
  }

  // 置いたものを えらんだときの ふきだし（うごかす・しまう）
  function renderBubble() {
    const box = $('machi-bubble');
    const p = (M.mode === 'pick') && Store.town.placed.find((x) => x.id === M.id);
    box.hidden = !p;
    if (!p) return;
    const below = p.r === 0;
    box.className = 'machi-bubble' + (below ? ' below' : '');
    box.style.left = `${((p.c + 0.5) / T().COLS) * 100}%`;
    box.style.top = `${((below ? p.r + 1 : p.r) / T().ROWS) * 100}%`;
    $('machi-bubble-name').textContent = label(p.kind);
  }

  function renderBox() {
    const t = Store.town;
    const decor = T().DECOR.filter((k) => t.unlocked.includes(k)).map((k) => ({ k, n: Store.townAvailable(k) }));
    const owned = T().BUILDINGS.filter((k) => t.buildings.includes(k));
    const chip = (k, n, building) => {
      const on = M.mode === 'hold' && M.kind === k;
      const placed = building && n === 0;
      const note = building ? (placed ? 'おいてある' : 'おけるよ') : `のこり ${n}`;
      return `<button class="machi-chip${on ? ' on' : ''}${n ? '' : ' empty'}" data-kind="${k}" ${n ? '' : 'disabled'} aria-label="${label(k)} ${note}">
        <span class="machi-chip-ico">${kindSVG(k)}</span><span class="machi-chip-name">${shortLabel(k)}</span><span class="machi-chip-n">${note}</span></button>`;
    };
    $('machi-decor').innerHTML = decor.map(({ k, n }) => chip(k, n, false)).join('');
    $('machi-shops').innerHTML = owned.length
      ? owned.map((k) => chip(k, Store.townAvailable(k), true)).join('')
      : '<p class="machi-none">おみせを コンプリートすると、おみせの たてものが もらえるよ</p>';
    document.querySelectorAll('#machi-decor .machi-chip, #machi-shops .machi-chip').forEach((b) => { b.onclick = () => tapChip(b.dataset.kind); });
  }

  function render() {
    renderBoard();
    renderBox();
    $('machi-hint').textContent = hintText();
    $('machi-cancel').hidden = !(M.mode === 'hold' || M.mode === 'move');
  }

  // ---------- 操作 ----------
  function tapChip(kind) {
    if (M.mode === 'hold' && M.kind === kind) { setMode('idle'); return; }   // もう一度タップで やめる
    if (Store.townAvailable(kind) < 1) return;
    setMode('hold', { kind });
  }

  function tapCell(c, r) {
    const p = Store.townAt(c, r);
    if (M.mode === 'hold') {
      if (p) { setMode('pick', { id: p.id }); return; }        // 置いてあるものを タップ → それを えらぶ
      const res = Store.placeTown(M.kind, c, r);
      if (res.ok) {
        M.flash = res.item.id;
        // のこりがあれば つづけて置ける。なくなったら おしまい
        if (Store.townAvailable(M.kind) > 0) render(); else setMode('idle');
      }
      return;
    }
    if (M.mode === 'move') {
      if (p && p.id === M.id) { setMode('pick', { id: p.id }); return; }   // 同じものを タップ → やめる
      if (p) { setMode('pick', { id: p.id }); return; }
      const res = Store.moveTown(M.id, c, r);
      if (res.ok) M.flash = res.item.id;
      setMode('idle');
      return;
    }
    if (p) {
      if (M.mode === 'pick' && M.id === p.id) { setMode('idle'); return; }   // もう一度タップで とじる
      setMode('pick', { id: p.id });
      return;
    }
    setMode('idle');   // あいている ばしょ → えらぶのを やめる
  }

  function moveSelected() { if (M.mode === 'pick') setMode('move', { id: M.id }); }
  function storeSelected() {
    if (M.mode !== 'pick') return;
    Store.storeTown(M.id);
    setMode('idle');
  }

  // ---------- 🎁 プレゼント（ごちゃまぜやさんの おとどけのあと） ----------
  const SMALL_UNLOCK = 2;                                        // その段の 2回めで はじめて もらう
  const SPECIAL = [['rainbow', 1], ['fountain', 4], ['ferris', 8]];   // スペシャルの 解放（何回めか）
  const decorOf = (dan) => `decor${dan}`;
  // ちいさな ごちゃまぜやさんで、まだ かざりを もらっていない段か（出題を 少し出やすくするのに使う）
  const danDecorLocked = (dan) => !Store.town.unlocked.includes(decorOf(dan));

  // おとどけを記録したあとに よぶ。もらったものを返す：
  //   { kind, isNew, added }（もらった）| { full: kind }（40こで もう ふえない）| { hint }（まだ／つぎまで あと何回）
  function giftAfterMix(mix, dan) {
    const t = Store.town;
    if (mix === 'small') {
      const k = decorOf(dan);
      const c = t.mix.smallByDan[dan] || 0;
      if (!t.unlocked.includes(k)) {
        if (c < SMALL_UNLOCK) return { hint: { left: SMALL_UNLOCK - c, kind: k, dan } };
        const g = Store.grantTown(k, 1);
        return { kind: k, isNew: true, added: g.added };
      }
      const g = Store.grantTown(k, 1);
      return g.added ? { kind: k, isNew: false, added: g.added } : { full: k };
    }
    if (mix === 'special') {
      const s = t.mix.special;
      // まだ もらっていない ものが あれば（回数に とどいていれば）もらう
      const due = SPECIAL.find(([k, at]) => s >= at && !t.unlocked.includes(k));
      if (due) { const g = Store.grantTown(due[0], 1); return { kind: due[0], isNew: true, added: g.added }; }
      const next = SPECIAL.find(([k]) => !t.unlocked.includes(k));
      if (next) return { hint: { left: next[1] - s, kind: next[0] } };
      // ぜんぶ もらったあと：じゅんばんに 1こ（40こに なっている ものは とばす）
      for (let i = 0; i < SPECIAL.length; i++) {
        const k = SPECIAL[(s + i) % SPECIAL.length][0];
        const g = Store.grantTown(k, 1);
        if (g.added) return { kind: k, isNew: false, added: g.added };
      }
      return { full: SPECIAL[s % SPECIAL.length][0] };
    }
    return null;
  }

  // ---------- ひらく ----------
  // opts.back：「もどる」の行き先（ごちゃまぜやさんから来たときは そこへ）／opts.focus：その かざりを えらんだ状態で ひらく
  let backTo = null;
  function open(opts = {}) {
    // マイクを使わない画面：暗唱練習のマイク（事前準備も含む）を確実に止める
    if (typeof stopPlay === 'function') stopPlay();
    Mic.stop();
    Listener.stop();
    Store.endSession();
    Voice.cancel();
    M.mode = 'idle'; M.kind = null; M.id = null;
    backTo = typeof opts.back === 'function' ? opts.back : null;
    $('machi-back').textContent = backTo ? `← ${opts.backLabel || 'もどる'}` : '← おみせタウン';
    if (opts.focus && Store.townAvailable(opts.focus) > 0) { M.mode = 'hold'; M.kind = opts.focus; }
    render();
    show('machi');
  }

  function init() {
    $('town-machi').onclick = () => open();
    $('machi-back').onclick = () => { const b = backTo; backTo = null; if (b) b(); else Shop.openTown(); };
    $('machi-move').onclick = moveSelected;
    $('machi-store').onclick = storeSelected;
    $('machi-bubble-close').onclick = () => setMode('idle');
    $('machi-cancel').onclick = () => setMode('idle');
  }

  return { init, open, kindSVG, label, giftAfterMix, danDecorLocked, SMALL_UNLOCK, SPECIAL, get state() { return M; } };
})();

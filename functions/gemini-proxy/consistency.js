// 盤面核對（純函式，前後端共用）：解讀裡講到的「位置」要跟排出來的盤一致
// 名稱存不存在由別的檢查負責；這裡只管名稱都對、但擺錯位置的情況：
// 塔羅：過去／現在／接下來是哪張牌
// 梅花：本卦／互卦／變卦是哪一卦、體卦用卦是哪個八卦與五行、體用生剋
// 紫微：哪顆星在哪一宮、宮位對哪個地支、誰化祿權科忌
// 八字：十神在哪一柱、日主五行、強弱（把握低時不可寫死）、格局、大運流年干支
// 只抓寫法明確的句子；拿不準的句型一律不判，寧可漏抓也不誤報

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (typeof v === 'string' ? v : '');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 長的名字排前面，避免短名吃掉長名的一部分
const alt = (names) => [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length).map(esc).join('|');

// ───────── 塔羅 ─────────
const POSITIONS = ['過去', '現在', '接下來'];

function tarotProblems(facts, text) {
  const byPos = new Map(arr(facts.cards).filter(isObj).map((c) => [str(c.position), str(c.name)]));
  const names = [...byPos.values()];
  if (names.length === 0) return [];
  // 位置詞後面直接接牌名：過去「權杖六」、現在的權杖五、接下來是聖杯三
  const re = new RegExp(`(${POSITIONS.join('|')})(?:\\s|的|是|為|位置|位|牌|這張|那張|：|:)*「?(${alt(names)})」?`, 'g');
  const out = [];
  for (const m of text.matchAll(re)) {
    const want = byPos.get(m[1]);
    if (want && want !== m[2]) out.push(`${m[1]}寫成「${m[2]}」，盤上是「${want}」`);
  }
  return out;
}

// ───────── 梅花 ─────────
const TRIGRAM_ELEMENT = { 乾: '金', 兌: '金', 離: '火', 震: '木', 巽: '木', 坎: '水', 艮: '土', 坤: '土' };
const RELATIONS = ['用生體', '體生用', '用剋體', '體剋用', '比和'];

function meihuaProblems(facts, raw) {
  const text = raw.replaceAll('克', '剋');
  const out = [];
  const hex = { 本卦: str(facts.main?.name), 互卦: str(facts.mutual?.name), 變卦: str(facts.changed?.name), 之卦: str(facts.changed?.name) };
  const names = Object.values(hex).filter(Boolean);
  if (names.length > 0) {
    for (const m of text.matchAll(new RegExp(`(本卦|互卦|變卦|之卦)(?:\\s|是|為|：|:)*「?(${alt(names)})」?`, 'g'))) {
      if (hex[m[1]] && hex[m[1]] !== m[2]) out.push(`${m[1]}寫成「${m[2]}」，盤上是「${hex[m[1]]}」`);
    }
  }
  const role = { 體卦: str(facts.ti?.trigram), 用卦: str(facts.yong?.trigram) };
  // 體卦兌、用卦震木：八卦要對，後面接的五行也要對
  for (const m of text.matchAll(/(體卦|用卦)(?:\s|是|為|：|:)*「?([乾兌離震巽坎艮坤])」?([金木水火土])?/g)) {
    if (role[m[1]] && role[m[1]] !== m[2]) out.push(`${m[1]}寫成${m[2]}，盤上是${role[m[1]]}`);
    if (m[3] && TRIGRAM_ELEMENT[m[2]] !== m[3]) out.push(`${m[2]}的五行寫成${m[3]}，應該是${TRIGRAM_ELEMENT[m[2]]}`);
  }
  // 體用生剋：只能是整體關係或三段走勢裡出現過的
  const allowed = new Set([str(facts.relation), ...arr(facts.stages).map((s) => str(s?.relation))].map((r) => r.replace('體用', '')).filter(Boolean));
  if (allowed.size > 0) {
    for (const m of text.matchAll(new RegExp(RELATIONS.join('|'), 'g'))) {
      if (!allowed.has(m[0])) out.push(`寫了「${m[0]}」，盤上的體用關係是${[...allowed].join('、')}`);
    }
  }
  return out;
}

// ───────── 紫微 ─────────
const BRANCHES = '子丑寅卯辰巳午未申酉戌亥';
// 畫面與古書的別名：官祿＝事業、僕役＝交友
const PALACE_ALIAS = { 事業: '官祿', 交友: '僕役', 奴僕: '僕役', 命: '命宮' };
const PALACE_WORDS = ['命', '兄弟', '夫妻', '子女', '財帛', '疾厄', '遷移', '僕役', '交友', '奴僕', '官祿', '事業', '田宅', '福德', '父母'];
const normPalace = (p) => PALACE_ALIAS[p] ?? p;
// 宮位前面接這些字就是運限的宮（流年命宮），不是本命盤的宮
const LAYER_PREFIX = /(流年|大限|流月|流日|今年|這十年|這個月|今天)的?$/;
const LAYER_OF = { 流年: 'yearly', 今年: 'yearly', 大限: 'decadal', 這十年: 'decadal', 流月: 'monthly', 這個月: 'monthly', 流日: 'daily', 今天: 'daily' };
const MUTAGENS = '祿權科忌';

function ziweiProblems(facts, text) {
  const palaces = arr(facts.palaces).filter(isObj);
  if (palaces.length === 0) return [];
  const starAt = new Map(); // 星名 → 本命所在地支
  const palaceBranch = new Map(); // 宮名（去掉「宮」，命宮除外）→ 地支
  const branchPalace = new Map();
  for (const p of palaces) {
    const name = str(p.name);
    palaceBranch.set(name, str(p.branch));
    branchPalace.set(str(p.branch), name);
    for (const s of [...arr(p.majorStars), ...arr(p.minorStars)]) if (isObj(s)) starAt.set(str(s.name), str(p.branch));
  }
  // 四化：本命星上的 mutagen，加上 facts.horoscope 各層的 mutagens
  const mutagenPairs = new Set();
  for (const p of palaces) for (const s of [...arr(p.majorStars), ...arr(p.minorStars)]) if (isObj(s) && s.mutagen) mutagenPairs.add(`${s.name}${s.mutagen}`);
  const horo = isObj(facts.horoscope) ? facts.horoscope : {};
  for (const layer of Object.values(horo)) if (isObj(layer)) for (const m of arr(layer.mutagens)) if (isObj(m)) mutagenPairs.add(`${m.star}${m.mutagen}`);

  const stars = alt([...starAt.keys()]);
  const palaceRe = `(${alt(PALACE_WORDS.map((p) => (p === '命' ? '命' : p)))})宮`;
  const out = [];
  // 「宮」前面的詞屬於運限層時，回傳那一層；本命回 null
  const layerAt = (idx) => {
    const m = text.slice(Math.max(0, idx - 4), idx).match(LAYER_PREFIX);
    return m ? LAYER_OF[m[1]] : null;
  };
  const branchOfPalace = (word, idx) => {
    const layer = layerAt(idx);
    const p = normPalace(word);
    if (!layer) return { branch: palaceBranch.get(p === '命宮' ? '命宮' : p), layer: null };
    // 運限層只認得命宮的地支（soulBranch），其他宮不判
    return { branch: p === '命宮' && isObj(horo[layer]) ? str(horo[layer].soulBranch) || undefined : undefined, layer };
  };

  // 1. 宮位對地支：官祿宮在巳宮、流年命宮落在午宮
  for (const m of text.matchAll(new RegExp(`${palaceRe}(?:在|落在|落|位於|是|為|就是|在於)([${BRANCHES}])宮`, 'g'))) {
    const { branch } = branchOfPalace(m[1], m.index);
    if (branch && branch !== m[2]) out.push(`${m[1]}宮寫成在${m[2]}宮，盤上在${branch}宮`);
  }
  // 1b. 地支對宮位：午宮為僕役宮、酉宮是財帛宮、酉宮，也就是你的財帛宮
  for (const m of text.matchAll(new RegExp(`([${BRANCHES}])宮(?:為|是|就是|，?也就是你?的?|，?正好是|，?剛好是)(?:看[^，。宮]{0,6}的)?${palaceRe}`, 'g'))) {
    const p = normPalace(m[2]);
    const want = branchPalace.get(m[1]);
    // 前面若是「流年命宮落在午宮，剛好是僕役宮」這種，講的是本命那一宮，照本命判
    if (want && want !== (p === '命' ? '命宮' : p)) out.push(`${m[1]}宮寫成${m[2]}宮，盤上是${want}`);
  }
  if (stars) {
    // 2. 某宮有哪些星：午宮有廉貞、天相；官祿宮有旺的巨門和火星
    const listRe = new RegExp(`(?:([${BRANCHES}])宮|${palaceRe})(?:裡|內|中)?(?:有|坐|是|為)((?:(?:[廟旺得利平不陷]的)?(?:${stars})(?:[、和與及跟]|，?還有)?)+)`, 'g');
    for (const m of text.matchAll(listRe)) {
      let branch;
      if (m[1]) branch = m[1];
      else {
        const r = branchOfPalace(m[2], m.index);
        if (r.layer) continue;
        branch = r.branch;
      }
      if (!branch) continue;
      for (const s of m[3].matchAll(new RegExp(stars, 'g'))) {
        const at = starAt.get(s[0]);
        if (at && at !== branch) out.push(`${m[1] ? m[1] : m[2]}宮寫有${s[0]}，盤上${s[0]}在${at}宮`);
      }
    }
    // 3. 某星在某宮：天同化祿落在酉宮、廉貞在午宮、天機化權在命宮所在的丑宮
    const posRe = new RegExp(`(${stars})(?:化([${MUTAGENS}]))?(?:也|都|同)?(?:落在|落|在|坐|坐在|位於|入)(?:${palaceRe}所在的)?(?:([${BRANCHES}])宮|${palaceRe})`, 'g');
    for (const m of text.matchAll(posRe)) {
      const at = starAt.get(m[1]);
      if (!at) continue;
      let branch = m[4];
      if (!branch) {
        const r = branchOfPalace(m[5], m.index + m[0].length - m[5].length - 1);
        if (r.layer) continue;
        branch = r.branch;
      }
      if (branch && branch !== at) out.push(`寫${m[1]}在${branch}宮，盤上${m[1]}在${at}宮`);
    }
    // 4. 四化：X化祿／權／科／忌 要是本命或選到的運限裡真的有的
    for (const m of text.matchAll(new RegExp(`(${stars})化([${MUTAGENS}])`, 'g'))) {
      if (!mutagenPairs.has(`${m[1]}${m[2]}`)) out.push(`寫了${m[1]}化${m[2]}，盤上沒有`);
    }
  }
  return out;
}

// ───────── 八字 ─────────
const STEMS = '甲乙丙丁戊己庚辛壬癸';
const GODS = ['比肩', '劫財', '食神', '傷官', '偏財', '正財', '七殺', '正官', '偏印', '正印'];
const PATTERNS = [...GODS.slice(2), '建祿', '月劫', '陽刃', '從財', '從殺', '從兒', '從勢', '從旺', '從強'];
const ELEMENT_OF = Object.fromEntries([...STEMS].map((s, i) => [s, '木火土金水'[i >> 1]]));
const YEAR_WORDS = '今年|流年|這一年';
const LINK = '(?:\\s|的|是|為|走|到|在|逢|「|：|:)*';
// 「庚辰運」是大運，「丙午運勢」「丙午運氣」不是
const RUN = '(?:大運|運(?!勢|氣|程|途|用|作|轉))';
const AND = '(?:、|和|與|跟|及)';

// 「偏強、偏弱兩種看法都有」「偏強和偏弱都說得通」：兩邊並列才是真的兩種看法。
// 「偏強，不是偏弱」是下了結論；並列完又說「其實偏強」也是
const sentenceAfter = (text, i) => text.slice(i).split(/[。；！？\n]/)[0];
function bothViews(first, rest) {
  if (!/^[偏太很]?[強弱]/.test(first)) return false;
  const other = `身?[偏太很]?${first.includes('強') ? '弱' : '強'}`;
  const pair = new RegExp(`^(?:、|／|/|和|與|跟|及|以及)${other}[^，]{0,6}(?:兩種|兩邊|兩個|都|皆|之間)(?!不)`).test(rest)
    || new RegExp(`^也?(?:說得通|講得通|有道理|可以)，${other}也`).test(rest);
  return pair && !/(?:其實|應該|而是|傾向|更像|比較|還是|更|是)(?:算|是|會|像|接近)*身?[偏太很]?[強弱](?!的)/.test(rest);
}

function baziProblems(facts, text) {
  const out = [];
  let type = '十神';
  const say = (got, want) => out.push({ type, message: `寫了「${got}」，盤上是${want}` });

  // 1. 十神在哪一柱：月柱是七殺、月支坐七殺、日支主氣是偏印、年柱天干是比肩
  const at = new Map(arr(facts.pillars).filter(isObj).map((p) => [str(p.pillar), p]));
  if (at.size > 0) {
    const godsAt = (pillar, part) => { const p = at.get(pillar); return !p ? [] : part === '干' ? [str(p.stemGod)] : part === '支' ? [str(p.branchGod)] : [str(p.stemGod), str(p.branchGod)]; };
    // 一次講好幾柱：年干、年支是傷官、劫財。用「是」照順序一個對一個，用「有」只要在這幾柱裡；看過的先拿掉，免得下面把第一個十神算到最後一柱
    const list = new RegExp(`((?:(?<!流|今)[年月日時](?:柱|支|干)${AND}?){2,})(分別|依序|各)*(是|為|坐|有|：|:)+((?:「?(?:${alt(GODS)})」?(?:（[^）]*）)?${AND}?){2,})`, 'g');
    text = text.replace(list, (all, where, each, link, what) => {
      const spots = [...where.matchAll(/([年月日時])(柱|支|干)/g)].map((m) => godsAt(m[1], m[2])), gods = what.match(new RegExp(alt(GODS), 'g'));
      const inOrder = spots.length === gods.length && (each || link !== '有');
      if (!gods.every((g, i) => (inOrder ? spots[i] : spots.flat()).includes(g))) say(all, spots.map((s) => s.join('、') || '沒有這一柱').join('；'));
      return '　'.repeat(all.length);
    });
    // 「流年支、今年干」講的是流年，不是年柱
    const re = new RegExp(`((?<!流|今)年|[月日時])(柱|支|干)(?:的|裡|上)*(天干|地支)?(?:的|裡)*(?:主氣|本氣)?(?:的十神)?(?:是|為|坐著?|有|透出|透|：|:)+(?:一個|了)?「?(${alt(GODS)})`, 'g');
    for (const m of text.matchAll(re)) {
      const p = at.get(m[1]);
      if (!p) { say(m[0], `沒有${m[1]}柱`); continue; }
      const part = m[2] === '干' || m[3] === '天干' ? 'stem' : m[2] === '支' || m[3] === '地支' ? 'branch' : 'both';
      const want = part === 'stem' ? [str(p.stemGod)] : part === 'branch' ? [str(p.branchGod)] : [str(p.stemGod), str(p.branchGod)];
      if (!want.includes(m[4])) say(m[0], want.join('、'));
    }
    // 七殺在月柱、偏印落在日支
    for (const m of text.matchAll(new RegExp(`(${alt(GODS)})」?(?:也|都|就|剛好|正好)?(?:在|落在|坐在|位於)([年月日時])(柱|支|干)`, 'g'))) {
      const p = at.get(m[2]);
      const want = !p ? [] : m[3] === '干' ? [str(p.stemGod)] : m[3] === '支' ? [str(p.branchGod)] : [str(p.stemGod), str(p.branchGod)];
      if (!want.includes(m[1])) say(m[0], want.join('、') || `沒有${m[2]}柱`);
    }
  }

  type = '日主';
  // 2. 日主：日主是乙木、丙火日主、日主屬火
  const day = str(facts.dayMaster?.stem), el = str(facts.dayMaster?.element);
  if (day) {
    for (const m of text.matchAll(new RegExp(`日主(?:的五行)?(?:\\s|是|為|屬於?|：|:)*「?([${STEMS}])([木火土金水])?`, 'g'))) if (m[1] !== day || (m[2] && m[2] !== el)) say(m[0], `${day}${el}`);
    for (const m of text.matchAll(/日主(?:的五行)?(?:\s|是|為|屬於?|：|:)+「?([木火土金水])/g)) if (m[1] !== el) say(m[0], el);
    for (const m of text.matchAll(new RegExp(`([${STEMS}])([木火土金水])(?:的)?日主`, 'g'))) if (m[1] !== day || m[2] !== el) say(m[0], `${day}${el}`);
    for (const m of text.matchAll(new RegExp(`(?:你是|你屬於?)([${STEMS}])([木火土金水])`, 'g'))) if (m[1] !== day || ELEMENT_OF[m[1]] !== m[2]) say(m[0], `${day}${el}`);
  }

  type = '強弱';
  // 3. 強弱：先拿掉「兩種看法」裡的「偏強的看法、有人認為偏弱」這類說明，剩下的才算下結論
  const base = str(facts.strength?.base);
  if (base) {
    const low = facts.strength?.certainty === '低';
    // 後面緊接另一個字（日主強弱、弱強之分）是中性的說法，不算下結論；「身強弱點就少」還是在說身強
    // 「日主強弱判斷是偏強」：跳過中間的「強弱（判斷）」，抓後面真正的結論
    const re = /(?:日主(?:[甲乙丙丁戊己庚辛壬癸][木火土金水])?|身|命格|整體力量|自己的力量|你的力量|你)(?:的?(?:強弱|弱強)(?:的?(?:判斷|判定|程度|結論|結果|狀態|情況))?(?:\s|，|來說|來看|看起來|看來|應該|大致|為|屬|：|:)*)?(?:其實|本身|自己)?(?:就是|是|屬於|算是|算|比較|明顯)*(?:身)?(偏強|偏弱|太強|太弱|很強|很弱|強旺|衰弱|從強|從弱|強|弱|中和)(?!項|點|勢|調|迫|求|處|制|烈|化|撐|硬|壯|韌|忍|行|弱(?!點)|強(?![項調化]))/g;
    for (const m of text.matchAll(re)) {
      const got = m[1].startsWith('從') || m[1] === '中和' ? m[1] : m[1].includes('強') ? '強' : '弱';
      const clause = text.slice(Math.max(0, m.index - 14), m.index), tail = text.slice(m.index + m[0].length, m.index + m[0].length + 8);
      const quoted = /(看法|算法|角度|一種|另一|有人|如果|要是|假如|不算|不是|不代表|無論|不管|或|還是)[^。；！？]*$/.test(clause) || /^(的看法|的算法|的角度|或|還是|與否|來看)/.test(tail);
      if (quoted) continue;
      // 講的是能力、做法，不是命盤強弱：你比較強的是溝通、你很強大
      if (m[0].startsWith('你') && /^(大|的(是|地方|部分|項目|面向|領域|能力|技能|一面))/.test(tail)) continue;
      // 拿來比較的別人：比身強的人更需要休息、不看身強身弱
      if (/(比起?|跟|和|像)$/.test(clause) && /^(的人|的命|的盤|者)/.test(tail)) continue;
      if (m[0].startsWith('身') && /^(、|和|與)?身[強弱]/.test(tail)) continue;
      // 火來中和冬天的寒氣：動詞，不是強弱
      if (got === '中和' && /^(掉|一下|了|這|那|冬|夏|寒|壓|冷|過)/.test(tail)) continue;
      if (low && bothViews(m[1], sentenceAfter(text, m.index + m[0].length))) continue;
      if (low) { if (!(got === '中和' && base === '中和')) say(m[0], '把握低，兩種看法都有'); }
      else if (got !== base && !(base === '從強' && got === '強') && !(base === '從弱' && got === '弱')) say(m[0], base);
    }
  }

  type = '格局';
  // 4. 格局：文字裡出現的「某某格」要是盤上那一格；名字還不能確定時不可以寫任何一格
  if (isObj(facts.pattern)) {
    const name = str(facts.pattern.name);
    // 「正印格外有幫助」是副詞；「不是正財格」是在撇清，都不算寫錯
    for (const m of text.matchAll(new RegExp(`(?<!(?:不是|不算|並非|不等於|不同於)「?)(${alt(PATTERNS)})格(?!外)`, 'g'))) if (m[1] !== name) say(m[0], name ? `${name}格` : '格局還不能確定');
  }

  // 5. 大運、流年的干支與十神
  type = '大運';
  const luck = isObj(facts.luck) ? facts.luck : null, year = isObj(facts.year) ? facts.year : null;
  const gz = `([${STEMS}][${BRANCHES}])`;
  const check = (re, run, what) => { for (const m of text.matchAll(re)) if (m[1] !== str(run?.ganzhi)) say(m[0], run ? `${what}${run.ganzhi}` : `沒有${what}`); };
  check(new RegExp(`${gz}(?:這步|這個|這一步)?${RUN}`, 'g'), luck, '大運');
  check(new RegExp(`(?:大運|這十年)${LINK}${gz}(?!流?年)`, 'g'), luck, '大運'); // 這十年走到丙午年：講的是流年
  type = '流年';
  check(new RegExp(`${gz}(?:流年|年)`, 'g'), year, '流年');
  check(new RegExp(`(?:${YEAR_WORDS})${LINK}${gz}(?!的?(?:這步|這個|這一步)?${RUN})`, 'g'), year, '流年'); // 今年在庚辰大運裡：講的是大運
  const gods = (re, run) => { if (run) for (const m of text.matchAll(re)) if (![run.stemGod, run.branchGod].includes(m[1])) say(m[0], `${run.stemGod}、${run.branchGod}`); };
  type = '大運';
  gods(new RegExp(`(?:大運|這十年)(?:是|走|走的是|走到|逢)+「?(${alt(GODS)})(?!的?流?年)`, 'g'), luck);
  type = '流年';
  gods(new RegExp(`(?:${YEAR_WORDS})(?:是|走|走的是|走到|逢)+「?(${alt(GODS)})(?!的?大運)`, 'g'), year);
  return out;
}

// 回傳發現的不一致，空陣列表示沒問題；text 可以是多段用換行接起來
// type 是固定的類別名稱，可以寫進日誌；message 含回答與盤面的字，只能拿去請 AI 重寫，不可以寫進日誌
export function chartIssues(kind, facts, text) {
  const f = isObj(facts) ? facts : {};
  const t = typeof text === 'string' ? text : '';
  const lines = t.split('\n');
  const run = (fn, ff, type) => lines.flatMap((line) => fn(ff, line)).map((p) => (type ? { type, message: p } : p));
  if (kind === 'tarot') return run(tarotProblems, f, '牌位');
  if (kind === 'meihua') return run(meihuaProblems, f, '卦象');
  if (kind === 'ziwei') return run(ziweiProblems, f, '星曜宮位');
  if (kind === 'bazi') return run(baziProblems, f);
  if (kind === 'combo') return [...run(meihuaProblems, isObj(f.meihua) ? f.meihua : {}, '卦象'), ...run(tarotProblems, isObj(f.tarot) ? f.tarot : {}, '牌位')];
  return [];
}

export const chartProblems = (kind, facts, text) => chartIssues(kind, facts, text).map((p) => p.message);

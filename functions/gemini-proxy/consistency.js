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

// ───────── 強弱的結論 ─────────
// 一個小句一個小句看，拿不準就不算。先把跟命盤強弱無關的詞、中性的「強弱」換掉，剩下的強、弱才看
const OTHER_WORDS = /強(?:調|項|化|迫|求|處|制|烈|撐|硬|壯|韌|忍|行|勢|大|過|於)|弱(?:點|項|勢|化|小|於|過)|(?:加|增|補|勉|堅|頑|倔|逞|好)強|(?:減|削|示)弱|身強體壯/g;
const LEVEL = '(?:[偏太很較極]?(?:強旺|衰弱|強|弱)|從[強弱]|中和)';
const NOT_LEVEL = new RegExp(`(?:而)?(?:並不是|不是|並非|而非|不算|不屬於)身?${LEVEL}`, 'g');
// 轉述、假設、解釋名詞：不是在下結論
// 短的詞要排除夾在別的詞裡的：沒有人、無所謂、有意思、主要是、若干、不可能、不但、名副其實
const UNSURE = /看法|說法|算法|角度|(?<![沒所])有人|說得通|講得通|有道理|接近|是否|不一定|未必|(?<!無)所謂|是指|(?<![有好])意思/;
const MAYBE = /(?<!不)可能|也許|或許/; // 只有在結論前面才算保留：「日主偏強可能讓你太衝」還是下了結論
const VIEWS = /兩種(?:看法|說法)/;
const TURN = /(?<![不非])但(?!凡)|不過|可是|然而|(?<!副)其實|實際上|事實上|整體來說/; // 講完兩種看法，又轉回來選一邊
const SUPPOSE = /如果|(?<![主需重必首次想])要是|假如|假設|(?<![宛恍])若(?!干)|不管|無論|不論/;
// 主詞與結論中間、句子開頭可以夾的字
// 不寫成一條「(詞|詞|…)*」的規則：詞與詞會重疊（算是＝算＋是），重複的字會讓它越試越久。改成從主詞往後一個字一個字走，每個位置只看一次
const LINK_VERBS = ['是', '為', '就是', '屬', '屬於', '算', '算是'];
const NOUNS = ['判斷', '判定', '程度', '結論', '結果', '狀態', '情況', '力量'];
export const FILL_WORDS = [...LINK_VERBS, '〔〕', '的〔〕', ...NOUNS, ...NOUNS.map((w) => `的${w}`),
  '但', '不過', '可是', '然而', '反而', '而', '最後', '判', '相當', '所以', '因此', '我', '認為', '覺得', '其實', '實際上', '事實上', '本身', '自己', '整體', '應該', '大致',
  '來說', '來看', '看起來', '看來', '還是', '仍', '仍然', '又', '也', '確實', '明顯', '比較', '更', '傾向', '主要', '身', '一個', '這種', '典型', ' ', '　', '：', ':'];
const byFirst = (words) => { const m = new Map(); for (const w of words) m.set(w[0], [...(m.get(w[0]) ?? []), w]); return m; };
const FILL_BY_FIRST = byFirst(FILL_WORDS);
const CHART = '日主|命格|命盤|命局|八字|這張盤|(?:整體|自己的)力量|〔〕';
const BODY = '(?<![本自單全])身(?![體邊上心分])';
const HAS_CHART = new RegExp(`${CHART}|${BODY}`);
const SUBJECT = new RegExp(`(${CHART})|你|${BODY}`, 'g');
// 後面接「的＋名詞」多半在形容別的東西；「偏強的盤、偏強的命」還是在說命盤
// 先認定是哪個詞再看後面（(?=(詞))\1 不會退回去）：不然「強旺的時候」擋下後會只抓「強」
const LEVEL_AT = new RegExp(`(?=(${LEVEL}))\\1(?!的(?!盤|命|$))`, 'y');
// 「你是身強的人、這張盤屬於偏強的類型」也是結論；「身強的人適合衝」是在講別人，所以這一種主詞要是你，或命盤後面有「是、屬於」
const KIND_AT = new RegExp(`(${LEVEL})的(?:這種|那種|那一種)?(?:人(?![際脈緣生家手力氣格])|類型|體質|狀態|一[類型種])`, 'y');

const LEVEL_ONLY = new RegExp(`(${LEVEL})`, 'y');

// 從 starts 出發，只經過填充詞走得到的位置（ok[i] 是 1）
function reach(c, starts, own) {
  const ok = new Uint8Array(c.length + 1);
  for (const i of starts) ok[i] = 1;
  for (let i = 0; i < c.length; i++) {
    if (!ok[i]) continue;
    for (const w of FILL_BY_FIRST.get(c[i]) ?? []) if (c.startsWith(w, i)) ok[i + w.length] = 1;
    if (own && c[i] === own) ok[i + 1] = 1;
    if (own && STEMS.includes(c[i]) && c[i + 1] === own) ok[i + 2] = 1;
  }
  return ok;
}
// 走得到的位置裡第一個接著 re 的地方
function firstAt(c, ok, re) {
  for (let i = 0; i < c.length; i++) {
    if (!ok[i]) continue;
    re.lastIndex = i;
    const m = re.exec(c);
    if (m) return { level: m[1], end: i + m[1].length };
  }
  return null;
}
// 小句裡的結論 { level, end }。says：主詞在這個小句裡；carried：承接前面的主詞，從句首開始
function findLevel(c, own, says, carried) {
  const any = [], you = [], chart = [];
  if (says) for (const m of c.matchAll(SUBJECT)) {
    const end = m.index + m[0].length;
    any.push(end);
    if (m[0] === '你') you.push(end); else if (m[1]) chart.push(end);
  }
  if (carried) { any.push(0); chart.push(0); }
  if (any.length === 0) return null;
  const plain = firstAt(c, reach(c, any, own), LEVEL_AT);
  if (plain) return plain;
  const from = reach(c, chart, own);
  for (let i = 0; i < c.length; i++) if (from[i]) for (const w of LINK_VERBS) if (c.startsWith(w, i)) you.push(i + w.length);
  return firstAt(c, reach(c, you, own), KIND_AT);
}

// 回傳每個下了結論的小句 { text, level }；level 是強、弱、中和、從強、從弱，「both」是說強弱兩邊都對
// day：日主的天干、五行。火、水單獨出現是另一個主詞，跟日主同一個五行才算在講日主
function levelClaims(text, day) {
  const out = [];
  const own = str(day?.element);
  for (const sentence of text.split(/[。！？\n]/)) {
    const found = [];
    let supposed = false; // 「如果身強…，身弱…」整句都是假設
    const views = VIEWS.test(sentence); // 整句在講兩種看法：後面用「但、其實」選了一邊才算結論
    let told = false, turned = false;
    let subject = false; // 前面的小句講過命盤的主詞，後面「但其實偏強」才接得上
    for (const raw of sentence.split(/[，,；]/)) {
      const c = raw.replace(/[「」『』]/g, '').replace(OTHER_WORDS, '□').replace(/強弱(?!□)|弱強/g, '〔〕');
      const no = c.indexOf('不是'), eitherOr = no >= 0 && c.includes('就是', no + 2), rest = eitherOr ? c : c.replace(NOT_LEVEL, '');
      const both = /強/.test(rest) && /弱/.test(rest);
      if (SUPPOSE.test(c) && /強|弱/.test(c)) supposed = true;
      const turn = told && TURN.test(rest);
      turned ||= turn;
      const m = both || supposed || UNSURE.test(rest) ? null : findLevel(rest, own, !views || turned, views ? turn : subject);
      if (m && MAYBE.test(rest.slice(0, m.end))) continue;
      if (m && !(m.level === '中和' && !rest.endsWith('中和'))) found.push({ text: raw, level: /^從|中和/.test(m.level) ? m.level : m.level.includes('強') ? '強' : '弱' });
      else if (both && !views && /說得通/.test(rest)) found.push({ text: raw, level: 'both' });
      told ||= VIEWS.test(c);
      if (!subject) subject = HAS_CHART.test(c) || firstAt(c, reach(c, [...c.matchAll(/你/g)].map((y) => y.index + 1), ''), LEVEL_ONLY) !== null;
    }
    // 前後小句各講一邊（從月份看弱，從天干看強）：也是兩種看法並列
    if (['強', '弱'].every((l) => found.some((f) => f.level === l))) out.push({ text: sentence, level: 'both' });
    else out.push(...found);
  }
  return out;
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
    const re = new RegExp(`((?<!流|今)年|[月日時])(柱|支|干)(?:的|裡|上)*(?:(天干|地支)(?:的|裡)*)?(?:主氣|本氣)?(?:的十神)?(?:是|為|坐著?|有|透出|透|：|:)+(?:一個|了)?「?(${alt(GODS)})`, 'g');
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
  // 3. 強弱：把握低時不可以下結論；把握高時結論要跟盤上一樣，也不可以說兩邊都對
  const base = str(facts.strength?.base), low = facts.strength?.certainty === '低';
  if (base) for (const { text: said, level } of levelClaims(text, facts.dayMaster)) {
    if (low) { if (level !== 'both' && !(level === '中和' && base === '中和')) say(said, '把握低，兩種看法都有'); }
    else if (level !== base && base !== `從${level}`) say(said, base);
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

// 強弱是用文字規則猜語意，會猜錯：後端照樣請 AI 重寫一次，但不能因為它丟掉整份解讀。其他類別錯了就擋
export const isSoftIssue = (issue) => issue.type === '強弱';

export const chartProblems = (kind, facts, text) => chartIssues(kind, facts, text).map((p) => p.message);

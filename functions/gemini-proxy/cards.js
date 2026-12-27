// 知識卡：AI 解讀只能依卡片內容寫。卡片檔是 cards/*.txt（Boss 可直接改的文字檔），啟動時讀一次
import { readFileSync } from 'node:fs';
import { parseCardsText } from './cards-text.js';

const FILES = { tarot: 'tarot.txt', meihua: 'meihua.txt', ziwei: 'ziwei.txt', bazi: 'bazi.txt' };

// 回傳 { tarot: 卡[], meihua: 卡[], ziwei: 卡[], bazi: 卡[] }
export function loadCards() {
  const db = {};
  for (const [kind, file] of Object.entries(FILES)) {
    const raw = readFileSync(new URL(`./cards/${file}`, import.meta.url), 'utf8');
    db[kind] = parseCardsText(raw, kind).cards;
  }
  return db;
}

const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const arr = (v) => (Array.isArray(v) ? v : []);

// 八字：盤面算出每個條件的值（標示、運十神可能同時有好幾個），一張卡寫的條件要全部符合
function baziMatcher(f) {
  const run = isObj(f.luck) ? f.luck : isObj(f.year) ? f.year : {}; // 沒有大運（還沒起運）才看流年
  const gods = isObj(f.gods) ? f.gods : {};
  const of = (o, k) => (isObj(o) && o[k] ? [o[k]] : []);
  // 把握低、或少了時辰還不能確定：不給肯定的強弱卡，只留「把握＝低」那張
  const unsure = f.noHour === true || (isObj(f.strength) && f.strength.certainty === '低');
  const have = {
    dayStem: of(f.dayMaster, 'stem'),
    pattern: of(f.pattern, 'name'),
    patternStatus: of(f.pattern, 'status'),
    strength: unsure ? [] : of(f.strength, 'base'),
    strengthCertainty: unsure ? ['低'] : of(f.strength, 'certainty'),
    tiaohou: of(f, 'climate'),
    likeElement: of(f.liking, 'use'),
    luckGod: [...of(run, 'stemGod'), ...of(run, 'branchGod')],
    luckLevel: of(run, 'level'),
    topic: of(f, 'topic'),
    leadGroup: of(f, 'leadGroup'),
    flag: arr(f.flags),
  };
  // 十神和量要看同一個十神，合起來比
  return (w) => isObj(w) && Object.entries(w).every(([k, v]) => (k === 'god' ? gods[v] === w.amount : k === 'amount' ? w.god !== undefined : (have[k] ?? []).includes(v)));
}
// 八字一次最多給幾張；超過先拿掉十神「少」的卡
export const MAX_BAZI_CARDS = 16;

// 依 facts 算出這次要用的卡條件，回傳判斷函式 (when) => boolean
function buildMatcher(kind, facts, focus) {
  const f = isObj(facts) ? facts : {};
  if (kind === 'bazi') return baziMatcher(f);
  const tests = [];
  if (kind === 'tarot') {
    const pairs = new Set(arr(f.cards).filter(isObj).map((c) => `${c.name}|${c.orientation}`));
    tests.push((w) => w.card !== undefined && pairs.has(`${w.card}|${w.orientation}`));
  } else if (kind === 'meihua') {
    const names = new Set([f.main, f.mutual, f.changed].map((h) => (isObj(h) ? h.name : undefined)).filter(Boolean));
    const line = Number.isInteger(f.movingLine) && f.movingLine >= 1 && f.movingLine <= 6 ? f.movingLine : 0;
    const mainName = isObj(f.main) ? f.main.name : undefined;
    const trigrams = new Set([isObj(f.ti) ? f.ti.trigram : undefined, isObj(f.yong) ? f.yong.trigram : undefined].filter(Boolean));
    tests.push((w) => w.hexagram !== undefined && w.line === undefined && names.has(w.hexagram));
    tests.push((w) => w.hexagram !== undefined && w.line !== undefined && w.hexagram === mainName && w.line === line);
    tests.push((w) => w.relation !== undefined && w.relation === f.relation);
    tests.push((w) => w.trigram !== undefined && trigrams.has(w.trigram));
  } else if (kind === 'ziwei') {
    const palaces = arr(f.palaces).filter(isObj);
    const stars = new Set();
    const mutagens = new Set();
    for (const p of palaces) {
      for (const s of [...arr(p.majorStars), ...arr(p.minorStars)]) {
        if (!isObj(s)) continue;
        stars.add(s.name);
        if (s.mutagen) mutagens.add(s.mutagen);
      }
    }
    const horo = isObj(f.horoscope) ? f.horoscope : {};
    for (const layer of Object.values(horo)) {
      if (!isObj(layer)) continue;
      for (const m of arr(layer.mutagens)) if (isObj(m) && m.mutagen) mutagens.add(m.mutagen);
    }
    const palaceNames = new Set(palaces.map((p) => p.name));
    tests.push((w) => w.star !== undefined && stars.has(w.star));
    tests.push((w) => w.palace !== undefined && palaceNames.has(w.palace));
    tests.push((w) => w.mutagen !== undefined && mutagens.has(w.mutagen));
    // 選流年／流月／流日時，facts 會附大限當背景，大限卡也要給
    const hasDecadal = isObj(horo.decadal);
    tests.push((w) => w.focus !== undefined && focus && focus !== 'natal' && (w.focus === focus || (w.focus === 'decadal' && hasDecadal)));
  }
  return (when) => isObj(when) && tests.some((t) => t(when));
}

// 純函式：依盤面事實選出這次可以用的卡（不重複，順序＝卡片檔順序）。db 可注入
export function selectCards(kind, facts, focus, db) {
  // 合併解讀：梅花的卡＋塔羅的卡
  if (kind === 'combo') {
    const f = isObj(facts) ? facts : {};
    return [...selectCards('meihua', f.meihua, undefined, db), ...selectCards('tarot', f.tarot, undefined, db)];
  }
  const all = arr(db?.[kind]);
  const match = buildMatcher(kind, facts, focus);
  const seen = new Set();
  const out = [];
  for (const card of all) {
    if (!isObj(card) || seen.has(card.id) || !match(card.when)) continue;
    seen.add(card.id);
    out.push(card);
  }
  if (kind === 'bazi') {
    for (let i = out.length - 1; i >= 0 && out.length > MAX_BAZI_CARDS; i--) if (out[i].when.amount === '少') out.splice(i, 1);
  }
  return out;
}

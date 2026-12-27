// 八字的後端：請求檢查、選卡、prompt、盤面核對。盤面用前端真的排盤與判斷程式組出來（虛構生辰）
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { buildBazi } from '../../src/mingli/bazi/engine';
import { TOPICS, TOPIC_QUESTION, baziFacts, baziTone, godAmounts } from '../../src/mingli/bazi/aiFacts';
import { plainOf } from '../../src/mingli/bazi/plain';
import { validateAiReading, validateFollowup } from '../../src/mingli/ai';
import { MAX_BAZI_CARDS, loadCards, selectCards as select } from './cards.js';
import { parseCardsText } from './cards-text.js';
import { chartIssues, chartProblems } from './consistency.js';
import { FOLLOWUP_SCHEMA_SIMPLE, buildUserMessage, followupSchema, followupSystemPrompt } from './prompt.js';
import { createHandler } from './handler.js';
import { checkReading, validateRequest } from './validate.js';

const db = loadCards();
const selectCards = (kind, facts) => select(kind, facts, undefined, db);
const YEAR = { stem: '丙', branch: '午' }; // 2026
function factsOf(date, time, gender, topic = '個性', step) {
  const chart = buildBazi({ date, time, timeIndex: null, gender });
  const now = chart.luck.findIndex((s) => s.year <= 2026 && 2026 < s.year + 10);
  const i = step ?? now;
  return { chart, facts: baziFacts(chart, plainOf(chart), topic, i < 0 ? undefined : chart.luck[i], YEAR, chart.luck[now]) };
}
// 盤面核對仍要認得四柱都有的資料：還開著舊版頁面的人送的是四柱
function fourPillars(...args) {
  const { chart, facts } = factsOf(...args);
  return { ...facts, pillars: chart.pillars.map((p) => ({ pillar: p.key, stemGod: p.god, branchGod: p.hidden[0].god })) };
}
// 1941～2004 平均抽，每 9 張有一張不知道時辰
const CHARTS = Array.from({ length: 200 }, (_, n) => {
  const d = new Date(Date.UTC(1941, 0, 1) + n * 117 * 864e5).toISOString().slice(0, 10);
  return [d, n % 9 === 8 ? null : `${String((n * 7) % 24).padStart(2, '0')}:30`, n % 2 ? '男' : '女'];
});
const request = (facts, over = {}) => ({ kind: 'bazi', question: TOPIC_QUESTION[facts.topic], facts, tone: baziTone(facts), ...over });

describe('送出去的資料', () => {
  it('200 張盤 × 5 主題都通過請求檢查', () => {
    for (const [d, t, g] of CHARTS) for (const topic of TOPICS) {
      const { facts } = factsOf(d, t, g, topic);
      expect(validateRequest(request(facts))).toBeNull();
      expect(validateRequest(request(facts, { mode: 'followup', question: '那我該怎麼做？', history: [{ q: '我', a: '你' }] }))).toBeNull();
    }
  });
  it('沒有生日、時辰、農曆、歲數、年份，也沒有四柱干支', () => {
    for (const [d, t, g] of CHARTS) {
      const { chart, facts } = factsOf(d, t, g);
      const text = JSON.stringify(request(facts));
      expect(text).not.toMatch(/\d{2,}|:\d\d|農曆|時辰原文|gender|birth/);
      const { luck, year, ...rest } = facts;
      expect(luck === undefined || luck.ganzhi.length === 2).toBe(true);
      expect(year.ganzhi).toBe('丙午');
      const body = JSON.stringify(rest);
      for (const p of chart.pillars) expect(body).not.toContain(p.stem + p.branch);
      expect(facts.pillars.every((p) => Object.keys(p).join() === 'pillar,stemGod,branchGod')).toBe(true);
      // 逐柱十神只送用得到的月柱、日柱；年柱、時柱不送，免得拼得回四柱、推回生日
      expect(facts.pillars.map((p) => p.pillar)).toEqual(['月', '日']);
    }
  });
  it('點別步大運：今年還是用現在走的那一步算，選的那步只放在 luck', () => {
    let differ = 0;
    for (const [d, t, g] of CHARTS.slice(0, 60)) {
      const now = factsOf(d, t, g).facts;
      for (let i = 0; i < 9; i++) {
        const { chart, facts } = factsOf(d, t, g, '個性', i);
        expect({ ...facts.year, marks: 0 }).toEqual({ ...now.year, marks: 0 });
        expect(facts.luck.ganzhi).toBe(chart.luck[i].stem + chart.luck[i].branch);
        if (facts.luck.level !== now.luck?.level) differ++;
      }
    }
    expect(differ).toBeGreaterThan(20); // 真的有大運好壞不同的情況，不是剛好一樣
  });
  it('今年的 marks 是跟現在那步比的：選現在那步才送，選別步、沒選都不送', () => {
    let have = 0;
    for (const [d, t, g] of CHARTS.slice(0, 60)) {
      const { chart, facts } = factsOf(d, t, g);
      if (!facts.luck) { expect(facts.year).not.toHaveProperty('marks'); continue; }
      expect(Array.isArray(facts.year.marks)).toBe(true);
      if (facts.year.marks.length) have++;
      chart.luck.forEach((s, i) => { if (s.stem + s.branch !== facts.luck.ganzhi) expect(factsOf(d, t, g, '個性', i).facts.year).not.toHaveProperty('marks'); });
    }
    expect(have).toBeGreaterThan(10);
  });
  it('語氣只有吉、平，不送凶', () => {
    expect(new Set(CHARTS.map(([d, t, g]) => baziTone(factsOf(d, t, g).facts)))).toEqual(new Set(['吉', '平']));
  });
});

describe('十神多寡（規則檔第 10 節）', () => {
  // [天干十神, 地支本氣十神, 其他藏干十神]
  const chart = (...rows) => ({ pillars: rows.map(([god, main, ...rest], i) => ({ key: '年月日時'[i], god, hidden: [main, ...rest].map((g) => ({ god: g })) })) });
  it('月支算 2：天干 1＋月支本氣＝3 是多；換到年支只有 2 就不算', () => {
    expect(godAmounts(chart(['七殺', '正印'], ['正財', '七殺'], ['日主', '正印'], ['正財', '傷官'])).七殺).toBe('多');
    expect(godAmounts(chart(['七殺', '七殺'], ['正財', '正印'], ['日主', '正印'], ['正財', '傷官'])).七殺).toBeUndefined();
  });
  it('天干、所有藏干都沒有才是少；只藏在裡面不算少', () => {
    const r = godAmounts(chart(['七殺', '正印'], ['正財', '七殺', '偏印'], ['日主', '正印'], ['正財', '傷官']));
    expect([r.食神, r.偏印]).toEqual(['少', undefined]);
  });
});

describe('知識卡', () => {
  const TOPIC_KEYS = new Set(['topic', 'leadGroup']);
  it('卡片檔讀得進來，每張條件都是認得的名稱', () => {
    expect(db.bazi.length).toBeGreaterThan(100);
    expect(new Set(db.bazi.map((c) => c.id)).size).toBe(db.bazi.length);
  });
  it('格式寫錯會紅燈並指出第幾行', () => {
    const raw = readFileSync(new URL('./cards/bazi.txt', import.meta.url), 'utf8');
    expect(() => parseCardsText(raw.replace('條件：日主=甲', '條件：天干=甲'), 'bazi')).toThrow(/第 \d+ 行：條件「天干」不認得/);
    expect(() => parseCardsText(raw.replace('\n內容：', '\n內文：'), 'bazi')).toThrow(/第 \d+ 行/);
  });
  it.each(TOPICS)('主題「%s」10 張盤：只有這個主題的卡或共用卡，而且一定有主題卡', (topic) => {
    for (const [d, t, g] of CHARTS.filter((_, i) => i % 20 === 0)) {
      const cards = selectCards('bazi', factsOf(d, t, g, topic).facts);
      expect(cards.filter((c) => c.when.topic === topic).length).toBeGreaterThan(0);
      expect(cards.filter((c) => c.when.topic !== undefined && c.when.topic !== topic)).toEqual([]);
    }
  });
  it('同一張盤換主題：主題卡不同，共用卡一樣', () => {
    for (const [d, t, g] of CHARTS.filter((_, i) => i % 20 === 0)) {
      const sets = TOPICS.map((topic) => selectCards('bazi', factsOf(d, t, g, topic).facts));
      const pick = (cards, own) => cards.filter((c) => Object.keys(c.when).some((k) => TOPIC_KEYS.has(k)) === own).map((c) => c.id).join();
      expect(new Set(sets.map((s) => pick(s, true))).size).toBe(TOPICS.length);
      expect(new Set(sets.map((s) => pick(s, false))).size).toBe(1);
    }
  });
  it('全部的盤：選到的卡每個條件都跟盤面相符、不重複、不超過上限', () => {
    for (const [d, t, g] of CHARTS) for (const topic of TOPICS) {
      const { facts: f } = factsOf(d, t, g, topic);
      const cards = selectCards('bazi', f);
      expect(cards.length).toBeLessThanOrEqual(MAX_BAZI_CARDS);
      expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length);
      const run = f.luck ?? f.year;
      const have = {
        dayStem: [f.dayMaster.stem], pattern: [f.pattern.name], patternStatus: [f.pattern.status], strength: [f.strength.base], strengthCertainty: [f.strength.certainty], tiaohou: [f.climate],
        likeElement: [f.liking.use], luckGod: [run.stemGod, run.branchGod], luckLevel: [run.level], topic: [f.topic], leadGroup: [f.leadGroup], flag: f.flags,
      };
      for (const c of cards) for (const [k, v] of Object.entries(c.when)) {
        if (k === 'god') expect(f.gods[v]).toBe(c.when.amount);
        else if (k !== 'amount') expect(have[k]).toContain(v);
      }
    }
  });
  it('卡片寫的每個條件值，程式都真的會算出來（沒有一張卡永遠選不到）', () => {
    const got = new Set();
    for (let n = 0; n < 4000; n++) {
      const d = new Date(Date.UTC(1940, 0, 1) + n * 7 * 864e5).toISOString().slice(0, 10);
      const { facts } = factsOf(d, `${String((n * 7) % 24).padStart(2, '0')}:30`, n % 2 ? '男' : '女', TOPICS[n % 5], n % 9);
      for (const c of selectCards('bazi', facts)) got.add(c.id);
    }
    // 「中和」的把握一律是低，只給「把握＝低」那張，所以這張肯定語氣的卡現在用不到
    expect(db.bazi.map((c) => c.id).filter((id) => !got.has(id))).toEqual(['B強弱-中和']);
  });
  it('強弱把握低、或少了時辰：不給「日主偏強／偏弱／中和」的卡，只給「把握＝低」那張', () => {
    let low = 0, high = 0;
    for (const [d, t, g] of CHARTS) {
      const { facts: f } = factsOf(d, t, g);
      const cards = selectCards('bazi', f), base = cards.filter((c) => c.when.strength), sure = f.strength.certainty === '高' && !f.noHour;
      if (sure) { high++; expect(base.map((c) => c.when.strength)).toEqual([f.strength.base]); continue; }
      low++;
      expect(base).toEqual([]);
      expect(cards.map((c) => c.id)).toContain('B握-低');
    }
    expect(Math.min(low, high)).toBeGreaterThan(20);
    const { facts } = factsOf('1941-01-01', '00:30', '女');
    expect(selectCards('bazi', { ...facts, noHour: true }).filter((c) => c.when.strength)).toEqual([]);
  });
  it('標示可以同時好幾個，每個都選得到；把握低才給把握卡', () => {
    const { facts } = factsOf('1990-05-15', '08:30', '女');
    const ids = (f) => selectCards('bazi', f).map((c) => c.id);
    expect(ids({ ...facts, gods: {}, flags: ['印重身輕', '一方秀氣', '祿刃用官'] }).filter((i) => i.startsWith('B標'))).toEqual(['B標-印重身輕', 'B標-一方秀氣', 'B標-祿刃用官']);
    expect(ids({ ...facts, flags: [] }).filter((i) => i.startsWith('B標'))).toEqual([]);
    expect(ids(facts)).toContain('B握-低');
    expect(ids({ ...facts, strength: { ...facts.strength, certainty: '高' } })).not.toContain('B握-低');
  });
  it('太多張時先砍十神「少」的卡，其他都留著', () => {
    const { facts } = factsOf('1990-05-15', '08:30', '女');
    const less = { ...facts, gods: Object.fromEntries(['比肩', '劫財', '食神', '傷官', '偏財', '正財', '七殺', '正官', '偏印', '正印'].map((g, i) => [g, i < 2 ? '多' : '少'])) };
    const cards = selectCards('bazi', less);
    expect(cards.length).toBe(MAX_BAZI_CARDS);
    expect(cards.filter((c) => c.when.amount === '多')).toHaveLength(2);
    const other = (f) => selectCards('bazi', f).filter((c) => !c.when.god).map((c) => c.id);
    expect(other(less)).toEqual(other({ ...facts, gods: {} }));
  });
});

describe('prompt', () => {
  const { facts } = factsOf('1990-05-15', '08:30', '女', '工作');
  it('解讀：說明只改寫不判斷、把握低講兩種看法、喜忌當參考', () => {
    const msg = buildUserMessage({ ...request(facts), cards: selectCards('bazi', facts) });
    for (const w of ['不可以自己判斷', '兩種看法', '只當參考', '不寫大凶', '工作']) expect(msg).toContain(w);
  });
  it('追問：只有回答、查卡、婉拒，沒有換時間重排', () => {
    expect(followupSchema('bazi')).toBe(FOLLOWUP_SCHEMA_SIMPLE);
    const sys = followupSystemPrompt('bazi');
    expect(sys).toContain('四柱八字');
    expect(sys).not.toContain('recompute');
  });
});

// ───────── 盤面核對 ─────────
// 高：1984-02-10 之類由程式挑出的盤；低：設計稿範例（庚辰日、強弱把握低、七殺格、丁丑大運）
const LOW = fourPillars('1990-05-15', '08:30', '女');
const HIGH = CHARTS.map(([d, t, g]) => fourPillars(d, t, g)).filter((f) => f.strength.certainty === '高' && f.luck && f.pattern.name && ['強', '弱'].includes(f.strength.base) && f.pillars.length === 4);
const at = (f, k) => f.pillars.find((p) => p.pillar === k);
const other = (list, not) => list.find((x) => !not.includes(x));
const GODS = ['比肩', '劫財', '食神', '傷官', '偏財', '正財', '七殺', '正官', '偏印', '正印'];

const goodHigh = (f) => [
  `你是${f.dayMaster.stem}${f.dayMaster.element}，日主${f.dayMaster.element === '火' ? '像一把火' : '有自己的步調'}。月柱是${at(f, '月').stemGod}，月支主氣是${at(f, '月').branchGod}，${at(f, '年').stemGod}在年柱。`,
  `整體力量偏${f.strength.base}，取${f.pattern.name}格。`,
  `這步${f.luck.ganzhi}大運走${f.luck.stemGod}，今年丙午，逢${f.year.stemGod}，可以參考的方向是${f.liking.use ?? '放慢腳步'}。`,
].join('\n');

describe('盤面核對：正確的不誤報', () => {
  const GOOD = [
    ...HIGH.slice(0, 5).map((f) => [f, goodHigh(f)]),
    [LOW, '日主是庚金。強弱接近中和，兩種看法都有：偏強的看法看到天干有同伴幫忙，偏弱的看法看到月份不幫忙。'],
    [LOW, '日主強弱的把握不高，日主強弱是偏強還是偏弱，兩種看法都有。'],
    [LOW, '你的強弱：偏強、偏弱兩種看法都有'],
    [LOW, '日主強弱：偏強和偏弱都說得通'],
    [LOW, '日主強弱：偏弱也說得通，偏強也有道理，先不用急著決定。'],
    [LOW, '有人認為你偏強，也有人認為你偏弱，兩種看法都有。月支坐七殺（壓力和挑戰），所以取七殺格。'],
    [LOW, '日支是偏印（獨特的想法），年柱天干是比肩。這十年走丁丑大運，正官和正印一起來，步調可以放慢。'],
    [LOW, '丁丑大運裡，今年丙午是七殺，壓力會多一點，先把事情排順序。你有強項，也有弱點，不用一次扛完。'],
    [LOW, '不管你偏強還是偏弱，先挑一件事開口請人幫忙。喜忌只當參考：水是可以參考的方向。流年丙午。'],
  ];
  it('14 份', () => expect(GOOD).toHaveLength(14));
  it.each(GOOD.map(([f, t], i) => [i + 1, f, t]))('第 %i 份', (_i, f, t) => {
    expect(chartProblems('bazi', f, t)).toEqual([]);
  });
  it('兩種看法並列：前端也收', () => {
    const both = GOOD.filter(([, t]) => /^(你的|日主)強弱：/.test(t));
    expect(both).toHaveLength(3);
    for (const [f, t] of both) {
      const raw = { verdict: '先看一件事', tone: baziTone(f), risk: 'none', paragraphs: [{ title: '說明', text: t, basis: ['依據甲'], cards: [{ id: 'x', title: 'x', source: 'x' }] }], prediction: { claim: '一個月內可以回頭看看', dueDate: '2027-01-01' } };
      expect(validateAiReading('bazi', f, baziTone(f), raw), t).not.toBeNull();
    }
  });
});

describe('盤面核對：故意寫錯的全部抓到', () => {
  const h = HIGH[0], flip = h.strength.base === '強' ? '弱' : '強', month = at(h, '月');
  const wrong = other(GODS, [month.stemGod, month.branchGod]);
  const BAD = [
    ['柱位', LOW, '七殺在時柱，晚一點才發揮'],
    ['柱位', LOW, '偏印落在月支，學得快'],
    ['柱位', h, `${wrong}在月柱`],
    ['十神', LOW, '月支主氣是正官，做事守規矩'],
    ['十神', LOW, '年柱天干是正財'],
    ['十神', h, `月柱是${wrong}，影響工作`],
    ['日主', LOW, '日主是辛金，心思細'],
    ['日主', LOW, '你的日主屬木，往上長'],
    ['日主', LOW, '你是庚木，直接'],
    ['強弱', h, `你的命格偏${flip}`],
    ['強弱', h, `整體力量${flip}，要調整步調`],
    ['強弱（把握低寫成肯定）', LOW, '你身強，撐得住'],
    ['強弱（把握低寫成肯定）', LOW, '日主強弱是偏弱，需要幫手'],
    ['強弱（把握低寫成肯定）', LOW, '日主庚金強弱判斷是偏強'],
    ['強弱（把握低寫成肯定）', LOW, '日主庚金強弱判斷是偏強，可以一個人扛'],
    ['強弱（把握低寫成肯定）', LOW, '日主強弱是偏強，不是偏弱'],
    ['強弱（把握低寫成肯定）', LOW, '日主強弱：偏強、偏弱兩種看法都有，但其實偏強'],
    ['強弱（把握低寫成肯定）', LOW, '日主強弱：偏強和偏弱都不是重點，日主偏強'],
    ['強弱（把握低寫成肯定）', LOW, '日主偏弱，需要幫手。這張盤有兩種看法。'],
    ['格局', LOW, '取正官格，適合守規矩的地方'],
    ['格局', h, `這是${other(GODS.slice(2), [h.pattern.name])}格`],
    ['大運', LOW, '這步丙子大運壓力大'],
    ['大運', LOW, '大運走到戊寅'],
    ['流年', LOW, '今年丁未，慢慢來'],
  ];
  it('至少 15 份，每一類至少 2 份', () => {
    expect(BAD.length).toBeGreaterThanOrEqual(15);
    for (const k of ['柱位', '十神', '日主', '強弱', '格局', '大運']) expect(BAD.filter(([n]) => n.startsWith(k)).length).toBeGreaterThanOrEqual(2);
  });
  it.each(BAD)('%s：%#', (k, f, t) => {
    expect(chartProblems('bazi', f, t).length, t).toBeGreaterThan(0);
    const cards = selectCards('bazi', f), ids = cards.map((c) => c.id);
    const raw = (text, c) => ({ verdict: '先看一件事', tone: baziTone(f), risk: 'none', paragraphs: [{ title: '說明', text, basis: ['依據甲'], cards: c }], prediction: { claim: '一個月內可以回頭看看', dueDate: '2027-01-01' } });
    // 後端：錯的退回、改成正確的收下；前端再擋一次，解讀和追問都一樣
    expect(checkReading(raw(t, [ids[0]]), baziTone(f), cards, 'bazi', f).problem).toBe('chart');
    const card = [{ id: ids[0], title: 'x', source: 'x' }];
    // 強弱是猜語意，前端不因為它丟掉整份解讀；其他的照擋
    const soft = k.startsWith('強弱');
    expect(validateAiReading('bazi', f, baziTone(f), raw(t, card)) === null).toBe(!soft);
    expect(validateAiReading('bazi', f, baziTone(f), raw('慢慢來', card))).not.toBeNull();
    expect(validateFollowup(f, { action: 'answer', text: t, basis: ['依據甲'], cards: card }, undefined, 'bazi') === null).toBe(!soft);
  });
  it('沒有時辰的盤講到時柱、格局不確定時講某某格，都抓到', () => {
    const f = CHARTS.filter((c) => c[1] === null).map(([d, t, g]) => factsOf(d, t, g).facts)[0];
    expect(chartProblems('bazi', f, '時柱是正官').length).toBe(1);
    expect(chartProblems('bazi', { ...f, pattern: { name: null } }, '取正官格')).toEqual(['寫了「正官格」，盤上是格局還不能確定']);
  });
});

// 線上這張虛構盤（1941-01-01 00:30 女）問工作兩次都失敗：第一次的回答沒過盤面核對。
// 這裡放問工作時常見的寫法：講對的不可以擋、講錯的要擋。偏弱（把握高）、偏財格、庚辰大運、丙午流年
describe('盤面核對：問工作的常見寫法', () => {
  const facts = fourPillars('1941-01-01', '00:30', '女', '工作');
  const GOOD = [
    '日主己土偏弱，工作上先找對夥伴，再把事情分批接。',
    '月柱是劫財坐偏財，取偏財格，適合看市場、談合作。',
    '年柱天干是傷官，年支是劫財，想法多、同事間競爭也多。',
    '月支和時支都是偏財（流動的機會），正官在時柱，責任感放在後面發揮。',
    '年干、年支是傷官、劫財，點子多，也容易跟同事比較。',
    '月柱和時柱有劫財、偏財、正官，機會多，競爭也多。',
    '今年在庚辰大運裡，想突破的念頭會比較強。',
    '今年走庚辰大運的後段，先把手上的案子收好。',
    '這十年走到丙午年，貴人和學習的機會多一點。',
    '這十年庚辰大運帶傷官（表達和突破），想換做法很正常。',
    '今年丙午運勢順一些，正印（學習和貴人）與偏印（獨特的想法）一起來。',
    '流年支是偏印，適合進修；流年干是正印，有前輩願意帶你。',
    '這十年傷官格外活躍，說話留三分會更順。',
    '今年正印格外有幫助，可以找一位前輩固定請教。',
    '你比較強的是找機會，比較弱的是一個人從頭扛到尾。',
    '先補你偏弱的地方，例如把流程寫下來。',
    '可以先幫你強化人脈，再談新的合作。',
    '你強撐太久反而會漏掉細節，早一點開口分工。',
    '比身強的人更需要休息，接案前先看自己的時間。',
    '這是偏財格，不是正財格，收入多半跟機會有關。',
    '火可以幫你中和冬天的寒氣，午休出去走一走。',
    '你是己土，身弱不代表能力差，只是要多找支援。',
    '日主強弱要看整張盤，這裡只當參考。',
    '日主強弱的把握不高，先當參考。',
    '日主強弱：偏弱，先找幫手。',
    '日主己土強弱判斷是偏弱，工作上多找幫手。',
    '命格的強弱只是起點，先看手上有什麼資源。',
    '先弄清楚自己的力量強弱，再決定接多少案子。',
    '身弱強調的是找支援，不是能力差。',
  ];
  // 強弱：第四次 review 的 6 句，加上改寫前就寫好、沒看過程式才寫的 52 句
  const STRONG = HIGH.find((f) => f.strength.base === '強');
  const LEVEL_OK = [
    [facts, '日主偏弱，遇到比你強的人，先借力'],
    [facts, '身強代表能扛，身弱代表要借力'],
    [facts, '身強要洩，身弱要補，你是後者'],
    [facts, '你沒有身強'],
    [facts, '你身強力壯'],
    [facts, '身強，就多承擔；身弱，就多休息'],
    [facts, '日主喜歡火，火比較強'],
    [facts, '身強的人，適合衝'],
    [facts, '日主強旺的時候適合衝，但你現在需要休息'],
    [facts, '日主太強的時候、身強旺的時候都適合衝'],
    [STRONG, '日主衰弱的時候適合休息'],
    [STRONG, '日主強旺，適合衝'],
    [STRONG, '你的日主主要是偏強'],
    [STRONG, '自己的力量偏強'],
    [facts, '要是日主偏強，就多付出'],
    [facts, '倘若日主偏強，就多付出'],
    [facts, '若日主偏強，就多付出'],
    [STRONG, '你是身強的人'],
    [STRONG, '你屬於身強的類型'],
    [STRONG, '你是身強的體質'],
    [facts, '比起身強的人，你更需要休息'],
    [facts, '你比身強的人更需要休息。'],
    [facts, '日主偏強的人適合衝，你先存力氣。'],
    [facts, '你偏強的人際手腕是後天練的。'],
    [facts, '你是身弱的人，先找幫手。'],
    [HIGH.find((f) => f.strength.base === '強'), '從日主強弱來看，弱的五行是水'],
    [LOW, '身強、身弱兩種看法都有'],
    [LOW, '身強和身弱都說得通'],
    [LOW, '你的身強身弱兩種說法都有人支持'],
    [LOW, '如果你偏強，就多承擔一點。'],
    [LOW, '現在兩種看法都有：偏強看到天干有同伴；偏弱看到月份不幫忙。'],
    [LOW, '這張盤有兩種看法，偏強看到天干有同伴，但月份不幫忙；偏弱看到地支沒有同類。'],
    [HIGH.find((f) => f.strength.base === '強' && f.dayMaster.element !== '火'), '日主偏強，火比較弱'],
    [HIGH.find((f) => f.strength.base === '弱' && f.dayMaster.element !== '火'), '日主偏弱，火比較強'],
    [facts, '日主也許偏強，先當參考。'],
    [facts, '你在談判桌上的氣場很強，但也要留時間休息。'],
    [facts, '盤裡水的力量很強，日主要多靠火來暖身。'],
    [facts, '你的執行力強，適合先做出成果再談條件。'],
    [facts, '日主力量不強，先找能一起扛的人。'],
    [facts, '你屬於身弱的類型，挑一件最重要的事先做。'],
    [facts, '這幾年競爭比較強，你可以先把底子打穩。'],
    [facts, '別拿自己跟身強的朋友比，步調不同很正常。'],
    [facts, '日主並不強，但旁邊有幫手。'],
    [facts, '你內心很強大，只是需要別人推一把。'],
    [LOW, '這張盤算身強或身弱都有依據，先不急著選邊。'],
    [LOW, '日主到底偏強或偏弱，這張盤沒有定論。'],
    [LOW, '用月份來看會覺得日主弱，用天干來看又覺得日主強。'],
    [LOW, '如果把你當成身強，就多承擔一點，當成身弱，就多找幫手。'],
    [LOW, '你的強弱落在中間，兩邊的建議都可以參考。'],
    [LOW, '看成偏弱的話，日主需要多一點支援。'],
    [LOW, '身強身弱在這張盤上差距很小。'],
    [facts, '你的抗壓性很強，但別忘了休息。'],
    [facts, '身強的人適合衝，你比較適合先存力氣。'],
    [facts, '你偏弱一點，先找夥伴會比較順。'],
    [facts, '金的氣比較弱，日主的壓力反而小。'],
    [facts, '你這步大運的競爭很強，先觀察再出手。'],
    [LOW, '假如身強，就主動爭取；身弱，就先請人幫忙。'],
    [LOW, '這張盤的強弱很難說死，把握不高。'],
    [LOW, '從月令看你偏弱，從天干看你又偏強。'],
    [LOW, '你給人的感覺很強，其實也需要休息。'],
    [LOW, '日主是強是弱，兩派的看法不一樣。'],
  ];
  const LEVEL_BAD = [
    [facts, '身強，適合衝'],
    [facts, '日主強旺，適合衝'],
    [STRONG, '日主衰弱，適合休息'],
    [facts, '你的日主主要是偏強'],
    [facts, '自己的力量偏強'],
    [facts, '現在需要是日主偏強的時候那種衝勁，你的日主偏強'],
    [facts, '強的人若干，你偏強'],
    [facts, '所有人都看得出你偏強'],
    [facts, '日主不可能不穩，你偏強'],
    [LOW, '兩種看法都有，名副其實，不但穩定，但日主偏強'],
    [facts, '你是身強的人'],
    [facts, '你屬於身強的類型'],
    [facts, '你是身強的體質'],
    [facts, '你的日主是偏強的狀態'],
    [facts, '你是一個身強的人，可以多扛一點。'],
    [facts, '這張盤屬於偏強的類型，放手做。'],
    [LOW, '看日主就知道，其實是身強的人。'],
    [facts, '日主偏強可能會讓你太衝'],
    [facts, '先看日主，土比較強'], // 土就是這張盤的日主五行
    [LOW, '日主偏強、偏弱兩種看法都有，但我認為你偏強'],
    [LOW, '日主偏強、偏弱兩種看法都有，實際上偏強'],
    [facts, '你的八字身強，可以多攬一點責任。'],
    [facts, '以整體力量來說偏強，做決定不必等別人。'],
    [facts, '日主己土生在冬天，整體還是偏強。'],
    [facts, '日主不弱，反而偏強，可以自己帶隊。'],
    [facts, '你是身強的命，適合自己開業。'],
    [facts, '命格屬於從強，順著走就好。'],
    [facts, '你的日主相當強，壓力再大也撐得住。'],
    [facts, '日主偏強而不是偏弱，可以多接案。'],
    [LOW, '綜合來看日主偏強，放手去做。'],
    [LOW, '兩種看法都有，不過日主還是偏弱比較準。'],
    [LOW, '你就是身弱，不要一個人扛。'],
    [LOW, '日主強弱雖然接近，最後仍判為偏強。'],
    [LOW, '你的命格偏弱，先求穩。'],
    [LOW, '偏強、偏弱都有人說，可是你明顯身強。'],
    [LOW, '整體力量不是偏強，而是偏弱。'],
    [LOW, '日主庚金很強，衝勁十足。'],
    [facts, '你命格強，適合當主管。'],
    [facts, '日主己土力量很強，不怕挑戰。'],
    [facts, '這張盤整體偏強，放心接大案子。'],
    [facts, '你的日主不是偏弱，是偏強。'],
    [facts, '因為你身強，所以適合創業。'],
    [LOW, '日主庚金偏弱，建議多找人幫忙。'],
    [LOW, '你確實偏強，可以多承擔。'],
    [LOW, '這張盤說到底是身弱。'],
    [LOW, '兩種看法都有，整體來說仍然偏強。'],
    [LOW, '你算是身強的命，放手做。'],
  ];
  const front = (f, text) => validateAiReading('bazi', f, baziTone(f), { verdict: '先看一件事', tone: baziTone(f), risk: 'none', paragraphs: [{ title: '說明', text, basis: ['依據甲'], cards: [{ id: 'x', title: 'x', source: 'x' }] }], prediction: { claim: '一個月內可以回頭看看', dueDate: '2027-01-01' } });
  // 舊版（main）認得的主詞 × 中間的字 × 結論詞，全部組合：舊版會擋的，現在也要擋
  it('舊版主詞 × 結論詞的全部組合：講反的都擋、講對的都過', () => {
    const wrong = [];
    for (const [base, certainty] of [['強', '高'], ['弱', '高'], ['從強', '高'], ['從弱', '高'], ['弱', '低'], ['中和', '低']]) {
      const f = { strength: { base, certainty }, dayMaster: { stem: '己', element: '土' } };
      for (const who of ['日主', '日主己土', '身', '命格', '整體力量', '自己的力量', '你的力量', '你']) for (const mid of ['', '其實', '本身', '自己']) for (const verb of ['', '就是', '是', '屬於', '算是', '算', '比較', '明顯']) for (const body of ['', '身'])
        for (const level of ['偏強', '偏弱', '太強', '太弱', '很強', '很弱', '強旺', '衰弱', '從強', '從弱', '強', '弱', '中和']) {
          const text = who + mid + verb + body + level;
          const got = /^從|中和/.test(level) ? level : level.includes('強') ? '強' : '弱';
          const bad = certainty === '低' ? !(got === '中和' && base === '中和') : got !== base && base !== `從${got}`;
          if (chartIssues('bazi', f, text).some((i) => i.type === '強弱') !== bad) wrong.push(`${base}${certainty} ${text}`);
        }
    }
    expect(wrong).toEqual([]);
  });
  it.each(LEVEL_OK)('強弱不算結論或講對的，前後端都收 %#', (f, t) => {
    expect(chartProblems('bazi', f, t), t).toEqual([]);
    expect(front(f, t), t).not.toBeNull();
  });
  it.each(LEVEL_BAD)('強弱下錯結論，抓得到，但前端不丟掉解讀 %#', (f, t) => {
    expect(chartIssues('bazi', f, t).map((i) => i.type), t).toContain('強弱');
    expect(front(f, t), t).not.toBeNull();
  });
  const BAD = [
    '日主己土偏強，工作上可以一個人扛。',
    '你身強，撐得住大案子。',
    '日主強弱分明，日主偏強，可以一個人扛。',
    '日主己土強弱判斷是偏強，可以一個人扛。',
    '日主強弱偏強，先做再說。',
    '日主強弱是偏強，不是偏弱。',
    '日主強弱：偏強和偏弱都說得通。',
    '日主的強弱判定為偏強。',
    '身強弱點就少，放手去做。',
    '你的力量偏強，先做再說。',
    '你很強的，撐得住。',
    '你偏強的盤，適合單打獨鬥。',
    '你偏強的命，適合單打獨鬥。',
    '整體力量中和，不用特別找幫手。',
    '月柱是正官坐偏財，適合守規矩的公司。',
    '年支是偏印，想法獨特。',
    '年干、年支是劫財、傷官，競爭多。',
    '月柱和時柱有正印、偏財，貴人多。',
    '正官在月柱，主管很看重你。',
    '日支坐偏財，手上機會多。',
    '日主是戊土，做事穩重。',
    '你的日主屬金，做事果斷。',
    '取正財格，適合固定薪水。',
    '這是傷官格，適合創意工作。',
    '不是偏財格，而是七殺格。',
    '這十年走辛巳大運，先求穩。',
    '這十年是庚辰，今年庚辰運勢也順。',
    '今年走庚辰，想法多。',
    '今年丁未年，步調放慢。',
    '今年在辛巳大運裡，先求穩。',
    '這十年走正印，適合進修。',
    '今年是傷官，說話要留意。',
  ];
  it('正確、錯誤各至少 15 句', () => {
    expect(facts).toMatchObject({ strength: { base: '弱', certainty: '高' }, pattern: { name: '偏財' }, luck: { ganzhi: '庚辰' }, year: { ganzhi: '丙午' } });
    expect(GOOD.length).toBeGreaterThanOrEqual(15);
    expect(BAD.length).toBeGreaterThanOrEqual(15);
  });
  it.each(GOOD)('講對不擋：%s', (t) => expect(chartProblems('bazi', facts, t)).toEqual([]));
  it('日主強弱的說法：前端都收（猜語意會猜錯，不丟掉解讀）', () => {
    const raw = (text) => ({ verdict: '先看一件事', tone: baziTone(facts), risk: 'none', paragraphs: [{ title: '說明', text, basis: ['依據甲'], cards: [{ id: 'x', title: 'x', source: 'x' }] }], prediction: { claim: '一個月內可以回頭看看', dueDate: '2027-01-01' } });
    const about = (list) => list.filter((t) => t.includes('強弱'));
    for (const t of about(GOOD)) expect(validateAiReading('bazi', facts, baziTone(facts), raw(t)), t).not.toBeNull();
    for (const t of about(BAD)) expect(validateAiReading('bazi', facts, baziTone(facts), raw(t)), t).not.toBeNull();
  });
  it.each(BAD)('講錯要擋：%s', (t) => expect(chartProblems('bazi', facts, t).length).toBeGreaterThan(0));
  it('類別只會是固定的幾個名稱，寫日誌才不會帶到內容', () => {
    const types = new Set(BAD.flatMap((t) => chartIssues('bazi', facts, t).map((i) => i.type)));
    expect([...types].sort()).toEqual(['十神', '日主', '強弱', '格局', '大運', '流年'].sort());
  });
  // 放寬的句型換到 200 張盤再測：對的不擋；把十神、干支、強弱換成別的就要擋
  it('200 張盤：同樣的句型，講對的都過、換錯的都擋', () => {
    for (const [d, t, g] of CHARTS) {
      const f = fourPillars(d, t, g, '工作');
      const [y, m] = [at(f, '年'), at(f, '月')], yr = f.year, lk = f.luck;
      const ok = [`年干、年支是${y.stemGod}、${y.branchGod}`, `年柱和月柱有${y.branchGod}、${m.stemGod}、${m.branchGod}`, `流年支是${yr.branchGod}`, `今年${yr.ganzhi}運勢`, ...(lk ? [`今年在${lk.ganzhi}大運裡`, `這十年走到${yr.ganzhi}年`] : [])];
      const out = other(GODS, [y.stemGod, y.branchGod, m.stemGod, m.branchGod]);
      const bad = [`年干、年支是${out}、${y.branchGod}`, `年柱和月柱有${m.stemGod}、${out}`, '今年辛亥運勢', ...(lk && lk.ganzhi !== '辛亥' ? ['今年在辛亥大運裡', `這十年走到辛亥，步調放慢`] : [])];
      if (f.strength.certainty === '高' && ['強', '弱'].includes(f.strength.base)) bad.push(`日主${f.dayMaster.stem}${f.dayMaster.element}偏${f.strength.base === '強' ? '弱' : '強'}`);
      for (const s of ok) expect(chartProblems('bazi', f, s), s).toEqual([]);
      for (const s of bad) expect(chartProblems('bazi', f, s).length, s).toBeGreaterThan(0);
    }
  });
});

// 程式自己會寫的強弱文字：AI 照抄或改寫很正常，一句都不可以被擋。句子直接跟 plain.ts 拿，改文案會自己跟著測
describe('plain.ts 會寫出的強弱文字，全部不擋', () => {
  const seen = new Set(), failed = new Set();
  let count = 0;
  for (let n = 0; n < 2600; n++) {
    const date = new Date(Date.UTC(1941, 0, 1) + n * 11 * 864e5).toISOString().slice(0, 10);
    const { chart, facts: f } = factsOf(date, n % 8 === 7 ? null : `${String((n * 7) % 24).padStart(2, '0')}:30`, n % 2 ? '男' : '女');
    const plain = plainOf(chart), row = plain.rows.find((r) => r.id === 'strength');
    const { level, why } = plain.judgement.certainty.strength;
    seen.add(chart.pillars.length < 4 ? '沒時辰' : `${f.strength.base}${level}`);
    if (chart.pillars.length === 4) for (const w of why) seen.add(w);
    const { value, text, basis } = row;
    for (const t of [value, text, basis, f.strength.result, f.strength.views ?? '', `${value}，${text}`, `${value}：${text}`, `${text}${basis}`, `日主${f.dayMaster.stem}${f.dayMaster.element}，${value}。${text}`, ...plain.rows.map((r) => `${r.value}。${r.text}${r.basis}`)]) {
      count++;
      if (chartIssues('bazi', f, t).some((i) => i.type === '強弱')) failed.add(t);
    }
  }
  it('每一種強弱、把握、會局、假從、沒時辰都有抽到', () => {
    expect([...seen]).toEqual(expect.arrayContaining(['沒時辰', '強高', '弱高', '強低', '弱低', '中和低', '從強高', '從弱高', '從弱低', '會局結論不同', '假從']));
    expect(count).toBeGreaterThan(20000);
  });
  it('一句都沒被擋', () => expect([...failed]).toEqual([]));
});

describe('重寫後還是沒過', () => {
  const f = fourPillars('1941-01-01', '00:30', '女', '工作'); // 偏弱，把握高
  const id = selectCards('bazi', f)[0].id;
  const [SOFT, HARD] = ['日主偏強，工作上可以一個人扛', '月柱是正官坐偏財，適合守規矩的公司'];
  const say = (text) => ({ risk: 'none', verdict: '先看一件事', tone: baziTone(f), paragraphs: [{ title: '說明', text, basis: ['依據甲'], cards: [id] }], prediction: { claim: '一個月內可以回頭看看', dueDate: '2027-01-01' } });
  const follow = (text) => ({ risk: 'none', action: 'answer', text, basis: ['依據甲'], cards: [id], targetFocus: 'none', targetDate: '' });
  const run = async (replies, over = {}, clock = () => 0) => {
    const logs = [];
    const spies = ['log', 'warn', 'error'].map((m) => vi.spyOn(console, m).mockImplementation((...a) => logs.push(JSON.stringify(a))));
    let n = 0;
    const claude = vi.fn(async () => { const r = replies[n++]; if (r instanceof Error) throw r; return { reading: r, usage: {}, model: 'm' }; });
    const cost = { record: vi.fn(async () => {}) };
    const res = { code: 0, status(c) { this.code = c; return this; }, json(j) { this.body = j; return this; }, set() { return this; } };
    await createHandler({ claude, usage: { consume: async () => true }, cost, env: { ALLOWED_ORIGINS: 'https://x', AI_ENABLED: 'true' }, now: () => clock(n) })(
      { method: 'POST', body: request(f, over), get: () => 'https://x' }, res);
    spies.forEach((s) => s.mockRestore());
    return { claude, res, logs, kept: logs.filter((l) => l.includes('strength issues kept')), cost: cost.record.mock.calls[0][0] };
  };
  const F = { mode: 'followup', question: '那我該怎麼做？', history: [{ q: '我', a: '你' }] };

  it.each([['解讀', say, {}], ['追問', follow, F]])('%s：兩次都有強弱問題 → 200，AI 叫 2 次，一筆日誌不含內容', async (_n, make, over) => {
    const { claude, res, logs, kept, cost } = await run([make(SOFT), make(SOFT + '，放手做')], over);
    expect(res.code).toBe(200);
    expect(JSON.stringify(res.body)).toContain('放手做'); // 給的是重寫後的那份
    expect(claude).toHaveBeenCalledTimes(2);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toContain('"count":1');
    expect(kept[0]).toContain('"attempts":2');
    for (const w of ['偏強', '一個人扛', '盤上是', '日主']) expect(logs.join()).not.toContain(w);
    expect(cost.status).toBe('ok');
  });
  it.each([['解讀', say, {}], ['追問', follow, F]])('%s：兩次都有十神問題 → 照舊 502', async (_n, make, over) => {
    for (const t of [HARD, `${SOFT}。${HARD}`]) {
      const { claude, res, kept } = await run([make(t), make(t)], over);
      expect(res.code).toBe(502);
      expect(claude).toHaveBeenCalledTimes(2);
      expect(kept).toHaveLength(0);
    }
  });
  it('重寫後全過就用重寫的，不記那筆日誌', async () => {
    const { res, kept } = await run([say(SOFT), say('先挑一件事做完')]);
    expect(res.body.paragraphs[0].text).toBe('先挑一件事做完');
    expect(kept).toHaveLength(0);
  });
  it('第一次只有強弱問題，重寫卻失敗、寫錯或沒時間重寫：給第一次的', async () => {
    for (const [second, clock] of [[new Error('x')], [say(HARD)], [say('用不到'), (n) => n * 50_000]]) {
      const { res, kept } = await run([say(SOFT), second], {}, clock);
      expect(res.code).toBe(200);
      expect(res.body.paragraphs[0].text).toBe(SOFT);
      expect(kept).toHaveLength(1);
    }
  });
  it('重寫時判斷要先照顧人：照舊婉拒，不給解讀', async () => {
    const { res } = await run([say(SOFT), { ...say(SOFT), risk: 'selfharm' }]);
    expect(res.body.refusal.kind).toBe('selfharm');
  });
});

// 同一段字一直重複時也要很快：比對的寫法如果讓詞與詞重疊，字越多會慢好幾倍，後端與分頁都會卡住
describe('重複的字不會越比越久', () => {
  const f = fourPillars('1941-01-01', '00:30', '女', '工作');
  const slow = (kind, facts, text) => {
    let best = Infinity;
    // 測試機偶爾會頓一下，超過才再量，取最快的一次
    for (let i = 0; i < 3 && best >= 100; i++) { const t = performance.now(); chartIssues(kind, facts, text); best = Math.min(best, performance.now() - t); }
    return best >= 100;
  };
  const pairs = (words) => words.flatMap((a, i) => [a, ...words.slice(i + 1).map((b) => a + b)]);
  const run = (heads, words, tail = '', kind = 'bazi', facts = f) => heads.flatMap((h) => pairs(words).map((w) => h + w.repeat(Math.ceil(2000 / w.length)) + tail)).filter((t) => slow(kind, facts, t)).map((t) => t.slice(0, 20));
  const FILL_WORDS = '是 就是 為 判為 屬 屬於 算 算是 強弱 的強弱 判斷 判定 程度 結論 結果 狀態 情況 力量 的判斷 但 不過 可是 然而 反而 而 最後 判 相當 所以 因此 因為 我 認為 覺得 其實 實際上 事實上 本身 自己 自己的力量 整體 應該 大致 來說 來看 看得出 看起來 看來 還是 仍 仍然 又 也 確實 明顯 比較 更 傾向 主要 身 你 日主 一個 這種 典型 偏強 弱 ： 　'.split(' ');
  it('強弱：每個填充詞、任兩個詞', () => {
    expect(run(['你', '日主'], [...FILL_WORDS, '己', '土', '的', '的人'])).toEqual([]);
    expect(run(['你', '日主'], FILL_WORDS.slice(0, 12), '偏強的地方')).toEqual([]);
  }, 60_000);
  it('十神、格局、干支、五行', () => {
    const link = ['的', '是', '為', '坐', '坐著', '有', '透', '透出', '：', '「', ' ', '裡', '上', '、', '和'];
    expect(run(['月柱', '年干、年支', '正官', ''], [...link, '天干', '主氣', '月柱', '月支的', '正官', '（', '分別', '各'])).toEqual([]);
    expect(run(['不是', '正財', ''], ['正財', '格', '不是', '並非', '「', '從強', '外'])).toEqual([]);
    expect(run(['今年', '大運', '這十年', ''], [...link, '走', '走的是', '走到', '到', '在', '逢', '庚辰', '大運', '今年', '這步', '運', '年', '正印'])).toEqual([]);
    expect(run(['日主', '你', ''], ['的五行', '是', '為', '屬', '屬於', '：', '「', '己', '土', '己土', '的', '日主', '你是'])).toEqual([]);
  }, 60_000);
  it('塔羅、梅花、紫微', () => {
    expect(run(['過去'], ['的', '是', '為', '位', '位置', '牌', '這張', '：', '愚者', '「'], '', 'tarot', { cards: [{ position: '過去', name: '愚者' }] })).toEqual([]);
    expect(run(['體卦', '本卦'], ['是', '為', '：', '「', '乾', '金', '乾為天', '本卦'], '', 'meihua', { main: { name: '乾為天' }, ti: { trigram: '兌' }, relation: '比和' })).toEqual([]);
    expect(run(['午宮有', '命宮'], ['廟的', '天相', '紫微', '、', '和', '，還有', '在', '是', '午宮', '命宮', '化祿', '看'], '', 'ziwei', { palaces: [{ name: '命宮', branch: '午', majorStars: [{ name: '紫微' }, { name: '天相' }], minorStars: [] }] })).toEqual([]);
  }, 60_000);
});

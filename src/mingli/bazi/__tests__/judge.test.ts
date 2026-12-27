// 八字判斷：跟 300 張虛構盤的預期輸出逐欄比對
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { judge, rootOf } from '../judge'
import type { BaziJudgement } from '../judge'
import { flowOf, yearFlowOf } from '../flow'
import { TIAOHOU } from '../tiaohou'

type Any = Record<string, unknown>
const expected = JSON.parse(readFileSync(new URL('./bazi.expected.json', import.meta.url), 'utf8')) as {
  charts: (Any & { id: string; pillars: string[] })[]
  luck: { id: string; pillars: string[]; luck: (Any & { pillar: string })[]; yearsOfThirdLuck: (Any & { pillar: string })[] }[]
}
// 清單類的欄位不比順序（檔頭 compare 的說明）
const LISTS = ['like', 'avoid', 'neutral', 'patternUse', 'why', 'rules', 'withLuck']
const norm = (v: unknown, key = ''): unknown => {
  if (Array.isArray(v)) return LISTS.includes(key) ? [...v].sort() : v.map((x) => norm(x))
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, norm(x, k)]))
  return v
}

// 答案檔（試算程式的輸出）跟規則檔文字不一致的 7 張。規則檔第 9 節：不同時以規則檔的文字為準。
// 答案檔不改；這裡寫明哪幾欄照規則應該是什麼，其餘欄位照樣要跟答案檔相同
const HIGH = { level: '高', why: [] }, LOW = (...why: string[]) => ({ level: '低', why })
const USE = LOW('喜忌一律低')
const NOT_BORDERLINE = ['V059', 'V131', 'V271', 'V283'] // S12「不到 0.03」：12/25＝0.48，離 0.45 剛好 0.03，不算臨界（試算程式的浮點誤差）
// P7「全會成別的五行」：亥月會亥子丑還是水，不是別的五行 → 不改格，走 P10 取本氣壬
const BY_RULE: Record<string, Any> = {
  V008: { pattern: { name: '偏印', sub: [], rule: 'P10', status: '成' }, certainty: { strength: LOW('三條件表決不同', '印重身輕', '會局結論不同'), pattern: HIGH, use: USE }, rules: ['S9', 'P10', 'P17', 'Y12', 'Y26'] },
  V042: { pattern: { name: '正官', sub: [], rule: 'P10', status: '成' }, certainty: { strength: HIGH, pattern: HIGH, use: USE }, rules: ['S10', 'P10', 'P15', 'Y17', 'Y26'] },
  V248: { pattern: { name: '食神', sub: [], rule: 'P10', status: '成' }, certainty: { strength: HIGH, pattern: HIGH, use: USE }, rules: ['S10', 'P10', 'P18', 'Y18', 'Y26'] },
}
const byRule = (id: string, want: Any): Any => {
  if (!NOT_BORDERLINE.includes(id)) return { ...want, ...BY_RULE[id] }
  const c = want.certainty as BaziJudgement['certainty']
  return { ...want, flags: { ...(want.flags as object), borderline: false }, certainty: { ...c, strength: LOW('中和') } }
}

describe('預期輸出', () => {
  it('300 張盤、20 段大運都在', () => {
    expect(expected.charts).toHaveLength(300)
    expect(expected.luck).toHaveLength(20)
  })
  it.each(expected.charts.map((c) => [c.id, c] as const))('%s 每一欄都相同', (_, { id, gender, pillars, ...want }) => {
    void gender
    expect(norm(judge(pillars))).toEqual(norm(byRule(id, want)))
  })
  it.each(expected.luck.map((c) => [c.id, c] as const))('%s 大運與流年', (_, { pillars, luck, yearsOfThirdLuck }) => {
    const j: BaziJudgement = judge(pillars)
    const flows = luck.map((l) => flowOf(pillars, j, l.pillar, true))
    expect(norm(flows)).toEqual(norm(luck))
    expect(norm(yearsOfThirdLuck.map((y) => yearFlowOf(pillars, j, flows[2], y.pillar)))).toEqual(norm(yearsOfThirdLuck))
  })
})

describe('調候表', () => {
  it('120 格都查得到，內容跟規則檔第 5 節一字不差', () => {
    const rows = Object.entries(TIAOHOU).flatMap(([day, cells]) => Object.entries(cells).map(([branch, cell]) => [day, branch, ...cell]))
    expect(rows).toHaveLength(120)
    const marks = (m: string) => rows.filter((r) => r[4] === m).length
    expect([marks('○'), marks('△'), marks('？')]).toEqual([97, 16, 7]) // 規則檔第 5 節的統計
    // 指紋由規則檔的表格算出（每列以 | 相接、列與列換行），改一個字就不同
    expect(createHash('sha256').update(rows.map((r) => r.join('|')).join('\n')).digest('hex')).toBe('4cdc040660ce0346e46ad35e727c5c17a5d4ca1b9adfa60dd31183265cdd30da')
  })
})

describe('規則檔第 9 節的原文規則句', () => {
  it('1 個比肩＜墓庫、2 個比肩＜餘氣、3 個比肩＜重根', () => {
    const [heavy, middle, store] = ['寅', '辰', '未'].map((b) => rootOf('木', b))
    expect([1 < store, 2 < middle, 3 < heavy, store < middle, middle < heavy]).toEqual([true, true, true, true, true])
  })
  it.each([
    ['甲生辰月透戊＝偏財', '戊午 丙辰 甲子 庚午', '偏財', []],
    ['甲生辰月透癸＝正印', '癸酉 丙辰 甲寅 庚午', '正印', []],
    ['甲生辰月會申子＝印', '丙申 壬辰 甲子 庚午', '偏印', []],
    ['甲生辰月只透乙＝月劫', '乙酉 庚辰 甲午 丙寅', '月劫', []],
    ['乙生申月透壬＝正印', '辛亥 丙申 乙酉 壬午', '正印', []],
    ['丙生寅月會午戌＝月劫', '庚午 戊寅 丙戌 辛卯', '月劫', []],
    ['丙生寅月會午戌、甲又透＝偏印', '甲午 丙寅 丙戌 辛卯', '偏印', []],
    ['辛生寅月甲丙並透＝正財兼正官', '甲子 丙寅 辛丑 壬辰', '正財', ['正官']],
  ])('%s', (_, pillars, name, sub) => {
    const { pattern } = judge(pillars.split(' '))
    expect([pattern.name, pattern.sub]).toEqual([name, sub])
  })
  it('同一張盤跑兩次結果相同', () => {
    for (const { pillars } of expected.charts) expect(judge(pillars)).toEqual(judge(pillars))
  })
})

// 預期輸出沒涵蓋的六條。答案是照規則檔用手推的，推法寫在每列上面；力量＝天干 1、地支 3.5、月支 ×1.5
describe('手推的從格盤', () => {
  it.each([
    // ── S14 真從：四支無根、天干無比劫無印、藏干也無印 ──
    // 庚：子卯子子無根，甲丁丙是財官殺，藏癸乙無土。食傷 10.5 最大但月支卯是財（不是 S18）；財、官殺都不是最大 → S20 從勢
    ['甲子 丁卯 庚子 丙子', '從勢', '真從', ['S14', 'S20', 'Y9'], '木火水', '金土', '', '高'],
    // 戊：亥子子子無根，辛庚壬是食傷財，藏壬甲癸無火土。財 16.75 最大、天干無官殺 → S19；冬天缺火也不疊加（從格）
    ['辛亥 庚子 戊子 壬子', '從財', '真從', ['S14', 'S19', 'Y6'], '水金', '土火', '木', '高'],
    // 甲：午酉戌午無根，戊辛庚是財官殺，藏丁己辛戊無水木。官殺 7.25＞食傷 7＞財 4.5、天干無食傷 → S17
    ['戊午 辛酉 甲戌 庚午', '從殺', '真從', ['S14', 'S17', 'Y7'], '金土', '木水火', '', '高'],
    // ── S19 從財＋Y6：財最大、天干無官殺；喜財食傷、忌比劫印、官殺平 ──
    // 壬：寅午午午無根，丙甲丙無比劫印，藏甲丙戊丁己無金水 → 真從。財 14.25＞食傷 4.5
    ['丙寅 甲午 壬午 丙午', '從財', '真從', ['S14', 'S19', 'Y6'], '火木', '水金', '土', '高'],
    // 丁：子酉酉酉無根，戊辛己無木火，藏癸辛無木 → 真從。財 13.25 最大
    ['戊子 辛酉 丁酉 己酉', '從財', '真從', ['S14', 'S19', 'Y6'], '金土', '火木', '水', '高'],
    // 癸（陰干）：午巳卯寅無根；月干癸是無根比劫、巳藏庚是印 → S15 假從。財 9.75＞食傷 8、天干無官殺
    ['丙午 癸巳 癸卯 甲寅', '從財', '假從', ['S15', 'S19', 'Y6'], '火木', '水金', '土', '低'],
    // ── S21b＋Y10 從旺：得令、有重根、天干與地支本氣全是比劫印，比劫力量＞印 ──
    // 甲：亥月得令、寅亥重根。比劫 3＋5.25＋3.5＋3.5＝15.25＞印 12.25；天干沒有印 → 加食傷
    ['甲子 乙亥 甲寅 乙亥', '從旺', undefined, ['S21b', 'Y10'], '木水火', '金土', '', '高'],
    // 癸：亥月得令。比劫 1＋3.5＋5.25＋3.5＝13.25＞印 2＋7＝9；辛透（印）→ 不加食傷，木是平
    ['壬申 辛亥 癸亥 辛酉', '從旺', undefined, ['S21b', 'Y10'], '水金', '土火', '木', '高'],
    // 己：辰月得令。比劫 3＋3.5＋5.25＋3.5＋3.5＝18.75＞印 7；天干沒有印 → 加食傷
    ['己巳 戊辰 己未 己巳', '從旺', undefined, ['S21b', 'Y10'], '土火金', '木水', '', '高'],
    // ── S21b＋Y11 從強：同上，但印力量 ≥ 比劫 ──
    // 庚：酉月得令、酉重根。印 1＋3.5×3＝11.5＞比劫 2＋5.25＋2.5＝9.75
    ['戊辰 辛酉 庚戌 庚辰', '從強', undefined, ['S21b', 'Y11'], '土金', '木火水', '', '高'],
    // 壬：申酉戌全會金，戌不再是官殺。印 2＋12.25＝14.25＞比劫 1＋3.5；不看會局時戌是土、不成立 → 低
    ['癸酉 庚申 壬戌 庚子', '從強', undefined, ['S21b', 'Y11'], '金水', '火土木', '', '低'],
    // 己：巳午未全會火。印 2＋15.75＝17.75＞比劫 1；不看會局未是土，一樣成立 → 高；夏天缺水也不疊加
    ['丁巳 丙午 己未 己巳', '從強', undefined, ['S21b', 'Y11'], '火土', '水木金', '', '高'],
  ] as const)('%s → %s', (pillars, target, kind, rules, like, avoid, neutral, level) => {
    const r = judge(pillars.split(' '))
    const same = (a: string[], b: string) => expect([...a].sort()).toEqual([...b].sort())
    expect([r.strength, r.followTarget, r.followKind, r.pattern.name]).toEqual([['從旺', '從強'].includes(target) ? '從強' : '從弱', target, kind, target])
    expect(r.rules).toEqual(expect.arrayContaining([...rules]))
    expect(r.use).toBe(like[0])
    same(r.like, like); same(r.avoid, avoid); same(r.neutral, neutral)
    expect(r.pattern.status).toBeUndefined() // 從格不判成敗
    expect(r.certainty.strength.level).toBe(level)
  })
})

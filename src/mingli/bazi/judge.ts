// 八字判斷：強弱、格局、成敗、喜忌、調候、把握度。純函式，只看四柱干支
// 註解裡的 S／P／Y／T 編號是判斷規則定案版（2026-12-27）的編號；數字與條件照規則，不要自己調
import { CLASH, COMBINE, ELEMENTS, STEMS, BRANCHES, TRINE, elementOf, hiddenStems, tenGod } from './engine'
import type { Element } from './engine'
import { TIAOHOU } from './tiaohou'
import type { TiaohouMark } from './tiaohou'

export type Strength = '強' | '中和' | '弱' | '從強' | '從弱'
export type FollowTarget = '從財' | '從殺' | '從兒' | '從勢' | '從旺' | '從強'
export type PatternStatus = '成' | '敗而有救' | '未成' | '未定'
export type TiaohouState = '需火' | '需水' | '已備' | '不急' | '未定'
export interface Certainty { level: '高' | '低'; why: string[] }
export interface JudgeFlags {
  deLing: boolean; deDi: boolean; deShi: boolean; hasRoot: boolean; borderline: boolean
  sealHeavy: boolean; maybeFollow: boolean; maybeTransform: boolean; oneElement: boolean
}
export interface Pattern { name: string | null; sub?: string[]; mix?: '純' | '雜'; status?: PatternStatus; rule?: string }
export interface TiaohouTable { main: string[]; extra: string[]; mark: TiaohouMark } // 每個字後面帶 透／藏／無
export interface BaziJudgement {
  strength: Strength
  lean?: '偏強' | '偏弱' // 只有中和才有
  ratio?: number // 只給除錯與測試，畫面不顯示；沒有時辰時沒有
  flags?: JudgeFlags
  followKind?: '真從' | '假從'
  followTarget?: FollowTarget
  pattern: Pattern
  use: Element | null
  like: Element[]
  avoid: Element[]
  neutral: Element[]
  patternUse?: Element[] // Y5：祿刃格透官，和喜忌並列
  tiaohou: { state: TiaohouState; urgent?: boolean; tiaohouOnly?: boolean; table: TiaohouTable }
  certainty: Record<'strength' | 'pattern' | 'use', Certainty>
  rules: string[]
}

// ───────── 五組：以日主五行為準 ─────────
export const GROUPS = ['比劫', '食傷', '財', '官殺', '印'] as const
export type Group = (typeof GROUPS)[number]
const PEER = 0, OUTPUT = 1, WEALTH = 2, OFFICER = 3, SEAL = 4
const HELP = [PEER, SEAL]
const DRAIN = [OFFICER, OUTPUT, WEALTH] // 同分時的先後（4.3）

export const groupOf = (day: Element, e: Element) => (ELEMENTS.indexOf(e) - ELEMENTS.indexOf(day) + 5) % 5
export const elementAt = (day: Element, group: number) => ELEMENTS[(ELEMENTS.indexOf(day) + group) % 5]
export const overcomes = (a: Element, b: Element) => groupOf(a, b) === WEALTH
export const mainElement = (branch: string) => elementOf(hiddenStems(branch)[0])
export const inPairs = (pairs: readonly string[], a: string, b: string) => pairs.includes(a + b) || pairs.includes(b + a)

// ───────── 1 共用表 ─────────
// 1.1 根：重根 3.5、餘氣 2.5、墓庫 1.5
const ROOTS: Record<Element, [string, string, string]> = {
  木: ['寅卯亥', '辰', '未'], 火: ['巳午寅', '未', '戌'], 土: ['辰戌丑未巳午', '', '寅申'], 金: ['申酉巳', '戌', '丑'], 水: ['亥子申', '丑', '辰'],
}
const HEAVY = 3.5, SEAL_BRANCH = 2.5, MONTH_WEIGHT = 1.5
export function rootOf(e: Element, branch: string): number {
  const i = ROOTS[e].findIndex((set) => set.includes(branch))
  return i < 0 ? 0 : [HEAVY, 2.5, 1.5][i]
}

// 1.2 全會：三合、三會三支到齊。任兩組最多共用一支，四柱裡不會同時成立兩組
const FULL_ELEMENT: [string, Element][] = [
  [TRINE[0], '水'], [TRINE[1], '木'], [TRINE[2], '火'], [TRINE[3], '金'],
  ['亥子丑', '水'], ['寅卯辰', '木'], ['巳午未', '火'], ['申酉戌', '金'],
]
export const fullBureau = (branches: string[], withBranch: string) =>
  FULL_ELEMENT.find(([set]) => set.includes(withBranch) && [...set].every((b) => branches.includes(b)))
// 某支在盤上有沒有三合或六合
export const tiedIn = (branches: string[], b: string) =>
  TRINE.some((set) => set.includes(b) && [...set].every((x) => branches.includes(x))) || branches.some((x) => inPairs(COMBINE, x, b))

// 1.3 天干五合與化出來的五行
export const FIVE_COMBINE = ['甲己', '乙庚', '丙辛', '丁壬', '戊癸']
const TRANSFORM: Element[] = ['土', '金', '水', '木', '火']

// 四柱拆開，並算好會局後每支的五行。monthBureau=false：含月支的全會當作沒有（S24 第二種看法）
function read(pillars: string[], monthBureau = true) {
  const day = pillars[2][0], dayEl = elementOf(day)
  const stems = pillars.filter((_, i) => i !== 2).map((p) => p[0]) // 年、月、時干
  const branches = pillars.map((p) => p[1])
  const bureau = branches.map((b) => {
    const full = fullBureau(branches, b)
    return full && (monthBureau || !full[0].includes(branches[1])) ? full[1] : null
  })
  const elements = branches.map((b, i) => bureau[i] ?? mainElement(b))
  const g = (e: Element) => groupOf(dayEl, e)
  const stemGroups = stems.map((s) => g(elementOf(s)))
  const branchGroups = elements.map(g)
  const weight = (i: number) => (i === 1 ? MONTH_WEIGHT : 1)
  // 4.1 五組力量
  const power = [0, 0, 0, 0, 0]
  for (const x of stemGroups) power[x] += 1
  branches.forEach((b, i) => {
    if (branchGroups[i] !== PEER) power[branchGroups[i]] += HEAVY * weight(i)
    power[PEER] += (bureau[i] ? (bureau[i] === dayEl ? HEAVY : 0) : rootOf(dayEl, b)) * weight(i)
  })
  return {
    day, dayEl, stems, branches, bureau, elements, stemGroups, branchGroups, weight, power,
    stemHas: (x: number) => stemGroups.includes(x), // 天干透
    has: (x: number) => stemGroups.includes(x) || branchGroups.includes(x), // 盤上有：天干或地支本氣
    drain: DRAIN.reduce((a, b) => (power[b] > power[a] ? b : a)), // 耗身三組裡最大的
  }
}
type Chart = ReturnType<typeof read>

// 五組力量裡最大的，同分取月支那組（知識卡的「主導」用）
export function leadGroup(pillars: string[]): Group {
  const { power, branchGroups } = read(pillars)
  const max = Math.max(...power)
  return GROUPS[power[branchGroups[1]] === max ? branchGroups[1] : power.indexOf(max)]
}

// ───────── 2 強弱 ─────────
// S5 力量比：扶身 ÷ 全部
function ratioOf(c: Chart): number {
  let up = 0, down = 0
  for (const x of c.stemGroups) if (HELP.includes(x)) up += 1; else down += 1
  c.branches.forEach((b, i) => {
    const x = c.branchGroups[i], root = c.bureau[i] ? (x === PEER ? HEAVY : 0) : rootOf(c.dayEl, b)
    up += (x === SEAL ? Math.max(root, SEAL_BRANCH) : root) * c.weight(i)
    if (!HELP.includes(x)) down += HEAVY * c.weight(i)
  })
  return up / (up + down)
}

const LOW = 0.45, HIGH = 0.55, NEAR = 0.03

interface StrengthResult {
  strength: Strength; ratio: number; rules: string[]
  deLing: boolean; deDi: boolean; deShi: boolean; hasRoot: boolean; maybeFollow: boolean; oneElement: boolean
  followKind?: '真從' | '假從'; followTarget?: FollowTarget
}

function strengthOf(c: Chart, allowFollow: boolean): StrengthResult {
  const { dayEl, day, branches, branchGroups } = c
  const ratio = ratioOf(c)
  const roots = branches.map((b) => rootOf(dayEl, b))
  const others = roots.filter((_, i) => i !== 1)
  const deLing = HELP.includes(branchGroups[1]) // S1
  const deDi = others.includes(HEAVY) || others.filter((x) => x > 0).length >= 2 // S2
  const deShi = c.stemGroups.filter((x) => HELP.includes(x)).length >= 2 // S3
  const hasRoot = roots.some((x) => x > 0) // S4
  const base = { ratio, deLing, deDi, deShi, hasRoot, maybeFollow: false, oneElement: false }
  const rules: string[] = []
  let maybeFollow = false

  if (allowFollow) {
    // S14～S16 從弱：四支無根，天干與地支本氣都沒有印
    const plainSeal = branches.some((b) => groupOf(dayEl, mainElement(b)) === SEAL)
    if (!hasRoot && !c.has(SEAL) && !plainSeal) {
      const hiddenSeal = branches.some((b) => hiddenStems(b).some((s) => groupOf(dayEl, elementOf(s)) === SEAL))
      const pure = !c.stemHas(PEER) && !hiddenSeal
      const yin = STEMS.indexOf(day) % 2 === 1
      if (pure || yin) {
        const [target, rule]: [FollowTarget, string] =
          c.drain === OFFICER && !c.stemHas(OUTPUT) ? ['從殺', 'S17']
            : c.drain === OUTPUT && branchGroups[1] === OUTPUT && c.has(WEALTH) && !c.stemHas(OFFICER) ? ['從兒', 'S18']
              : c.drain === WEALTH && !c.stemHas(OFFICER) ? ['從財', 'S19'] : ['從勢', 'S20']
        return { ...base, strength: '從弱', followKind: pure ? '真從' : '假從', followTarget: target, rules: [pure ? 'S14' : 'S15', rule] }
      }
      maybeFollow = true
      rules.push('S16')
    }
    // S21a 一方秀氣
    if (c.bureau[1] === dayEl && mainElement(branches[1]) === dayEl && !c.has(OFFICER)) {
      return { ...base, oneElement: true, strength: '從強', followTarget: '從旺', rules: ['S21a'] }
    }
    // S21b 天干與地支本氣全是比劫或印
    if (deLing && roots.includes(HEAVY) && [...c.stemGroups, ...branchGroups].every((x) => HELP.includes(x))) {
      return { ...base, strength: '從強', followTarget: c.power[PEER] > c.power[SEAL] ? '從旺' : '從強', rules: ['S21b'] }
    }
  }
  // S8～S11
  const [strength, rule]: [Strength, string] = ratio >= HIGH ? (hasRoot ? ['強', 'S9'] : ['中和', 'S8']) : ratio <= LOW ? ['弱', 'S10'] : ['中和', 'S11']
  return { ...base, maybeFollow, strength, rules: [...rules, rule] }
}

// ───────── 3 格局 ─────────
const LU: Record<string, string> = { 甲: '寅', 乙: '卯', 丙: '巳', 丁: '午', 戊: '巳', 己: '午', 庚: '申', 辛: '酉', 壬: '亥', 癸: '子' }
const REN: Record<string, string> = { 甲: '卯', 丙: '午', 戊: '午', 庚: '酉', 壬: '子' }
// 會局沒有透字時，取該五行的子、卯、午、酉本氣
const BUREAU_STEM: Partial<Record<Element, string>> = { 水: '癸', 木: '乙', 火: '丁', 金: '辛' }

interface Found { name: string; sub: string[]; mix?: '純' | '雜'; rule: string }

// 3.1 取格：由上往下第一個符合的就停
function patternOf(c: Chart): Found {
  const { day, dayEl, stems, branches } = c
  const month = branches[1], hidden = hiddenStems(month), main = hidden[0]
  const peer = (s: string) => elementOf(s) === dayEl
  const nameOf = (s: string) => (peer(s) ? '月劫' : tenGod(day, s))
  const take = (s: string, rule: string, sub: string[] = []): Found => ({ name: nameOf(s), sub: sub.filter((x) => !peer(x)).map((x) => tenGod(day, x)), rule })
  const open = hidden.filter((s) => stems.includes(s)) // 透：同一個字
  const full = fullBureau(branches, month)?.[1]
  const bureauStem = full && (stems.find((s) => elementOf(s) === full) ?? BUREAU_STEM[full]!)
  const own = (): Found =>
    REN[day] === month ? { name: '陽刃', sub: [], rule: 'P4' } : LU[day] === month ? { name: '建祿', sub: [], rule: 'P5' } : { name: '月劫', sub: [], rule: 'P6' }

  // P1 戊日巳午月、己日午月
  if ((day === '戊' && '巳午'.includes(month)) || (day === '己' && month === '午')) {
    const fire = stems.find((s) => elementOf(s) === '火') ?? (full === '火' ? '丁' : undefined)
    return fire ? take(fire, 'P1') : bureauStem ? take(bureauStem, 'P1') : { ...own(), rule: 'P1' }
  }
  if ('辰戌丑未'.includes(month)) return mixedMonth(c, { hidden, open, peer, bureauStem, take })
  const changed = full && full !== elementOf(main) && !open.includes(main) // 全會成別的五行、本氣沒透
  if (peer(main)) return changed ? take(bureauStem!, 'P3') : own() // P3～P6
  if (changed) { // P7：寅申巳亥月（子午卯酉會局中心就是自己，不會變）
    return day === '丙' && month === '寅' && full === '火' && stems.includes('壬') ? { name: '偏印', sub: [], rule: 'P7' } : take(bureauStem!, 'P7')
  }
  if (open.includes(main)) return take(main, 'P8', open.filter((s) => s !== main))
  const shown = open.filter((s) => !peer(s))
  if (shown.length === 0) return take(main, 'P10')
  // P9b 印透、財也透：印退位，回到本氣
  if (groupOf(dayEl, elementOf(shown[0])) === SEAL && c.stemHas(WEALTH)) return take(main, 'P9b', [shown[0]])
  return take(shown[0], 'P9', shown.slice(1))
}

// 3.2 雜氣月（辰戌丑未）
function mixedMonth(c: Chart, m: { hidden: string[]; open: string[]; peer: (s: string) => boolean; bureauStem?: string; take: (s: string, rule: string, sub?: string[]) => Found }): Found {
  const earth = m.hidden[0]
  const shown = m.open.filter((s) => !m.peer(s))
  const bureau = m.bureauStem && !m.peer(m.bureauStem) ? m.bureauStem : undefined
  const all = [...new Set([...(bureau ? [bureau] : []), ...shown])]
  if (all.length === 0) return m.open.length ? { name: '月劫', sub: [], rule: 'P14' } : m.take(earth, 'P14')
  if (all.length === 1) return m.take(all[0], shown.length ? 'P11' : 'P12')
  // P13 主格：又透又會 → 土透 → 會成的五行 → 藏干順序
  const lead = bureau && c.stems.includes(bureau) ? bureau : all.includes(earth) ? earth : all[0]
  const rest = all.filter((s) => s !== lead)
  const clash = (s: string) => {
    const [a, b] = [elementOf(lead), elementOf(s)], gods = [tenGod(c.day, lead), tenGod(c.day, s)]
    return (overcomes(a, b) || overcomes(b, a)) && !(gods.includes('七殺') && gods.includes('食神'))
  }
  return { ...m.take(lead, 'P13', rest), mix: rest.some(clash) ? '雜' : '純' }
}

// 3.3 成敗與救應：只看天干（年月時）
const STATUS_RULE: Record<string, string> = { 正官: 'P15', 正財: 'P16', 偏財: 'P16', 正印: 'P17', 偏印: 'P17', 食神: 'P18', 七殺: 'P19', 傷官: 'P20', 陽刃: 'P21', 建祿: 'P22', 月劫: 'P22' }

function statusOf(name: string, c: Chart, strength: Strength): PatternStatus {
  const { day, dayEl, stems, branches, branchGroups } = c
  const month = branches[1], strong = strength === '強', weak = strength === '弱'
  // 1.3 合去：先年月、再月時
  const gone = new Set<number>()
  for (const [a, b] of [[0, 1], [1, 2]]) {
    if (stems[a] && stems[b] && !gone.has(a) && inPairs(FIVE_COMBINE, stems[a], stems[b])) { gone.add(a); gone.add(b) }
  }
  const clashed = branches.some((b, i) => i !== 1 && inPairs(CLASH, b, month))
  const tied = tiedIn(branches, month)

  // 回傳 [敗的條件各有沒有救, 有沒有符合成]
  const check = (gods: string[]): [boolean[], boolean] => {
    const has = (...x: string[]) => gods.some((g) => x.includes(g))
    const wealth = has('正財', '偏財'), seal = has('正印', '偏印'), output = has('食神', '傷官'), officer = has('正官', '七殺'), peer = has('比肩', '劫財')
    const kind = (g: string) => (['正財', '偏財'].includes(g) ? '財' : ['正印', '偏印'].includes(g) ? '印' : '')
    const touching = [[0, 1], [1, 2]].some(([a, b]) => [kind(gods[a]), kind(gods[b])].sort().join('') === ['財', '印'].sort().join(''))
    const bad: [boolean, boolean][] = [] // [條件成立, 有沒有救]
    let ok: boolean
    switch (STATUS_RULE[name]) {
      case 'P15':
        bad.push([has('傷官'), seal], [has('七殺'), false], [clashed, tied])
        ok = wealth || seal
        break
      case 'P16':
        bad.push([has('七殺'), has('食神')], [peer && !output && !has('正官'), false])
        ok = has('正官') || (output && !weak) || (seal && !touching)
        break
      case 'P17':
        bad.push([wealth && !strong, peer], [strong && has('七殺') && !output, false])
        ok = officer || (strong && (output || wealth))
        break
      case 'P18':
        bad.push([has('偏印') && !has('七殺'), wealth], [wealth && has('七殺'), false])
        ok = wealth || has('七殺')
        break
      case 'P19':
        bad.push([wealth && !output && !seal, false], [has('食神') && has('偏印'), wealth])
        ok = (output && !weak) || (seal && !wealth)
        break
      case 'P20': {
        const cold = dayEl === '金' && mainElement(month) === '水' // 金日水月見官
        bad.push([has('正官') && !cold, false], [wealth && has('七殺'), false], [seal && strong, false])
        ok = wealth || seal || has('七殺') || (cold && has('正官'))
        break
      }
      case 'P21':
        bad.push([!officer && !branchGroups.includes(OFFICER), false], [officer && output, seal])
        ok = officer && (wealth || seal)
        break
      default: { // P22 建祿、月劫
        const season = (dayEl === '木' && '寅卯辰'.includes(month)) || (dayEl === '金' && '申酉戌'.includes(month))
        bad.push([seal && !wealth && !officer, false], [has('正官') && has('傷官'), seal], [wealth && has('七殺'), false])
        ok = (has('正官') && (wealth || seal)) || (output && (wealth || has('七殺') || season))
      }
    }
    return [bad.filter(([hit]) => hit).map(([, saved]) => saved), ok]
  }
  const gods = stems.map((s) => tenGod(day, s))
  const [before] = check(gods)
  const [after, ok] = check(gods.map((g, i) => (gone.has(i) ? '' : g)))
  if (after.length) return after.every(Boolean) ? '敗而有救' : '未成'
  return before.length ? '敗而有救' : ok ? '成' : '未定'
}

// ───────── 4 喜忌 ─────────
interface Wish { rule: string; use: number; like: number[]; avoid: number[] }
const wish = (rule: string, like: number[], avoid: number[]): Wish => ({ rule, use: like[0], like, avoid })

// 4.2 從格
function followWish(c: Chart, target: FollowTarget, oneElement: boolean): Wish {
  switch (target) {
    case '從財': return wish('Y6', [WEALTH, OUTPUT], [PEER, SEAL])
    case '從殺': return wish('Y7', [OFFICER, WEALTH], [PEER, SEAL, OUTPUT])
    case '從兒': return wish('Y8', [WEALTH, OUTPUT], [SEAL, OFFICER])
    case '從勢': return wish('Y9', [WEALTH, OFFICER, OUTPUT], [PEER, SEAL])
    case '從強': return wish('Y11', [SEAL, PEER], [WEALTH, OFFICER, OUTPUT])
    case '從旺': return oneElement ? wish('Y10b', [PEER, SEAL, OUTPUT, WEALTH], [OFFICER])
      : wish('Y10', c.stemHas(SEAL) ? [PEER, SEAL] : [PEER, SEAL, OUTPUT], [OFFICER, WEALTH])
  }
}
// 4.3 扶抑
function strongWish(c: Chart): Wish {
  if (c.power[SEAL] >= c.power[PEER]) return c.has(WEALTH) ? wish('Y12', [WEALTH, OUTPUT], [SEAL, PEER]) : wish('Y13', [OUTPUT, WEALTH], [SEAL, OFFICER])
  if (c.stemHas(OFFICER)) {
    const rooted = c.branches.some((b) => rootOf(elementAt(c.dayEl, OFFICER), b) > 0)
    return rooted ? wish('Y14', [OFFICER, WEALTH], [PEER, OUTPUT]) : wish('Y15', [WEALTH, OFFICER], [SEAL, PEER])
  }
  return wish('Y16', [OUTPUT, WEALTH], [PEER, SEAL])
}
const weakWish = (c: Chart): Wish =>
  c.drain === OFFICER ? wish('Y17', [SEAL, PEER], [WEALTH, OFFICER])
    : c.drain === OUTPUT ? wish('Y18', [SEAL, PEER], [OUTPUT, WEALTH]) : wish('Y19', [PEER, SEAL], [WEALTH, OUTPUT, OFFICER])

// Y21 通關：最大兩組互剋、各佔 30% 以上、中間那組 15% 以下，回傳中間那組
function bridgeOf(c: Chart): number | null {
  const total = c.power.reduce((a, b) => a + b, 0)
  const [a, b] = [0, 1, 2, 3, 4].sort((x, y) => c.power[y] - c.power[x])
  const mid = (a + 2) % 5 === b ? (a + 1) % 5 : (b + 2) % 5 === a ? (b + 1) % 5 : null
  return mid !== null && c.power[b] / total >= 0.3 && c.power[mid] / total <= 0.15 ? mid : null
}
// 4.4 中和
function middleWish(c: Chart, lean: string): [Wish, string[]] {
  if (c.drain === OFFICER && c.has(OUTPUT)) return [wish('Y20', [OUTPUT, PEER], [WEALTH]), ['Y20']]
  const mid = bridgeOf(c)
  if (mid !== null) return [wish('Y21', [mid, (mid + 4) % 5], []), ['Y21']]
  if (c.drain === WEALTH) return [wish('Y22', [PEER, SEAL], [WEALTH]), ['Y22']]
  const w = lean === '偏強' ? strongWish(c) : weakWish(c)
  return [{ ...w, avoid: [] }, ['Y23', w.rule]]
}

// 4.5 調候：冬天要火、夏天要水。天干含日干；藏在庫裡算有一點
function climateOf(pillars: string[]): { state: TiaohouState; urgent: boolean; need?: Element; rule: string } {
  const month = pillars[1][1]
  const need = '亥子丑'.includes(month) ? '火' as const : '巳午未'.includes(month) ? '水' as const : undefined
  if (!need) return { state: '不急', urgent: false, rule: 'Y27' }
  const strong = need === '火' ? '巳午' : '亥子'
  if (pillars.some((p) => elementOf(p[0]) === need || strong.includes(p[1]))) return { state: '已備', urgent: false, rule: 'Y26' }
  const hidden = pillars.some((p) => hiddenStems(p[1]).some((s) => elementOf(s) === need))
  return { state: `需${need}`, urgent: !hidden, need, rule: need === '火' ? 'Y24' : 'Y25' }
}

// T1～T3 調候用神表：只當參考資訊
function tableOf(pillars: string[]): TiaohouTable {
  const [main, extra, mark] = TIAOHOU[pillars[2][0]][pillars[1][1]]
  const stems = pillars.filter((_, i) => i !== 2).map((p) => p[0]), hidden = pillars.flatMap((p) => hiddenStems(p[1]))
  const tag = (s: string) => [...s].map((x) => x + (stems.includes(x) ? '透' : hidden.includes(x) ? '藏' : '無'))
  return { main: tag(main), extra: extra === '無' ? [] : tag(extra), mark }
}

const certain = (why: string[]): Certainty => ({ level: why.length ? '低' : '高', why })
const SURE_PATTERN = ['P4', 'P5', 'P6', 'P8', 'P10'] // 只看月支就取得到的格

// ───────── 組起來 ─────────
function judgeFull(pillars: string[], allowFollow: boolean): BaziJudgement {
  const c = read(pillars)
  const s = strengthOf(c, allowFollow)
  const { strength, ratio, followTarget, followKind } = s
  const found = patternOf(c)
  const rules = [...s.rules, found.rule]
  const lean = ratio >= 0.5 ? '偏強' as const : '偏弱' as const
  // 差值先去掉浮點誤差再比：剛好差 0.03 不算臨界（S12）
  const borderline = !followTarget && Math.min(Math.abs(ratio - HIGH), Math.abs(ratio - LOW)) < NEAR - 1e-9
  const sealHeavy = (strength === '強' || strength === '中和') && c.power[SEAL] >= 2 * c.power[PEER] // S23
  const maybeTransform = [pillars[1], pillars[3]].some((p) => { // S22
    const i = p ? FIVE_COMBINE.findIndex((pair) => inPairs([pair], c.day, p[0])) : -1
    return i >= 0 && TRANSFORM[i] === mainElement(c.branches[1])
  })

  const pattern: Pattern = followTarget ? { name: followTarget, sub: [found.name], rule: found.rule } : { ...found, status: statusOf(found.name, c, strength) }
  if (!followTarget) rules.push(STATUS_RULE[found.name])

  const [w, wishRules] = followTarget ? [followWish(c, followTarget, s.oneElement), []]
    : strength === '強' ? [strongWish(c), []] : strength === '弱' ? [weakWish(c), []] : middleWish(c, lean)
  rules.push(...(wishRules.length ? wishRules : [w.rule]))
  const like = w.like.map((g) => elementAt(c.dayEl, g))
  let avoid = w.avoid.map((g) => elementAt(c.dayEl, g))

  // Y5 祿刃格透官殺又有財或印：另外並列
  let patternUse: Element[] | undefined
  if (!followTarget && ['陽刃', '建祿', '月劫'].includes(found.name)) {
    const gods = c.stems.map((x) => tenGod(c.day, x))
    const extra = [WEALTH, SEAL].filter(c.stemHas)
    if (extra.length && (gods.includes('正官') || (found.name === '陽刃' && gods.includes('七殺')))) {
      patternUse = [OFFICER, ...extra].map((g) => elementAt(c.dayEl, g))
      rules.push('Y5')
    }
  }

  const climate = climateOf(pillars)
  rules.push(climate.rule)
  let tiaohouOnly = false
  if (climate.need && !followTarget) { // 從格不疊加
    tiaohouOnly = avoid.includes(climate.need)
    avoid = avoid.filter((e) => e !== climate.need)
    if (!like.includes(climate.need)) like.push(climate.need)
  }

  // S24 強弱把握度；從格只看假從和會局
  const why: string[] = []
  if (followTarget) {
    if (followKind === '假從') why.push('假從')
  } else {
    const votes = [s.deLing, s.deDi, s.deShi].filter(Boolean).length
    if (strength === '中和') why.push('中和')
    if (borderline) why.push('臨界')
    if ((strength === '強' && votes < 2) || (strength === '弱' && votes >= 2)) why.push('三條件表決不同')
    if (s.maybeFollow) why.push('疑似從')
    if (sealHeavy) why.push('印重身輕')
  }
  if (c.bureau[1] && strengthOf(read(pillars, false), allowFollow).strength !== strength) why.push('會局結論不同')

  return {
    strength, ...(strength === '中和' && { lean }), ratio: Math.round(ratio * 1e4) / 1e4,
    flags: { deLing: s.deLing, deDi: s.deDi, deShi: s.deShi, hasRoot: s.hasRoot, borderline, sealHeavy, maybeFollow: s.maybeFollow, maybeTransform, oneElement: s.oneElement },
    ...(followKind && { followKind }), ...(followTarget && { followTarget }),
    pattern, use: elementAt(c.dayEl, w.use), like, avoid,
    neutral: [0, 1, 2, 3, 4].map((g) => elementAt(c.dayEl, g)).filter((e) => !like.includes(e) && !avoid.includes(e)),
    ...(patternUse && { patternUse }),
    tiaohou: { state: climate.state, urgent: climate.urgent, tiaohouOnly, table: tableOf(pillars) },
    certainty: {
      strength: certain(why),
      pattern: certain(followTarget ? (followKind === '假從' ? ['假從'] : []) : SURE_PATTERN.includes(found.rule) ? [] : [found.rule]),
      use: { level: '低', why: ['喜忌一律低'] },
    },
    rules,
  }
}

// S13 不知道時辰：12 個時辰各算一次（不判從格），每個結論各自要 9 次以上相同才輸出
const ENOUGH = 9
function judgeNoHour(pillars: string[]): BaziJudgement {
  const first = (STEMS.indexOf(pillars[2][0]) % 5) * 2 // 五鼠遁
  const all = BRANCHES.map((b, i) => judgeFull([...pillars, STEMS[(first + i) % 10] + b], false))
  const agreed = (key: (r: BaziJudgement) => string): BaziJudgement | undefined =>
    all.find((r) => all.filter((x) => key(x) === key(r)).length >= ENOUGH)
  const sorted = (list: Element[]) => [...list].sort().join('')
  const strength = agreed((r) => r.strength)
  const name = agreed((r) => r.pattern.name!)
  const status = agreed((r) => r.pattern.status!)
  const use = agreed((r) => `${r.use}/${sorted(r.like)}/${sorted(r.avoid)}`)
  const climate = agreed((r) => r.tiaohou.state)
  const low = (x: unknown): Certainty => ({ level: '低', why: x ? ['沒有時辰'] : ['沒有時辰', '未定'] })
  return {
    strength: strength?.strength ?? '中和',
    pattern: { name: name?.pattern.name ?? null, status: status?.pattern.status ?? '未定' },
    use: use?.use ?? null, like: use?.like ?? [], avoid: use?.avoid ?? [], neutral: use?.neutral ?? [],
    tiaohou: { state: climate?.tiaohou.state ?? '未定', table: tableOf(pillars) },
    certainty: { strength: low(strength), pattern: low(name), use: low(use) },
    rules: ['S13'],
  }
}

// 四柱干支（年月日時；不知道時辰只給三柱）→ 全部判斷
export const judge = (pillars: string[]): BaziJudgement => (pillars.length === 4 ? judgeFull(pillars, true) : judgeNoHour(pillars))

// 含月支的會局不算會時的強弱（S24「會局結論不同」的另一種看法，畫面說明用）
export const strengthWithoutBureau = (pillars: string[]): Strength => strengthOf(read(pillars, false), pillars.length === 4).strength

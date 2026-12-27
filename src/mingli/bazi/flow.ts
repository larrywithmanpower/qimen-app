// 大運、流年對命盤喜忌的影響（規則檔第 6 節，L1～L11）。純函式
import { CLASH, COMBINE, elementOf, hiddenStems, tenGod } from './engine'
import type { Element } from './engine'
import { FIVE_COMBINE, fullBureau, inPairs, mainElement, overcomes, tiedIn } from './judge'
import type { BaziJudgement } from './judge'

export const LEVELS = ['緊', '偏緊', '平', '偏順', '順'] as const
export type Level = (typeof LEVELS)[number]
export type Tag = '喜' | '忌' | '平'
export interface Flow {
  pillar: string
  stemTag: Tag
  branchTag: Tag
  bureau?: Element // L2 大運地支跟命盤湊成的局
  base: Level
  combined: { pillar: string; stem: string; tag: Tag }[] // L5 命盤被合住的字
  level: Level
  clash: { pillar: string; branch: string; speed: '較明顯' | '較緩'; soft: boolean }[] // L6、L7
  clashWeight?: '影響輕' | '影響重' // L8
  revealed?: string // L9 地支藏的字透出來，那個十神更明顯
  patternShift?: boolean // 大運會局改了月令五行；只標示
}
export interface YearFlow extends Flow { final: Level; withLuck: string[] }

type Liking = Pick<BaziJudgement, 'like' | 'avoid'>
const KEYS = ['年', '月', '日', '時']
// L11：主（運看支、年看干）＋輔
const TABLE: Record<string, Level> = { 喜喜: '順', 喜平: '順', 喜忌: '偏順', 平喜: '偏順', 平平: '平', 平忌: '偏緊', 忌喜: '偏緊', 忌平: '緊', 忌忌: '緊' }

export function flowOf(pillars: string[], j: Liking, pillar: string, isLuck: boolean): Flow {
  const [stem, branch] = pillar, day = pillars[2][0], branches = pillars.map((p) => p[1])
  const tagOf = (e: Element): Tag => (j.like.includes(e) ? '喜' : j.avoid.includes(e) ? '忌' : '平')
  const full = isLuck ? fullBureau([...branches, branch], branch) : undefined
  const stemTag = tagOf(elementOf(stem)), branchTag = tagOf(full ? full[1] : mainElement(branch))
  const base = TABLE[isLuck ? branchTag + stemTag : stemTag + branchTag]
  const combined = pillars.flatMap((p, i) => (i !== 2 && inPairs(FIVE_COMBINE, stem, p[0]) ? [{ pillar: KEYS[i], stem: p[0], tag: tagOf(elementOf(p[0])) }] : []))
  const count = (t: Tag) => combined.filter((x) => x.tag === t).length
  const level = LEVELS[Math.max(0, Math.min(4, LEVELS.indexOf(base) + Math.sign(count('忌') - count('喜'))))]
  const clash: Flow['clash'] = pillars.flatMap((p, i) => (inPairs(CLASH, branch, p[1])
    ? [{ pillar: KEYS[i], branch: p[1], speed: i < 2 ? '較明顯' as const : '較緩' as const, soft: tiedIn(branches, p[1]) }] : []))
  const monthEl = fullBureau(branches, branches[1])?.[1] ?? mainElement(branches[1])
  return {
    pillar, stemTag, branchTag, ...(full && { bureau: full[1] }), base, combined, level, clash,
    ...(clash.length > 0 && branchTag !== '平' && { clashWeight: branchTag === '喜' ? '影響輕' as const : '影響重' as const }),
    ...(branches.some((b) => hiddenStems(b).includes(stem)) && { revealed: tenGod(day, stem) }),
    ...(full && full[0].includes(branches[1]) && full[1] !== monthEl && { patternShift: true }),
  }
}

// 流年放進大運裡看：級數取平均，剛好在中間靠流年；L10 只標示
export function yearFlowOf(pillars: string[], j: Liking, luck: Flow, pillar: string): YearFlow {
  const y = flowOf(pillars, j, pillar, false)
  const a = LEVELS.indexOf(y.level), b = LEVELS.indexOf(luck.level), mid = (a + b) / 2
  const [ls, lb] = luck.pillar, [s, br] = pillar
  const five = inPairs(FIVE_COMBINE, ls, s), x = elementOf(ls), z = elementOf(s)
  const marks = [
    !five && (overcomes(x, z) || overcomes(z, x)) && '拉扯',
    inPairs(CLASH, lb, br) && '變動',
    (five || inPairs(COMBINE, lb, br)) && '牽連',
    (x === z || mainElement(lb) === mainElement(br)) && '加強',
  ]
  return { ...y, final: LEVELS[a > b ? Math.ceil(mid) : Math.floor(mid)], withLuck: marks.filter((m): m is string => !!m) }
}

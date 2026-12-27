// 把判斷結果寫成使用者看得懂的話：全部用規則組出來，不叫 AI、不扣次數
// 說話的分寸：強弱把握低就說「兩種看法都有」並講兩種看法各看到什麼；格局、喜忌一律是「參考」
import { ELEMENTS, elementOf, hiddenStems, tenGod } from './engine'
import type { BaziChart, Element, PillarKey } from './engine'
import { GROUPS, fullBureau, groupOf, judge, leadGroup, mainElement, rootOf, strengthWithoutBureau } from './judge'
import type { BaziJudgement, Group } from './judge'
import { LEVELS, flowOf, yearFlowOf } from './flow'
import type { Flow, YearFlow } from './flow'
import {
  AVOID_WORDS, DAY_WORDS, ELEMENT_WORDS, FALLBACK_PATTERN, FOLLOW_HEAD, GOD_WORDS, GROUP_WORDS, HEAD_WORDS, LEVEL_WORDS, LIKE_WORDS,
  LOVE_WORDS, PATTERN_WORDS, RUN_WORDS, STATUS_WORDS, STRENGTH_WORDS, WORK_WORDS,
} from './words'
import type { Say } from './words'

export interface Row { id: 'day' | 'strength' | 'pattern' | 'like' | 'elements'; label: string; ref?: true; value: string; text: string; basis: string }
export interface Plain {
  pillars: string[]
  judgement: BaziJudgement
  head: Say
  rows: Row[]
  work: Say & { basis: string }
  love: Say & { basis: string }
}

export const STRENGTH_NOTE = '強弱以《滴天髓闡微》的看法為主，各家判法不同。'
export const pillarNames = (chart: BaziChart) => chart.pillars.map((p) => p.stem + p.branch)

const list = (xs: string[]) => xs.join('、')
const patternLabel = (name: string) => `${name}格`

// 誰在幫、誰在耗：依據欄和「兩種看法」共用
function evidence(pillars: string[], j: BaziJudgement) {
  const day = pillars[2][0], el = elementOf(day), month = pillars[1][1]
  const stems = pillars.filter((_, i) => i !== 2).map((p) => p[0])
  const helps = (e: Element) => ['比劫', '印'].includes(GROUPS[groupOf(el, e)])
  const roots = [...new Set(pillars.map((p) => p[1]).filter((b) => rootOf(el, b) > 0))]
  const helpStems = stems.filter((s) => helps(elementOf(s))), drainStems = stems.filter((s) => !helps(elementOf(s)))
  const season = j.flags ? j.flags.deLing : helps(mainElement(month))
  const up = [
    season && `${month}月跟你同一邊（得令）`,
    helpStems.length > 0 && `天干有${list(helpStems)}來幫`,
    roots.length > 0 && `地支${list(roots)}裡有同類`,
  ].filter(Boolean) as string[]
  const down = [
    !season && `生在${month}月，月份不幫忙（失令）`,
    drainStems.length > 0 && `天干${list(drainStems)}要花你的力氣`,
    roots.length === 0 && '地支找不到同類',
  ].filter(Boolean) as string[]
  return { up, down, season, month }
}

function strengthRow(pillars: string[], j: BaziJudgement): Row {
  const row = { id: 'strength', label: '強弱' } as const
  const { up, down, month } = evidence(pillars, j)
  const upText = up.length ? up.join('，') : '還有一點點同類的字', downText = down.length ? down.join('，') : '其他地支會花你的力氣'
  const basis = [...(up.length ? [up.join('，')] : []), ...(down.length ? [down.join('，')] : [])].join('；')
  const { level, why } = j.certainty.strength
  if (pillars.length < 4) {
    return { ...row, value: '少了時辰，還不能確定', text: `現在兩種看法都有：偏強看到${upText}；偏弱看到${downText}。補上時辰再看會清楚很多。`, basis: `只看年、月、日三柱。${basis}` }
  }
  if (level === '高') return { ...row, value: j.strength, text: STRENGTH_WORDS[j.strength as keyof typeof STRENGTH_WORDS], basis }
  if (why.includes('假從')) {
    return { ...row, value: '這張盤有兩種看法', text: `一種看到${down.length ? downText : '力量都在外面'}，認為順著環境走比較輕鬆；另一種看到還有一點幫手，認為照偏弱來看，多找支援就好。`, basis }
  }
  if (why.includes('會局結論不同')) {
    const [set, el] = fullBureau(pillars.map((p) => p[1]), month)!
    const name = (s: string) => (s === '從強' || s === '從弱' ? `順著${s[1]}的一邊走` : s === '中和' ? '接近中和' : `偏${s}`)
    return { ...row, value: '這張盤有兩種看法', text: `地支${[...set].join('')}湊齊了一組（會局）：當成同一股${el}來看，是${name(j.strength)}；分開一個一個看，是${name(strengthWithoutBureau(pillars))}。`, basis }
  }
  return { ...row, value: '接近中和，兩種看法都有', text: `偏強的看法，看到${upText}；偏弱的看法，看到${downText}。看哪一種比較像平常的你，就從那邊開始。`, basis }
}

function patternBasis(pillars: string[], j: BaziJudgement): string {
  const { name, rule, sub } = j.pattern
  const month = pillars[1][1], day = pillars[2][0], main = hiddenStems(month)[0], own = `月支${month}的主氣是${main}`
  const god = (g: string) => (GOD_WORDS[g] ? `${g}（${GOD_WORDS[g]}）` : g)
  if (!rule) return name ? '只看年、月、日三柱，換成大部分的時辰都是這一格' : '不同時辰會得到不同的格局'
  if (j.followTarget) return `盤上的力量集中在同一邊，順著它來看；月支原本取到的是${sub!.map(god).join('、')}`
  if (name === '陽刃' || name === '建祿' || name === '月劫') return `月支${month}是${elementOf(day)}的同類，月份本身就站在你這邊`
  switch (rule) {
    case 'P3': case 'P7': case 'P12': return `地支湊成同一股力量，對日主來說是${god(name!)}`
    case 'P8': return `${own}，天干也看得到，是${god(name!)}`
    case 'P9b': return `${own}，是${god(name!)}；天干有財，印先放旁邊`
    case 'P10': case 'P14': return `${own}，是${god(name!)}`
    default: return `月支${month}裡藏的字，天干也看得到，是${god(name!)}`
  }
}

function patternRow(pillars: string[], j: BaziJudgement): Row {
  const other = j.pattern.rule && !j.followTarget && j.certainty.pattern.level === '低' ? '。有的算法會取到別的格' : ''
  const row = { id: 'pattern', label: '格局', ref: true, basis: patternBasis(pillars, j) + other } as const
  const { name, status, sub } = j.pattern
  if (!name) return { ...row, value: '少了時辰，還不能確定', text: '格局看的是月份的主題，不同時辰會有不同結果，先不下結論。' }
  const extra = j.followKind === '假從' ? `另一種看法不這樣算，會看成${sub!.map(patternLabel).join('、')}。` : j.followTarget ? '' : (STATUS_WORDS[status!] ? `以本站的算法看，${STATUS_WORDS[status!]}` : '')
  return { ...row, value: patternLabel(name), text: PATTERN_WORDS[name] + extra }
}

const isLike = (pillars: string[], e: Element): Group => GROUPS[groupOf(elementOf(pillars[2][0]), e)]

function likeRow(pillars: string[], j: BaziJudgement): Row {
  const row = { id: 'like', label: '喜忌', ref: true } as const
  if (!j.use) return { ...row, value: '少了時辰，還不能確定', text: '不同時辰會得到不同的參考方向，先照自己平常的步調走。', basis: '只有年、月、日三柱，算不出一致的方向' }
  const group = (e: Element) => isLike(pillars, e)
  const others = j.like.filter((e) => e !== j.use)
  const climate = j.tiaohou.state === '需火' ? '火' : j.tiaohou.state === '需水' ? '水' : null
  const season = climate && !j.followTarget && j.like.includes(climate)
    ? `${climate === '火' ? '冬' : '夏'}天出生又少了${climate}，${climate === '火' ? '多一點溫暖和活動' : '多一點休息和冷靜'}也有幫助${j.tiaohou.tiaohouOnly ? '，適量就好' : ''}。` : ''
  const both = j.patternUse ? `只從月份來看，也可以參考${list(j.patternUse)}，兩種並列。` : ''
  return {
    ...row,
    value: `喜${list(j.like)}${j.avoid.length ? `，留意${list(j.avoid)}` : ''}`,
    text: `可以參考的方向是${j.use}：${LIKE_WORDS[group(j.use)]}${j.avoid.length ? `；${AVOID_WORDS[group(j.avoid[0])]}` : ''}。${season}${both}`,
    basis: [`${j.use}是${group(j.use)}（${GROUP_WORDS[group(j.use)]}）`, ...others.slice(0, 1).map((e) => (e === climate && j.tiaohou.tiaohouOnly ? `${e}用來調節冷熱` : `${e}是${group(e)}（${GROUP_WORDS[group(e)]}）`)),
      j.certainty.strength.level === '低' ? '強弱沒有把握，只當參考' : j.followTarget ? '力量集中，順著它走' : j.strength === '強' ? '自己的力量多，往外用' : j.strength === '弱' ? '自己的力量少，先補幫手' : '力量差不多，取中間的平衡'].join('；'),
  }
}

function elementsRow(chart: BaziChart): Row {
  const sorted = [...ELEMENTS].sort((a, b) => chart.elements[b] - chart.elements[a])
  const top = sorted.filter((e) => chart.elements[e] === chart.elements[sorted[0]])
  const lead = top.length > 2 ? [] : top.length === 2 ? top : sorted.slice(0, chart.elements[sorted[1]] > chart.elements[sorted[2]] ? 2 : 1)
  const none = ELEMENTS.filter((e) => chart.elements[e] === 0)
  const stems = chart.pillars.map((p) => elementOf(p.stem)), hiddenOnly = ELEMENTS.filter((e) => chart.elements[e] > 0 && !stems.includes(e))
  return {
    id: 'elements', label: '五行', value: sorted.map((e) => `${e}${chart.elements[e]}`).join(' '),
    text: lead.length ? `${lead.join('和')}最多，${lead.map((e) => ELEMENT_WORDS[e]).join('，也')}。${none.length ? `沒有${list(none)}不是缺點，只是要多練習。` : ''}` : '幾種五行差不多多，換環境時適應得快。',
    basis: `天干加上地支藏干一起數${hiddenOnly.length ? `，${list(hiddenOnly)}都藏在地支裡` : ''}`,
  }
}

export function plainOf(chart: BaziChart): Plain {
  const pillars = pillarNames(chart), j = judge(pillars)
  const day = pillars[2][0], month = pillars[1][1], seat = chart.pillars[2]
  const lead = leadGroup(pillars)
  const sure = j.certainty.strength.level === '高'
  const head = sure && (j.strength === '從弱' || j.strength === '從強') ? FOLLOW_HEAD[j.strength]
    : HEAD_WORDS[lead][sure && j.strength === '強' ? 'strong' : sure && j.strength === '弱' ? 'weak' : 'even']
  const name = j.pattern.name ?? FALLBACK_PATTERN[lead]
  const monthMain = hiddenStems(month)[0], seatGod = seat.hidden[0].god
  const monthGod = tenGod(day, monthMain)
  return {
    pillars, judgement: j, head,
    rows: [
      { id: 'day', label: '日主', value: `${day}${elementOf(day)}`, text: DAY_WORDS[day], basis: `日柱天干是${day}，代表你自己` },
      strengthRow(pillars, j), patternRow(pillars, j), likeRow(pillars, j), elementsRow(chart),
    ],
    work: { ...WORK_WORDS[name], basis: `月柱看工作，月支${month}的主氣是${monthGod}（${GOD_WORDS[monthGod]}）${j.pattern.name ? `，取${patternLabel(name)}` : `；盤上最多的是${lead}（${GROUP_WORDS[lead]}）`}。` },
    love: { ...LOVE_WORDS[seatGod], basis: `日支是伴侶的位置，坐${seat.branch}，主氣是${seatGod}（${GOD_WORDS[seatGod]}）${seat.relations.length ? `；${list(seat.relations)}，相處時多說一句會更順` : ''}。` },
  }
}

// ───────── 大運、流年 ─────────
const AREA: Record<PillarKey, string> = { 年: '長輩和大環境', 月: '工作', 日: '自己和伴侶', 時: '之後的計畫' }
const LINK: Record<string, string> = {
  拉扯: '跟這十年的重心不太一樣，先選一邊顧好', 變動: '變動會多一點，行程留一點彈性', 牽連: '人和事會互相牽動，答應前多想一天', 加強: '這十年的重心會更明顯',
}

const runText = (stem: string, branch: string, stemGod: string, branchGod: string) => {
  const [a, b] = [RUN_WORDS[stemGod], RUN_WORDS[branchGod]]
  return stemGod === branchGod ? `${a[0]}。${stem}和${branch}都是${stemGod}，${a[1]}。` : `${a[0]}，${b[0]}。${stem}是${stemGod}，${a[1]}；${branch}是${branchGod}，${b[1]}。`
}
const clashText = (f: Flow) => f.clash.slice(0, 1).map((c) =>
  `${f.pillar[1]}和${c.pillar}支${c.branch}相沖（步調容易被打斷），${AREA[c.pillar as PillarKey]}的安排${c.soft ? '會有小變動' : c.speed === '較明顯' ? '比較會有變動' : '會慢慢有變動'}，先留一點餘裕。`).join('')

// 喜忌算不出來（沒時辰又沒有多數結果）就不談順不順
const rated = (j: BaziJudgement) => j.like.length > 0
export const stepFlow = (p: Pick<Plain, 'pillars' | 'judgement'>, s: { stem: string; branch: string }) => flowOf(p.pillars, p.judgement, s.stem + s.branch, true)
export const yearFlow = (p: Pick<Plain, 'pillars' | 'judgement'>, luck: { stem: string; branch: string } | undefined, y: { stem: string; branch: string }): Flow | YearFlow =>
  (luck ? yearFlowOf(p.pillars, p.judgement, stepFlow(p, luck), y.stem + y.branch) : flowOf(p.pillars, p.judgement, y.stem + y.branch, false))

interface Step { stem: string; branch: string; stemGod: string; branchGod: string }
export function stepText(p: Plain, s: Step): string {
  const f = stepFlow(p, s)
  return runText(s.stem, s.branch, s.stemGod, s.branchGod) + (rated(p.judgement) ? `參考喜忌來看，${LEVEL_WORDS[f.level]}` : '') + clashText(f)
}
export function yearText(p: Plain, luck: Step | undefined, y: Step): string {
  const f = yearFlow(p, luck, y)
  const level = 'final' in f ? f.final : f.level
  const eased = luck && LEVELS.indexOf(stepFlow(p, luck).level) < 2 && LEVELS.indexOf(f.level) > 2
  const link = 'withLuck' in f && f.withLuck.length ? `${LINK[f.withLuck[0]]}。` : ''
  return runText(y.stem, y.branch, y.stemGod, y.branchGod)
    + (rated(p.judgement) ? `參考喜忌來看，${eased ? '大環境比較緊，這一年有緩和，可以先把重要的事往前排。' : LEVEL_WORDS[level]}` : '') + (clashText(f) || link)
}

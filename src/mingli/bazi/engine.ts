// 八字排盤（只排盤；判斷在 judge.ts、flow.ts）：純函式。四柱與節氣時刻用 lunar-javascript，其餘照口訣查表
// 流派設定寫死：
//   換年以立春、換月以「節」，都比到分鐘
//   23:00 起日柱算隔天（EightChar.setSect(1)）
//   起運用分鐘折算：三天折一年（getYun 第二個參數 2）
//   虛歲：出生的那個農曆年算 1 歲，每過一個農曆年加 1（跟紫微頁同一種算法）
// 時間一律當成出生地的時鐘時間；不做真太陽時、夏令時間。節氣時刻是台灣時間（UTC+8）
import { LunarUtil, Solar } from 'lunar-javascript'
import type { Gender } from '../ziwei/engine'

export const BAZI_DAY_SECT = 1
export const BAZI_YUN_SECT = 2
export const NEAR_MINUTES = 10

export const STEMS = [...'甲乙丙丁戊己庚辛壬癸']
export const BRANCHES = [...'子丑寅卯辰巳午未申酉戌亥']
export type Element = '木' | '火' | '土' | '金' | '水'
export const ELEMENTS: Element[] = ['木', '火', '土', '金', '水']

const STEM_ELEMENT = '木木火火土土金金水水'
const BRANCH_ELEMENT = '水土木木土火火土金金土水'
export const elementOf = (c: string): Element =>
  (STEMS.includes(c) ? STEM_ELEMENT[STEMS.indexOf(c)] : BRANCH_ELEMENT[BRANCHES.indexOf(c)]) as Element

export type PillarKey = '年' | '月' | '日' | '時'

export interface Hidden { stem: string; god: string }
export interface Pillar {
  key: PillarKey
  stem: string
  branch: string
  god: string // 天干十神；日柱是「日主」
  hidden: Hidden[] // 藏干與副星，本氣在前
  stage: string // 十二長生（以日干看）
  nayin: string
  stars: string[] // 神煞（含空亡）
  relations: string[] // 刑沖合害
}

export interface FlowYear { year: number; stem: string; branch: string; stemGod: string; branchGod: string }
export interface LuckStep extends FlowYear { age: number; years: FlowYear[] }

export interface BaziChart {
  pillars: Pillar[] // 年、月、日、時；不知道時辰只有前三柱
  voids: [string, string] // 日柱旬空
  elements: Record<Element, number> // 天干加全部藏干
  lunarText: string // 農曆四月廿一
  monthJie: string // 這個月柱從哪個節開始（立夏）；排盤當下的上一個節
  forward: boolean // 大運順行
  startOffset: { years: number; months: number; days: number }
  luck: LuckStep[]
  warnings: string[]
}

export interface BaziInput {
  date: string // YYYY-MM-DD（西曆）
  time: string | null // HH:MM；不知道幾點幾分是 null
  timeIndex: number | null // 0～12（早子…晚子）；time 有值時不看這個；兩個都 null＝不知道時辰
  gender: Gender
}

// ───────── 名稱：套件回簡體，換成繁體 ─────────
const TRAD: Record<string, string> = {
  财: '財', 伤: '傷', 杀: '殺', 炉: '爐', 剑: '劍', 锋: '鋒', 头: '頭', 涧: '澗', 驿: '驛', 蜡: '蠟', 钗: '釵', 钏: '釧',
  杨: '楊', 雳: '靂', 长: '長', 灯: '燈', 闰: '閏', 腊: '十二', 冬: '十一',
}
const trad = (s: string) => [...s].map((c) => TRAD[c] ?? c).join('')

// ───────── 神煞 ─────────
// 三合局的四個支查同一個字：申子辰、寅午戌、巳酉丑、亥卯未
const byTrine = (shen: string, yin: string, si: string, hai: string) => (branch: string) =>
  '申子辰'.includes(branch) ? shen : '寅午戌'.includes(branch) ? yin : '巳酉丑'.includes(branch) ? si : hai

// 天乙貴人（日干查四支）：甲戊庚牛羊，乙己鼠猴鄉，丙丁豬雞位，壬癸兔蛇藏，六辛逢馬虎
const TIANYI: Record<string, string> = {
  甲: '丑未', 戊: '丑未', 庚: '丑未', 乙: '子申', 己: '子申', 丙: '亥酉', 丁: '亥酉', 壬: '卯巳', 癸: '卯巳', 辛: '寅午',
}
// 文昌（日干查四支）：甲乙巳午報君知，丙戊申宮丁己雞，庚豬辛鼠壬逢虎，癸人見卯入雲梯
const WENCHANG: Record<string, string> = {
  甲: '巳', 乙: '午', 丙: '申', 戊: '申', 丁: '酉', 己: '酉', 庚: '亥', 辛: '子', 壬: '寅', 癸: '卯',
}
// 驛馬（年支、日支查四支）：申子辰馬在寅，寅午戌馬在申，巳酉丑馬在亥，亥卯未馬在巳
const YIMA = byTrine('寅', '申', '亥', '巳')
// 桃花（年支、日支查四支）：申子辰在酉，寅午戌在卯，巳酉丑在午，亥卯未在子
const TAOHUA = byTrine('酉', '卯', '午', '子')
// 華蓋（年支、日支查四支）：申子辰見辰，寅午戌見戌，巳酉丑見丑，亥卯未見未
const HUAGAI = byTrine('辰', '戌', '丑', '未')
// 魁罡（只看日柱）：庚辰、庚戌、壬辰、戊戌
const KUIGANG = ['庚辰', '庚戌', '壬辰', '戊戌']
// 空亡（日柱查四支）：甲子旬空戌亥，甲戌旬空申酉，甲申旬空午未，甲午旬空辰巳，甲辰旬空寅卯，甲寅旬空子丑

function starsOf(key: PillarKey, stem: string, branch: string, dayStem: string, bases: string[], voids: string[]): string[] {
  const out: string[] = []
  if (key === '日' && KUIGANG.includes(stem + branch)) out.push('魁罡')
  if (TIANYI[dayStem].includes(branch)) out.push('天乙貴人')
  if (WENCHANG[dayStem] === branch) out.push('文昌')
  if (bases.some((b) => YIMA(b) === branch)) out.push('驛馬')
  if (bases.some((b) => TAOHUA(b) === branch)) out.push('桃花')
  if (bases.some((b) => HUAGAI(b) === branch)) out.push('華蓋')
  if (voids.includes(branch)) out.push('空亡')
  return out
}

// ───────── 地支刑沖合害 ─────────
export const CLASH = ['子午', '丑未', '寅申', '卯酉', '辰戌', '巳亥']
export const COMBINE = ['子丑', '寅亥', '卯戌', '辰酉', '巳申', '午未']
export const TRINE = ['申子辰', '亥卯未', '寅午戌', '巳酉丑']
const HARM = ['子未', '丑午', '寅巳', '卯辰', '申亥', '酉戌']
// 相刑：子卯互刑；寅巳申、丑戌未三支到齊寫「三刑」，只到兩支寫那一對；辰午酉亥重複是自刑
const PUNISH_PAIR = ['子卯']
const PUNISH_TRIO: [string, string[]][] = [['寅巳申', ['寅巳', '巳申', '寅申']], ['丑戌未', ['丑戌', '戌未', '丑未']]]
const PUNISH_SELF = [...'辰午酉亥']

// 盤上出現的刑沖合害：[名稱, 牽涉的地支]
export function branchRelations(branches: string[]): [string, string][] {
  const has = (set: string) => [...set].every((b) => branches.includes(b))
  const out: [string, string][] = []
  const pairs = (list: string[], word: string) => list.filter(has).forEach((p) => out.push([p + word, p]))
  pairs(CLASH, '沖')
  pairs(COMBINE, '合')
  pairs(TRINE, '三合')
  pairs(PUNISH_PAIR, '刑')
  for (const [trio, two] of PUNISH_TRIO) {
    if (has(trio)) out.push([`${trio}三刑`, trio])
    else pairs(two, '刑')
  }
  for (const b of PUNISH_SELF) if (branches.filter((x) => x === b).length > 1) out.push([`${b}${b}自刑`, b])
  pairs(HARM, '害')
  return out
}

// ───────── 十神、十二長生 ─────────
export const tenGod = (dayStem: string, stem: string): string => trad(LunarUtil.SHI_SHEN[dayStem + stem])
export const hiddenStems = (branch: string): string[] => LunarUtil.ZHI_HIDE_GAN[branch]

const STAGES = ['長生', '沐浴', '冠帶', '臨官', '帝旺', '衰', '病', '死', '墓', '絕', '胎', '養']
// 長生起點（陽干順數、陰干逆數）：甲亥、丙戊寅、庚巳、壬申；乙午、丁己酉、辛子、癸卯
const STAGE_START: Record<string, string> = { 甲: '亥', 丙: '寅', 戊: '寅', 庚: '巳', 壬: '申', 乙: '午', 丁: '酉', 己: '酉', 辛: '子', 癸: '卯' }
export function stageOf(dayStem: string, branch: string): string {
  const d = BRANCHES.indexOf(branch) - BRANCHES.indexOf(STAGE_START[dayStem])
  return STAGES[(STEMS.indexOf(dayStem) % 2 === 0 ? d + 12 : 12 - d) % 12]
}

// 某年的干支（1984 甲子）
const yearStemBranch = (year: number) => ({ stem: STEMS[(year + 5996) % 10], branch: BRANCHES[(year + 5996) % 12] })
const flowYear = (year: number, dayStem: string): FlowYear => {
  const p = yearStemBranch(year)
  return { year, ...p, stemGod: tenGod(dayStem, p.stem), branchGod: tenGod(dayStem, hiddenStems(p.branch)[0]) }
}

// ───────── 時間 ─────────
interface SolarLike {
  getYear(): number; getMonth(): number; getDay(): number; getHour(): number; getMinute(): number; getSecond(): number
  getLunar(): LunarLike
}
interface JieLike { getName(): string; getSolar(): SolarLike }
interface LunarLike {
  getYear(): number; getMonth(): number; getMonthInChinese(): string; getDayInChinese(): string
  getPrevJie(): JieLike; getNextJie(): JieLike; getEightChar(): EightCharLike
}
interface EightCharLike {
  setSect(n: number): void
  getYear(): string; getMonth(): string; getDay(): string; getTime(): string; getDayXunKong(): string
  getYun(gender: number, sect: number): YunLike
}
interface YunLike {
  isForward(): boolean; getStartYear(): number; getStartMonth(): number; getStartDay(): number; getStartSolar(): SolarLike
  getDaYun(n: number): { getGanZhi(): string }[]
}

const solarAt = (date: string, minutes: number): SolarLike => {
  const [y, m, d] = date.split('-').map(Number)
  return Solar.fromYmdHms(y, m, d, Math.floor(minutes / 60), minutes % 60, 0)
}
const stamp = (s: SolarLike) => Date.UTC(s.getYear(), s.getMonth() - 1, s.getDay(), s.getHour(), s.getMinute(), s.getSecond()) / 60000
const hhmm = (s: SolarLike) => `${String(s.getHour()).padStart(2, '0')}:${String(s.getMinute()).padStart(2, '0')}`

// 出生時刻可能落在當天的哪一段（從 0:00 起算的分鐘，含頭尾）
function rangeOf({ time, timeIndex }: BaziInput): [number, number] {
  if (time !== null) {
    const [h, m] = time.split(':').map(Number)
    return [h * 60 + m, h * 60 + m]
  }
  if (timeIndex === null) return [0, 1439]
  return timeIndex === 0 ? [0, 59] : timeIndex === 12 ? [1380, 1439] : [timeIndex * 120 - 60, timeIndex * 120 + 59]
}

// 只知道一段時間時，用那一段的正中間排（整天就是中午）
const middle = ([a, b]: [number, number]) => (a === b ? a : Math.floor((a + b + 1) / 2))

const JIE_TRAD: Record<string, string> = { 惊蛰: '驚蟄', 芒种: '芒種' }
const jieName = (j: JieLike) => JIE_TRAD[j.getName()] ?? j.getName()
const jieChange = (name: string) => (name === '立春' ? '年柱、月柱和大運' : '月柱和大運')

const yunOf = (lunar: LunarLike, gender: Gender) => lunar.getEightChar().getYun(gender === '男' ? 1 : 0, BAZI_YUN_SECT)

function warningsOf(input: BaziInput, range: [number, number]): string[] {
  const out: string[] = []
  const [from, to] = range
  // 知道幾點幾分：前後 10 分鐘內有節就提醒；只知道一段時間：節落在那段時間裡才提醒
  const pad = input.time !== null ? NEAR_MINUTES : 0
  // 離得最近的節（不含中氣）：只有節會換月
  const start = solarAt(input.date, from), end = solarAt(input.date, to)
  const near = [start.getLunar().getPrevJie(), start.getLunar().getNextJie()]
    .find((j) => stamp(j.getSolar()) >= stamp(start) - pad && stamp(j.getSolar()) <= stamp(end) + pad)

  if (input.time !== null) {
    // 時辰在單數整點換（1、3 … 23 點）；0 點兩邊都是子時，不算交界
    const gap = Math.min((from + 60) % 120, 120 - ((from + 60) % 120))
    if (gap <= NEAR_MINUTES) {
      const edge = (from + 60) % 120 <= NEAR_MINUTES ? from - ((from + 60) % 120) : from + gap
      const hour = (edge / 60 + 24) % 24
      out.push(`出生時間${gap === 0 ? `剛好在 ${hour} 點換時辰` : `離 ${hour} 點換時辰只差 ${gap} 分鐘`}，差一點點時柱就不同${hour === 23 ? '，日柱也會不同（23 點起算隔天）' : ''}，請再確認出生證明上的時間。`)
    }
    if (near) {
      out.push(`出生時間離${jieName(near)}（當天 ${hhmm(near.getSolar())}）只差 ${NEAR_MINUTES} 分鐘以內，${jieChange(jieName(near))}會因為前後幾分鐘不同，請再確認出生時間。`)
    }
    return out
  }

  if (near) {
    const word = input.timeIndex === null ? '這一天' : '你填的時辰裡'
    out.push(`${word}剛好碰到${jieName(near)}換月（${hhmm(near.getSolar())}），前後出生的${jieChange(jieName(near))}不同。要確切的出生時間才能確定，現在先用${input.timeIndex === null ? '中午 12 點' : `${hhmm(solarAt(input.date, middle(range)))}`}排。`)
  }
  if (input.timeIndex === null) {
    out.push('不知道時辰，只排年、月、日三柱，不猜時柱。如果是晚上 11 點以後出生，日柱要算隔天。')
  }
  // 起運：這段時間的頭尾算出來的起運年不同，就說明會差；碰到換月時上面那句已經說大運會不同
  if (near) return out
  const years = [start, end].map((s) => yunOf(s.getLunar(), input.gender).getStartSolar().getYear())
  const may = `${Math.min(...years)} 或 ${Math.max(...years)} 年，歲數會差 1 歲`
  if (input.timeIndex === null) {
    out.push(years[0] === years[1]
      ? '大運起運的時間是用中午估的，前後可能差兩個月左右，起運的年份不受影響。'
      : `大運起運的時間是用中午估的，實際可能落在 ${may}。`)
  } else if (years[0] !== years[1]) {
    out.push(`只知道時辰，大運起運可能落在 ${may}。`)
  }
  return out
}

// ───────── 排盤 ─────────
export function buildBazi(input: BaziInput): BaziChart {
  const range = rangeOf(input)
  const known = input.time !== null || input.timeIndex !== null
  const lunar = solarAt(input.date, middle(range)).getLunar()
  const ec = lunar.getEightChar()
  ec.setSect(BAZI_DAY_SECT)

  const names: [PillarKey, string][] = [['年', ec.getYear()], ['月', ec.getMonth()], ['日', ec.getDay()]]
  if (known) names.push(['時', ec.getTime()])
  const [dayStem, dayBranch] = ec.getDay()
  const voids = [...ec.getDayXunKong()] as [string, string]
  const relations = branchRelations(names.map(([, p]) => p[1]))
  const elements: Record<Element, number> = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 }

  const pillars = names.map(([key, name]): Pillar => {
    const [stem, branch] = name
    const hidden = hiddenStems(branch)
    for (const s of [stem, ...hidden]) elements[elementOf(s)] += 1
    return {
      key, stem, branch,
      god: key === '日' ? '日主' : tenGod(dayStem, stem),
      hidden: hidden.map((s) => ({ stem: s, god: tenGod(dayStem, s) })),
      stage: stageOf(dayStem, branch),
      nayin: trad(LunarUtil.NAYIN[name]),
      stars: starsOf(key, stem, branch, dayStem, [names[0][1][1], dayBranch], voids),
      relations: relations.filter(([, set]) => set.includes(branch)).map(([label]) => label),
    }
  })

  const yun = yunOf(lunar, input.gender)
  const startYear = yun.getStartSolar().getYear()
  const luck = yun.getDaYun(10).slice(1).map((step, i): LuckStep => {
    const [stem, branch] = step.getGanZhi()
    const year = startYear + i * 10
    return {
      year, stem, branch,
      age: year - lunar.getYear() + 1,
      stemGod: tenGod(dayStem, stem),
      branchGod: tenGod(dayStem, hiddenStems(branch)[0]),
      years: Array.from({ length: 10 }, (_, k) => flowYear(year + k, dayStem)),
    }
  })

  return {
    pillars, voids, elements,
    lunarText: `農曆${trad(lunar.getMonthInChinese())}月${lunar.getDayInChinese()}`,
    monthJie: jieName(lunar.getPrevJie()),
    forward: yun.isForward(),
    startOffset: { years: yun.getStartYear(), months: yun.getStartMonth(), days: yun.getStartDay() },
    luck,
    warnings: warningsOf(input, range),
  }
}

// 某個時刻在哪個流年（立春換年）
export const flowYearAt = (date: string): number => {
  const s = solarAt(date, 720)
  const name = s.getLunar().getEightChar().getYear()
  const y = s.getYear()
  const p = yearStemBranch(y)
  return p.stem + p.branch === name ? y : y - 1
}

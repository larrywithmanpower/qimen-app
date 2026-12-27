// 八字 AI 解讀要送的資料：命盤的判斷結果。不放生日、時間、性別、農曆、歲數、起運年，也不放整組四柱干支
// 但送出去的不是跟生日無關：日主、月柱和日柱的十神、強弱的說明（會提到出生的月支和部分天干）、選中的大運，
// 這些湊起來仍可能縮小生日的範圍，所以頁面與隱私權頁都要寫明「會送出命盤的判斷資料」
// 逐柱十神只送月柱、日柱（格局看月、感情看日支）；年柱、時柱解讀和知識卡都用不到，不送
import type { BaziChart } from './engine'
import { hiddenStems, tenGod } from './engine'
import { leadGroup } from './judge'
import { stepFlow, yearFlow } from './plain'
import type { Plain } from './plain'
import type { AiTone } from '../ai'

export const TOPICS = ['個性', '工作', '錢', '感情', '人際'] as const
export type Topic = (typeof TOPICS)[number]
export const TOPIC_QUESTION: Record<Topic, string> = {
  個性: '我是什麼樣的個性？', 工作: '我適合什麼樣的工作方式？', 錢: '我用錢的習慣可以怎麼調整？', 感情: '我在感情裡適合怎麼相處？', 人際: '我跟人相處可以注意什麼？',
}

const GODS = ['比肩', '劫財', '食神', '傷官', '偏財', '正財', '七殺', '正官', '偏印', '正印']

// 規則檔第 10 節「十神＋量」：天干、地支本氣每個 1，月支算 2，合計 3 以上是多；天干與所有藏干都沒有是少
export function godAmounts(chart: BaziChart): Record<string, '多' | '少'> {
  const out: Record<string, '多' | '少'> = {}
  for (const g of GODS) {
    const n = chart.pillars.reduce((sum, p) => sum + (p.god === g ? 1 : 0) + (p.hidden[0].god === g ? (p.key === '月' ? 2 : 1) : 0), 0)
    if (n >= 3) out[g] = '多'
    else if (!chart.pillars.some((p) => p.god === g || p.hidden.some((h) => h.god === g))) out[g] = '少'
  }
  return out
}

interface Gz { stem: string; branch: string }

// luck：畫面上選中的那步大運；year：今年；current：現在真的在走的那步（算今年要用這一步，跟頁面同一個答案）
// 還沒起運、或大運排的九步都走完了，current 是 undefined
export function baziFacts(chart: BaziChart, p: Plain, topic: Topic, luck: Gz | undefined, year: Gz, current: Gz | undefined): Record<string, unknown> {
  const j = p.judgement, day = p.pillars[2][0], rated = j.like.length > 0
  const run = (s: Gz, level: string) => ({ ganzhi: s.stem + s.branch, stemGod: tenGod(day, s.stem), branchGod: tenGod(day, hiddenStems(s.branch)[0]), ...(rated && { level }) })
  const y = yearFlow(p, current, year)
  // marks 是今年跟現在這步大運的沖合；選了別步就不送，免得 AI 講成跟選的那步的關係
  const same = !!luck && !!current && luck.stem === current.stem && luck.branch === current.branch
  const flags = [j.flags?.sealHeavy && '印重身輕', j.flags?.oneElement && '一方秀氣', j.patternUse && '祿刃用官'].filter(Boolean)
  const strength = p.rows.find((r) => r.id === 'strength')!
  return {
    topic,
    dayMaster: { stem: day, element: p.rows[0].value.slice(1) },
    pillars: chart.pillars.filter((x) => x.key === '月' || x.key === '日').map((x) => ({ pillar: x.key, stemGod: x.god, branchGod: x.hidden[0].god })),
    ...(chart.pillars.length < 4 && { noHour: true }),
    strength: { result: j.certainty.strength.level === '低' ? strength.value : j.strength, base: j.strength, certainty: j.certainty.strength.level, ...(j.certainty.strength.level === '低' && { views: strength.text }) },
    pattern: { name: j.pattern.name, status: j.pattern.status ?? null, certainty: j.certainty.pattern.level },
    liking: { use: j.use, like: j.like, avoid: j.avoid, certainty: '低', ...(j.patternUse && { byMonth: j.patternUse }) },
    climate: j.tiaohou.state,
    leadGroup: leadGroup(p.pillars),
    gods: godAmounts(chart),
    flags,
    ...(luck && { luck: run(luck, stepFlow(p, luck).level) }),
    year: { ...run(year, 'final' in y ? y.final : y.level), ...(same && 'withLuck' in y && { marks: y.withLuck }) },
  }
}

// 八字沒有整體吉凶，只看那段運順不順；不送「凶」，免得 AI 寫成嚇人的話
export const baziTone = (facts: Record<string, unknown>): AiTone => {
  const run = (facts.luck ?? facts.year) as { level?: string }
  return run.level === '順' || run.level === '偏順' ? '吉' : '平'
}

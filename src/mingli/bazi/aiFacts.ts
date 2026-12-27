// 八字 AI 解讀要送的資料：只有判斷結果、十神在哪一柱、選中的那段運
// 不放生日、時間、農曆、歲數、起運年，也不放四柱干支（四柱可以反推生日）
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

// luck：選中的那步大運（還沒起運是 undefined）；year：今年
export function baziFacts(chart: BaziChart, p: Plain, topic: Topic, luck: Gz | undefined, year: Gz): Record<string, unknown> {
  const j = p.judgement, day = p.pillars[2][0], rated = j.like.length > 0
  const run = (s: Gz, level: string) => ({ ganzhi: s.stem + s.branch, stemGod: tenGod(day, s.stem), branchGod: tenGod(day, hiddenStems(s.branch)[0]), ...(rated && { level }) })
  const y = yearFlow(p, luck, year)
  const flags = [j.flags?.sealHeavy && '印重身輕', j.flags?.oneElement && '一方秀氣', j.patternUse && '祿刃用官'].filter(Boolean)
  const strength = p.rows.find((r) => r.id === 'strength')!
  return {
    topic,
    dayMaster: { stem: day, element: p.rows[0].value.slice(1) },
    pillars: chart.pillars.map((x) => ({ pillar: x.key, stemGod: x.god, branchGod: x.hidden[0].god })),
    ...(chart.pillars.length < 4 && { noHour: true }),
    strength: { result: j.certainty.strength.level === '低' ? strength.value : j.strength, base: j.strength, certainty: j.certainty.strength.level, ...(j.certainty.strength.level === '低' && { views: strength.text }) },
    pattern: { name: j.pattern.name, status: j.pattern.status ?? null, certainty: j.certainty.pattern.level },
    liking: { use: j.use, like: j.like, avoid: j.avoid, certainty: '低', ...(j.patternUse && { byMonth: j.patternUse }) },
    climate: j.tiaohou.state,
    leadGroup: leadGroup(p.pillars),
    gods: godAmounts(chart),
    flags,
    ...(luck && { luck: run(luck, stepFlow(p, luck).level) }),
    year: { ...run(year, 'final' in y ? y.final : y.level), ...('withLuck' in y && { marks: y.withLuck }) },
  }
}

// 八字沒有整體吉凶，只看那段運順不順；不送「凶」，免得 AI 寫成嚇人的話
export const baziTone = (facts: Record<string, unknown>): AiTone => {
  const run = (facts.luck ?? facts.year) as { level?: string }
  return run.level === '順' || run.level === '偏順' ? '吉' : '平'
}

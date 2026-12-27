// 紀錄相關的顯示文字與網址（紀錄頁、合併選單、合併解讀頁共用）
import { clipContext } from '../ai'
import { comboPair, normQuestion } from '../storage/records'
import type { ReadingRecord } from '../storage/records'

export const KIND_NAME = { meihua: '梅花', tarot: '塔羅', combo: '兩種合看' } as const

const pad = (n: number) => String(n).padStart(2, '0')
export const clock = (ms: number) => { const d = new Date(ms); return `${d.getHours()}:${pad(d.getMinutes())}` }
const dayOf = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }

// 「12 月 14 日」，離今天超過十個月才補年份（免得跟別年的同一天搞混）
export const longDate = (iso: string, now = Date.now()) => {
  const [y, m, d] = iso.split('-').map(Number)
  return `${Math.abs(Date.parse(iso) - now) < 300 * 86400000 ? '' : `${y} 年 `}${m} 月 ${d} 日`
}
export const askedDate = (ms: number) => longDate(dayOf(ms))
// 今天算的寫「今天 17:20」，其他只寫日期
export const shortTime = (ms: number, now = Date.now()) => (dayOf(ms) === dayOf(now) ? `今天 ${clock(ms)}` : longDate(dayOf(ms), now))

// 到期日的說法：今天到期、昨天到期、12 月 1 日到期
export const dueText = (due: string, today: string) => {
  const gap = Math.round((Date.parse(today) - Date.parse(due)) / 86400000)
  return `${gap === 0 ? '今天' : gap === 1 ? '昨天' : longDate(due)}到期`
}

export const comboPathOf = (meihuaId: string, tarotId: string) => `/combo?m=${encodeURIComponent(meihuaId)}&t=${encodeURIComponent(tarotId)}`

// 一梅花一塔羅才有網址，順序不拘
export const comboPath = (a: ReadingRecord, b: ReadingRecord): string | null => {
  const pair = comboPair(a, b)
  return pair ? comboPathOf(pair[0].id, pair[1].id) : null
}

// 兩邊題目不一樣時，把塔羅那次問的也告訴 AI（當近況，不當盤面依據）；放最前面，近況太長時被截掉的是近況尾巴
export function comboContext(m: ReadingRecord, t: ReadingRecord): string | undefined {
  const parts = [normQuestion(m.question) === normQuestion(t.question) ? '' : `塔羅那次問的是「${t.question}」`, m.context]
  return clipContext(parts.filter(Boolean).join('；'))
}

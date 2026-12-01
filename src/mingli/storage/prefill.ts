// 紫微、星盤的出生資料互帶：兩邊各存各的（紫微存時辰＋性別、星盤存幾點幾分＋出生地）
// 只在一邊還沒填過時，拿另一邊存的生日先填進表單；不會改到另一邊存的資料
import { get } from 'idb-keyval'

export const NATAL_KEY = 'ml-natal'

// 時辰 0～12：早子、丑 … 亥、晚子（名稱、時段）
export const TIMES = [
  ['早子', '0–1'], ['丑', '1–3'], ['寅', '3–5'], ['卯', '5–7'], ['辰', '7–9'], ['巳', '9–11'], ['午', '11–13'],
  ['未', '13–15'], ['申', '15–17'], ['酉', '17–19'], ['戌', '19–21'], ['亥', '21–23'], ['晚子', '23–24'],
] as const

// 幾點幾分 → 時辰：00 點早子、23 點晚子，其他每兩小時一個（1–2 點丑、3–4 點寅…）
export function timeIndexOf(hhmm: string): number {
  const h = Number(hhmm.slice(0, 2))
  return h === 0 ? 0 : h === 23 ? 12 : Math.floor((h + 1) / 2)
}

// 星盤存的生日與時間（只拿這兩項給紫微先填）
export async function natalDateTime(): Promise<{ date: string; time: string | null } | null> {
  try {
    const v = (await get(NATAL_KEY)) as { date?: unknown; time?: unknown } | undefined
    if (!v || typeof v.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.date)) return null
    return { date: v.date, time: typeof v.time === 'string' && /^\d{2}:\d{2}$/.test(v.time) ? v.time : null }
  } catch {
    return null
  }
}

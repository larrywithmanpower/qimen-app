// 星盤的出生資料只存在這台裝置的 IndexedDB，不送網路
import { del, get, set } from 'idb-keyval'
import { natalChart, type NatalChart } from './engine'
import { cityById } from './cities'

import { NATAL_KEY } from '../storage/prefill'

export { NATAL_KEY }
export interface NatalBirth { date: string; time: string | null; cityId: string } // date YYYY-MM-DD、time HH:MM、null＝不知道時間

const ok = (v: unknown): v is NatalBirth => {
  const b = v as NatalBirth | undefined
  return !!b && /^\d{4}-\d{2}-\d{2}$/.test(b.date) && (b.time === null || /^\d{2}:\d{2}$/.test(b.time)) && typeof b.cityId === 'string' && !!cityById(b.cityId)
}
export async function loadNatal(): Promise<NatalBirth | null> {
  try { const v = await get(NATAL_KEY); return ok(v) ? v : null } catch { return null }
}
export async function saveNatal(b: NatalBirth): Promise<void> {
  try { await set(NATAL_KEY, b) } catch { /* 存不進去就只在這次畫面使用 */ }
}
export async function clearNatal(): Promise<void> {
  try { await del(NATAL_KEY) } catch { /* 沒有可清的東西 */ }
}

// 出生資料 → 星盤
export function chartOf(b: NatalBirth): NatalChart {
  const city = cityById(b.cityId)!
  const [y, m, d] = b.date.split('-').map(Number)
  const [hh, mm] = b.time ? b.time.split(':').map(Number) : [12, 0]
  return natalChart({ y, m, d, hh, mm, tz: city.tz, lat: city.lat, lon: city.lon, timeKnown: b.time !== null })
}


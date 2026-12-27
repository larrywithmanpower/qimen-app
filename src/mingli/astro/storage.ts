import { natalChart, type NatalChart } from './engine'
import { cityById } from './cities'
import type { NatalBirth } from '../storage/birth'

// 出生資料 → 星盤
export function chartOf(b: NatalBirth): NatalChart {
  const city = cityById(b.cityId)!
  const [y, m, d] = b.date.split('-').map(Number)
  const [hh, mm] = b.time ? b.time.split(':').map(Number) : [12, 0]
  return natalChart({ y, m, d, hh, mm, tz: city.tz, lat: city.lat, lon: city.lon, timeKnown: b.time !== null })
}

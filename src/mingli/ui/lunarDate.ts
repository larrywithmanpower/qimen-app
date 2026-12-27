// 國曆／農曆互換（純函式）：填生日頁用。存檔一律存國曆，農曆只在畫面上換算
import { Lunar, LunarMonth, LunarYear, Solar } from 'lunar-javascript'
import { toIso } from './dateMath'

export interface LunarDate { y: number; m: number; d: number; leap: boolean }

export const LUNAR_MONTHS = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月']
const DIGIT = ['十', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十']
export const lunarDayText = (d: number) =>
  d <= 10 ? `初${DIGIT[d]}` : d < 20 ? `十${DIGIT[d - 10]}` : d === 20 ? '二十' : d < 30 ? `廿${DIGIT[d - 20]}` : '三十'
export const lunarMonthText = (m: number, leap: boolean) => `${leap ? '閏' : ''}${LUNAR_MONTHS[m - 1]}`

// 那一年閏幾月；沒有閏月是 0
export const leapMonthOf = (y: number): number => LunarYear.fromYear(y).getLeapMonth()
// 那個月有幾天（大月 30、小月 29）；沒有這個月（例如不存在的閏月）是 0
export const lunarDays = (y: number, m: number, leap: boolean): number => LunarMonth.fromYm(y, leap ? -m : m)?.getDayCount() ?? 0

// 農曆 → 國曆 YYYY-MM-DD；沒有這一天回 null
export function lunarToSolar({ y, m, d, leap }: LunarDate): string | null {
  if (d < 1 || d > lunarDays(y, m, leap)) return null
  const s = Lunar.fromYmd(y, leap ? -m : m, d).getSolar()
  return toIso(s.getYear(), s.getMonth(), s.getDay())
}

// 國曆 → 農曆，附農曆年的干支（農曆年從正月初一換，跟八字的立春換年不同）
export function solarToLunar(iso: string): LunarDate & { ganzhi: string } {
  const [y, m, d] = iso.split('-').map(Number)
  const l = Solar.fromYmd(y, m, d).getLunar()
  return { y: l.getYear(), m: Math.abs(l.getMonth()), d: l.getDay(), leap: l.getMonth() < 0, ganzhi: l.getYearInGanZhi() }
}

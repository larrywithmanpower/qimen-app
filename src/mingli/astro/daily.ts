// 每日星座運勢：不叫 AI。以太陽星座為第 1 宮（整宮制），看台灣時間今天中午月亮走到第幾宮；水星、金星、火星逆行另外提醒
import { natalChart, SIGNS, type Sign, type PlanetPos } from './engine'
import { taipeiYmd } from '../ui/today'

export const SIGN_IDS = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'] as const
export type SignId = (typeof SIGN_IDS)[number]
export const signName = (id: SignId): Sign => SIGNS[SIGN_IDS.indexOf(id)]
// 太陽星座日期（每年交界差一天以內，以當年實際太陽進入時間為準；這裡只給一般人看的大約日期）
export const SIGN_DATES = ['3/21～4/19', '4/20～5/20', '5/21～6/21', '6/22～7/22', '7/23～8/22', '8/23～9/22', '9/23～10/23', '10/24～11/22', '11/23～12/21', '12/22～1/19', '1/20～2/18', '2/19～3/20']

export interface DailySky {
  date: string // YYYY-MM-DD 台灣日期
  planets: PlanetPos[] // 台灣時間今天中午的行星位置
}

// 台灣日期字串 2026-12-01；運勢頁拿來判斷換日
export function taipeiDateKey(at: Date = new Date()) {
  const [y, m, d] = taipeiYmd(at)
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function skyOf(at: Date = new Date()): DailySky {
  const [y, m, d] = taipeiYmd(at)
  const c = natalChart({ y, m, d, hh: 12, mm: 0, tz: 'Asia/Taipei', lat: 25.0375, lon: 121.5637, timeKnown: false })
  return { date: taipeiDateKey(at), planets: c.planets }
}

// 月亮在某星座的「第幾宮」：太陽星座＝第 1 宮
export function moonHouseFor(sign: SignId, sky: DailySky): number {
  const moon = sky.planets.find((p) => p.id === 'moon')!
  return ((SIGNS.indexOf(moon.sign) - SIGN_IDS.indexOf(sign) + 12) % 12) + 1
}

// 月亮在目前星座的哪一段：1＝0～10° 剛進入、2＝10～20° 正當時、3＝20～30° 準備離開
export function moonPhaseOf(sky: DailySky): 1 | 2 | 3 {
  const moon = sky.planets.find((p) => p.id === 'moon')!
  return (Math.min(2, Math.floor((moon.lon % 30) / 10)) + 1) as 1 | 2 | 3
}

export const retrogradesOf = (sky: DailySky) =>
  sky.planets.filter((p) => p.retro && (p.id === 'mercury' || p.id === 'venus' || p.id === 'mars')).map((p) => p.id as 'mercury' | 'venus' | 'mars')

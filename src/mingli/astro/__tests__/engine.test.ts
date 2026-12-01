import { describe, it, expect } from 'vitest'
import { natalChart, localToUtc, position } from '../engine'

const fmt = (p: { sign: string; deg: number; min: number }) => `${p.sign} ${p.deg}°${String(p.min).padStart(2, '0')}′`
// 允許跟 astro-seek 差 ≤2 分（四捨五入方式不同）
// astro-seek 的分數是捨去，真值落在 [顯示值, 顯示值+1′)，再加上星曆差 1′
const within1 = (lon: number, shown: number) => {
  const d = ((lon - shown + 540) % 360) - 180
  expect(d).toBeGreaterThanOrEqual(-1 / 60)
  expect(d).toBeLessThan(2 / 60)
}
const near = (lon: number, expectDeg: number) => expect(Math.abs(((lon - expectDeg + 540) % 360) - 180)).toBeLessThanOrEqual(2 / 60)

describe('本命星盤：跟 astro-seek 比對', () => {
  // 歐巴馬 1961-08-04 19:24 檀香山（Rodden AA），astro-seek 名人頁 Placidus
  const obama = natalChart({ y: 1961, m: 8, d: 4, hh: 19, mm: 24, tz: 'Pacific/Honolulu', lat: 21 + 18 / 60, lon: -(157 + 52 / 60) })

  it('出生時間換成 UTC：1961-08-05 05:24', () => {
    expect(obama.utc.toISOString()).toBe('1961-08-05T05:24:00.000Z')
  })

  it('十顆行星的星座、度、分', () => {
    const want: Record<string, string> = {
      sun: '獅子 12°32′', moon: '雙子 3°21′', mercury: '獅子 2°19′', venus: '巨蟹 1°47′', mars: '處女 22°34′',
      jupiter: '水瓶 0°51′', saturn: '摩羯 25°19′', uranus: '獅子 25°16′', neptune: '天蠍 8°36′', pluto: '處女 6°58′',
    }
    for (const p of obama.planets) near(p.lon, toLon(want[p.id]))
  })

  it('行星宮位、逆行：astro-seek 寫 木星土星逆行，太陽 6 宮、月亮 4 宮、火星 7 宮', () => {
    const by = Object.fromEntries(obama.planets.map((p) => [p.id, p]))
    expect([by.sun.house, by.moon.house, by.mercury.house, by.venus.house, by.mars.house, by.jupiter.house, by.saturn.house, by.uranus.house, by.neptune.house, by.pluto.house])
      .toEqual([6, 4, 6, 5, 7, 12, 12, 7, 9, 7])
    expect(obama.planets.filter((p) => p.retro).map((p) => p.id)).toEqual(['jupiter', 'saturn'])
  })

  it('上升、天頂與 Placidus 宮頭', () => {
    expect(obama.houseSystem).toBe('Placidus')
    near(obama.asc!.lon, toLon('水瓶 18°02′'))
    near(obama.mc!.lon, toLon('天蠍 28°53′'))
    // astro-seek：2 宮雙魚 25°54′、3 宮金牛 0°17′、11 宮射手 23°58′、12 宮摩羯 19°01′
    near(obama.cusps![1], toLon('雙魚 25°54′'))
    near(obama.cusps![2], toLon('金牛 0°17′'))
    near(obama.cusps![10], toLon('射手 23°58′'))
    near(obama.cusps![11], toLon('摩羯 19°01′'))
  })

  it('2026-12-01 00:00 UT 星曆：十顆行星跟 astro-seek 星曆表一致', () => {
    const c = natalChart({ y: 2026, m: 12, d: 1, hh: 0, mm: 0, tz: 'UTC', lat: 0, lon: 0 })
    const want = ['射手 8°47′', '處女 5°34′', '天蠍 22°02′', '天秤 27°59′', '處女 1°56′', '獅子 26°47′', '牡羊 8°01′', '雙子 3°27′', '牡羊 1°39′', '水瓶 3°33′']
    c.planets.forEach((p, i) => near(p.lon, toLon(want[i])))
  })
})

describe('台灣夏令時間', () => {
  // 虛構生日 1975-07-01 12:00 台北（當年夏令時間），astro-seek 排盤：UT 03:00，以下數字照抄（分數捨去）
  it('夏令時間出生的星盤跟 astro-seek 逐項一致', () => {
    const c = natalChart({ y: 1975, m: 7, d: 1, hh: 12, mm: 0, tz: 'Asia/Taipei', lat: 25 + 3 / 60, lon: 121 + 32 / 60 })
    expect(c.utc.toISOString()).toBe('1975-07-01T03:00:00.000Z')
    // 星座、宮位、逆行要完全一樣；度數允許差 1 分（astro-seek 用瑞士星曆，木星差 0.9′）
    const want = [
      ['巨蟹 8°40′', 10], ['牡羊 2°27′', 7], ['雙子 17°50′', 9], ['獅子 23°24′', 11], ['牡羊 29°58′', 8],
      ['牡羊 21°36′', 7], ['巨蟹 20°37′', 10], ['天秤 28°22′', 2], ['射手 9°39′', 3], ['天秤 6°32′', 1],
    ] as const
    c.planets.forEach((p, i) => {
      expect(p.sign).toBe(want[i][0].split(' ')[0])
      expect(p.house).toBe(want[i][1])
      within1(p.lon, toLon(want[i][0]))
    })
    expect(c.planets.filter((p) => p.retro).map((p) => p.id)).toEqual(['uranus', 'neptune'])
    within1(c.asc!.lon, toLon('處女 25°32′'))
    within1(c.mc!.lon, toLon('雙子 25°29′'))
    // 宮頭：2 天秤 23°56′、3 天蠍 24°23′、5 摩羯 26°29′、6 水瓶 26°51′
    ;[[1, '天秤 23°56′'], [2, '天蠍 24°23′'], [4, '摩羯 26°29′'], [5, '水瓶 26°51′']].forEach(([i, w]) => within1(c.cusps![i as number], toLon(w as string)))
  })

  it('1975、1979 夏天出生證明時間要減 1 小時；1980 起不用', () => {
    expect(localToUtc({ y: 1975, m: 7, d: 1, hh: 12, mm: 0, tz: 'Asia/Taipei' }).toISOString()).toBe('1975-07-01T03:00:00.000Z')
    expect(localToUtc({ y: 1979, m: 7, d: 15, hh: 12, mm: 0, tz: 'Asia/Taipei' }).toISOString()).toBe('1979-07-15T03:00:00.000Z')
    expect(localToUtc({ y: 1960, m: 7, d: 1, hh: 12, mm: 0, tz: 'Asia/Taipei' }).toISOString()).toBe('1960-07-01T03:00:00.000Z')
    expect(localToUtc({ y: 1980, m: 7, d: 1, hh: 12, mm: 0, tz: 'Asia/Taipei' }).toISOString()).toBe('1980-07-01T04:00:00.000Z')
    expect(localToUtc({ y: 1975, m: 12, d: 1, hh: 12, mm: 0, tz: 'Asia/Taipei' }).toISOString()).toBe('1975-12-01T04:00:00.000Z')
  })
})

describe('南半球與不知道出生時間', () => {
  // 虛構生日 1990-01-15 08:30 雪梨（當地夏令時間 UTC+11），astro-seek：UT 前一天 21:30
  const want = [
    ['摩羯 24°27′', 11], ['處女 9°53′', 7], ['摩羯 11°48′', 11], ['水瓶 1°02′', 12], ['射手 19°28′', 10],
    ['巨蟹 3°26′', 5], ['摩羯 17°14′', 11], ['摩羯 6°34′', 11], ['摩羯 12°32′', 11], ['天蠍 17°24′', 9],
  ] as const
  const input = { y: 1990, m: 1, d: 15, hh: 8, mm: 30, tz: 'Australia/Sydney', lat: -(33 + 52 / 60), lon: 151 + 12 / 60 }

  it('雪梨星盤跟 astro-seek 一致：星座、宮位、逆行（水星金星木星）、上升、天頂、宮頭', () => {
    const c = natalChart(input)
    expect(c.utc.toISOString()).toBe('1990-01-14T21:30:00.000Z')
    c.planets.forEach((p, i) => {
      expect(p.sign).toBe(want[i][0].split(' ')[0])
      expect(p.house).toBe(want[i][1])
      within1(p.lon, toLon(want[i][0]))
    })
    expect(c.planets.filter((p) => p.retro).map((p) => p.id)).toEqual(['mercury', 'venus', 'jupiter'])
    within1(c.asc!.lon, toLon('水瓶 24°37′'))
    within1(c.mc!.lon, toLon('天蠍 20°13′'))
    ;[[1, '雙魚 18°51′'], [2, '牡羊 17°36′'], [4, '雙子 23°55′'], [5, '巨蟹 25°45′']].forEach(([i, w]) => within1(c.cusps![i as number], toLon(w as string)))
  })

  it('不知道出生時間：用中午算行星，不給上升、天頂、宮位，月亮給一天的範圍', () => {
    const c = natalChart({ ...input, timeKnown: false })
    expect(c.timeKnown).toBe(false)
    expect(c.asc).toBeNull()
    expect(c.mc).toBeNull()
    expect(c.cusps).toBeNull()
    expect(c.planets.every((p) => p.house === null)).toBe(true)
    expect(c.aspects.some((a) => a.a === 'asc' || a.b === 'asc' || a.a === 'mc' || a.b === 'mc')).toBe(false)
    expect(c.utc.toISOString()).toBe('1990-01-15T01:00:00.000Z')
    // 1990-01-15 不是換星座的日子：太陽整天都在摩羯
    expect(c.signRange.sun).toBeUndefined()
    expect(c.planets[0].sign).toBe('摩羯')
    const [a, b] = c.moonRange!
    expect(((b.lon - a.lon + 360) % 360)).toBeGreaterThan(11)
    expect(((b.lon - a.lon + 360) % 360)).toBeLessThan(16)
  })
})

describe('邊界', () => {
  it('分數捨去：29°59.99′ 仍是牡羊 29°59′', () => {
    expect(fmt(position(29.9999))).toBe('牡羊 29°59′')
  })
  it('高緯度（北緯 70°）改用 Porphyry，宮頭仍有 12 個且行星都有宮位', () => {
    const c = natalChart({ y: 1990, m: 6, d: 21, hh: 12, mm: 0, tz: 'Europe/Oslo', lat: 70, lon: 23.7 })
    expect(c.houseSystem).toBe('Porphyry')
    expect(c.cusps!).toHaveLength(12)
    for (const p of c.planets) expect(p.house).toBeGreaterThanOrEqual(1)
  })
})

function toLon(s: string) {
  const SIGNS = ['牡羊', '金牛', '雙子', '巨蟹', '獅子', '處女', '天秤', '天蠍', '射手', '摩羯', '水瓶', '雙魚']
  const [sign, rest] = s.split(' ')
  const [d, m] = rest.replace('′', '').split('°').map(Number)
  return SIGNS.indexOf(sign) * 30 + d + m / 60
}

describe('不知道時間的當天範圍', () => {
  it('月亮範圍的結束點是當天 23:59:59.999（1979-06-30 臺北，隔天 00:00 開始夏令時間）', () => {
    const c = natalChart({ y: 1979, m: 6, d: 30, hh: 0, mm: 0, lat: 25.05, lon: 121.53, tz: 'Asia/Taipei', timeKnown: false })
    // 當天還是 +8，最後一刻 ＝ 15:59:59.999 UT；拿那個時刻自己算月亮位置來比
    const want = natalChart({ y: 1979, m: 6, d: 30, hh: 23, mm: 59, lat: 25.05, lon: 121.53, tz: 'Asia/Taipei' })
    expect(c.moonRange![1].sign).toBe(want.planets[1].sign)
    expect(Math.abs(c.moonRange![1].lon - want.planets[1].lon)).toBeLessThan(0.05) // 差 59 秒，月亮只走約 0.01°
    expect(localToUtc({ y: 1979, m: 6, d: 30, hh: 23, mm: 59, tz: 'Asia/Taipei' }).toISOString()).toBe('1979-06-30T15:59:00.000Z')
  })
})

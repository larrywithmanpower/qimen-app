import { describe, it, expect } from 'vitest'
import { moonHouseFor, moonPhaseOf, retrogradesOf, skyOf, SIGN_IDS } from '../daily'
import { DAILY_MOON_PHASE } from '../cards'
import { spread } from '../wheel'

describe('每日星座運勢規則', () => {
  // 台灣 2026-12-01 中午；astro-seek 星曆 12-01 00:00 UT 月亮處女 5°34′、12-02 處女 19°00′ → 中午約處女 10°
  const sky = skyOf(new Date('2026-12-01T04:00:00Z'))

  it('日期照台灣算；月亮在處女座', () => {
    expect(sky.date).toBe('2026-12-01')
    expect(sky.planets.find((p) => p.id === 'moon')!.sign).toBe('處女')
  })

  it('太陽星座＝第 1 宮：處女座看是第 1 宮、獅子座第 2 宮、天秤座第 12 宮', () => {
    expect(moonHouseFor('virgo', sky)).toBe(1)
    expect(moonHouseFor('leo', sky)).toBe(2)
    expect(moonHouseFor('libra', sky)).toBe(12)
    expect(new Set(SIGN_IDS.map((s) => moonHouseFor(s, sky))).size).toBe(12)
  })

  it('月亮分段：12-01 中午處女 7°多是剛進入（第 1 段）', () => {
    expect(moonPhaseOf(sky)).toBe(1)
  })

  it('連續一年，12 個星座每一天的運勢都跟前一天不同', () => {
    const start = new Date('2026-01-01T04:00:00Z').getTime()
    const cardOf = (t: number) => {
      const k = skyOf(new Date(t))
      return SIGN_IDS.map((s) => DAILY_MOON_PHASE[moonHouseFor(s, k)][moonPhaseOf(k) - 1].id)
    }
    let prev = cardOf(start)
    for (let i = 1; i <= 365; i++) {
      const cur = cardOf(start + i * 86400_000)
      cur.forEach((id, j) => expect(id, `第 ${i} 天 ${SIGN_IDS[j]}`).not.toBe(prev[j]))
      prev = cur
    }
  })

  it('逆行提醒只看水星、金星、火星', () => {
    // 2026-12-01 astro-seek：水星、金星、火星都沒逆行
    expect(retrogradesOf(sky)).toEqual([])
    // 2026-03 水星逆行（2026-02-26～03-20）
    expect(retrogradesOf(skyOf(new Date('2026-03-10T04:00:00Z')))).toContain('mercury')
  })
})

describe('星盤圖行星推開', () => {
  it('距離夠遠的不動', () => {
    expect(spread([10, 100, 200])).toEqual([10, 100, 200])
  })
  it('擠在一起的推開到至少 10°，順序不變', () => {
    const out = spread([300, 301, 302, 303.5, 305])
    const sorted = [...out].sort((a, b) => a - b)
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(9.99)
    expect(out.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]).map((x) => x[1])).toEqual([0, 1, 2, 3, 4])
  })
  it('跨過 0° 的也推得開', () => {
    const out = spread([358, 1])
    const d = ((out[1] - out[0]) + 360) % 360
    expect(d).toBeGreaterThanOrEqual(9.99)
  })
})

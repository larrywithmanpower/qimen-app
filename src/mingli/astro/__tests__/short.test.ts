// 星盤一打開看到的短句：每段有字有依據，依據的位置跟盤面一致
import { describe, expect, it } from 'vitest'
import { natalChart, SIGNS } from '../engine'
import { posText, shortReading } from '../short'

const TPE = { lat: 25.05, lon: 121 + 32 / 60, tz: 'Asia/Taipei' }
const CASES = Array.from({ length: 24 }, (_, i) => ({ y: 1956 + i * 2, m: (i * 5) % 12 + 1, d: (i * 7) % 28 + 1, hh: i, mm: (i * 13) % 60 }))

describe('星盤短句（24 張盤）', () => {
  it.each(CASES)('$y-$m-$d $hh:$mm', (c) => {
    const chart = natalChart({ ...c, ...TPE })
    const r = shortReading(chart)
    expect(r.big.map((x) => x.key)).toEqual(['sun', 'moon', 'asc'])
    expect(r.personal.map((x) => x.key)).toEqual(['mercury', 'venus', 'mars'])
    for (const t of [r.title, r.lead, r.act, r.basis]) expect(t.length).toBeGreaterThan(4)
    for (const x of [...r.big, ...r.personal, ...r.houses, ...r.aspects]) {
      for (const t of [x.title, x.text, x.basis]) {
        expect(t.trim().length, x.key).toBeGreaterThan(0)
        expect(t, x.key).not.toMatch(/undefined|null|NaN/)
      }
    }
    for (const x of [...r.big, ...r.personal].filter((i) => i.key !== 'asc')) {
      const p = chart.planets.find((q) => q.id === x.key)!
      expect(x.basis).toContain(posText(chart, p))
      expect(x.sign).toBe(p.sign)
      expect(SIGNS).toContain(p.sign)
    }
    expect(r.big[2].sign).toBe(chart.asc!.sign)
  })
  it('不知道時間：沒有上升與宮位，月亮不寫單一度數', () => {
    const chart = natalChart({ y: 1990, m: 5, d: 15, hh: 0, mm: 0, ...TPE, timeKnown: false })
    const r = shortReading(chart)
    expect(r.big.map((x) => x.key)).toEqual(['sun', 'moon'])
    expect(r.houses).toEqual([])
    expect(posText(chart, chart.planets.find((p) => p.id === 'moon')!)).toMatch(/°～|或/)
    expect(JSON.stringify(r)).not.toContain('上升')
  })
})

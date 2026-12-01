import { describe, it, expect } from 'vitest'
import { natalChart } from '../engine'
import { natalReading } from '../reading'

const TPE = { lat: 25.05, lon: 121 + 32 / 60, tz: 'Asia/Taipei' }

describe('不知道出生時間的本命盤解說', () => {
  // 1990 春分：UT 03-20 21:19 ＝ 臺北 03-21 05:19，太陽當天從雙魚走進牡羊
  const c = natalChart({ y: 1990, m: 3, d: 21, hh: 0, mm: 0, ...TPE, timeKnown: false })
  const r = natalReading(c)

  it('太陽那天換星座：雙魚、牡羊兩張都附，不只給中午那一個', () => {
    expect(c.signRange.sun!.map((p) => p.sign)).toEqual(['雙魚', '牡羊'])
    const big = r.find((s) => s.key === 'big3')!.items
    expect(big.map((i) => i.title)).toEqual(expect.arrayContaining(['太陽星座要看出生時間', '太陽在雙魚座', '太陽在牡羊座']))
  })

  it('不列月亮的相位、月亮依據不寫度數；沒有上升與落宮', () => {
    const asp = r.find((s) => s.key === 'aspects')?.items ?? []
    expect(asp.some((i) => i.title.includes('月亮'))).toBe(false)
    // 太陽那天換星座，太陽的相位也不列（先確認盤面真的有太陽跟個人行星的相位，測試才有意義）
    expect(c.aspects.some((a) => a.a === 'sun' && ['moon', 'mercury', 'venus', 'mars'].includes(a.b))).toBe(true)
    expect(asp.some((i) => i.title.includes('太陽'))).toBe(false)
    const moon = r.flatMap((s) => s.items).filter((i) => i.key.startsWith('moon'))
    for (const m of moon) expect(m.basis).not.toMatch(/月亮在\S+座 \d+°/)
    expect(r.some((s) => s.key === 'houses')).toBe(false)
    expect(r.flatMap((s) => s.items).some((i) => i.title.includes('上升'))).toBe(false)
  })
})

describe('有出生時間的相位挑選', () => {
  it('只挑日月水金火之間、或它們跟上升的相位，不含外行星與天頂', () => {
    const c = natalChart({ y: 1975, m: 7, d: 1, hh: 12, mm: 0, ...TPE })
    const asp = natalReading(c).find((s) => s.key === 'aspects')!.items
    expect(asp.length).toBeGreaterThan(0)
    for (const i of asp) expect(i.title).not.toMatch(/木星|土星|天王星|海王星|冥王星|天頂/)
  })
})

// 國曆／農曆互換：答案檔由 tests/oracle/lunar_oracle.py 產生（sxtwl 與 lunardate 兩套一致，都不是網站用的 lunar-javascript）
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { leapMonthOf, lunarDays, lunarDayText, lunarMonthText, lunarToSolar, solarToLunar } from '../ui/lunarDate'

const ANSWERS = JSON.parse(readFileSync('tests/oracle/lunar_answers.json', 'utf8')) as { kind: string; y: number; m: number; d: number; leap: boolean; solar: string }[]

describe('農曆換國曆', () => {
  it('組數：共 20 組以上，閏月 5、大小月月底 3、農曆年前後 4', () => {
    const n = (k: string) => ANSWERS.filter((a) => a.kind === k).length
    expect(ANSWERS.length).toBeGreaterThanOrEqual(20)
    expect(n('閏月')).toBeGreaterThanOrEqual(5)
    expect(n('大小月月底')).toBeGreaterThanOrEqual(3)
    expect(n('農曆年前後')).toBeGreaterThanOrEqual(4)
  })
  it.each(ANSWERS)('$kind：農曆 $y/$m/$d（閏 $leap）＝ $solar，換回來也一樣', ({ y, m, d, leap, solar }) => {
    expect(lunarToSolar({ y, m, d, leap })).toBe(solar)
    expect(solarToLunar(solar)).toMatchObject({ y, m, d, leap })
  })
  it('不存在的日子回 null：小月三十、沒有的閏月', () => {
    expect(lunarToSolar({ y: 1996, m: 3, d: 30, leap: false })).toBeNull()
    expect(lunarToSolar({ y: 2024, m: 4, d: 1, leap: true })).toBeNull()
    expect(leapMonthOf(2024)).toBe(0)
    expect(leapMonthOf(2023)).toBe(2)
    expect(lunarDays(2024, 4, true)).toBe(0)
  })
  it('念法', () => {
    expect([1, 10, 11, 20, 21, 29, 30].map(lunarDayText)).toEqual(['初一', '初十', '十一', '二十', '廿一', '廿九', '三十'])
    expect(lunarMonthText(5, true)).toBe('閏五月')
  })
})

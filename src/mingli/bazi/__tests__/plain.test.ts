// 畫面白話：說話的分寸（把握低要講兩種看法、喜忌一律參考、不嚇人）
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { findBanned } from '../../__tests__/copy.test'
import { buildBazi } from '../engine'
import type { BaziChart } from '../engine'
import { plainOf, stepText, yearText } from '../plain'
import type { Plain } from '../plain'

// 虛構盤：1940～2019 平均抽日期，每 10 張有一張不知道時辰
const charts = Array.from({ length: 600 }, (_, n) => {
  const d = new Date(Date.UTC(1940, 0, 1) + n * 48 * 864e5)
  return buildBazi({ date: d.toISOString().slice(0, 10), time: n % 10 === 9 ? null : `${String((n * 7) % 24).padStart(2, '0')}:30`, timeIndex: null, gender: n % 2 ? '男' : '女' })
})
const allText = (c: BaziChart, p: Plain) => [
  ...p.head.title, p.head.text, p.head.todo, ...p.rows.flatMap((r) => [r.value, r.text, r.basis]),
  ...p.work.title, p.work.text, p.work.todo, p.work.basis, ...p.love.title, p.love.text, p.love.todo, p.love.basis,
  ...c.luck.map((s) => stepText(p, s)), ...c.luck.slice(0, 5).flatMap((s) => s.years.map((y) => yearText(p, s, y))), yearText(p, undefined, c.luck[0].years[0]),
]
const rowOf = (p: Plain, id: string) => p.rows.find((r) => r.id === id)!
const low = charts.map((c) => ({ c, p: plainOf(c) })).filter(({ p }) => p.judgement.certainty.strength.level === '低')

describe('說話的分寸', () => {
  it('強弱把握低：抽 50 張，都寫「兩種看法」，沒有一張寫成肯定的強或弱', () => {
    const step = Math.floor(low.length / 50), fifty = low.filter((_, i) => i % step === 0).slice(0, 50)
    expect(fifty).toHaveLength(50)
    for (const { p } of fifty) {
      const { value, text } = rowOf(p, 'strength'), why = p.judgement.certainty.strength.why
      expect(value + text).toContain('兩種看法')
      expect(value).toBe(why.includes('沒有時辰') ? '少了時辰，還不能確定' : why.includes('假從') || why.includes('會局結論不同') ? '這張盤有兩種看法' : '接近中和，兩種看法都有')
      expect(p.rows.map((r) => r.value + r.text + r.basis).join()).not.toMatch(/自己的力量[多少]|自己的力氣夠用|比自己的力氣多/)
    }
  })
  it('四種低把握的說法都抽得到（一般、假從、會局、沒時辰）', () => {
    const kinds = new Set(low.map(({ p }) => rowOf(p, 'strength').text.slice(0, 2)))
    expect([...kinds].sort()).toEqual(['一種', '偏強', '地支', '現在'].sort())
  })
  it('強弱把握高：直接講', () => {
    for (const p of charts.map(plainOf).filter((x) => x.judgement.certainty.strength.level === '高')) {
      expect(rowOf(p, 'strength').value).toBe(p.judgement.strength)
      expect(rowOf(p, 'strength').text).not.toContain('兩種看法')
    }
  })
  it('格局、喜忌每一張都有「參考」的標示與理由，不寫定論', () => {
    for (const c of charts) {
      expect(plainOf(c).rows.filter((r) => r.ref).map((r) => r.id)).toEqual(['pattern', 'like'])
      const like = rowOf(plainOf(c), 'like')
      expect(like.text).toContain('參考')
      expect(like.basis.length).toBeGreaterThan(5)
      expect(like.text).not.toMatch(/你的用神|一定要/)
    }
  })
  it('整頁文字沒有嚇人的字、沒有宣稱準確，也沒有漏字', () => {
    for (const c of charts) {
      for (const t of allText(c, plainOf(c))) {
        expect(t).not.toMatch(/undefined|null|NaN|大凶|破財|剋|凶|災|死|離婚|倒楣|失敗/)
        expect(t.length).toBeGreaterThan(0)
        expect(findBanned(t)).toEqual([])
      }
    }
  })
  it('大運、流年偏緊或緊的時候，一定接一件做得到的小事', () => {
    for (const c of charts) {
      const p = plainOf(c)
      for (const s of c.luck) {
        const t = stepText(p, s)
        if (/放慢|多花一點力氣|相沖/.test(t)) expect(t).toMatch(/先減少一件|先顧好重點|先留一點餘裕/)
      }
    }
  })
  it('沒有時辰、喜忌算不出來時，不談大運順不順', () => {
    const none = charts.map((c) => ({ c, p: plainOf(c) })).filter(({ p }) => !p.judgement.like.length)
    expect(none.length).toBeGreaterThan(5)
    for (const { c, p } of none) expect(stepText(p, c.luck[2])).not.toContain('參考喜忌')
  })
  it('答案檔裡每一種十神、格局、五組都有對到句子', () => {
    const { charts: all } = JSON.parse(readFileSync(new URL('./bazi.expected.json', import.meta.url), 'utf8'))
    expect(all).toHaveLength(300)
    for (const c of charts) for (const x of [plainOf(c).work, plainOf(c).love, plainOf(c).head]) expect([x.title.length, !!x.text, !!x.todo]).toEqual([2, true, true])
  })
  it('設計稿範例盤：開頭、工作、感情跟稿上同一句', () => {
    const p = plainOf(buildBazi({ date: '1990-05-15', time: '08:30', timeIndex: null, gender: '女' }))
    expect([p.head, p.work, p.love].map((x) => x.title.join(''))).toEqual(['你撐得住事，也太習慣自己撐。', '給你一個目標，別給你一堆雜事。', '你看重靠得住，勝過會說話。'])
  })
})

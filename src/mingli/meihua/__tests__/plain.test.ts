// 梅花的白話：64 卦都有、每段附依據、不出現嚇人的字；384 爻的爻辭白話都取得到
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseCardsText } from '../../../../functions/gemini-proxy/cards-text.js'
import { castByNumbers } from '../engine'
import type { MeihuaResult } from '../engine'
import { linePlain, mutualPlain, plainHeadline, plainParagraphs, relationPlain, seasonPlain, tiYongPlain } from '../plain'

const SCARY = /剋|大凶|破財|血光|災|禍|死|undefined|null/

// 報數加時辰才湊得齊：跑遍 8×8 上下卦與 6 個動爻（重複的只留一份）
const seen = new Map<string, MeihuaResult>()
for (let a = 1; a <= 8; a++) for (let b = 1; b <= 8; b++) for (let h = 1; h <= 6; h++) {
  const r = castByNumbers(a, b, { addHour: true, hourZhi: h })
  seen.set(`${r.name}${r.moving}`, r)
}
const ALL = [...seen.values()]

describe('梅花白話', () => {
  it('64 卦、6 個動爻都跑到', () => {
    expect(new Set(ALL.map((r) => r.name)).size).toBe(64)
    expect(ALL).toHaveLength(384)
  })
  it('每卦四段都有字、有依據，依據寫的卦名與八卦都是盤上的；不出現嚇人的字', () => {
    for (const r of ALL) {
      const p = plainParagraphs(r)
      expect(p.map((x) => x.title)).toEqual(['這件事現在的樣子', '過程會遇到什麼', '你能不能掌握', '最後會怎樣'])
      const all = [plainHeadline(r), relationPlain(r), tiYongPlain(r), mutualPlain(r), ...p.flatMap((x) => [x.text, x.basis])]
      for (const t of all) {
        expect(t.length).toBeGreaterThan(3)
        expect(t, `${r.name} 動${r.moving}`).not.toMatch(SCARY)
      }
      expect(p[0].basis).toContain(`本卦${r.name}`)
      expect(p[1].basis).toContain(`互卦${r.mutual.name}`)
      expect(p[2].basis).toContain(`用卦${r.yong}屬${r.yongElement}，體卦${r.ti}屬${r.tiElement}`)
      expect(p[3].basis).toContain(`變卦${r.changed.name}`)
    }
  })
  it('384 爻的爻辭白話都取得到、不出現嚇人的字', () => {
    const cards = parseCardsText(readFileSync('functions/gemini-proxy/cards/meihua.txt', 'utf8'), 'meihua').cards.filter((c) => /爻/.test(c.id))
    expect(cards).toHaveLength(384)
    for (const c of cards) {
      const moving = Number(c.id.split('-')[1])
      const t = linePlain(c.text, moving)
      expect(t.length, c.id).toBeGreaterThan(8)
      expect(t, c.id).not.toMatch(SCARY)
    }
  })
  it('報數起卦沒有季節就不寫季節', () => {
    expect(seasonPlain(castByNumbers(3, 5))).toBeNull()
  })
})

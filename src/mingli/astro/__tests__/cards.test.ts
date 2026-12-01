import { describe, it, expect } from 'vitest'
import { SIGNS } from '../engine'
import { SIGN_CARDS, HOUSE_CARDS, ASPECT_CARDS, DAILY_MOON_PHASE, RETRO_NOTES, type AstroCard } from '../cards'

const all: AstroCard[] = [
  ...Object.values(SIGN_CARDS).flatMap(m => Object.values(m)),
  ...Object.values(HOUSE_CARDS).flatMap(m => Object.values(m)),
  ...Object.values(ASPECT_CARDS),
  ...Object.values(DAILY_MOON_PHASE).flat(),
  ...Object.values(RETRO_NOTES),
]

const BANNED = ['命中注定', '一定會', '災難', '劫數', '注定']
const SIMPLIFIED = [...'们这个为会来时说对过关发与爱动运气实现东经结让话应该难么样点']

describe('西洋占星知識卡', () => {
  it('數量正確', () => {
    expect(Object.keys(SIGN_CARDS)).toHaveLength(6)
    for (const m of Object.values(SIGN_CARDS)) expect(Object.keys(m)).toHaveLength(12)
    expect(Object.keys(HOUSE_CARDS)).toHaveLength(5)
    for (const m of Object.values(HOUSE_CARDS)) expect(Object.keys(m)).toHaveLength(12)
    expect(Object.keys(ASPECT_CARDS)).toHaveLength(5)
    expect(Object.keys(DAILY_MOON_PHASE)).toHaveLength(12)
    expect(Object.keys(RETRO_NOTES)).toHaveLength(3)
    expect(all).toHaveLength(176)
  })

  it('id 不重複', () => {
    expect(new Set(all.map(c => c.id)).size).toBe(all.length)
  })

  it('每張 text 60～110 字，title／source 不空', () => {
    const bad = all.filter(c => [...c.text].length < 60 || [...c.text].length > 110).map(c => `${c.id}:${[...c.text].length}`)
    expect(bad).toEqual([])
    for (const c of all) {
      expect(c.title.trim()).not.toBe('')
      expect(c.source.trim()).not.toBe('')
    }
  })

  it('不含禁用字與簡體字', () => {
    for (const c of all) {
      const s = c.title + c.text + ('tip' in c ? String(c.tip) : '') + ('theme' in c ? String(c.theme) : '')
      for (const w of BANNED) expect(s, `${c.id} 含「${w}」`).not.toContain(w)
      for (const w of SIMPLIFIED) expect(s, `${c.id} 含簡體「${w}」`).not.toContain(w)
    }
  })

  it('星座卡 title 星座跟 key 一致', () => {
    for (const [k, m] of Object.entries(SIGN_CARDS)) {
      for (const s of SIGNS) {
        expect(m[s].title).toContain(`${s}座`)
        expect(m[s].id).toBe(`sign-${k}-${s}`)
      }
    }
  })

  it('落宮卡 title 宮位跟 key 一致', () => {
    for (const [k, m] of Object.entries(HOUSE_CARDS)) {
      for (let h = 1; h <= 12; h++) {
        expect(m[h].title).toMatch(new RegExp(`第 ${h} 宮$`))
        expect(m[h].id).toBe(`house-${k}-${h}`)
      }
    }
  })

  it('相位與逆行 id 規則', () => {
    expect(ASPECT_CARDS['四分'].id).toBe('aspect-四分')
    expect(ASPECT_CARDS['四分'].title).toBe('四分相')
    expect(RETRO_NOTES.mercury.id).toBe('retro-mercury')
    expect(RETRO_NOTES.mercury.title).toBe('水星逆行')
  })
})

describe('每日運勢月亮分段卡', () => {
  const phases = Object.values(DAILY_MOON_PHASE).flat()
  const TITLE = ['月亮剛進入你的', '月亮正走在你的', '月亮準備離開你的']

  it('12 宮各 3 張，id 與 title 對上宮位與分段', () => {
    expect(Object.keys(DAILY_MOON_PHASE)).toHaveLength(12)
    for (let h = 1; h <= 12; h++) {
      const arr = DAILY_MOON_PHASE[h]
      expect(arr).toHaveLength(3)
      arr.forEach((c, j) => {
        expect(c.id).toBe(`daily-moon-${h}-${j + 1}`)
        expect(c.title).toBe(`${TITLE[j]}第 ${h} 宮`)
        expect(c.text).toContain(`第 ${h} 宮`)
        expect(c.source.trim()).not.toBe('')
      })
    }
    expect(phases).toHaveLength(36)
    expect(phases.every(c => all.includes(c))).toBe(true) // 已在 all 裡，id 不重複由上面「id 全部不同」那條檢查
  })

  it('theme 剛好 4 字且 36 個不重複，tip 36 條不重複', () => {
    for (const c of phases) expect([...c.theme], c.id).toHaveLength(4)
    expect(new Set(phases.map(c => c.theme)).size).toBe(36)
    for (const c of phases) expect(c.tip.trim()).not.toBe('')
    expect(new Set(phases.map(c => c.tip)).size).toBe(36)
  })

  it('text 60～110 字', () => {
    const bad = phases.filter(c => [...c.text].length < 60 || [...c.text].length > 110).map(c => `${c.id}:${[...c.text].length}`)
    expect(bad).toEqual([])
  })

  it('不含禁用字與簡體字', () => {
    for (const c of phases) {
      const s = c.title + c.text + c.tip + c.theme
      for (const w of BANNED) expect(s, `${c.id} 含「${w}」`).not.toContain(w)
      for (const w of SIMPLIFIED) expect(s, `${c.id} 含簡體「${w}」`).not.toContain(w)
    }
  })
})

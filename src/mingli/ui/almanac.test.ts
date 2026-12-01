import { describe, it, expect } from 'vitest'
import { almanacOf, trad, ALL_YI_JI } from './almanac'

// 2026-12-01 台灣時間中午。12-01 跟科技紫微網農民曆比對過：農曆十月廿三、沖兔、煞東、宜 21 項全同；
// 忌我們多「入殮」（套件照《協紀辨方書》，喪葬類各家寫法不同）。干支、值神是套件算的
const DAY = new Date('2026-12-01T12:00:00+08:00')

describe('今日黃曆', () => {
  it('2026-12-01：農曆、沖煞、宜跟科技紫微網一致，干支方位值神照套件', () => {
    const a = almanacOf(DAY)
    expect(a.ganzhi).toBe('丙午年 己亥月 己酉日')
    expect(a.lunar).toBe('十月廿三')
    expect(a.chong).toBe('沖兔')
    expect(a.sha).toBe('煞東')
    expect(a.cai).toBe('正北')
    expect(a.xi).toBe('東北')
    expect(a.tianShen).toBe('朱雀')
    expect(a.luck).toBe('黑道')
    expect(a.yi.slice(0, 4)).toEqual(['開市', '納財', '出行', '祭祀'])
    expect(a.ji).toEqual(['移徙', '入宅', '出火', '入殮', '安葬'])
  })

  it('農曆月份照台灣寫法：十一月、十二月（不寫冬月、臘月）；宜的「餘事勿取」拆成備註', () => {
    // 12-22、12-03 跟科技紫微網比對過：十一月十四、沖鼠煞北；十月廿五宜祭祀沐浴出行
    const d22 = almanacOf(new Date('2026-12-22T12:00:00+08:00'))
    expect(d22.lunar).toBe('十一月十四')
    expect(d22.chong).toBe('沖鼠')
    expect(d22.sha).toBe('煞北')
    expect(almanacOf(new Date('2027-01-20T12:00:00+08:00')).lunar).toMatch(/^十二月/)
    const d3 = almanacOf(new Date('2026-12-03T12:00:00+08:00'))
    expect(d3.yi).toEqual(['祭祀', '沐浴', '出行'])
    expect(d3.yiNote).toBe('餘事勿取')
  })

  it('十二建星（印章上的字）：12-01 開、12-02 閉、12-03 建、12-08 定、12-22 破；一整年都是繁體的十二個字', () => {
    const z = (d: string) => almanacOf(new Date(`${d}T12:00:00+08:00`)).zhiXing
    expect(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-08', '2026-12-22'].map(z)).toEqual(['開', '閉', '建', '定', '破'])
    const start = new Date('2026-01-01T12:00:00+08:00').getTime()
    const all = new Set(Array.from({ length: 365 }, (_, i) => almanacOf(new Date(start + i * 86400000)).zhiXing))
    expect([...all].sort()).toEqual([...'建除滿平定執破危成收開閉'].sort())
  })

  it('跨日照台灣日期算：台灣 12/1 00:30 還是 12/1', () => {
    expect(almanacOf(new Date('2026-11-30T16:30:00Z')).lunar).toBe('十月廿三')
  })

  it('套件 142 個宜忌詞全部轉成繁體，沒有漏掉的簡體字', () => {
    // 這些字在簡體與繁體寫法不同；轉完後一個都不能剩
    const SIMPLIFIED = '开绘齐斋庙谢订纳问归宁帐进坟启钻寿殓门动竖坏补盖厕仓涂桥筑扫饰墙马挂财买车产雇佣货机经络酝酿铸种渔网养习艺学发见贵针头猎会亲医词讼库疗诸馀丧断蚁无东龙匮陈黄'
    const out = ALL_YI_JI.map(trad).join('')
    expect([...out].filter((c) => SIMPLIFIED.includes(c))).toEqual([])
    expect(trad('开市纳财')).toBe('開市納財')
  })

  it('一整年每天都算得出來：宜、忌至少一項，方位與值神都是繁體', () => {
    const start = new Date('2026-01-01T12:00:00+08:00').getTime()
    for (let i = 0; i < 365; i++) {
      const a = almanacOf(new Date(start + i * 86400000))
      expect(a.yi.length + a.ji.length).toBeGreaterThan(0)
      expect(`${a.cai}${a.xi}${a.sha}${a.tianShen}${a.lunar}`).not.toMatch(/[东龙匮陈腊黄]/)
    }
  })
})

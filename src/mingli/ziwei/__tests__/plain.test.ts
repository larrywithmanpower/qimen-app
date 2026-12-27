// 紫微不叫 AI 的白話：30 張不同的盤，每段有字有依據、依據講到的星與宮都在盤上，並用跟 AI 同一套的盤面核對再查一次
import { describe, expect, it } from 'vitest'
import { chartProblems } from '../../../../functions/gemini-proxy/consistency.js'
import { ziweiFacts } from '../../ai'
import type { AiFocus } from '../../ai'
import { buildChart, horoscope } from '../engine'
import type { Gender, ZiweiFacts } from '../engine'
import { periodWord } from '../ui/readout'
import { plainDecade, plainPeriod, plainReading } from '../ui/plain'

// 虛構生辰：年份、月份、時辰、性別錯開，30 張盤都不同
const CASES = Array.from({ length: 30 }, (_, i) => ({
  solarDate: `${1950 + i * 2}-${String((i * 5 + Math.floor(i / 12)) % 12 + 1).padStart(2, '0')}-${String((i * 11) % 28 + 1).padStart(2, '0')}`,
  timeIndex: i % 13,
  gender: (i % 2 ? '男' : '女') as Gender,
}))
const QUERY = '2026-12-22'
const STAR_NAMES = ['紫微', '天機', '太陽', '武曲', '天同', '廉貞', '天府', '太陰', '貪狼', '巨門', '天相', '天梁', '七殺', '破軍', '左輔', '右弼', '天魁', '天鉞', '文昌', '文曲', '擎羊', '陀羅', '火星', '鈴星', '地空', '地劫', '祿存', '天馬']
const PALACES = ['命', '兄弟', '夫妻', '子女', '財帛', '疾厄', '遷移', '僕役', '交友', '官祿', '田宅', '福德', '父母']

function blocks(c: (typeof CASES)[number]) {
  const facts = buildChart(c)
  const hs = horoscope(c, QUERY)
  const r = plainReading(facts)
  const list: { name: string; focus: AiFocus; texts: string[]; basis: string }[] = [
    ...(['self', 'job', 'love'] as const).map((k) => ({ name: k, focus: 'natal' as const, texts: [r[k].title, r[k].lead, r[k].act], basis: r[k].basis })),
    ...[['decadal', plainDecade(facts, hs, periodWord('decadal', true))] as const, ...(['yearly', 'monthly', 'daily'] as const).map((k) => [k, plainPeriod(facts, hs[k], periodWord(k, true))] as const)]
      .map(([k, p]) => ({ name: k, focus: k as AiFocus, texts: [p.label, p.text], basis: p.basis })),
  ]
  return { facts, hs, list }
}

// 星在哪一宮：依據裡「星名」一定要是盤上那一宮（或對宮）真的有的星
const starsAt = (facts: ZiweiFacts, branch: string) => {
  const p = facts.palaces.find((x) => x.branch === branch)!
  return [...p.majorStars, ...p.minorStars]
}

describe('紫微規則白話（30 張盤）', () => {
  it('30 張盤真的不同', () => {
    expect(new Set(CASES.map((c) => { const f = buildChart(c); return f.palaces.map((p) => p.branch + p.name + [...p.majorStars, ...p.minorStars].map((s) => s.name + (s.mutagen ?? ''))).join('|') })).size).toBe(30)
  })
  it.each(CASES.map((c) => [`${c.solarDate} 時辰${c.timeIndex} ${c.gender}`, c] as const))('%s', (_n, c) => {
    const { facts, hs, list } = blocks(c)
    expect(list).toHaveLength(7) // 一句話、工作、感情，加十年、今年、這個月、今天
    for (const b of list) {
      for (const t of [...b.texts, b.basis]) {
        expect(t.trim().length, `${b.name} 空白`).toBeGreaterThan(0)
        expect(t, b.name).not.toMatch(/undefined|null|NaN|剋|大凶|破財|血光/)
      }
      // 1. 「在X」是那一宮實際的地支
      const branch = /在(.)[，；]/.exec(`${b.basis}，`)![1]
      if (b.focus === 'natal') {
        const palace = { self: '命宮', job: '官祿', love: '夫妻' }[b.name as 'self' | 'job' | 'love']
        expect(facts.palaces.find((p) => p.name === palace)!.branch).toBe(branch)
        expect(b.basis.startsWith(palace)).toBe(true)
      } else expect(hs[b.focus as 'decadal'].soulBranch).toBe(branch)
      // 2. 提到的星：在那一宮、對宮，或是那一層四化的星
      const opposite = '子丑寅卯辰巳午未申酉戌亥'[('子丑寅卯辰巳午未申酉戌亥'.indexOf(branch) + 6) % 12]
      const ok = new Set([...starsAt(facts, branch), ...starsAt(facts, opposite)].map((s) => s.name))
      if (b.focus !== 'natal') hs[b.focus as 'yearly'].mutagens.filter((m) => m.branch === branch).forEach((m) => ok.add(m.star))
      for (const s of STAR_NAMES) if (b.basis.includes(s)) expect(ok.has(s), `${b.name}：${b.basis} 的 ${s}`).toBe(true)
      // 3. 提到的宮：真的在盤上
      for (const m of b.basis.matchAll(/([\u4e00-\u9fff]{1,2})宮/g)) {
        const name = m[1]
        if (/[對命年月日一]$/.test(name)) continue
        expect(PALACES.some((p) => name.endsWith(p)), `${b.basis} 的 ${name}宮`).toBe(true)
      }
      // 4. AI 解讀用的同一套盤面核對（依據寫「命宮在子，」，補成「命宮在子宮，」才符合核對的句型）
      const aiFacts = ziweiFacts(facts, b.focus === 'natal' ? undefined : hs, b.focus)
      const text = [...b.texts, b.basis.replace(/在([子丑寅卯辰巳午未申酉戌亥])(?=[，；]|$)/g, '在$1宮')].join('\n')
      expect(chartProblems('ziwei', aiFacts, text), text).toEqual([])
    }
  })
  it('核對真的有作用：地支寫錯會被抓到', () => {
    const { facts, list } = blocks(CASES[0])
    const self = list[0]
    const wrong = self.basis.replace(/在(.)，/, (_m, b) => `在${b === '子' ? '丑' : '子'}宮，`)
    expect(chartProblems('ziwei', ziweiFacts(facts), wrong).length).toBeGreaterThan(0)
  })
})

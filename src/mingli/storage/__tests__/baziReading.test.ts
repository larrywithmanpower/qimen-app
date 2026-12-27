import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => new Map<string, unknown>())
const broken = vi.hoisted(() => ({ on: false }))
vi.mock('idb-keyval', () => {
  const guard = () => { if (broken.on) throw new Error('denied') }
  return {
    get: async (k: string) => { guard(); return structuredClone(db.get(k)) },
    set: async (k: string, v: unknown) => { guard(); db.set(k, structuredClone(v)) },
    del: async (k: string) => { guard(); db.delete(k) },
    delMany: async (ks: string[]) => { guard(); ks.forEach((k) => db.delete(k)) },
    getMany: async (ks: string[]) => { guard(); return ks.map((k) => structuredClone(db.get(k))) },
    keys: async () => { guard(); return [...db.keys()] },
    createStore: () => undefined,
  }
})

import type { AiReading, ThreadEntry } from '../../ai'
import { birthKey, clearReadings, findReading, loadReadings, readingKey, saveReading, wipeCount } from '../baziReading'
import { clearPerson, updatePerson } from '../birth'

const PERSON = { date: '1990-05-15', clock: '08:30', timeIndex: 4, gender: '女', cityId: null } as const
const birth = birthKey(PERSON)
const of = (over = {}) => ({ birth, topic: '工作', luck: '丁丑', year: '丙午', context: undefined as string | undefined, ...over })
const reading = (verdict: string) => ({ verdict, tone: '平', paragraphs: [], prediction: { claim: 'x', dueDate: '2099-01-01' } }) as unknown as AiReading
const saved = (verdict: string, at = 1) => ({ at, reading: reading(verdict), followups: [] as ThreadEntry[] })
beforeEach(() => { db.clear(); broken.on = false })

describe('八字解讀存在裝置上', () => {
  it('生辰、主題、大運、年份、近況任何一個不同就是不同份', () => {
    const base = readingKey(of())
    const others = [of({ topic: '錢' }), of({ luck: '丙子' }), of({ luck: '' }), of({ year: '丁未' }), of({ context: '剛換工作' }), of({ birth: birthKey({ ...PERSON, clock: '08:31' }) }), of({ birth: birthKey({ ...PERSON, gender: '男' }) }), of({ birth: birthKey({ ...PERSON, clock: 'unknown', timeIndex: 'unknown' }) })]
    expect(new Set([base, ...others.map(readingKey)]).size).toBe(others.length + 1)
    expect(readingKey(of())).toBe(base)
  })
  it('近況不寫進 key，換一個字雜湊就不同', () => {
    const k = readingKey(of({ context: '剛換工作' }))
    expect(k).not.toContain('換')
    expect(readingKey(of({ context: '剛換工作了' }))).not.toBe(k)
  })
  it('近況空白找最近一次；有寫近況只認同一段', async () => {
    const a = of({ context: '甲' }), b = of({ context: '乙' })
    await saveReading(readingKey(a), saved('甲的', 5), wipeCount())
    await saveReading(readingKey(b), saved('乙的', 9), wipeCount())
    await saveReading(readingKey(of()), saved('空白的', 2), wipeCount())
    await saveReading(readingKey(of({ topic: '錢' })), saved('錢的', 99), wipeCount())
    const all = await loadReadings(birth)
    expect(findReading(all, of())).toBe(readingKey(b))
    expect(findReading(all, a)).toBe(readingKey(a))
    expect(findReading(all, of({ context: '丙' }))).toBeNull()
    expect(findReading(all, of({ topic: '感情' }))).toBeNull()
  })
  it('只讀得到同一份生辰的；格式壞掉的當作沒有', async () => {
    await saveReading(readingKey(of()), saved('我的'), wipeCount())
    await saveReading(readingKey(of({ birth: birthKey({ ...PERSON, date: '1941-01-01' }) })), saved('別人的'), wipeCount())
    db.set(readingKey(of({ topic: '錢' })), { at: 1, reading: null })
    expect(Object.values(await loadReadings(birth)).map((s) => s.reading.verdict)).toEqual(['我的'])
  })
  it('刪除生日：解讀與追問全部刪掉，刪除前就在等的回答不會寫回來；紫微的對話不歸這裡管', async () => {
    await updatePerson(PERSON)
    await saveReading(readingKey(of()), saved('甲'), wipeCount())
    await saveReading(readingKey(of({ birth: birthKey({ ...PERSON, date: '1941-01-01' }) })), saved('改生日之前的'), wipeCount())
    db.set('ml-records', [1])
    const before = wipeCount()
    await clearPerson()
    expect([...db.keys()]).toEqual(['ml-records'])
    expect(await saveReading(readingKey(of()), saved('晚到的'), before)).toBe(false)
    expect([...db.keys()]).toEqual(['ml-records'])
  })
  it('IndexedDB 不能用：讀到空的、存和清都不丟錯，存的結果這次還能用', async () => {
    broken.on = true
    expect(await loadReadings(birth)).toEqual({})
    expect(await saveReading(readingKey(of()), saved('甲'), wipeCount())).toBe(true)
    await expect(clearReadings()).resolves.toBeUndefined()
  })
})

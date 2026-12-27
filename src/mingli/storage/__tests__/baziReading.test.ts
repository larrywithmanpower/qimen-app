import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => new Map<string, unknown>())
const broken = vi.hoisted(() => ({ on: false }))
vi.mock('idb-keyval', () => {
  const guard = () => { if (broken.on) throw new Error('denied') }
  // 只做到這裡用得到的部分：transaction 一筆一筆照順序做完，中間不會插進別人的
  let queue: Promise<unknown> = Promise.resolve()
  const createStore = () => (_mode: string, cb: (s: unknown) => unknown) => {
    guard()
    const job = queue.then(() => {
      const todo: (() => void)[] = []
      const ask = (read: () => unknown) => { const r: { result?: unknown; onsuccess?: () => void } = {}; todo.push(() => { r.result = read(); r.onsuccess?.() }); return r }
      const s = { transaction: null, get: (k: string) => ask(() => structuredClone(db.get(k))), getAllKeys: () => ask(() => [...db.keys()]), put: (v: unknown, k: string) => { db.set(k, structuredClone(v)) }, delete: (k: string) => { db.delete(k) } }
      cb(s)
      while (todo.length) todo.shift()!()
    })
    queue = job.catch(() => {})
    return job
  }
  return {
    promisifyRequest: async () => {},
    get: async (k: string) => { guard(); return structuredClone(db.get(k)) },
    set: async (k: string, v: unknown) => { guard(); db.set(k, structuredClone(v)) },
    del: async (k: string) => { guard(); db.delete(k) },
    delMany: async (ks: string[]) => { guard(); ks.forEach((k) => db.delete(k)) },
    getMany: async (ks: string[]) => { guard(); return ks.map((k) => structuredClone(db.get(k))) },
    keys: async () => { guard(); return [...db.keys()] },
    createStore,
  }
})

import type { AiReading, ThreadEntry } from '../../ai'
import { addFollowup, birthKey, clearFollowups, clearReadings, findReading, loadReadings, pageMark, readingKey, renewMark, saveReading } from '../baziReading'
import { clearPerson, updatePerson } from '../birth'

const PERSON = { date: '1990-05-15', clock: '08:30', timeIndex: 4, gender: '女', cityId: null } as const
const birth = birthKey(PERSON)
const of = (over = {}) => ({ birth, topic: '工作', luck: '丁丑', year: '丙午', context: undefined as string | undefined, ...over })
const reading = (verdict: string) => ({ verdict, tone: '平', paragraphs: [], prediction: { claim: 'x', dueDate: '2099-01-01' } }) as unknown as AiReading
const saved = (verdict: string, at = 1) => ({ at, reading: reading(verdict), followups: [] as ThreadEntry[] })
beforeEach(async () => { db.clear(); broken.on = false; await renewMark() })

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
    await saveReading(readingKey(a), saved('甲的', 5), await pageMark())
    await saveReading(readingKey(b), saved('乙的', 9), await pageMark())
    await saveReading(readingKey(of()), saved('空白的', 2), await pageMark())
    await saveReading(readingKey(of({ topic: '錢' })), saved('錢的', 99), await pageMark())
    const all = await loadReadings(birth)
    expect(findReading(all, of())).toBe(readingKey(b))
    expect(findReading(all, a)).toBe(readingKey(a))
    expect(findReading(all, of({ context: '丙' }))).toBeNull()
    expect(findReading(all, of({ topic: '感情' }))).toBeNull()
  })
  it('只讀得到同一份生辰的；格式壞掉的當作沒有', async () => {
    await saveReading(readingKey(of()), saved('我的'), await pageMark())
    await saveReading(readingKey(of({ birth: birthKey({ ...PERSON, date: '1941-01-01' }) })), saved('別人的'), await pageMark())
    db.set(readingKey(of({ topic: '錢' })), { at: 1, reading: null })
    expect(Object.values(await loadReadings(birth)).map((s) => s.reading.verdict)).toEqual(['我的'])
  })
  const mine = () => [...db.keys()].filter((k) => k.startsWith('ml-bazi-ai:'))
  it('刪除生日：解讀與追問全部刪掉，刪除前就在等的回答不會寫回來；別的資料不動', async () => {
    await updatePerson(PERSON)
    await saveReading(readingKey(of()), saved('甲'), await pageMark())
    await saveReading(readingKey(of({ birth: birthKey({ ...PERSON, date: '1941-01-01' }) })), saved('改生日之前的'), await pageMark())
    db.set('ml-records', [1])
    const before = await pageMark()
    expect(mine()).toHaveLength(2)
    await clearPerson()
    expect([...db.keys()].sort()).toEqual(['ml-bazi-wiped', 'ml-records'])
    expect(String(db.get('ml-bazi-wiped'))).not.toContain('1990')
    await saveReading(readingKey(of()), saved('晚到的'), before)
    expect(mine()).toEqual([])
    // 重新填了生日之後照常存
    await updatePerson(PERSON)
    await saveReading(readingKey(of()), saved('新的'), await pageMark())
    expect(mine()).toHaveLength(1)
  })
  it('別的分頁刪掉的：這個分頁之前讀到的記號作廢，重新讀生辰才換新的', async () => {
    await renewMark()
    db.set('ml-bazi-wiped', '別的分頁按的')
    await saveReading(readingKey(of()), saved('甲'), await pageMark())
    expect(mine()).toEqual([])
    await renewMark()
    await saveReading(readingKey(of()), saved('甲'), await pageMark())
    expect(mine()).toHaveLength(1)
  })
  it('新的寫好時，把畫面上那一份（近況不同）換掉；那份已經被別的分頁換過就留著；刪除過的一筆都不寫', async () => {
    const a = readingKey(of({ context: '剛搬家' })), b = readingKey(of())
    await saveReading(a, saved('舊的', 1), await pageMark())
    await saveReading(b, saved('新的', 2), await pageMark(), { key: a, at: 1 })
    expect(mine()).toEqual([b])
    await saveReading(a, saved('別的分頁寫的', 3), await pageMark())
    await saveReading(b, saved('再新的', 4), await pageMark(), { key: a, at: 1 })
    expect(mine().sort()).toEqual([a, b].sort())
    const before = await pageMark()
    await clearPerson()
    await saveReading(b, saved('晚到的', 5), before, { key: a, at: 3 })
    expect(mine()).toEqual([])
  })
  const fu = (q: string) => ({ type: 'followup', q, layer: 'natal', date: '', result: { action: 'refuse', text: 'x' } }) as unknown as ThreadEntry
  const asked = (k: string) => (db.get(k) as { followups: ThreadEntry[] }).followups.map((e) => e.q)
  it('追問接在資料庫現有的後面：兩個分頁各問各的都留著；清除是整串拿掉', async () => {
    const k = readingKey(of())
    await saveReading(k, saved('甲', 1), await pageMark())
    const [, second] = await Promise.all([addFollowup(k, 1, fu('一')), addFollowup(k, 1, fu('二'))])
    expect(asked(k)).toEqual(['一', '二'])
    expect(second?.map((e) => e.q)).toEqual(['一', '二'])
    await clearFollowups(k, 1)
    expect(asked(k)).toEqual([])
    await addFollowup(k, 1, fu('三'))
    expect(asked(k)).toEqual(['三'])
  })
  it('追問只寫進同一份解讀：重新解讀過或刪掉了就不寫', async () => {
    const k = readingKey(of())
    await saveReading(k, saved('新的', 2), await pageMark())
    expect(await addFollowup(k, 1, fu('問'))).toBeNull()
    await addFollowup(k, 2, fu('新的追問'))
    await clearFollowups(k, 1)
    expect(db.get(k)).toMatchObject({ at: 2, reading: { verdict: '新的' } })
    expect(asked(k)).toEqual(['新的追問'])
    db.delete(k)
    expect(await addFollowup(k, 2, fu('問'))).toBeNull()
    expect(db.has(k)).toBe(false)
  })
  it('IndexedDB 不能用：讀到空的、存和清都不丟錯', async () => {
    broken.on = true
    expect(await loadReadings(birth)).toEqual({})
    await expect(saveReading(readingKey(of()), saved('甲'), await pageMark())).resolves.toBeUndefined()
    await expect(addFollowup(readingKey(of()), 1, fu('問'))).resolves.toBeNull()
    await expect(clearFollowups(readingKey(of()), 1)).resolves.toBeNull()
    await expect(clearReadings()).resolves.toBeUndefined()
  })
})

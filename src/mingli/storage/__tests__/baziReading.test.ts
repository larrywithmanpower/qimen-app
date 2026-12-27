import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('idb-keyval', async () => (await import('./fakeDb')).fakeIdb())

import type { AiReading, ThreadEntry } from '../../ai'
import { addFollowup, birthKey, clearFollowups, findReading, loadReadings, readingKey, saveReading } from '../baziReading'
import { clearPerson, updatePerson } from '../birth'
import { addEntry, clearThread, threadKey } from '../followup'
import { pageMark, renewMark, wipeSaved } from '../wipe'
import { broken, db } from './fakeDb'

const PERSON = { date: '1990-05-15', clock: '08:30', timeIndex: 4, gender: '女', cityId: null } as const
const birth = birthKey(PERSON)
const of = (over = {}) => ({ birth, topic: '工作', luck: '丁丑', year: '丙午', context: undefined as string | undefined, ...over })
const reading = (verdict: string) => ({ verdict, tone: '平', paragraphs: [], prediction: { claim: 'x', dueDate: '2099-01-01' } }) as unknown as AiReading
const saved = (verdict: string, at = 1) => ({ at, reading: reading(verdict), followups: [] as ThreadEntry[] })
beforeEach(async () => { db.clear(); broken.on = false; broken.del = false; broken.put = 0; await renewMark() })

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
  it('近況空白先找空白那份，沒有才找最近一次；有寫近況只認同一段', async () => {
    const a = of({ context: '甲' }), b = of({ context: '乙' })
    await saveReading(readingKey(a), saved('甲的', 5), await pageMark())
    await saveReading(readingKey(b), saved('乙的', 9), await pageMark())
    await saveReading(readingKey(of()), saved('空白的', 2), await pageMark())
    await saveReading(readingKey(of({ topic: '錢' })), saved('錢的', 99), await pageMark())
    const all = await loadReadings(birth)
    expect(findReading(all, of())).toBe(readingKey(of()))
    delete all[readingKey(of())]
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
  it('IndexedDB 不能用：讀到空的、存不丟錯；本來就沒存東西，清除、刪除都算成功', async () => {
    broken.on = true
    expect(await loadReadings(birth)).toEqual({})
    await expect(saveReading(readingKey(of()), saved('甲'), await pageMark())).resolves.toBeUndefined()
    await expect(addFollowup(readingKey(of()), 1, fu('問'))).resolves.toBeNull()
    await expect(clearFollowups(readingKey(of()), 1)).resolves.toBe(true)
    await expect(clearThread(threadKey('1990-05-15', 4, '女'))).resolves.toBe(true)
    await expect(wipeSaved()).resolves.toBe(true)
  })
  it('讀得到但清不掉：回報沒清成功，存的還在；好了再清就沒了', async () => {
    const k = readingKey(of()), t = threadKey('1990-05-15', 4, '女')
    await saveReading(k, saved('甲', 1), await pageMark())
    await addFollowup(k, 1, fu('問'))
    db.set(t, [fu('問')])
    broken.put = 1 // 八字清除是改寫那一份
    broken.del = true
    expect([await clearFollowups(k, 1), await clearThread(t)]).toEqual([false, false])
    expect(asked(k)).toEqual(['問'])
    expect(db.has(t)).toBe(true)
    broken.del = false
    expect([await clearFollowups(k, 1), await clearThread(t)]).toEqual([true, true])
    expect(asked(k)).toEqual([])
    expect(db.has(t)).toBe(false)
  })
})

describe('紫微的對話', () => {
  const rd = (q: string) => ({ type: 'reading', q, layer: 'natal', date: '', reading: reading(q) }) as ThreadEntry
  const fu = (q: string) => ({ type: 'followup', q, layer: 'natal', date: '', result: { action: 'refuse', text: 'x' } }) as ThreadEntry
  const threads = () => [...db.keys()].filter((k) => k.startsWith('ml-followup:'))
  it('刪除生日：改生日之前那幾串也一起清掉，別的資料不動', async () => {
    const mark = await pageMark()
    for (const d of ['1990-05-15', '1941-01-01']) for (const t of [0, 4]) await addEntry(threadKey(d, t, '女'), rd('甲'), mark)
    db.set('ml-other', 1)
    await updatePerson({ ...PERSON, date: '1941-01-01' })
    expect(threads()).toHaveLength(4)
    await clearPerson()
    expect(threads()).toEqual([])
    expect(db.get('ml-other')).toBe(1)
  })
  it('刪過生日之後，舊的分頁不能再寫；重新讀過生辰就可以', async () => {
    const k = threadKey('1990-05-15', 4, '女'), old = await pageMark()
    await addEntry(k, rd('甲'), old)
    await clearPerson()
    expect(await addEntry(k, rd('乙'), old)).toBeNull()
    expect(threads()).toEqual([])
    expect(await addEntry(k, rd('丙'), await renewMark())).toHaveLength(1)
  })
  it('兩個分頁各問各的都留著；整串在別的分頁清掉了，追問不寫、新的解讀照寫', async () => {
    const k = threadKey('1990-05-15', 4, '女'), mark = await pageMark()
    await addEntry(k, rd('甲'), mark)
    await Promise.all([addEntry(k, fu('一'), mark), addEntry(k, fu('二'), mark)])
    expect((db.get(k) as ThreadEntry[]).map((e) => e.q)).toEqual(['甲', '一', '二'])
    db.delete(k)
    expect(await addEntry(k, fu('三'), mark)).toBeNull()
    expect(db.has(k)).toBe(false)
    expect(await addEntry(k, rd('乙'), mark)).toHaveLength(1)
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('idb-keyval', async () => (await import('./fakeDb')).fakeIdb())

import type { ThreadEntry } from '../../ai'
import { addEntry, clearThread, threadKey } from '../followup'
import { ThreadBook } from '../threadBook'
import { renewMark } from '../wipe'
import { broken, db } from './fakeDb'

const rd = (q: string) => ({ type: 'reading', q, layer: 'natal', date: '2026-06-01', reading: {} }) as unknown as ThreadEntry
const fu = (q: string) => ({ type: 'followup', q, layer: 'natal', date: '2026-06-01', result: {} }) as unknown as ThreadEntry
const KEY = threadKey('1990-05-15', 4, '女')
const names = (es: unknown) => (es as ThreadEntry[] | undefined)?.map((e) => e.q)
const open = async () => {
  const mark = await renewMark()
  return new ThreadBook([], (list) => addEntry(KEY, list, mark), () => clearThread(KEY))
}
beforeEach(() => { db.clear(); broken.on = false; broken.put = 0; broken.del = false })

describe('一串對話：畫面、記憶體、裝置說的一樣', () => {
  it('存失敗的那則留著，下一則存成功時照先後一起補存', async () => {
    const book = await open()
    await book.add(rd('解讀'))
    broken.put = 1
    await book.add(fu('一'))
    expect([names(book.list), names(db.get(KEY))]).toEqual([['解讀', '一'], ['解讀']])
    await book.add(fu('二'))
    expect([names(book.list), names(db.get(KEY))]).toEqual([['解讀', '一', '二'], ['解讀', '一', '二']])
    // 補存過的不會再存一次
    await book.add(fu('三'))
    expect(names(db.get(KEY))).toEqual(['解讀', '一', '二', '三'])
  })
  it('連解讀都沒存進去：下一則一起補上；別的分頁問的也留著', async () => {
    const book = await open()
    broken.put = 1
    await book.add(rd('解讀'))
    db.set(KEY, [rd('別頁')])
    await book.add(fu('一'))
    expect(names(book.list)).toEqual(['別頁', '解讀', '一'])
    expect(names(db.get(KEY))).toEqual(['別頁', '解讀', '一'])
  })
  it('兩則同時存、第一則失敗：不重複也不漏', async () => {
    const book = await open()
    broken.put = 1
    await Promise.all([book.add(rd('甲')), book.add(fu('乙')), book.add(fu('丙'))])
    expect(names(book.list)).toEqual(['甲', '乙', '丙'])
    expect(names(db.get(KEY))).toEqual(['甲', '乙', '丙'])
  })
  it('沒清成功：一則都不少，正在存的那則也在；再清一次就都沒了，沒存進去的也不會又補存', async () => {
    const book = await open()
    await book.add(rd('解讀'))
    broken.put = 1
    broken.del = true
    const [, ok] = await Promise.all([book.add(fu('一')), book.clear()])
    expect(ok).toBe(false)
    expect(names(book.list)).toEqual(['解讀', '一'])
    broken.del = false
    expect(await book.clear()).toBe(true)
    expect([book.list, db.has(KEY)]).toEqual([[], false])
    await book.add(rd('新的'))
    expect(names(db.get(KEY))).toEqual(['新的'])
  })
  it('裝置完全不能存：照樣留在這一頁，清除算成功', async () => {
    broken.on = true
    const book = await open()
    await book.add(rd('解讀')); await book.add(fu('一'))
    expect(names(book.list)).toEqual(['解讀', '一'])
    expect(await book.clear()).toBe(true)
    expect(book.list).toEqual([])
  })
})

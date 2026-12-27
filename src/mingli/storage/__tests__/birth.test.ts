import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('idb-keyval', async () => (await import('./fakeDb')).fakeIdb())

import { broken, db } from './fakeDb'
import { choosePerson, clearPerson, loadPerson, mergeLegacy, mergePerson, natalBirthOf, personText, updatePerson, ziweiBirthOf } from '../birth'
import { addEntry } from '../followup'
import { WIPED, onWipe, pageMark, renewMark } from '../wipe'

const BIRTH = { solarDate: '1990-05-15', timeIndex: 4, gender: '女' }
const NATAL = { date: '1990-05-15', time: '08:30', cityId: 'taipei' }

describe('舊資料合併', () => {
  it('都沒有 → 空', () => {
    expect(mergeLegacy(undefined, undefined)).toEqual({ current: null, others: [], undecided: false })
  })
  it('只有紫微：日期、時辰、性別都在，幾點幾分與出生地還沒問', () => {
    const { current } = mergeLegacy(BIRTH, undefined)
    expect(current).toEqual({ date: '1990-05-15', clock: null, timeIndex: 4, gender: '女', cityId: null })
    expect(ziweiBirthOf(current!)).toEqual(BIRTH)
    expect(natalBirthOf(current!)).toBeNull()
  })
  it('只有星盤：日期、時間、出生地都在，性別還沒問', () => {
    const { current } = mergeLegacy(undefined, NATAL)
    expect(current).toEqual({ date: '1990-05-15', clock: '08:30', timeIndex: 4, gender: null, cityId: 'taipei' })
    expect(natalBirthOf(current!)).toEqual(NATAL)
    expect(ziweiBirthOf(current!)).toBeNull()
  })
  it('兩邊同一個人 → 合成一份，兩邊原本的資料都還原得出來', () => {
    const s = mergeLegacy(BIRTH, NATAL)
    expect(s.undecided).toBe(false)
    expect(ziweiBirthOf(s.current!)).toEqual(BIRTH)
    expect(natalBirthOf(s.current!)).toEqual(NATAL)
  })
  it('一邊不知道時間 → 用知道的那邊', () => {
    expect(mergeLegacy({ ...BIRTH, timeIndex: null }, NATAL).current).toMatchObject({ clock: '08:30', timeIndex: 4 })
    expect(mergeLegacy(BIRTH, { ...NATAL, time: null }).current).toMatchObject({ clock: 'unknown', timeIndex: 4 })
  })
  it.each([
    ['日期不同', { ...NATAL, date: '1975-07-01' }],
    ['時辰衝突', { ...NATAL, time: '14:20' }],
  ])('%s → 請使用者選，兩份都留', (_, natal) => {
    const s = mergeLegacy(BIRTH, natal)
    expect(s.undecided).toBe(true)
    expect(ziweiBirthOf(s.current!)).toEqual(BIRTH)
    expect(natalBirthOf(s.others[0])).toEqual(natal)
  })
  it('壞資料當作沒有，不影響另一筆', () => {
    expect(mergeLegacy({ solarDate: 'x' }, NATAL).current).toMatchObject({ clock: '08:30' })
    expect(mergeLegacy(BIRTH, { date: '1990-05-15', time: '99:99' }).current).toMatchObject({ gender: '女' })
  })
})

describe('填一欄、併一欄', () => {
  const full = { date: '1990-05-15', clock: '08:30', timeIndex: 4, gender: '女' as const, cityId: 'taipei' }
  it('同一天只補欄位，其他不動', () => {
    expect(mergePerson(full, { date: full.date, gender: '男' })).toEqual({ ...full, gender: '男' })
  })
  it('改了日期 → 這次沒填的欄位清掉，不混到別人的', () => {
    expect(mergePerson(full, { date: '1991-01-01', gender: '男' })).toEqual({ date: '1991-01-01', clock: null, timeIndex: null, gender: '男', cityId: null })
  })
  it('填幾點幾分就推出時辰；23 點是晚子、0 點是早子', () => {
    expect(mergePerson(null, { date: '1990-05-15', clock: '23:10' }).timeIndex).toBe(12)
    expect(mergePerson(null, { date: '1990-05-15', clock: '00:10' }).timeIndex).toBe(0)
  })
  it('改時辰：幾點幾分不在這個時辰裡就作廢，在就留著', () => {
    expect(mergePerson(full, { date: full.date, timeIndex: 7 })).toMatchObject({ clock: null, timeIndex: 7 })
    expect(mergePerson(full, { date: full.date, timeIndex: 4 })).toMatchObject({ clock: '08:30' })
    expect(mergePerson(full, { date: full.date, timeIndex: 'unknown' })).toMatchObject({ clock: 'unknown', timeIndex: 'unknown' })
  })
  it('文字只列有的欄位', () => {
    expect(personText(full)).toBe('1990 年 5 月 15 日・08:30・女')
    expect(personText({ ...full, clock: null, gender: null })).toBe('1990 年 5 月 15 日・辰時')
    expect(personText({ ...full, clock: 'unknown', timeIndex: 'unknown' })).toContain('不知道時辰')
  })
})

describe('讀寫（IndexedDB）', () => {
  beforeEach(() => db.clear())
  it('讀舊資料不改舊資料；補一欄後三種盤共用，舊的兩筆原樣留著', async () => {
    db.set('ml-birth', BIRTH)
    await loadPerson()
    expect([...db.keys()]).toEqual(['ml-birth', WIPED])
    await updatePerson({ date: BIRTH.solarDate, clock: '08:30', cityId: 'taipei' })
    const { current } = await loadPerson()
    expect(ziweiBirthOf(current!)).toEqual(BIRTH)
    expect(natalBirthOf(current!)).toEqual(NATAL)
    expect(db.get('ml-birth')).toEqual(BIRTH)
  })
  it('選一份後另一份還在，可以換回來', async () => {
    db.set('ml-birth', BIRTH)
    db.set('ml-natal', { ...NATAL, date: '1975-07-01' })
    const s = await loadPerson()
    await choosePerson(s.others[0])
    let now = await loadPerson()
    expect(now.undecided).toBe(false)
    expect(now.current!.date).toBe('1975-07-01')
    expect(now.others.map((p) => p.date)).toEqual(['1990-05-15'])
    await choosePerson(now.others[0])
    now = await loadPerson()
    expect(now.current!.date).toBe('1990-05-15')
    expect(now.others.map((p) => p.date)).toEqual(['1975-07-01'])
  })
  it('換成另一份時，別的分頁已經刪除生日：不寫回去', async () => {
    db.set('ml-birth', BIRTH)
    db.set('ml-natal', { ...NATAL, date: '1975-07-01' })
    const { others } = await loadPerson()
    await clearPerson()
    expect((await choosePerson(others[0])).current).toBeNull()
    expect(db.has('ml-person')).toBe(false)
  })
  it('還沒選就填新的 → 舊的兩份都留著', async () => {
    db.set('ml-birth', BIRTH)
    db.set('ml-natal', { ...NATAL, date: '1975-07-01' })
    await updatePerson({ date: '2000-02-02', gender: '男', timeIndex: 1 })
    expect((await loadPerson()).others.map((p) => p.date)).toEqual(['1990-05-15', '1975-07-01'])
  })
  it('清除 → 新舊三筆都沒有', async () => {
    db.set('ml-birth', BIRTH); db.set('ml-natal', NATAL)
    await updatePerson({ date: BIRTH.solarDate, gender: '女' })
    await clearPerson()
    for (const k of ['ml-person', 'ml-birth', 'ml-natal']) expect(db.has(k)).toBe(false)
  })
  describe('刪除時寫不進去', () => {
    const KEYS = ['ml-person', 'ml-birth', 'ml-natal', 'ml-bazi-ai:1990-05-15|女|4|x', 'ml-followup:1990-05-15|女|4']
    const left = () => [...db.keys()].filter((k) => k !== WIPED)
    beforeEach(() => { KEYS.forEach((k) => db.set(k, [])) })
    afterEach(() => { broken.put = 0; broken.del = false })
    const entry = { type: 'reading', q: '', layer: 'natal', date: '2026-06-01', reading: {} } as never
    for (const old of [undefined, '舊記號']) {
      it(`空間滿了（原本${old ? '有' : '沒有'}記號）→ 照樣全部刪掉，記號補寫，別的分頁寫不回來`, async () => {
        if (old) db.set(WIPED, old)
        const other = await renewMark()
        broken.put = 1
        expect(await clearPerson()).toBe(true)
        expect(left()).toEqual([])
        expect(db.get(WIPED)).toBeTruthy()
        expect(await addEntry(KEYS[4], entry, other)).toBeNull()
        expect(left()).toEqual([])
      })
    }
    it('記號怎麼樣都寫不進去 → 還是刪掉；舊記號也不留，拿著它的分頁寫不回來', async () => {
      db.set(WIPED, '舊記號')
      const other = await renewMark()
      broken.put = 2
      expect(await clearPerson()).toBe(true)
      expect([...db.keys()]).toEqual([])
      expect(await addEntry(KEYS[4], entry, other)).toBeNull()
      expect([...db.keys()]).toEqual([])
    })
    it('全新裝置、記號從頭到尾都寫不進去 → 刪掉後別的分頁寫不回來', async () => {
      broken.put = 1
      const other = await renewMark()
      expect(other).toBeUndefined()
      broken.put = 2
      expect(await clearPerson()).toBe(true)
      expect(await addEntry(KEYS[4], entry, other)).toBeNull()
      expect([...db.keys()]).toEqual([])
    })
    for (const [name, put] of [['空間滿', 2], ['記號其實寫得進去', 0]] as const) {
      const fail = async () => {
        await loadPerson()
        broken.del = true
        broken.put = put
        expect(await clearPerson()).toBe(false)
        broken.put = 0
      }
      it(`沒刪成功（${name}），沒有人刪掉 → 照樣存得進去`, async () => {
        await fail()
        expect(await addEntry(KEYS[4], entry, await pageMark())).toHaveLength(1)
      })
      it(`沒刪成功（${name}），別的分頁刪掉了 → 寫不回來`, async () => {
        await fail()
        // 別的分頁刪掉：全部清空，換上新的記號
        db.clear()
        db.set(WIPED, '別的分頁的新記號')
        expect(await addEntry(KEYS[4], entry, await pageMark())).toBeNull()
        expect(left()).toEqual([])
      })
    }
    it('刪成功、重填生日之後，別的分頁又刪掉 → 也寫不回來', async () => {
      await clearPerson()
      db.set(WIPED, '別的分頁的新記號')
      expect(await addEntry(KEYS[4], entry, await pageMark())).toBeNull()
      expect(left()).toEqual([])
    })
    it('連刪除都失敗 → 回報沒刪成功，不通知畫面清掉；好了再按就刪掉', async () => {
      const told = vi.fn()
      onWipe(told)
      broken.del = true
      expect(await clearPerson()).toBe(false)
      expect(db.has('ml-person')).toBe(true)
      expect(told).not.toHaveBeenCalled()
      broken.del = false
      expect(await clearPerson()).toBe(true)
      expect(left()).toEqual([])
      expect(told).toHaveBeenCalledTimes(1)
    })
  })
})

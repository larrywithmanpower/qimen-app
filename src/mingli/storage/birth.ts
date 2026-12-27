// 生辰：八字、紫微、本命星盤共用同一份，只存在這台裝置的 IndexedDB，不碰 localStorage、不送任何網路請求
// 舊版紫微（ml-birth）、星盤（ml-natal）各存各的：讀不到新的共用資料時從這兩筆合併，舊的兩筆原樣留著，按「清除」才一起刪
import { delMany, get, set } from 'idb-keyval'
import type { Gender } from '../ziwei/engine'
import { clearReadings, renewMark } from './baziReading'
import { clearThreadsOf } from './followup'
import { TIMES, timeIndexOf } from './times'

export const BIRTH_KEY = 'ml-birth' // 舊版紫微
export const NATAL_KEY = 'ml-natal' // 舊版星盤
export const PERSON_KEY = 'ml-person'

// null＝還沒問過（用到那一欄的頁面才問）；'unknown'＝問過，使用者不知道
export interface Person {
  date: string // YYYY-MM-DD（西曆）
  clock: string | 'unknown' | null // HH:MM
  timeIndex: number | 'unknown' | null // 時辰 0～12（早子…晚子）；知道幾點幾分時一定跟 clock 一致
  gender: Gender | null
  cityId: string | null
}

// 紫微要的
export interface Birth {
  solarDate: string
  timeIndex: number | null // null 代表不知道時辰
  gender: Gender
}
// 星盤要的
export interface NatalBirth { date: string; time: string | null; cityId: string } // time null＝不知道時間

export interface PersonStore {
  current: Person | null
  others: Person[] // 舊版存過、跟目前這份不同的生辰，留著可以換回來
  undecided: boolean // 舊版兩邊存的生日不一樣，還沒選要用哪一份
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/
type Clock = `${number}:${number}`
export const isClock = (v: unknown): v is Clock => typeof v === 'string' && CLOCK.test(v)
const isIndex = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 12
const isGender = (v: unknown): v is Gender => v === '男' || v === '女'
const isDate = (v: unknown): v is string => typeof v === 'string' && DATE.test(v)

const isPerson = (v: unknown): v is Person => {
  const p = v as Person | undefined
  return !!p && isDate(p.date)
    && (p.clock === null || p.clock === 'unknown' || isClock(p.clock))
    && (p.timeIndex === null || p.timeIndex === 'unknown' || isIndex(p.timeIndex))
    && (p.gender === null || isGender(p.gender))
    && (p.cityId === null || typeof p.cityId === 'string')
}

const fromBirth = (v: unknown): Person | null => {
  const b = v as Birth | undefined
  if (!b || !isDate(b.solarDate) || !isGender(b.gender) || !(b.timeIndex === null || isIndex(b.timeIndex))) return null
  // 不知道時辰，當然也不知道幾點幾分；知道時辰的，幾點幾分還沒問過
  return { date: b.solarDate, clock: b.timeIndex === null ? 'unknown' : null, timeIndex: b.timeIndex ?? 'unknown', gender: b.gender, cityId: null }
}
const fromNatal = (v: unknown): Person | null => {
  const n = v as NatalBirth | undefined
  if (!n || !isDate(n.date) || !(n.time === null || isClock(n.time))) return null
  return { date: n.date, clock: n.time ?? 'unknown', timeIndex: n.time === null ? 'unknown' : timeIndexOf(n.time), gender: null, cityId: typeof n.cityId === 'string' ? n.cityId : null }
}

// 舊版兩筆資料 → 共用的一份。同一天、時辰不衝突就合成一份；不同就兩份都留，請使用者選
export function mergeLegacy(birth: unknown, natal: unknown): PersonStore {
  const z = fromBirth(birth), n = fromNatal(natal)
  if (!z || !n) return { current: z ?? n, others: [], undecided: false }
  const clash = typeof z.timeIndex === 'number' && typeof n.timeIndex === 'number' && z.timeIndex !== n.timeIndex
  if (z.date !== n.date || clash) return { current: z, others: [n], undecided: true }
  return {
    current: { ...n, timeIndex: typeof n.timeIndex === 'number' ? n.timeIndex : z.timeIndex, gender: z.gender },
    others: [], undecided: false,
  }
}

// 某一頁填的欄位併進共用的那份。改了日期就當成重新填一個人：這一頁沒問到的欄位清掉，用到的頁面再問，免得混到別人的時間或出生地
export function mergePerson(prev: Person | null, patch: Partial<Person> & { date: string }): Person {
  const base: Person = prev && prev.date === patch.date ? prev : { date: patch.date, clock: null, timeIndex: null, gender: null, cityId: null }
  const next = { ...base, ...patch }
  if (patch.clock !== undefined && isClock(patch.clock)) next.timeIndex = timeIndexOf(patch.clock)
  else if (patch.timeIndex !== undefined) {
    // 只改了時辰：原本的幾點幾分如果不在這個時辰裡就作廢
    if (patch.timeIndex === 'unknown') next.clock = 'unknown'
    else if (isClock(next.clock) && timeIndexOf(next.clock) !== patch.timeIndex) next.clock = null
  } else if (patch.clock === 'unknown' && next.timeIndex === null) next.timeIndex = 'unknown'
  return next
}

// 各頁要的欄位都齊了才有值，缺任何一欄就是 null（頁面只問缺的那一欄）
export const ziweiBirthOf = (p: Person): Birth | null =>
  p.timeIndex === null || p.gender === null ? null : { solarDate: p.date, timeIndex: p.timeIndex === 'unknown' ? null : p.timeIndex, gender: p.gender }
export const natalBirthOf = (p: Person): NatalBirth | null =>
  p.clock === null || p.cityId === null ? null : { date: p.date, time: p.clock === 'unknown' ? null : p.clock, cityId: p.cityId }

// 「1990 年 5 月 15 日・08:30・女」：只列已經有的欄位
export function personText(p: Person): string {
  const [y, m, d] = p.date.split('-').map(Number)
  const time = isClock(p.clock) ? p.clock : typeof p.timeIndex === 'number' ? `${TIMES[p.timeIndex][0]}時` : p.timeIndex === 'unknown' ? '不知道時辰' : ''
  return [`${y} 年 ${m} 月 ${d} 日`, time, p.gender ?? ''].filter(Boolean).join('・')
}

// 無痕模式等情況 IndexedDB 可能拒絕存取，讀不到就當作沒存過
export async function loadPerson(): Promise<PersonStore> {
  await renewMark()
  try {
    const v = (await get(PERSON_KEY)) as Partial<PersonStore> | undefined
    if (v && isPerson(v.current)) return { current: v.current, others: (v.others ?? []).filter(isPerson), undecided: false }
    return mergeLegacy(await get(BIRTH_KEY), await get(NATAL_KEY))
  } catch {
    return { current: null, others: [], undecided: false }
  }
}

async function write(current: Person, others: Person[]): Promise<void> {
  try {
    await set(PERSON_KEY, { current, others })
  } catch {
    // 存不進去就只在這次畫面使用
  }
}

export async function updatePerson(patch: Partial<Person> & { date: string }): Promise<Person> {
  const s = await loadPerson()
  const next = mergePerson(s.current, patch)
  // 舊版兩份還沒選就填了新的：兩份都留著
  await write(next, s.undecided && s.current ? [s.current, ...s.others] : s.others)
  return next
}

// 換成舊版存過的另一份；原本用的那份換到「另一份」裡
export async function choosePerson(pick: Person): Promise<PersonStore> {
  const s = await loadPerson()
  const same = (a: Person) => JSON.stringify(a) === JSON.stringify(pick)
  const others = [s.current, ...s.others].filter((p): p is Person => !!p && !same(p))
  await write(pick, others)
  return { current: pick, others, undecided: false }
}

// 清掉這台裝置上全部的生辰：共用的、另一份、舊版兩筆，還有這些生辰的紫微追問紀錄、八字的 AI 解讀與追問
export async function clearPerson(): Promise<void> {
  const s = await loadPerson()
  await clearReadings()
  for (const p of [s.current, ...s.others]) if (p?.gender) await clearThreadsOf({ solarDate: p.date, gender: p.gender })
  try {
    await delMany([PERSON_KEY, BIRTH_KEY, NATAL_KEY])
  } catch {
    // 沒有可清的東西
  }
}

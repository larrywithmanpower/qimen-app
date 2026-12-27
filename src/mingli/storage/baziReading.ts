// 八字的 AI 解讀與追問只存在這台裝置的 IndexedDB，不送任何網路請求
// 一份＝同一份生辰、主題、大運、年份、補充近況。近況原文不存，key 只放它的雜湊
import { getMany, keys } from 'idb-keyval'
import type { AiReading, ThreadEntry } from '../ai'
import type { Person } from './birth'
import { capThread } from './followup'
import { WIPED, erase, sameMark, transact, type Mark } from './wipe'

export interface SavedReading {
  at: number // 寫好的時間（毫秒）
  reading: AiReading
  followups: ThreadEntry[] // 只有追問，不含解讀本身
}
export type SavedReadings = Record<string, SavedReading>

const PREFIX = 'ml-bazi-ai:'

// 生辰的 key：日期、性別、幾點幾分（沒有就用時辰）
export const birthKey = (p: Person): string => `${p.date}|${p.gender}|${p.clock && p.clock !== 'unknown' ? p.clock : p.timeIndex}`

// FNV-1a，兩個不同起點接起來：只用來分辨近況一不一樣，看不出原文
export function hash(text: string): string {
  return [0x811c9dc5, 0x01000193].map((seed) => {
    let h = seed
    for (const c of new TextEncoder().encode(text)) h = Math.imul(h ^ c, 0x01000193) >>> 0
    return h.toString(36)
  }).join('')
}

export interface ReadingOf { birth: string; topic: string; luck: string; year: string; context: string | undefined }
const baseKey = (o: ReadingOf) => `${PREFIX}${o.birth}|${o.topic}|${o.luck}|${o.year}|`
export const readingKey = (o: ReadingOf): string => baseKey(o) + hash(o.context ?? '')

// 先找近況一樣的那份（空白也算一種）；近況空白又沒有空白那份（重新打開頁面後都是空白）：找最近一次的
export function findReading(all: SavedReadings, o: ReadingOf): string | null {
  const exact = readingKey(o)
  if (all[exact]) return exact
  if (o.context) return null
  const base = baseKey(o)
  return Object.keys(all).filter((k) => k.startsWith(base)).sort((a, b) => all[b].at - all[a].at)[0] ?? null
}

const isSaved = (v: unknown): v is SavedReading => {
  const s = v as SavedReading | undefined
  return !!s && typeof s.at === 'number' && typeof s.reading?.verdict === 'string' && Array.isArray(s.reading.paragraphs) && Array.isArray(s.followups)
}
const ownKeys = async (prefix: string) => (await keys()).filter((k): k is string => typeof k === 'string' && k.startsWith(prefix))

// 無痕模式等情況 IndexedDB 可能拒絕存取，讀不到就當作沒存過
export async function loadReadings(birth: string): Promise<SavedReadings> {
  try {
    const ks = await ownKeys(`${PREFIX}${birth}|`)
    const vs = await getMany(ks)
    return Object.fromEntries(ks.map((k, i) => [k, vs[i] as unknown]).filter((e): e is [string, SavedReading] => isSaved(e[1])))
  } catch {
    return {}
  }
}

// 被換掉的那一份；at 用來確認還是畫面上看到的那份
export interface Replaced { key: string; at: number }

// 新的解讀。since：按下按鈕那時這個分頁的記號；old：畫面上顯示、要被換掉的那一份（近況不同時 key 不一樣）。存不進去就只在這次畫面使用
export async function saveReading(key: string, value: SavedReading, since: Mark, old?: Replaced): Promise<void> {
  try {
    await transact((s) => {
      const now = s.get(WIPED)
      now.onsuccess = () => {
        if (!sameMark(now.result, since)) return
        s.put({ ...value, followups: capThread(value.followups) }, key)
        if (!old || old.key === key) return
        const was = s.get(old.key)
        was.onsuccess = () => { if (isSaved(was.result) && was.result.at === old.at) s.delete(old.key) }
      }
    })
  } catch {
    // 存不進去就只在這次畫面使用
  }
}

// 只改追問：存的還是同一份解讀才寫。已經重新解讀過（at 不同）或刪掉了就不動
const changeFollowups = (key: string, at: number, change: (now: ThreadEntry[]) => ThreadEntry[]) => (s: IDBObjectStore) => {
  const old = s.get(key)
  old.onsuccess = () => {
    if (isSaved(old.result) && old.result.at === at) s.put({ ...old.result, followups: capThread(change(old.result.followups)) }, key)
  }
}
// 接在資料庫現有的後面：別的分頁剛問的也留著。回傳寫好後的整串；沒寫進去回 null
export async function addFollowup(key: string, at: number, entry: ThreadEntry | ThreadEntry[]): Promise<ThreadEntry[] | null> {
  let next: ThreadEntry[] | null = null
  try {
    await transact(changeFollowups(key, at, (now) => (next = capThread(now.concat(entry)))))
    return next
  } catch {
    return null
  }
}
// 回傳有沒有清成功
export const clearFollowups = (key: string, at: number): Promise<boolean> => erase(changeFollowups(key, at, () => []))

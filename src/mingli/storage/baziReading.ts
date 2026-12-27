// 八字的 AI 解讀與追問只存在這台裝置的 IndexedDB，不送任何網路請求
// 一份＝同一份生辰、主題、大運、年份、補充近況。近況原文不存，key 只放它的雜湊
import { createStore, get, getMany, keys, promisifyRequest } from 'idb-keyval'
import type { UseStore } from 'idb-keyval'
import type { AiReading, ThreadEntry } from '../ai'
import type { Person } from './birth'
import { capThread } from './followup'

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

// 有寫近況：要同一段近況的才算；近況空白（重新打開頁面後都是空白）：找最近一次的
export function findReading(all: SavedReadings, o: ReadingOf): string | null {
  const exact = readingKey(o)
  if (o.context) return all[exact] ? exact : null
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

// ───────── 刪除記號 ─────────
// 每按一次「刪除生日」就換一個，存在 IndexedDB，開好幾個分頁也認得。讀到生辰時記下當時的記號，
// 寫解讀時在同一個 transaction 裡比對：不一樣就是中間刪過，不寫（key 裡有生日，刪了就不能再出現）
const WIPED = 'ml-bazi-wiped'
type Mark = string | undefined
const readMark = async (): Promise<Mark> => {
  try {
    return await get<string>(WIPED)
  } catch {
    return undefined
  }
}
let mark: Promise<Mark> | null = null
export const pageMark = (): Promise<Mark> => (mark ??= readMark())
// 從儲存重新讀生辰之前呼叫：先記記號再讀生辰，中間被刪掉也認得出來
export const renewMark = (): Promise<Mark> => (mark = readMark())

const wipeListeners = new Set<() => void>()
export const onWipe = (fn: () => void) => { wipeListeners.add(fn) }

// 讀完判斷再寫都在同一個 transaction；第一次用到才開，無痕模式的錯誤由呼叫的地方接
let store: UseStore | null = null
const transact = (work: (s: IDBObjectStore) => void): Promise<void> =>
  (store ??= createStore('keyval-store', 'keyval'))('readwrite', (s) => {
    work(s)
    return promisifyRequest(s.transaction)
  })

// 被換掉的那一份；at 用來確認還是畫面上看到的那份
export interface Replaced { key: string; at: number }

// 新的解讀。since：按下按鈕那時這個分頁的記號；old：畫面上顯示、要被換掉的那一份（近況不同時 key 不一樣）。存不進去就只在這次畫面使用
export async function saveReading(key: string, value: SavedReading, since: Mark, old?: Replaced): Promise<void> {
  try {
    await transact((s) => {
      const now = s.get(WIPED)
      now.onsuccess = () => {
        if (now.result !== since) return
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

// 只改追問：存的還是同一份解讀才寫，回傳寫好後的整串；已經重新解讀過（at 不同）、刪掉了或存不進去回 null
async function changeFollowups(key: string, at: number, change: (now: ThreadEntry[]) => ThreadEntry[]): Promise<ThreadEntry[] | null> {
  let next: ThreadEntry[] | null = null
  try {
    await transact((s) => {
      const old = s.get(key)
      old.onsuccess = () => {
        if (!isSaved(old.result) || old.result.at !== at) return
        next = capThread(change(old.result.followups))
        s.put({ ...old.result, followups: next }, key)
      }
    })
    return next
  } catch {
    return null // 存不進去就只在這次畫面使用
  }
}
// 接在資料庫現有的後面：別的分頁剛問的也留著
export const addFollowup = (key: string, at: number, entry: ThreadEntry) => changeFollowups(key, at, (now) => [...now, entry])
export const clearFollowups = (key: string, at: number) => changeFollowups(key, at, () => [])

// 按「刪除生日」：這台裝置上的八字解讀與追問全部清掉（包含改生日之前那幾份，key 裡有生日，不能留）
export async function clearReadings(): Promise<void> {
  wipeListeners.forEach((fn) => fn())
  mark = null
  try {
    await transact((s) => {
      s.put(`${Date.now()}-${Math.random()}`, WIPED)
      const all = s.getAllKeys()
      all.onsuccess = () => all.result.forEach((k) => { if (typeof k === 'string' && k.startsWith(PREFIX)) s.delete(k) })
    })
  } catch {
    // 沒有可清的東西
  }
}

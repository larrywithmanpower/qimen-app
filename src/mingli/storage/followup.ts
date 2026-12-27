// 紫微追問的對話紀錄只存在這台裝置的 IndexedDB，一張盤一串，不送任何網路請求
import { get } from 'idb-keyval'
import type { ThreadEntry } from '../ai'
import { WIPED, erase, sameMark, transact, type Mark } from './wipe'

export const FOLLOWUP_MAX = 30
const PREFIX = 'ml-followup:'

// 盤的 key：生辰（西曆日期＋時辰＋性別）算出來；不知時辰的候選盤用選到的時辰
export const threadKey = (solarDate: string, timeIndex: number, gender: string) => `${PREFIX}${solarDate}|${gender}|${timeIndex}`

// 超過 30 筆丟最舊的
export const capThread = (entries: readonly ThreadEntry[]): ThreadEntry[] => entries.slice(-FOLLOWUP_MAX)

const isEntry = (v: unknown): v is ThreadEntry => {
  const e = v as ThreadEntry | undefined
  if (!e || typeof e.q !== 'string' || typeof e.layer !== 'string' || typeof e.date !== 'string') return false
  if (e.type === 'reading') return typeof e.reading === 'object' && e.reading !== null
  if (e.type === 'followup') return typeof e.result === 'object' && e.result !== null
  return false
}

// 無痕模式等情況 IndexedDB 可能拒絕存取，讀不到就當作沒有紀錄
export async function loadThread(key: string): Promise<ThreadEntry[]> {
  try {
    const v = await get(key)
    return Array.isArray(v) ? capThread(v.filter(isEntry)) : []
  } catch {
    return []
  }
}

// 接在資料庫現有的後面，別的分頁剛問的也留著；回傳寫好後的整串。
// 中間刪過生日（記號不是 since）、整串已經在別的分頁清掉（追問前面一定有解讀），或存不進去：不寫，回 null
export async function addEntry(key: string, entry: ThreadEntry | ThreadEntry[], since: Mark): Promise<ThreadEntry[] | null> {
  let next: ThreadEntry[] | null = null
  try {
    await transact((s) => {
      const now = s.get(WIPED)
      now.onsuccess = () => {
        if (!sameMark(now.result, since)) return
        const old = s.get(key)
        old.onsuccess = () => {
          const list = Array.isArray(old.result) ? old.result.filter(isEntry) : []
          if (list.length === 0 && ![entry].flat().some((e) => e.type === 'reading')) return
          next = capThread(list.concat(entry))
          s.put(next, key)
        }
      }
    })
    return next
  } catch {
    return null // 存不進去就只在這次畫面使用
  }
}

// 回傳有沒有清成功
export const clearThread = (key: string): Promise<boolean> => erase((s) => { s.delete(key) })

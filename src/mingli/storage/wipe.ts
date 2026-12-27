// 刪除生日：八字的解讀、紫微的對話 key 裡都有生日，一起清掉，也共用同一個刪除記號
import { createStore, get, promisifyRequest } from 'idb-keyval'
import type { UseStore } from 'idb-keyval'

// ───────── 刪除記號 ─────────
// 每按一次「刪除生日」就換一個，存在 IndexedDB，開好幾個分頁也認得。讀到生辰時記下當時的記號，
// 寫解讀、追問時在同一個 transaction 裡比對：不一樣就是中間刪過，不寫（key 裡有生日，刪了就不能再出現）
export const WIPED = 'ml-bazi-wiped'
export type Mark = string | undefined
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
export const transact = (work: (s: IDBObjectStore) => void): Promise<void> =>
  (store ??= createStore('keyval-store', 'keyval'))('readwrite', (s) => {
    work(s)
    return promisifyRequest(s.transaction)
  })

const PREFIXES = ['ml-bazi-ai:', 'ml-followup:']
const newMark = (s: IDBObjectStore) => { s.put(`${Date.now()}-${Math.random()}`, WIPED) }
// 按「刪除生日」：八字的解讀與追問、紫微的對話全部清掉（包含改生日之前那幾份），回傳有沒有刪成功。
// births 是存生日的 key，要在同一個 transaction 刪：分兩步的話，中間打開的分頁會拿到新記號配舊生日，之後又寫得進去
export async function wipeSaved(births: string[] = []): Promise<boolean> {
  const remove = (s: IDBObjectStore) => {
    births.forEach((k) => s.delete(k))
    const all = s.getAllKeys()
    all.onsuccess = () => all.result.forEach((k) => { if (typeof k === 'string' && PREFIXES.some((p) => k.startsWith(p))) s.delete(k) })
  }
  try {
    try {
      await transact((s) => { newMark(s); remove(s) })
    } catch {
      // 空間滿了，記號寫不進去會連刪除一起取消：改成只刪（不需要空間）。舊記號也刪掉，拿著它的分頁就寫不回來；
      // 補寫記號緊接著排隊，不等刪完才送，中間不留空檔給別的分頁
      store = null // 連線壞掉的話用同一條會一直失敗，重開一條
      const gone = transact((s) => { s.delete(WIPED); remove(s) })
      const marked = transact(newMark).catch(() => {}) // 還是寫不進去也算刪成功
      await gone
      await marked
    }
  } catch {
    return false
  } finally {
    mark = null
  }
  wipeListeners.forEach((fn) => fn())
  return true
}

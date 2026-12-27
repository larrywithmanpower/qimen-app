// 刪除生日：八字的解讀、紫微的對話 key 裡都有生日，一起清掉，也共用同一個刪除記號
import { createStore, promisifyRequest } from 'idb-keyval'
import type { UseStore } from 'idb-keyval'

// ───────── 刪除記號 ─────────
// 每按一次「刪除生日」就換一個，存在 IndexedDB，開好幾個分頁也認得。讀到生辰時記下當時的記號，
// 寫解讀、追問時在同一個 transaction 裡比對：不一樣就是中間刪過，不寫（key 裡有生日，刪了就不能再出現）
export const WIPED = 'ml-bazi-wiped'
export type Mark = string | undefined
const newMark = (s: IDBObjectStore): string => {
  const value = `${Date.now()}-${Math.random()}`
  s.put(value, WIPED)
  return value
}
// 這台裝置還沒有記號就先給一個。連記號都寫不進去時是 undefined：拿不到記號的分頁什麼都不存，
// 否則「從沒刪過」和「刪了但記號寫不進去」分不出來，刪掉的生日會被寫回來
const readMark = async (): Promise<Mark> => {
  let now: Mark
  try {
    await transact((s) => {
      const old = s.get(WIPED)
      old.onsuccess = () => {
        try {
          now = old.result ?? newMark(s)
        } catch {
          now = undefined
        }
      }
    })
    return now
  } catch {
    return undefined
  }
}
// 寫之前比對：since 是這一頁當初拿到的記號
export const sameMark = (now: unknown, since: Mark): boolean => since !== undefined && now === since
let mark: Promise<Mark> | null = null
export const pageMark = (): Promise<Mark> => (mark ??= readMark())
// 從儲存重新讀生辰之前呼叫：先記記號再讀生辰，中間被刪掉也認得出來
export const renewMark = (): Promise<Mark> => (mark = readMark())

const wipeListeners = new Set<() => void>()
export const onWipe = (fn: () => void) => { wipeListeners.add(fn) }

// 讀完判斷再寫都在同一個 transaction；第一次用到才開，無痕模式的錯誤由呼叫的地方接
let store: UseStore | null = null
export const transact = async (work: (s: IDBObjectStore) => void): Promise<void> => {
  try {
    await (store ??= createStore('keyval-store', 'keyval'))('readwrite', (s) => {
      work(s)
      return promisifyRequest(s.transaction)
    })
  } catch (e) {
    store = null // 連線壞掉的話用同一條會一直失敗，下次重開一條
    throw e
  }
}
// 刪東西，回傳有沒有刪成功。讀得到卻刪不掉才是沒刪成功；連打開、讀取都失敗，表示這台裝置本來就沒存東西
export const erase = async (work: (s: IDBObjectStore) => void): Promise<boolean> => {
  try {
    await transact(work)
    return true
  } catch {
    try {
      await createStore('keyval-store', 'keyval')('readonly', (s) => promisifyRequest(s.getAllKeys()))
      return false
    } catch {
      return true
    }
  }
}

const PREFIXES = ['ml-bazi-ai:', 'ml-followup:']
// 按「刪除生日」：八字的解讀與追問、紫微的對話全部清掉（包含改生日之前那幾份），回傳有沒有刪成功。
// births 是存生日的 key，要在同一個 transaction 刪：分兩步的話，中間打開的分頁會拿到新記號配舊生日，之後又寫得進去
export async function wipeSaved(births: string[] = []): Promise<boolean> {
  const remove = (s: IDBObjectStore) => {
    births.forEach((k) => s.delete(k))
    const all = s.getAllKeys()
    all.onsuccess = () => all.result.forEach((k) => { if (typeof k === 'string' && PREFIXES.some((p) => k.startsWith(p))) s.delete(k) })
  }
  let gone = true, next: Mark
  try {
    await transact((s) => { next = newMark(s); remove(s) })
  } catch {
    // 空間滿了，記號寫不進去會連刪除一起取消：改成只刪（不需要空間）。舊記號也刪掉，拿著它的分頁就寫不回來；
    // 補寫記號緊接著排隊，不等刪完才送，中間不留空檔給別的分頁。
    // 補寫用 readMark（沒有記號才寫）：要是連刪除都失敗，舊記號還在，就原樣不動
    const removed = erase((s) => { s.delete(WIPED); remove(s) })
    const marked = readMark() // 還是寫不進去也算刪成功
    gone = await removed
    next = await marked
  }
  // 沒刪成功：命盤還在畫面上，手上的記號不換，否則會拿到別的分頁刪除之後的記號，把生日寫回來
  if (gone) {
    mark = Promise.resolve(next)
    wipeListeners.forEach((fn) => fn())
  }
  return gone
}

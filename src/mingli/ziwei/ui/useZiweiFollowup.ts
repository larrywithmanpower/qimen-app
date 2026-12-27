// 紫微追問：對話串（存本機）、送出追問、收到 recompute 時切層後自動重送一次
import { useCallback, useEffect, useRef, useState } from 'react'
import { buildHistory, fetchFollowup } from '../../ai'
import type { AiFocus, AiRefusal, FollowupResult, ThreadEntry } from '../../ai'
import { addEntry, clearThread, loadThread } from '../../storage/followup'
import { ThreadBook } from '../../storage/threadBook'
import { pageMark } from '../../storage/wipe'

export type FollowupStatus = 'idle' | 'loading' | 'fail' | 'limited'

interface Options {
  // null＝還沒有盤，沒有對話串
  threadKey: string | null
  // 依層與日期組出那一刻的盤面事實；組不出來（日期超出範圍等）回 null
  factsFor: (layer: AiFocus, date: string) => Record<string, unknown> | null
  layer: AiFocus
  date: string
  // 頁面切到指定層與日期（用頁面既有的切換）
  goTo: (layer: Exclude<AiFocus, 'natal'>, date: string) => void
  // 使用者補充的近況（選填）
  context?: string
}

interface View {
  key: string | null
  entries: ThreadEntry[]
  status: FollowupStatus
  // 本機紀錄讀完了沒（測試用來等，畫面不靠它）
  loaded?: boolean
  refusal: AiRefusal['refusal'] | null
  clearFailed?: boolean // 剛才按「清除對話」沒清成功
}

export function useZiweiFollowup(opts: Options) {
  const { threadKey } = opts
  // 狀態跟著盤的 key 走：換盤時舊盤的內容自然不顯示
  const [view, setView] = useState<View>({ key: null, entries: [], status: 'idle', refusal: null })
  const cur = view.key === threadKey ? view : { key: threadKey, entries: [], status: 'idle' as FollowupStatus, refusal: null }
  const patch = useCallback((key: string | null, p: Partial<View>) => {
    setView((v) => ({ ...(v.key === key ? v : { key, entries: [], status: 'idle', refusal: null }), ...p }))
  }, [])
  // 最新的對話串與選項，async 流程裡用 ref 讀，不吃舊 closure
  const bookRef = useRef<ThreadBook | null>(null)
  const optsRef = useRef(opts)
  const keyRef = useRef(threadKey)
  const ctrlRef = useRef<AbortController | null>(null)
  // 按過幾次清除：用來認出存檔途中被清掉的那一則；clearing 是還沒清完的有幾次
  const clearsRef = useRef(0)
  const clearingRef = useRef(0)
  // 每次渲染後同步最新值（放在其他 effect 之前）
  useEffect(() => {
    optsRef.current = opts
    keyRef.current = threadKey
  })

  // 換盤：讀那張盤的紀錄；讀的期間加的，排在讀完之後
  useEffect(() => {
    bookRef.current = null
    ctrlRef.current?.abort()
    if (!threadKey) return
    // 打開這張盤時的刪除記號：之後在別的分頁刪了生日，這一頁就不再寫
    const mark = pageMark()
    const book = new ThreadBook([], async (list) => addEntry(threadKey, list, await mark), () => clearThread(threadKey))
    bookRef.current = book
    let alive = true
    void book.load(() => loadThread(threadKey)).then(() => {
      if (alive) patch(threadKey, { entries: book.list, loaded: true })
    })
    return () => {
      alive = false
    }
  }, [threadKey, patch])

  useEffect(() => {
    return () => {
      ctrlRef.current?.abort()
    }
  }, [])

  const add = useCallback(async (key: string, e: ThreadEntry) => {
    const book = bookRef.current
    if (keyRef.current !== key || !book) return
    const clears = clearsRef.current
    // 存好才顯示：看到就馬上重新整理也還在，不用再叫一次 AI
    await book.add(e)
    // 存檔的時候換了盤或按了清除：不放回畫面
    if (bookRef.current !== book || clearsRef.current !== clears) return
    patch(key, { entries: book.list })
  }, [patch])

  // 解讀成功後加進串尾
  const addReading = useCallback(async (e: Extract<ThreadEntry, { type: 'reading' }>) => {
    if (keyRef.current) await add(keyRef.current, e)
  }, [add])

  const clear = useCallback(async () => {
    ctrlRef.current?.abort()
    const key = keyRef.current, book = bookRef.current
    if (!book) return
    clearsRef.current++
    clearingRef.current++
    patch(key, { clearFailed: false })
    // 先等存的刪完再清畫面：畫面上沒了才重新整理，對話就不會跑回來；沒清成功就留著並說明
    const ok = await book.clear()
    clearingRef.current--
    if (bookRef.current === book) patch(key, { entries: book.list, refusal: null, status: 'idle', clearFailed: !ok })
  }, [patch])

  // 送出追問；成功（含 recompute、拒答）回 true，失敗或被婉拒回 false
  const send = useCallback(async (question: string): Promise<boolean> => {
    const key = keyRef.current, book = bookRef.current
    // 對話正在清除：不帶著清掉的對話去問
    if (!key || !book || clearingRef.current > 0 || book.list.length === 0) return false
    ctrlRef.current?.abort()
    const ctrl = new AbortController()
    ctrlRef.current = ctrl
    patch(key, { status: 'loading', refusal: null, clearFailed: false })
    let { layer, date } = optsRef.current
    // 同一個問題最多自動重送一次
    for (let attempt = 0; attempt < 2; attempt++) {
      const facts = optsRef.current.factsFor(layer, date)
      const res = facts
        ? await fetchFollowup({ kind: 'ziwei', question, facts, focus: layer, history: buildHistory(book.list), context: optsRef.current.context }, { signal: ctrl.signal })
        : null
      if (ctrl.signal.aborted || keyRef.current !== key) return false
      if (!res) {
        patch(key, { status: 'fail' })
        return false
      }
      if ('limited' in res) {
        patch(key, { status: 'limited' })
        return false
      }
      if ('refusal' in res) {
        patch(key, { refusal: res.refusal, status: 'idle' })
        return false
      }
      const result: FollowupResult = res
      await add(key, { type: 'followup', q: question, layer, date, result })
      // 存檔的時候按了清除或離開：不換層、不再送
      if (ctrl.signal.aborted || keyRef.current !== key) return false
      if (result.action !== 'recompute' || attempt === 1) break
      layer = result.target.focus
      date = result.target.date
      optsRef.current.goTo(layer, date)
    }
    patch(key, { status: 'idle' })
    return true
  }, [add, patch])

  return { entries: cur.entries, status: cur.status, refusal: cur.refusal, loaded: cur.loaded === true, clearFailed: cur.clearFailed === true, addReading, send, clear }
}

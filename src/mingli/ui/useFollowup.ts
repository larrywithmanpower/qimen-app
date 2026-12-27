// 塔羅、梅花、八字追問，沒有換時間重排。塔羅、梅花的對話只放記憶體（換牌、換卦就清掉）；八字給 saved、onAdd、onClear，存在這台裝置
import { useCallback, useEffect, useRef, useState } from 'react'
import { buildHistory, fetchFollowup } from '../ai'
import type { AiKind, AiReading, AiRefusal, AiTone, FollowupResult, ThreadEntry } from '../ai'
import type { FollowupStatus } from '../ziwei/ui/useZiweiFollowup'

interface Options {
  kind: Exclude<AiKind, 'ziwei'>
  // 這次牌陣／卦的 key；null＝還沒有解讀
  key: string | null
  facts: Record<string, unknown> | null
  tone: AiTone
  question: string
  context?: string
  // AI 解讀成功的那份；有了才可以追問
  reading: AiReading | null
  // 這個 key 存過的追問
  saved?: ThreadEntry[]
  // 追問多一則、清除時先呼叫，等它存好才更新畫面。onAdd 回傳現在的整串（別的分頁問的、沒存進去的都在）；
  // onClear 的 ok 是有沒有清成功，left 是還留著的
  onAdd?: (entry: ThreadEntry) => Promise<ThreadEntry[] | null>
  onClear?: () => Promise<{ ok: boolean; left: ThreadEntry[] }>
}

interface View {
  key: string | null
  entries: ThreadEntry[]
  status: FollowupStatus
  refusal: AiRefusal['refusal'] | null
  clearFailed?: boolean // 剛才按「清除對話」沒清成功
}

const EMPTY = (key: string | null, entries: ThreadEntry[] = []): View => ({ key, entries, status: 'idle', refusal: null })

export function useFollowup(opts: Options) {
  const { key, reading, question, saved } = opts
  const [view, setView] = useState<View>(EMPTY(null))
  const optsRef = useRef(opts)
  // 最新的追問紀錄，async 流程裡用 ref 讀，不吃舊 closure
  const viewRef = useRef(view)
  const ctrlRef = useRef<AbortController | null>(null)
  // 按下清除就同步記下（不等存好）：之後送出的問題不帶清掉的對話；次數用來認出存檔途中被清掉的那一則
  const clearedRef = useRef<{ key: string | null; busy: boolean; times: number }>({ key: null, busy: false, times: 0 })
  useEffect(() => {
    optsRef.current = opts
    viewRef.current = view
  })
  useEffect(() => {
    return () => {
      ctrlRef.current?.abort()
    }
  }, [])
  // 換牌：中斷還在等的追問
  useEffect(() => {
    ctrlRef.current?.abort()
  }, [key])

  // 對話串第一筆是解讀（給後端當上下文，畫面上解讀另外顯示）；layer、date 只有紫微用得到
  const readingEntry: ThreadEntry | null = reading ? { type: 'reading', q: question, layer: 'natal', date: '', reading } : null
  const cur = view.key === key ? view : EMPTY(key, saved)
  const entries = readingEntry ? [readingEntry, ...cur.entries] : []

  const patch = useCallback((k: string | null, p: Partial<View>) => {
    setView((v) => ({ ...(v.key === k ? v : EMPTY(k, optsRef.current.saved)), ...p }))
  }, [])

  // 送出追問；成功（含拒答）回 true，失敗或被婉拒回 false
  const send = useCallback(async (q: string): Promise<boolean> => {
    const o = optsRef.current
    if (!o.key || !o.reading || !o.facts) return false
    const k = o.key
    ctrlRef.current?.abort()
    const ctrl = new AbortController()
    ctrlRef.current = ctrl
    patch(k, { status: 'loading', refusal: null, clearFailed: false })
    const cleared = clearedRef.current, times = cleared.times
    const prior = cleared.busy && cleared.key === k ? [] : viewRef.current.key === k ? viewRef.current.entries : o.saved ?? []
    const history = buildHistory([{ type: 'reading', q: o.question, layer: 'natal', date: '', reading: o.reading }, ...prior])
    const res = await fetchFollowup({ kind: o.kind, question: q, facts: o.facts, tone: o.tone, history, context: o.context }, { signal: ctrl.signal })
    if (ctrl.signal.aborted || optsRef.current.key !== k) {
      // 等到一半切走：那一份回到可以再問的狀態，不然切回來會永遠停在解讀中
      if (ctrlRef.current === ctrl) setView((v) => (v.key === k && v.status === 'loading' ? { ...v, status: 'idle' } : v))
      return false
    }
    if (!res) {
      patch(k, { status: 'fail' })
      return false
    }
    if ('limited' in res) {
      patch(k, { status: 'limited' })
      return false
    }
    if ('refusal' in res) {
      patch(k, { refusal: res.refusal, status: 'idle' })
      return false
    }
    const result: FollowupResult = res
    const entry: ThreadEntry = { type: 'followup', q, layer: 'natal', date: '', result }
    const next = await optsRef.current.onAdd?.(entry) ?? [...prior, entry]
    // 存檔的時候按了清除：這一則也清掉了，不放回畫面
    if (clearedRef.current.times !== times) return false
    setView((v) => (v.key === k ? { ...v, status: 'idle', entries: next } : v))
    return true
  }, [patch])

  // 清除追問（解讀本身留著）
  const clear = useCallback(async () => {
    const before = ctrlRef.current
    before?.abort()
    const { key: k, onClear } = optsRef.current
    const times = clearedRef.current.times + 1
    clearedRef.current = { key: k, busy: true, times }
    patch(k, { clearFailed: false })
    // 先刪掉存的再清畫面：畫面上沒了，重新整理就不會再跑回來；沒清成功就留著並說明
    const { ok, left } = await onClear?.() ?? { ok: true, left: [] }
    if (clearedRef.current.times === times) clearedRef.current = { ...clearedRef.current, busy: false }
    // 清除的途中已經送出新問題：只清對話，不動新問題的等待狀態
    const p: Partial<View> = { entries: left, clearFailed: !ok, ...(ctrlRef.current === before && { refusal: null, status: 'idle' }) }
    if (optsRef.current.key === k) patch(k, p)
    else setView((v) => (v.key === k ? { ...v, ...p } : v))
  }, [patch])

  return { entries, status: cur.status, refusal: cur.refusal, clearFailed: cur.clearFailed === true, send, clear }
}

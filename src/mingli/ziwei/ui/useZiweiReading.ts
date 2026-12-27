// 紫微的 AI 解讀：只有呼叫 ask（按按鈕、點建議問題）才叫 AI；失敗過的那一層切走再切回來不會自己重送
import { useEffect, useRef, useState } from 'react'
import { fetchAiReading, isAiLimited, isAiRefusal } from '../../ai'
import type { AiReading, AiRefusal, AiRequest } from '../../ai'

export type ZiweiReadingState = { status: 'idle' } | { status: 'loading' } | { status: 'refused'; refusal: AiRefusal['refusal'] } | { status: 'fail'; limited: boolean }

export function useZiweiReading(key: string) {
  const [states, setStates] = useState<Record<string, ZiweiReadingState>>({})
  const ctrls = useRef(new Set<AbortController>())
  // 離開這張盤就中斷；切層、改問題不中斷，寫好照樣進對話串
  useEffect(() => {
    const all = ctrls.current
    return () => { all.forEach((c) => c.abort()) }
  }, [])
  const ask = async (k: string, req: AiRequest, onOk: (reading: AiReading) => Promise<void>) => {
    if (states[k]?.status === 'loading') return
    const put = (s: ZiweiReadingState) => setStates((cur) => ({ ...cur, [k]: s }))
    const ctrl = new AbortController()
    ctrls.current.add(ctrl)
    put({ status: 'loading' })
    const r = await fetchAiReading(req, { signal: ctrl.signal })
    ctrls.current.delete(ctrl)
    if (ctrl.signal.aborted) return
    if (!r || isAiLimited(r)) return put({ status: 'fail', limited: r !== null })
    if (isAiRefusal(r)) return put({ status: 'refused', refusal: r.refusal })
    await onOk(r)
    put({ status: 'idle' })
  }
  return { ai: states[key] ?? { status: 'idle' as const }, ask }
}

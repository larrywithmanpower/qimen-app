// 八字的 AI 解讀：只有按按鈕（ask）才會叫 AI；存過的直接拿出來用。換主題、大運、分頁來回都不會自己重送
import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchAiReading, isAiLimited, isAiRefusal } from '../ai'
import type { AiRefusal, AiRequest, ThreadEntry } from '../ai'
import { addFollowup, clearFollowups, findReading, loadReadings, readingKey, saveReading, type ReadingOf, type Replaced, type SavedReading, type SavedReadings } from '../storage/baziReading'
import { ThreadBook } from '../storage/threadBook'
import { onWipe, pageMark } from '../storage/wipe'

type Issue = { refusal: AiRefusal['refusal'] } | { limited: boolean }
// drop：被這一份換掉的 key
type Outcome = { saved: SavedReading; drop?: string } | Issue

// 還在等的請求。切到別的分頁不取消：額度已經用掉了，寫好照樣存起來；回來時接著等，不重叫
const running = new Map<string, { of: ReadingOf; done: Promise<Outcome> }>()
// 還沒給人看過的結果（婉拒帶著求助專線，不能漏掉）：連同問的當時的近況只放記憶體，顯示過就丟
const unseen = new Map<string, { of: ReadingOf; what: Outcome }>()
// 刪除生日：等著的、還沒看的都作廢，同一個生日重填後可以馬上再按
onWipe(() => { running.clear(); unseen.clear() })

// 這份生辰問過、還在等或還沒看到結果的那一題；回到頁面時停在那個主題、大運與近況。沒成功的最優先，再來是還在等的
export const pendingOf = (birth: string): ReadingOf | undefined => {
  const seen = [...unseen.values()]
  return [...seen.filter((x) => 'saved' in x.what), ...running.values(), ...seen.filter((x) => !('saved' in x.what))].map((x) => x.of).filter((o) => o.birth === birth).at(-1)
}

// 還沒看過的成功解讀也放回畫面：存不進裝置時，這是唯一的一份。存著的一樣新就用存的（可能多了追問）
const withUnseen = (birth: string, stored: SavedReadings): SavedReadings => {
  const all = { ...stored }
  for (const [k, { of, what }] of unseen) {
    if (of.birth !== birth || !('saved' in what) || all[k]?.at >= what.saved.at) continue
    all[k] = what.saved
    if (what.drop) delete all[what.drop]
  }
  return all
}

async function run(key: string, req: AiRequest, mark: ReturnType<typeof pageMark>, old?: Replaced): Promise<Outcome> {
  const since = await mark
  const r = await fetchAiReading(req)
  if (!r || isAiLimited(r)) return { limited: r !== null }
  if (isAiRefusal(r)) return { refusal: r.refusal }
  const saved: SavedReading = { at: Date.now(), reading: r, followups: [] }
  // 存好才顯示：看到解讀就馬上重新整理也還在
  await saveReading(key, saved, since, old)
  return { saved, ...(old && old.key !== key && { drop: old.key }) }
}

export function useBaziReading(of: ReadingOf) {
  const { birth } = of
  const [all, setAll] = useState<SavedReadings | null>(null) // null＝還在讀這台裝置存的
  const [resumed] = useState(() => new Map(running)) // 打開這一頁時還在等的
  const [waiting, setWaiting] = useState<string[]>(() => [...resumed.keys()])
  const [issues, setIssues] = useState<Record<string, Issue | undefined>>(() => Object.fromEntries([...unseen].flatMap(([k, x]) => ('saved' in x.what ? [] : [[k, x.what]]))))
  const key = readingKey(of)

  const settle = useCallback((k: string, o: Outcome) => {
    setWaiting((w) => w.filter((x) => x !== k))
    if ('saved' in o) setAll((cur) => ({ ...Object.fromEntries(Object.entries(cur ?? {}).filter(([x]) => x !== o.drop)), [k]: o.saved }))
    else setIssues((cur) => ({ ...cur, [k]: o }))
  }, [])

  useEffect(() => {
    let alive = true
    // 先接上還在等的，再讀存過的：讀的期間剛好寫好也不會漏
    for (const [k, x] of resumed) void x.done.then((o) => { if (alive) settle(k, o) })
    loadReadings(birth).then((r) => { if (alive) setAll((cur) => ({ ...withUnseen(birth, r), ...cur })) })
    return () => { alive = false }
  }, [birth, resumed, settle])

  const loading = waiting.includes(key)
  const issue = issues[key] ?? null
  const found = all && findReading(all, of)
  const saved = found ? all[found] : null
  // 畫面上看到了就不用再留
  useEffect(() => { if (issue && !loading) unseen.delete(key) }, [issue, loading, key])
  useEffect(() => {
    const what = found && !loading && unseen.get(found)?.what
    if (what && 'saved' in what) unseen.delete(found)
  }, [found, loading])

  const ask = (req: AiRequest) => {
    if (running.has(key)) return
    unseen.delete(key)
    setIssues((cur) => ({ ...cur, [key]: undefined }))
    setWaiting((w) => [...w, key])
    const done: Promise<Outcome> = run(key, req, pageMark(), found && saved ? { key: found, at: saved.at } : undefined).then((o) => {
      // 刪除生日後這裡可能已經是別的請求：只動自己那一筆
      if (running.get(key)?.done === done) {
        running.delete(key)
        unseen.set(key, { of, what: o })
      }
      return o
    })
    running.set(key, { of, done })
    void done.then((o) => settle(key, o))
  }

  // 一份解讀一個 id：重新解讀後是新的一份，追問從頭開始
  const id = found && saved ? `${found}#${saved.at}` : null
  // 每份解讀的追問各一串，換主題再回來也記得哪幾則還沒存進去
  const books = useRef(new Map<string, ThreadBook>())
  // 追問多一則、清除：先存好（刪好）再更新畫面，回傳現在的整串
  const change = async <T,>(work: (book: ThreadBook) => Promise<T>) => {
    if (!id || !found || !saved) return null
    const { at } = saved
    const book = books.current.get(id) ?? new ThreadBook(saved.followups, (list) => addFollowup(found, at, list), () => clearFollowups(found, at))
    books.current.set(id, book)
    const result = await work(book)
    const { list } = book
    setAll((cur) => (cur?.[found]?.at === at ? { ...cur, [found]: { ...cur[found], followups: list } } : cur))
    return { list, result }
  }
  const onAdd = async (entry: ThreadEntry) => (await change((b) => b.add(entry)))?.list ?? null
  const onClear = async () => {
    const r = await change((b) => b.clear())
    return { ok: r?.result ?? true, left: r?.list ?? [] }
  }

  return {
    loaded: all !== null,
    loading,
    id,
    saved,
    // 顯示的這份當時有寫近況，現在是空白
    hadContext: !!found && found !== key,
    issue,
    ask,
    onAdd,
    onClear,
  }
}

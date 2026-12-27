// 一串對話在這一頁的樣子：存進裝置的，加上還沒存進去的。八字、紫微共用，畫面和送給 AI 的前後文都看 list
import type { ThreadEntry } from '../ai'
import { capThread } from './followup'

export class ThreadBook {
  list: ThreadEntry[]
  // 還沒存進去的：留在畫面上，下一則存的時候照問的先後一起補存
  private waiting: ThreadEntry[] = []
  // 一件做完才做下一件：前一則還沒確定存進去，不會又被當成沒存；先按的清除也不會清掉後面才問的
  private last: Promise<unknown> = Promise.resolve()
  private save: (entries: ThreadEntry[]) => Promise<ThreadEntry[] | null>
  private erase: () => Promise<boolean>

  // save：接在資料庫現有的後面，回傳存好後的整串，沒存進去回 null；erase：回傳有沒有清成功
  constructor(list: ThreadEntry[], save: ThreadBook['save'], erase: ThreadBook['erase']) {
    this.list = list
    this.save = save
    this.erase = erase
  }

  private next<T>(job: () => Promise<T>): Promise<T> {
    const done = this.last.then(job)
    this.last = done.catch(() => {})
    return done
  }

  load(read: () => Promise<ThreadEntry[]>): Promise<void> {
    return this.next(async () => { this.list = await read() })
  }

  add(entry: ThreadEntry): Promise<void> {
    return this.next(async () => {
      const batch = [...this.waiting, entry]
      const stored = await this.save(batch)
      this.waiting = stored ? [] : batch
      this.list = stored ?? capThread([...this.list, entry])
    })
  }

  // 沒清成功就一則都不動
  clear(): Promise<boolean> {
    return this.next(async () => {
      const ok = await this.erase()
      if (ok) {
        this.list = []
        this.waiting = []
      }
      return ok
    })
  }
}

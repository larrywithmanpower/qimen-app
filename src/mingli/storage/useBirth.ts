// 八字、紫微、星盤共用：讀生辰 → 缺欄位就填生日 → 有舊版兩份就請使用者選
import { useEffect, useState } from 'react'
import { choosePerson, clearPerson, loadPerson, type Person, type PersonStore } from './birth'

export type BirthPhase = 'loading' | 'choose' | 'form' | 'chart'

export interface BirthState {
  phase: BirthPhase
  person: Person | null
  others: Person[]
  redo: () => void
  cancel?: () => void
  clear: () => Promise<void>
  pick: (p: Person) => Promise<void>
  saved: (p: Person) => void
}

// ready：這一頁要的欄位都有了；given：網址帶的生辰（測試用，不寫儲存）
export function useBirth(ready: (p: Person) => boolean, given: Person | null): BirthState {
  const [phase, setPhase] = useState<BirthPhase>(() => (given ? (ready(given) ? 'chart' : 'form') : 'loading'))
  const [person, setPerson] = useState<Person | null>(given)
  const [others, setOthers] = useState<Person[]>([])

  const show = (p: Person | null) => {
    setPerson(p)
    setPhase(p && ready(p) ? 'chart' : 'form')
  }
  const open = (s: PersonStore) => {
    setOthers(s.others)
    show(s.current)
  }
  useEffect(() => {
    if (given) return
    let alive = true
    loadPerson().then((s) => {
      if (!alive) return
      if (s.undecided && s.current) {
        setOthers([s.current, ...s.others])
        setPhase('choose')
      } else open(s)
    })
    return () => { alive = false }
    // 只在打開頁面時讀一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return {
    phase, person, others,
    redo: () => setPhase('form'),
    cancel: person && ready(person) ? () => setPhase('chart') : undefined,
    clear: async () => {
      await clearPerson()
      open({ current: null, others: [], undecided: false })
    },
    pick: async (p) => open(await choosePerson(p)),
    saved: (p) => {
      show(p)
      window.scrollTo(0, 0)
    },
  }
}

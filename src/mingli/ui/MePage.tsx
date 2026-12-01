// 「我的」分頁：上方切換紫微命盤／本命星盤；預設跟首頁選的那一面（墨＝紫微、星＝星盤）
// 網址 ?v=ziwei 或 ?v=astro 可指定；頁內切換只換這一頁，不改首頁選的那一面
import { lazy, useState } from 'react'
import './me.css'
import ZiweiPage from '../ziwei/ui/ZiweiPage'
import { readSide } from './side'

const AstroPage = lazy(() => import('../astro/AstroPage'))

type View = 'ziwei' | 'astro'
const VIEWS: [View, string][] = [['ziwei', '紫微命盤'], ['astro', '本命星盤']]

export default function MePage({ params }: { params: URLSearchParams }) {
  const [view, setView] = useState<View>(() => {
    const v = params.get('v')
    return v === 'ziwei' || v === 'astro' ? v : readSide() === 'star' ? 'astro' : 'ziwei'
  })
  const pick = (v: View) => { setView(v); history.replaceState(null, '', `#/me?v=${v}`) }
  return (
    <>
      <div className="ml-me-sw" role="radiogroup" aria-label="切換紫微命盤或本命星盤" data-view={view}>
        {VIEWS.map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={view === v} data-testid={`ml-me-${v}`} onClick={() => pick(v)}>{label}</button>
        ))}
      </div>
      {view === 'ziwei' ? <ZiweiPage key="ziwei" params={params} testid="ml-me" /> : <AstroPage key="astro" params={params} />}
    </>
  )
}

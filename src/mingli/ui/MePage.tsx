// 「命盤」分頁：網址 ?v=bazi、ziwei、astro 可指定；沒指定時沿用首頁選的那一面（墨＝紫微、星＝星盤）
import { lazy } from 'react'
import BaziPage from '../bazi/BaziPage'
import ZiweiPage from '../ziwei/ui/ZiweiPage'
import { readSide } from './side'

const AstroPage = lazy(() => import('../astro/AstroPage'))

export default function MePage({ params }: { params: URLSearchParams }) {
  const v = params.get('v') ?? (readSide() === 'star' ? 'astro' : 'ziwei')
  return v === 'bazi' ? <BaziPage params={params} /> : v === 'astro' ? <AstroPage params={params} /> : <ZiweiPage params={params} testid="ml-me" />
}

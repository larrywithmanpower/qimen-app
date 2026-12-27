import { Suspense, lazy, useEffect, useState } from 'react'
import './styles/tokens.css'
import './ui/ui.css'
import './ui/legal.css'
import { BrushFilters } from './ui/Bagua'
import Home from './ui/Home'
import { LegalFooter, MaintenancePage, PrivacyPage, TermsPage } from './ui/Legal'
import { fetchSiteStatus } from './ai'
import { useRealm } from './ui/fx'
import { useRoute } from './ui/route'
import { todayInfo } from './ui/today'
import TarotPage from './tarot/TarotPage'
import DailyPage from './tarot/DailyPage'
import MeihuaPage from './meihua/ui/MeihuaPage'
import ZiweiPage from './ziwei/ui/ZiweiPage'
import BaziPage from './bazi/BaziPage'
import MePage from './ui/MePage'
import RecordsPage from './ui/RecordsPage'
import ComboPage from './ui/ComboPage'
import AccuracyPage from './ui/AccuracyPage'
// 星盤用到天文計算套件（約 100 KB），用到才載入，不拖慢首頁
const AstroPage = lazy(() => import('./astro/AstroPage'))
const HoroscopePage = lazy(() => import('./astro/HoroscopePage'))

const TABS = [
  { path: '/', label: '首頁', icon: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z' },
  { path: '/records', label: '紀錄', icon: 'M6 4h12v16H6zM9 8h6M9 12h6M9 16h4' },
  { path: '/accuracy', label: '準度', icon: 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16zM8.5 12.5l2.5 2.5 4.5-5' },
  { path: '/me', label: '我的', icon: 'M12 5a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM4.5 20c1.5-4 4.3-5.5 7.5-5.5s6 1.5 7.5 5.5' },
] as const

// 紫微頁跟「我的」是同一頁，亮「我的」（我的裡另有本命星盤）；合併解讀亮「紀錄」；塔羅、梅花、八字亮首頁
const tabOf = (path: string) => (path === '/ziwei' ? '/me' : path === '/combo' ? '/records' : ['/records', '/accuracy', '/me'].includes(path) ? path : '/')
// 塔羅、今日一牌、梅花、八字右上角放回首頁鈕；紫微照設計稿放日期
const isMethodPage = (path: string) => ['/tarot', '/daily', '/meihua', '/bazi', '/astro', '/horoscope'].includes(path)

// 其他網址（含舊的 #/qimen）一律導回首頁
const KNOWN_PATHS = ['/', '/tarot', '/daily', '/meihua', '/astro', '/horoscope', '/ziwei', '/bazi', '/records', '/combo', '/accuracy', '/me', '/privacy', '/terms']

// 頂部日期：「11 月 30 日・小雪」（節氣只留名稱，不寫第幾天）
function today() {
  const d = new Date()
  const term = todayInfo(d).term.replace(/第.+天$/, '')
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日・${term}`
}

export default function MingliApp() {
  const route = useRoute()
  const realm = useRealm()
  const active = tabOf(route.path)
  // 維護狀態還沒回來前照常顯示；失敗時 fetchSiteStatus 自己回正常
  const [maintenance, setMaintenance] = useState(false)

  // effect 不可有回傳值：新版 Chrome 的 scrollTo 會回傳 Promise，被 React 當成 cleanup 會整棵卸掉
  useEffect(() => { window.scrollTo(0, 0) }, [route.hash])
  useEffect(() => {
    let alive = true
    fetchSiteStatus().then((s) => { if (alive) setMaintenance(s.maintenance) })
    return () => { alive = false }
  }, [])
  useEffect(() => {
    if (!KNOWN_PATHS.includes(route.path)) location.replace('#/')
  }, [route.path])

  let page
  switch (route.path) {
    case '/tarot':
      page = <TarotPage seedParam={route.params.get('seed')} />
      break
    case '/daily':
      page = <DailyPage />
      break
    case '/meihua':
      page = <MeihuaPage params={route.params} />
      break
    case '/ziwei':
      page = <ZiweiPage params={route.params} />
      break
    case '/bazi':
      page = <BaziPage params={route.params} />
      break
    case '/astro':
      page = <AstroPage params={route.params} />
      break
    case '/horoscope':
      page = <HoroscopePage params={route.params} />
      break
    case '/records':
      page = <RecordsPage />
      break
    case '/combo':
      page = <ComboPage params={route.params} />
      break
    case '/accuracy':
      page = <AccuracyPage />
      break
    case '/me':
      page = <MePage params={route.params} />
      break
    case '/privacy':
      page = <PrivacyPage />
      break
    case '/terms':
      page = <TermsPage />
      break
    default:
      page = <Home />
  }
  // 維護中整站只顯示維護頁；隱私與免責頁照樣能看
  const isLegalPath = route.path === '/privacy' || route.path === '/terms'
  if (maintenance && !isLegalPath) page = <MaintenancePage />

  return (
    <div className="ml-app" data-ml-realm={realm}>
      <div className="ml-grain" aria-hidden="true" />
      <BrushFilters />
      <header className="ml-header">
        <div className="ml-header-inner">
          <a className="ml-brand" href="#/">星墨</a>
          <nav className="ml-topnav" aria-label="主選單">
            {TABS.map((t) => (
              <a key={t.path} className="ml-tab" href={`#${t.path}`} aria-current={active === t.path ? 'page' : undefined}>{t.label}</a>
            ))}
          </nav>
          <div className="ml-header-end">
            {isMethodPage(route.path)
              ? <a className="ml-homebtn" href="#/">回首頁</a>
              : <span className="ml-date" data-testid="ml-today">{today()}</span>}
          </div>
        </div>
      </header>
      <main className="ml-main" key={route.hash}><Suspense fallback={null}>{page}</Suspense><LegalFooter /></main>
      <nav className="ml-tabbar" aria-label="底部分頁">
        {TABS.map((t) => (
          <a key={t.path} className="ml-tabbar-item" href={`#${t.path}`} aria-current={active === t.path ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={t.icon} /></svg>
            <span className="ml-tabbar-label">{t.label}</span>
          </a>
        ))}
      </nav>
    </div>
  )
}

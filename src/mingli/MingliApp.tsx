import { Suspense, lazy, useEffect, useState } from 'react'
import './styles/tokens.css'
import './ui/ui.css'
import './ui/legal.css'
import './ui/v3.css'
import { BrushFilters } from './ui/Bagua'
import Home from './ui/Home'
import { LegalFooter, MaintenancePage, PrivacyPage, TermsPage } from './ui/Legal'
import { fetchSiteStatus } from './ai'
import { useRealm } from './ui/fx'
import { useRoute } from './ui/route'
import { todayInfo } from './ui/today'
import AskPage from './ui/AskPage'
import BirthRoute from './ui/BirthPage'
import TarotPage from './tarot/TarotPage'
import DailyPage from './tarot/DailyPage'
import MeihuaPage from './meihua/ui/MeihuaPage'
import ZiweiPage from './ziwei/ui/ZiweiPage'
import BaziPage from './bazi/BaziPage'
import MePage from './ui/MePage'
import RecordsPage from './ui/RecordsPage'
import ComboPage from './ui/ComboPage'
// 星盤用到天文計算套件（約 100 KB），用到才載入，不拖慢首頁
const AstroPage = lazy(() => import('./astro/AstroPage'))
const HoroscopePage = lazy(() => import('./astro/HoroscopePage'))

const TABS = [
  { path: '/', label: '今天' },
  { path: '/ask', label: '問一件事' },
  { path: '/me', label: '命盤' },
  { path: '/records', label: '紀錄' },
] as const

// 目前網址屬於哪一個分頁；今日一牌、星座運勢、隱私與免責亮「今天」
const TAB_OF: Record<string, string> = {
  '/ask': '/ask', '/tarot': '/ask', '/meihua': '/ask',
  '/me': '/me', '/bazi': '/me', '/ziwei': '/me', '/astro': '/me', '/birth': '/me',
  '/records': '/records', '/accuracy': '/records', '/combo': '/records',
}

// 其他網址（含舊的 #/qimen）一律導回首頁
const KNOWN_PATHS = ['/', '/ask', '/birth', '/tarot', '/daily', '/meihua', '/astro', '/horoscope', '/ziwei', '/bazi', '/records', '/combo', '/accuracy', '/me', '/privacy', '/terms']

// 今天頁的日期：「11 月 30 日・小雪」（節氣只留名稱，不寫第幾天）
function today() {
  const d = new Date()
  const term = todayInfo(d).term.replace(/第.+天$/, '')
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日・${term}`
}

export default function MingliApp() {
  const route = useRoute()
  const realm = useRealm()
  const active = TAB_OF[route.path] ?? '/'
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
    case '/ask':
      page = <AskPage />
      break
    case '/birth':
      page = <BirthRoute />
      break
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
    // 「準度」併進紀錄：舊網址直接打開對答案那一邊
    case '/accuracy':
      page = <RecordsPage view="due" />
      break
    case '/records':
      page = <RecordsPage />
      break
    case '/combo':
      page = <ComboPage params={route.params} />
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
          {route.path === '/' && <span className="ml-date" data-testid="ml-today">{today()}</span>}
          <nav className="ml-topnav" aria-label="主選單">
            {TABS.map((t) => (
              <a key={t.path} className="ml-tab" href={`#${t.path}`} aria-current={active === t.path ? 'page' : undefined}>{t.label}</a>
            ))}
          </nav>
        </div>
      </header>
      <main className="ml-main" key={route.hash}><Suspense fallback={null}>{page}</Suspense><LegalFooter /></main>
      <nav className="ml-tabbar" aria-label="底部分頁">
        {TABS.map((t) => (
          <a key={t.path} className="ml-tabbar-item" href={`#${t.path}`} aria-current={active === t.path ? 'page' : undefined}>
            {t.label}
          </a>
        ))}
      </nav>
    </div>
  )
}

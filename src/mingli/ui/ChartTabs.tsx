// 命盤三頁共用的切換：八字／紫微／星盤
const TABS = [['bazi', '八字'], ['ziwei', '紫微'], ['astro', '星盤']] as const

export default function ChartTabs({ now }: { now: (typeof TABS)[number][0] }) {
  return (
    <nav className="ml-v-tabs" aria-label="命盤種類">
      {TABS.map(([v, label]) => (
        <a key={v} href={`#/${v}`} data-testid={`ml-me-${v}`} aria-current={v === now ? 'page' : undefined}>{label}</a>
      ))}
    </nav>
  )
}

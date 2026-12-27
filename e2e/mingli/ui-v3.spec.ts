import type { Page } from 'playwright/test'
import { BASE, SIZES, askQuestion, checkContrast, checkFont, checkLayout, expect, fillBirth, getStored, prepare, putStored, settled, test } from './checks'
import { drawThree, templateReading } from '../../src/mingli/tarot/engine'

// 新介面：舊網址、四種寬度的字級／點擊區／對比／橫向捲動、農曆填生日、可以這樣做、點宮位的滑出說明
const NOW = Date.UTC(2026, 10, 27, 4, 0, 0) // 台灣 2026-11-27 中午
const BIRTH = 'd=1990-07-05&t=4&g=%E7%94%B7'
const PICKS: [number, number, number] = [3, 9, 17]
const drawn = drawThree(4271, PICKS)
const MOCK_URL = '/__mock-ai'

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await prepare(page)
  await page.clock.setFixedTime(NOW)
})

const rec = (i: number, over: Record<string, unknown> = {}) => ({
  id: `meihua-${i}`, kind: 'meihua', at: NOW - i * 86400_000, question: `要不要換工作 ${i}`, title: '雷地豫', level: '吉', tone: '吉', facts: {}, verdict: '可以動', followups: [],
  reading: { verdict: '可以動', tone: '吉', paragraphs: [{ title: '答案', text: '可以', basis: ['依據'], cards: [] }], prediction: { claim: '一個月內有面試通知', dueDate: i % 2 ? '2026-11-20' : '2026-12-20' } },
  ...over,
})
const RECORDS = [rec(1), rec(2), rec(3, { outcome: { result: 'hit', at: NOW - 1000 } }), rec(5, { kind: 'tarot', id: 'tarot-5', title: '愚者 正位・正義 逆位・星星 正位' }), rec(6, { reading: null }), rec(8, { kind: 'combo', id: 'combo-8', sources: ['meihua-1', 'tarot-5'], combo: { meihuaTitle: '雷地豫', meihuaLevel: '吉', tarotTitle: '愚者 正位', tarotQuestion: '要不要換工作' } })]

async function seedRecords(page: Page) {
  await page.goto(`${BASE}#/`)
  await expect(page.getByTestId('ml-home')).toBeVisible()
  await putStored(page, { 'ml-records': RECORDS })
}
async function withAi(page: Page, reading: Record<string, unknown>) {
  await page.addInitScript((url) => { (window as unknown as { __MINGLI_AI_URL__: string }).__MINGLI_AI_URL__ = url }, MOCK_URL)
  await page.route(`**${MOCK_URL}`, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: r.request().method() === 'GET' ? '{"ai":true,"maintenance":false}' : JSON.stringify(reading) }))
}
const tarotReading = (over: Record<string, unknown> = {}) => ({
  verdict: '先把條件談清楚', tone: templateReading(drawn).tone,
  paragraphs: [{ title: '現在', text: '先整理手上的事', basis: ['第一張'], cards: [{ id: 'c', title: '卡', source: '來源' }] }],
  prediction: { claim: '一個月內有消息', dueDate: '2026-12-20' }, ...over,
})
async function drawTarot(page: Page) {
  await page.goto(`${BASE}#/tarot?seed=4271`)
  await askQuestion(page)
  for (const p of PICKS) { await page.getByTestId('ml-fan-card').nth(p).dispatchEvent('click'); await page.getByTestId('ml-fan-card').nth(p).dispatchEvent('click') }
}

// ───────── 舊網址 ─────────
const OLD_URLS: [string, string][] = [
  ['#/tarot', '[data-testid="ml-question-input"]'],
  ['#/tarot?seed=4271', '[data-testid="ml-question-input"]'],
  ['#/meihua', '[data-testid="ml-question-input"]'],
  ['#/meihua?a=12&b=34', '[data-testid="ml-question-input"]'],
  ['#/ziwei', '[data-testid="ml-birth-form"]'],
  [`#/ziwei?${BIRTH}`, '[data-testid="ml-chart"]'],
  ['#/astro', '[data-testid="ml-birth-form"]'],
  ['#/astro?d=1990-07-05&t=08:15&c=taipei', '[data-testid="ml-astro-big3"]'],
  ['#/bazi', '[data-testid="ml-birth-form"]'],
  ['#/bazi?d=1990-05-15&t=08:30&g=%E5%A5%B3', '[data-testid="ml-bz-table"]'],
  ['#/me', '[data-testid="ml-birth-form"]'],
  ['#/me?v=ziwei', '[data-testid="ml-birth-form"]'],
  ['#/me?v=astro', '[data-testid="ml-birth-form"]'],
  ['#/records', '[data-testid="ml-records"]'],
  ['#/accuracy', '[data-testid="ml-rec-empty"]'],
  ['#/combo?m=meihua-1&t=tarot-5', '[data-testid="ml-combo-page"], [data-testid="ml-combo-missing"], [data-testid="ml-combo-noai"]'],
  ['#/daily', '[data-testid="ml-daily"]'],
  ['#/horoscope', '[data-testid="ml-horoscope"]'],
  ['#/horoscope?s=leo', '[data-testid="ml-horoscope"]'],
  ['#/privacy', 'text=隱私'],
  ['#/terms', 'text=免責'],
]
for (const [hash, sel] of OLD_URLS) {
  test(`舊網址 ${hash} 到對的頁`, async ({ page }) => {
    await page.goto(`${BASE}${hash}`)
    await expect(page.locator('.ml-main').locator(sel).first()).toBeVisible()
    expect(new URL(page.url()).hash).toBe(hash)
  })
}

// ───────── 四種寬度 ─────────
const PAGES: { name: string; open: (page: Page) => Promise<void> }[] = [
  { name: '問一件事', open: async (p) => { await p.goto(`${BASE}#/ask`); await expect(p.getByTestId('ml-ask')).toBeVisible() } },
  { name: '填生日（空白）', open: async (p) => { await p.goto(`${BASE}#/birth`); await expect(p.getByTestId('ml-birth-form')).toBeVisible() } },
  { name: '填生日（農曆閏月、只知道時辰）', open: async (p) => { await p.goto(`${BASE}#/birth`); await fillBirth(p, { lunar: { y: 1990, m: 5, d: 15, leap: true }, hour: 4, gender: '女' }) } },
  { name: '塔羅結果', open: async (p) => { await drawTarot(p); await expect(p.getByTestId('ml-reading')).toBeVisible() } },
  { name: '塔羅結果（AI）', open: async (p) => { await withAi(p, tarotReading({ advice: '今天先寫下三個條件' })); await drawTarot(p); await expect(p.getByTestId('ml-ai-reading')).toBeVisible() } },
  { name: '梅花結果', open: async (p) => { await p.goto(`${BASE}#/meihua?a=12&b=34`); await askQuestion(p); await p.getByTestId('ml-to-reading').click(); await expect(p.getByTestId('ml-reading')).toBeVisible() } },
  { name: '紫微', open: async (p) => { await p.goto(`${BASE}#/ziwei?${BIRTH}`); await expect(p.getByTestId('ml-chart')).toBeVisible() } },
  { name: '星盤', open: async (p) => { await p.goto(`${BASE}#/astro?d=1990-07-05&t=08:15&c=taipei`); await expect(p.getByTestId('ml-astro-big3')).toBeVisible() } },
  { name: '八字', open: async (p) => { await p.goto(`${BASE}#/bazi?d=1990-05-15&t=08:30&g=%E5%A5%B3`); await expect(p.getByTestId('ml-bz-table')).toBeVisible() } },
  { name: '紀錄', open: async (p) => { await seedRecords(p); await p.goto(`${BASE}#/records`); await p.reload(); await expect(p.getByTestId('ml-records')).toBeVisible() } },
  { name: '對答案', open: async (p) => { await seedRecords(p); await p.goto(`${BASE}#/accuracy`); await p.reload(); await expect(p.getByTestId('ml-acc-due').first()).toBeVisible() } },
  { name: '每日一牌', open: async (p) => { await p.goto(`${BASE}#/daily`); await expect(p.getByTestId('ml-daily')).toBeVisible() } },
  { name: '每日運勢', open: async (p) => { await p.goto(`${BASE}#/horoscope?s=leo`); await expect(p.getByTestId('ml-horoscope')).toBeVisible() } },
  { name: '隱私權', open: async (p) => { await p.goto(`${BASE}#/privacy`); await expect(p.locator('.ml-main h1')).toBeVisible() } },
  { name: '合看', open: async (p) => { await seedRecords(p); await p.goto(`${BASE}#/combo?m=meihua-1&t=tarot-5`); await p.reload(); await expect(p.getByTestId('ml-combo-page')).toBeVisible() } },
]
for (const size of SIZES) {
  for (const pg of PAGES) {
    test(`版面 ${size.width}：${pg.name}：不橫向捲動、字 ≥15px、點擊區 ≥44px、對比 ≥4.5`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height })
      await pg.open(page)
      await page.evaluate(() => document.fonts.ready)
      await settled(page)
      expect(await checkLayout(page)).toEqual([])
      expect(await checkFont(page, '.ml-app')).toEqual([])
      expect(await checkContrast(page, '.ml-app')).toEqual([])
    })
  }
}

// ───────── 圖 ─────────
test('問一件事的塔羅牌跟著使用者選的牌面：沒選過是星空，選水墨就是水墨', async ({ page }) => {
  const images = () => page.getByTestId('ml-ask-cards').locator('span').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundImage.replace(/^.*\/mingli\//, '').replace('")', '')))
  await page.goto(`${BASE}#/ask`)
  await expect.poll(images).toEqual(['tarot-star/back.webp', 'tarot-star/back.webp', 'tarot-star/major-17.webp'])
  await page.goto(`${BASE}#/daily`)
  await page.getByTestId('ml-deck-ink').click()
  await page.goto(`${BASE}#/ask`)
  await expect.poll(images).toEqual(['tarot/back.webp', 'tarot/back.webp', 'tarot/major-17.webp'])
  await page.reload()
  await expect.poll(images).toEqual(['tarot/back.webp', 'tarot/back.webp', 'tarot/major-17.webp'])
})

test('紀錄頁的孟婆：圖夠大，臉和手上的碗都在畫面裡、沒被標題或內容蓋住', async ({ page }) => {
  for (const [width, height] of [[390, 844], [1440, 960]]) {
    await page.setViewportSize({ width, height })
    await seedRecords(page)
    await page.goto(`${BASE}#/accuracy`)
    await page.reload()
    await expect(page.getByTestId('ml-records')).toBeVisible()
    const r = await page.locator('.ml-rc-fig').evaluate(async (el) => {
      const img = new Image()
      img.src = getComputedStyle(el).backgroundImage.slice(5, -2)
      await img.decode()
      const b = el.getBoundingClientRect()
      const k = b.width / img.naturalWidth
      const box = (l: number, t: number, rr: number, bb: number) => ({ l: b.left + l * k, t: b.top + t * k, r: b.left + rr * k, b: b.top + bb * k })
      const texts = [...document.querySelectorAll('.ml-rc h1 .ml-v-ph, .ml-rc-tabs, .ml-rc-du')].map((e) => e.getBoundingClientRect()).filter((x) => x.width > 0)
      const hit = (x: { l: number; t: number; r: number; b: number }) => texts.some((t) => t.left < x.r && x.l < t.right && t.top < x.b && x.t < t.bottom)
      const face = box(480, 180, 640, 420), bowl = box(625, 620, 880, 755) // 臉、碗在原圖 1024×1536 上的位置
      return { natural: [img.naturalWidth, img.naturalHeight], shown: b.height, face, bowl, faceHit: hit(face), bowlHit: hit(bowl), low: b.top + b.height }
    })
    expect(r.natural).toEqual([1024, 1536])
    for (const p of [r.face, r.bowl]) {
      expect(p.l, `${width}`).toBeGreaterThan(0)
      expect(p.r, `${width}`).toBeLessThan(width)
      expect(p.t, `${width}`).toBeGreaterThan(0)
      expect(p.b, `${width}`).toBeLessThan(Math.min(height, r.low))
    }
    expect([r.faceHit, r.bowlHit], `${width}`).toEqual([false, false])
  }
})

// ───────── 填生日：農曆 ─────────
test.describe('填生日', () => {
  test.use({ viewport: { width: 390, height: 844 } })
  test('還沒到的日子不能送出，並說明原因', async ({ page }) => {
    await page.goto(`${BASE}#/birth`)
    await fillBirth(page, { date: '2026-11-28', clock: '08:15', gender: '女' }) // 今天是 11-27
    await expect(page.getByText('這一天還沒到')).toBeVisible()
    await expect(page.getByTestId('ml-make-chart')).toBeDisabled()
    await fillBirth(page, { date: '2026-11-27' })
    await expect(page.getByTestId('ml-make-chart')).toBeEnabled()
  })
  test('農曆：真的有閏月才出現「是閏 X 月」，換算出的國曆直接顯示，存檔存國曆；生日不出現在任何請求', async ({ page }) => {
    const seen: string[] = []
    page.on('request', (r) => seen.push(`${decodeURIComponent(r.url())}\n${r.postData() ?? ''}`))
    await page.goto(`${BASE}#/birth`)
    await fillBirth(page, { lunar: { y: 1990, m: 4, d: 1 } })
    await expect(page.getByTestId('ml-birth-leap')).toHaveCount(0)
    await fillBirth(page, { lunar: { y: 1990, m: 5, d: 15 } })
    await expect(page.getByTestId('ml-birth-leap')).toBeVisible()
    await expect(page.getByTestId('ml-birth-solar')).toContainText('1990')
    await expect(page.getByTestId('ml-birth-solar')).toContainText(/6\s*月\s*7\s*日/)
    await page.getByTestId('ml-birth-leap').check()
    await expect(page.getByTestId('ml-birth-solar')).toContainText(/7\s*月\s*7\s*日/)
    await fillBirth(page, { clock: '08:15', gender: '女' })
    await expect(page.getByTestId('ml-birth-pillar').first()).toBeVisible()
    await page.getByTestId('ml-make-chart').click()
    await expect(page.getByTestId('ml-birth-form')).toHaveCount(0)
    expect(await getStored(page, 'ml-person')).toMatchObject({ current: { date: '1990-07-07', clock: '08:15', timeIndex: 4, gender: '女' } })
    for (const h of ['#/ziwei', '#/astro', '#/bazi']) { await page.goto(`${BASE}${h}`); await expect(page.getByTestId('ml-birth-form')).toHaveCount(0) }
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.filter((s) => /1990[-/年]?0?[57][-/月]?(0?7|15)|19900707|19900515/.test(s))).toEqual([])
  })
})

// ───────── 可以這樣做（advice） ─────────
test.describe('可以這樣做', () => {
  test.use({ viewport: { width: 390, height: 844 } })
  test('AI 有回就顯示', async ({ page }) => {
    await withAi(page, tarotReading({ advice: '今天先寫下三個條件' }))
    await drawTarot(page)
    await expect(page.getByTestId('ml-advice')).toContainText('今天先寫下三個條件')
  })
  test('線上後端還沒更新（沒有這一欄）：整列不顯示，其他照常', async ({ page }) => {
    await withAi(page, tarotReading())
    await drawTarot(page)
    await expect(page.getByTestId('ml-ai-reading')).toContainText('先整理手上的事')
    await expect(page.getByTestId('ml-advice')).toHaveCount(0)
  })
})

// ───────── 紫微：點別的宮 ─────────
test('手機點別的宮：說明從下方滑出，Esc、點外面、關閉鈕都關得掉', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${BASE}#/ziwei?${BIRTH}`)
  const palace = page.getByTestId('ml-palace').nth(5)
  const sheet = page.getByTestId('ml-palace-sheet')
  await palace.focus()
  await page.keyboard.press('Enter')
  await expect(sheet).toBeVisible()
  expect(await checkLayout(page)).toEqual([])
  expect(await checkFont(page, '[data-testid="ml-palace-sheet"]')).toEqual([])
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await palace.click()
  await expect(sheet).toBeVisible()
  await page.mouse.click(195, 20)
  await expect(sheet).toBeHidden()
  await palace.click()
  await page.getByTestId('ml-palace-close').click()
  await expect(sheet).toBeHidden()
})

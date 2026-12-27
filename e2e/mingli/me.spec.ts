import { BASE, SIZES, checkContrast, checkLayout, expect, pickDate, prepare, test } from './checks'

// 「我的」分頁：首頁在墨開紫微命盤、在星開本命星盤；頁內可切換；紫微、星盤的出生資料互帶
test.use({ viewport: { width: 390, height: 844 } })
test.beforeEach(async ({ page }) => { await prepare(page) })

const tab = (page: import('@playwright/test').Page) => page.locator('.ml-tabbar-item', { hasText: '我的' })

test('首頁在墨 → 我的是紫微命盤；切到星 → 我的是本命星盤；手機也點得到星盤', async ({ page }) => {
  await page.goto(BASE)
  await tab(page).click()
  await expect(page.getByTestId('ml-me')).toBeVisible()
  await expect(page.getByTestId('ml-me-ziwei')).toHaveAttribute('aria-checked', 'true')
  await page.goto(BASE)
  await page.getByTestId('ml-side-star').click()
  await tab(page).click()
  await expect(page.getByTestId('ml-astro')).toBeVisible()
  await expect(page.getByTestId('ml-me-astro')).toHaveAttribute('aria-checked', 'true')
  await expect(tab(page)).toHaveAttribute('aria-current', 'page')
})

test('頁內切換：紫微 ↔ 星盤，網址跟著記；重新整理留在同一個', async ({ page }) => {
  await page.goto(`${BASE}#/me`)
  await page.getByTestId('ml-me-astro').click()
  await expect(page.getByTestId('ml-astro')).toBeVisible()
  expect(page.url()).toContain('#/me?v=astro')
  await page.reload()
  await expect(page.getByTestId('ml-astro')).toBeVisible()
  await page.getByTestId('ml-me-ziwei').click()
  await expect(page.getByTestId('ml-me')).toBeVisible()
  // 頁內切換不改首頁選的那一面
  await page.goto(BASE)
  await expect(page.getByTestId('ml-side-ink')).toHaveAttribute('aria-checked', 'true')
})

test('先排星盤 → 紫微自動帶入生日與時辰，只差選性別', async ({ page }) => {
  await page.goto(`${BASE}#/me?v=astro`)
  await pickDate(page, '1975-07-01', 'ml-astro-date')
  await page.getByTestId('ml-astro-time').fill('14:20')
  await page.getByTestId('ml-astro-make').click()
  await expect(page.getByTestId('ml-astro-asc')).not.toBeEmpty()
  await page.getByTestId('ml-me-ziwei').click()
  // 生辰共用一份：帶入的內容用文字列出，只剩性別要選
  await expect(page.getByTestId('ml-prefill-note')).toContainText('1975 年 7 月 1 日・14:20')
  await expect(page.getByTestId('ml-time-7')).toHaveCount(0)
  await expect(page.getByTestId('ml-make-chart')).toBeDisabled()
  await page.getByTestId('ml-gender-女').click()
  await page.getByTestId('ml-make-chart').click()
  await expect(page.getByTestId('ml-me')).toHaveAttribute('data-phase', 'chart')
  // 14:20＝未時：重新輸入時的整張表單裡，未時是按下的
  await page.getByTestId('ml-redo').click()
  await expect(page.getByTestId('ml-time-7')).toHaveAttribute('aria-pressed', 'true')
})

test('先排紫微 → 星盤自動帶入生日，提示紫微填的時辰，時間要自己填', async ({ page }) => {
  await page.goto(`${BASE}#/me?v=ziwei`)
  await pickDate(page, '1990-07-05')
  await page.getByTestId('ml-time-4').click()
  await page.getByTestId('ml-gender-男').click()
  await page.getByTestId('ml-make-chart').click()
  await expect(page.getByTestId('ml-me')).toHaveAttribute('data-phase', 'chart')
  await page.getByTestId('ml-me-astro').click()
  await expect(page.getByTestId('ml-astro-prefill')).toContainText('辰時（7–9 點）')
  await expect(page.getByTestId('ml-astro-time')).toHaveValue('')
  await expect(page.getByTestId('ml-astro-make')).toBeDisabled()
  await page.getByTestId('ml-astro-time').fill('08:10')
  await page.getByTestId('ml-astro-make').click()
  await expect(page.getByTestId('ml-astro')).toHaveAttribute('data-phase', 'chart')
  await expect(page.getByTestId('ml-astro-who')).toContainText('1990 年 7 月 5 日')
})

test('首頁「本命星盤」卡、運勢頁「排我的本命星盤」都到我的・星盤', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto(BASE)
  await page.getByTestId('ml-side-star').click()
  await page.getByTestId('ml-go-astro').click()
  await expect(page.getByTestId('ml-me-astro')).toHaveAttribute('aria-checked', 'true')
  await page.goto(`${BASE}#/horoscope?sign=leo`)
  await page.getByTestId('ml-horo-natal').click()
  await expect(page.getByTestId('ml-me-astro')).toHaveAttribute('aria-checked', 'true')
})

for (const size of SIZES) {
  test(`版面：${size.name} ${size.width} 寬「我的」兩個畫面沒有橫向捲動、對比 ≥4.5`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    for (const v of ['ziwei', 'astro']) {
      await page.goto(`${BASE}#/me?v=${v}`)
      await expect(page.getByTestId(`ml-me-${v}`)).toHaveAttribute('aria-checked', 'true')
      expect(await checkLayout(page), v).toEqual([])
      expect(await checkContrast(page, '.ml-me-sw'), v).toEqual([])
    }
  })
}

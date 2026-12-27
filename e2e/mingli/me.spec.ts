import { BASE, SIZES, checkContrast, checkLayout, expect, fillBirth, prepare, test } from './checks'

// 「命盤」分頁：首頁在墨開紫微命盤、在星開本命星盤；八字／紫微／星盤可切換；三種盤共用同一份生日
test.use({ viewport: { width: 390, height: 844 } })
test.beforeEach(async ({ page }) => { await prepare(page) })

const tab = (page: import('@playwright/test').Page) => page.locator('.ml-tabbar-item', { hasText: '命盤' })

test('首頁在墨 → 命盤是紫微；切到星 → 命盤是本命星盤；手機也點得到星盤', async ({ page }) => {
  // 沒填過生日：先到填生日；填好才看得到「八字／紫微／星盤」
  await page.goto(BASE)
  await tab(page).click()
  await fillBirth(page, { date: '1975-07-01', clock: '14:20', gender: '女' })
  await page.getByTestId('ml-make-chart').click()
  await expect(page.getByTestId('ml-me')).toBeVisible()
  await expect(page.getByTestId('ml-me-ziwei')).toHaveAttribute('aria-current', 'page')
  await page.goto(BASE)
  await page.getByTestId('ml-side-star').click()
  await tab(page).click()
  await expect(page.getByTestId('ml-astro')).toBeVisible()
  await expect(page.getByTestId('ml-me-astro')).toHaveAttribute('aria-current', 'page')
  await expect(tab(page)).toHaveAttribute('aria-current', 'page')
})

test('頁內切換：八字 ↔ 紫微 ↔ 星盤，網址跟著記；重新整理留在同一個', async ({ page }) => {
  await page.goto(`${BASE}#/me`)
  await page.getByTestId('ml-gender-女').waitFor()
  await fillBirth(page, { date: '1975-07-01', clock: '14:20', gender: '女' })
  await page.getByTestId('ml-make-chart').click()
  await page.getByTestId('ml-me-astro').click()
  await expect(page.getByTestId('ml-astro')).toHaveAttribute('data-phase', 'chart')
  expect(page.url()).toContain('#/astro')
  await page.reload()
  await expect(page.getByTestId('ml-astro')).toHaveAttribute('data-phase', 'chart')
  await page.getByTestId('ml-me-ziwei').click()
  await expect(page.getByTestId('ml-chart')).toBeVisible()
  await page.getByTestId('ml-me-bazi').click()
  await expect(page.getByTestId('ml-bz-table')).toBeVisible()
  // 頁內切換不改首頁選的那一面
  await page.goto(BASE)
  await expect(page.getByTestId('ml-side-ink')).toHaveAttribute('aria-checked', 'true')
})

test('先在星盤填生日 → 紫微、八字直接出盤，不用再填', async ({ page }) => {
  await page.goto(`${BASE}#/me?v=astro`)
  await fillBirth(page, { date: '1975-07-01', clock: '14:20' })
  await expect(page.getByTestId('ml-make-chart')).toBeDisabled() // 還沒選性別
  await page.getByTestId('ml-gender-女').click()
  await page.getByTestId('ml-make-chart').click()
  await expect(page.getByTestId('ml-astro-asc')).not.toBeEmpty()
  await page.getByTestId('ml-me-ziwei').click()
  await expect(page.getByTestId('ml-chart')).toBeVisible()
  // 改生日：原本填的都帶進來；14:20＝未時
  await page.getByTestId('ml-redo').click()
  await expect(page.getByTestId('ml-birth-form')).toHaveAttribute('data-date', '1975-07-01')
  await expect(page.getByTestId('ml-birth-clock')).toHaveValue('14:20')
  await page.getByTestId('ml-birth-mode-hour').click()
  await expect(page.getByTestId('ml-time-7')).toBeVisible()
  await page.getByTestId('ml-birth-mode-clock').click()
  await expect(page.getByText('這是未時')).toBeVisible()
  await page.getByTestId('ml-birth-cancel').click()
  await expect(page.getByTestId('ml-chart')).toBeVisible()
})

test('在紫微只填時辰 → 星盤當成不知道幾點幾分；改生日補上時間就有上升', async ({ page }) => {
  await page.goto(`${BASE}#/me?v=ziwei`)
  await fillBirth(page, { date: '1990-07-05', hour: 4, gender: '男' })
  await page.getByTestId('ml-make-chart').click()
  await expect(page.getByTestId('ml-me')).toHaveAttribute('data-phase', 'chart')
  await page.getByTestId('ml-me-astro').click()
  await expect(page.getByTestId('ml-astro-notime')).toBeVisible()
  await expect(page.getByTestId('ml-astro-asc')).toHaveCount(0)
  await page.getByTestId('ml-redo').click()
  await expect(page.getByTestId('ml-time-4')).toHaveAttribute('aria-pressed', 'true')
  await fillBirth(page, { clock: '08:10' })
  await page.getByTestId('ml-make-chart').click()
  await expect(page.getByTestId('ml-astro-asc')).toBeVisible()
  await expect(page.getByTestId('ml-who')).toContainText('1990 年 7 月 5 日 08:10')
})

test('首頁「本命星盤」卡、運勢頁「排我的本命星盤」都到命盤的星盤', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto(BASE)
  await page.getByTestId('ml-side-star').click()
  await page.getByTestId('ml-go-astro').click()
  await expect(page.getByTestId('ml-astro').getByTestId('ml-birth-form')).toBeVisible()
  await page.goto(`${BASE}#/horoscope?sign=leo`)
  await page.getByTestId('ml-horo-natal').click()
  await expect(page.getByTestId('ml-astro').getByTestId('ml-birth-form')).toBeVisible()
})

for (const size of SIZES) {
  test(`版面：${size.name} ${size.width} 寬命盤三個填生日畫面沒有橫向捲動、對比 ≥4.5`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    for (const v of ['bazi', 'ziwei', 'astro']) {
      await page.goto(`${BASE}#/me?v=${v}`)
      await expect(page.getByTestId('ml-birth-form')).toBeVisible()
      expect(await checkLayout(page), v).toEqual([])
      expect(await checkContrast(page, '.ml-v'), v).toEqual([])
    }
  })
}

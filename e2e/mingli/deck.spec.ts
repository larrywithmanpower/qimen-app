import type { Page } from 'playwright/test'
import { BASE, askQuestion, checkLayout, expect, prepare, test } from './checks'

// 牌面風格切換：預設星空；塔羅頁、今日一牌頁共用同一個設定，重新整理後記得
test.use({ viewport: { width: 390, height: 844 } })

const fanImg = (page: Page) => page.getByTestId('ml-fan-card').first().locator('img')
const dailyFace = (page: Page) => page.getByTestId('ml-daily-card').locator('.ml-face-art img')

test('預設星空，切到水墨後兩頁都換，重新整理仍是水墨', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await prepare(page)
  await page.goto(BASE + '#/tarot?seed=4271')
  await expect(page.getByTestId('ml-tarot')).toBeVisible()
  await askQuestion(page)

  // 第一次打開：星空
  await expect(page.getByTestId('ml-deck-star')).toHaveAttribute('aria-pressed', 'true')
  await expect(fanImg(page)).toHaveAttribute('src', /\/mingli\/tarot-star\/back-sm\.webp$/)

  // 切水墨：牌堆馬上換圖
  await page.getByTestId('ml-deck-ink').click()
  await expect(page.getByTestId('ml-deck-ink')).toHaveAttribute('aria-pressed', 'true')
  await expect(fanImg(page)).toHaveAttribute('src', /\/mingli\/tarot\/back-sm\.webp$/)

  // 重新整理仍是水墨
  await page.reload()
  await expect(page.getByTestId('ml-tarot')).toBeVisible()
  await expect(page.getByTestId('ml-deck-ink')).toHaveAttribute('aria-pressed', 'true')

  // 今日一牌頁跟著是水墨
  await page.goto(BASE + '#/daily')
  await expect(page.getByTestId('ml-daily')).toBeVisible()
  await expect(page.getByTestId('ml-deck-ink')).toHaveAttribute('aria-pressed', 'true')
  await expect(dailyFace(page)).toHaveAttribute('src', /\/mingli\/tarot\/(major|wands|cups|swords|pentacles)-\d{2}\.webp$/)

  // 在今日一牌頁切回星空，牌面馬上換、且已載入
  await page.getByTestId('ml-deck-star').click()
  await expect(dailyFace(page)).toHaveAttribute('src', /\/mingli\/tarot-star\/(major|wands|cups|swords|pentacles)-\d{2}\.webp$/)
  await expect.poll(() => dailyFace(page).evaluate((el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0)).toBe(true)
  expect(await checkLayout(page)).toEqual([])

  // 回塔羅頁也是星空
  await page.goto(BASE + '#/tarot?seed=4271')
  await expect(page.getByTestId('ml-deck-star')).toHaveAttribute('aria-pressed', 'true')
})

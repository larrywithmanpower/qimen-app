import { test, expect } from './checks'
import { BASE, checkLayout, prepare } from './checks'

// 只在手機尺寸 390×844 跑
test.use({ viewport: { width: 390, height: 844 } })

const field = (page: import('playwright/test').Page) => page.getByTestId('ml-query-date')
const panel = (page: import('playwright/test').Page) => page.getByTestId('ml-dp-panel')

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await prepare(page)
  // 填生日改成年月日選單，日期選擇器現在用在紫微的「看哪一天」
  await page.goto(`${BASE}#/ziwei?d=1990-05-15&t=4&g=女`)
  await expect(page.getByTestId('ml-chart')).toBeVisible()
})
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
// 打開面板並回到年畫面，翻到有那一年的那頁
async function openYear(page: import('playwright/test').Page, y: number) {
  await field(page).click()
  await page.getByTestId('ml-dp-year').click()
  for (let i = 0; i < 20 && !(await page.getByTestId(`ml-dp-y-${y}`).count()); i++) await page.getByTestId(y < new Date().getFullYear() ? 'ml-dp-prev' : 'ml-dp-next').click()
}

async function pick199075(page: import('playwright/test').Page) {
  await openYear(page, 1990)
  await page.getByTestId('ml-dp-y-1990').click()
  await page.getByTestId('ml-dp-m-7').click()
  await page.getByTestId('ml-dp-d-5').click()
}

test('預設是今天；選 1990→7→5 後欄位有值並關閉面板', async ({ page }) => {
  await expect(field(page)).toHaveAttribute('data-value', todayIso())
  await openYear(page, 1990)
  await expect(panel(page)).toBeVisible()
  await page.getByTestId('ml-dp-y-1990').click()
  await page.getByTestId('ml-dp-m-7').click()
  await page.getByTestId('ml-dp-d-5').click()
  await expect(field(page)).toHaveAttribute('data-value', '1990-07-05')
  await expect(panel(page)).toHaveCount(0)
  await expect(field(page)).toContainText('1990 年 7 月 5 日')
})

test('有值時再打開直接是 1990 年 7 月，5 號為選中', async ({ page }) => {
  await pick199075(page)
  await field(page).click()
  await expect(page.getByTestId('ml-dp-year')).toHaveText('1990 年')
  await expect(page.getByTestId('ml-dp-month')).toHaveText('7 月')
  await expect(page.getByTestId('ml-dp-d-5')).toHaveAttribute('aria-pressed', 'true')
})

test('能選的範圍是 1900～2100：最後一個月下一頁 disabled，超出的年份不能選', async ({ page }) => {
  await openYear(page, 2100)
  const out = page.getByTestId('ml-dp-y-2101')
  if (await out.count()) {
    await expect(out).toBeDisabled()
    // 不能選的除了變淡還有刪除線（不只靠顏色分辨）
    expect(await out.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain('line-through')
  }
  await page.getByTestId('ml-dp-y-2100').click()
  await page.getByTestId('ml-dp-m-12').click()
  await expect(page.getByTestId('ml-dp-next')).toBeDisabled()
  await expect(page.getByTestId('ml-dp-d-31')).toBeEnabled()
})

test('Esc 與點面板外都會關閉', async ({ page }) => {
  await field(page).click()
  await expect(panel(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel(page)).toHaveCount(0)
  await expect(field(page)).toBeFocused()
  await field(page).click()
  await expect(panel(page)).toBeVisible()
  await page.getByText('運勢看哪一天').click()
  await expect(panel(page)).toHaveCount(0)
})

test('按清除就回到今天', async ({ page }) => {
  await pick199075(page)
  await field(page).click()
  await page.getByTestId('ml-dp-clear').click()
  await expect(field(page)).toHaveAttribute('data-value', todayIso())
  await expect(panel(page)).toHaveCount(0)
})

test('年、月、日三個畫面打開時版面檢查無問題', async ({ page }) => {
  await openYear(page, 1990)
  await expect(page.getByTestId('ml-dp-y-1990')).toBeVisible()
  expect(await checkLayout(page), '年畫面').toEqual([])
  await page.getByTestId('ml-dp-y-1990').click()
  await expect(page.getByTestId('ml-dp-m-7')).toBeVisible()
  expect(await checkLayout(page), '月畫面').toEqual([])
  await page.getByTestId('ml-dp-m-7').click()
  await expect(page.getByTestId('ml-dp-d-5')).toBeVisible()
  expect(await checkLayout(page), '日畫面').toEqual([])
})

test('頁面上沒有任何 input[type=date]', async ({ page }) => {
  await expect(page.locator('input[type="date"]')).toHaveCount(0)
  await field(page).click()
  await expect(page.locator('input[type="date"]')).toHaveCount(0)
})

test('按鈕按住時會變暗（按下去有回饋），放開後恢復', async ({ page }) => {
  const btn = field(page)
  const box = (await btn.boundingBox())!
  const filter = () => btn.evaluate((el) => getComputedStyle(el).filter)
  expect(await filter()).toBe('none')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  // 欄位本身有轉場，等轉場跑完再讀
  await expect.poll(filter).toBe('brightness(0.88)')
  await page.mouse.up()
  await expect.poll(filter).toBe('none')
})

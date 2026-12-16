import { expect, test } from '@playwright/test'

// Show the scrollbars a desktop browser with a mouse shows; headless hides them,
// which hid a sideways jump whenever a dialog locked scrolling.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } })

test('a confirmation dialog opens without shifting the page', async ({ page }) => {
  const content = Array.from({ length: 40 }, (_, i) => `## 第 ${i + 1} 节\n\n正文`).join('\n\n')
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    let data: unknown = []
    if (path === '/api/auth/session') data = { name: 'Owner', email: 'owner@example.com' }
    if (path === '/api/posts/42' || path === '/api/admin/posts/42') data = { id: 42, title: '对话框', content, status: 1, tags: [], created_at: '2026-01-01T00:00:00Z' }
    if (path === '/api/posts/42/adjacent') data = {}
    return route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
  await page.goto('/article/42?edit')
  await expect(page.getByRole('textbox', { name: 'Markdown 原文' })).toBeVisible({ timeout: 15000 })
  expect(await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth)).toBeGreaterThan(0)

  const column = page.locator('.article-main')
  const before = (await column.boundingBox())!.x
  await page.getByRole('textbox', { name: '文章标题' }).fill('有改动')
  await page.getByRole('button', { name: '退出编辑' }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  expect((await column.boundingBox())!.x).toBeCloseTo(before, 0)
  await page.getByRole('button', { name: '继续编辑' }).click()
  await page.getByRole('button', { name: '文章设置' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect((await column.boundingBox())!.x).toBeCloseTo(before, 0)
})

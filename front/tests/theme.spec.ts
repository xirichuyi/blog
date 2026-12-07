import { test, expect } from '@playwright/test'

for (const legacy of [null, 'light', 'dark']) {
  test(`follows OS at startup and live changes with legacy preference ${legacy}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    if (legacy) await page.addInitScript(value => localStorage.setItem('theme', value), legacy)
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#101412')
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#faf8f5')
  })
}

test('manual preference survives reload and can return to system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await page.getByRole('button', { name: '切换为浅色', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: '切换为深色', exact: true }).click()
  await page.getByRole('button', { name: '跟随系统主题', exact: true }).click()
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

for (const scheme of ['light', 'dark'] as const) {
  test(`one click always switches the visible theme from system ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto('/')
    const next = scheme === 'light' ? 'dark' : 'light'
    await page.getByRole('button', { name: scheme === 'light' ? '切换为深色' : '切换为浅色', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', next)
    const color = next === 'dark' ? 'rgb(16, 20, 18)' : 'rgb(250, 248, 245)'
    for (const selector of ['html', 'body', '#pwa-top-surface']) {
      await expect(page.locator(selector)).toHaveCSS('background-color', color)
    }
  })
}

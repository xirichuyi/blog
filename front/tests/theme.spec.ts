import { test, expect } from '@playwright/test'

for (const saved of [null, 'system', 'light', 'dark']) {
  test(`manual theme ignores system changes with saved preference ${saved}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    if (saved) await page.addInitScript(value => {
      if (!sessionStorage.getItem('theme-seeded')) {
        localStorage.setItem('theme-preference', value)
        sessionStorage.setItem('theme-seeded', 'true')
      }
    }, saved)
    await page.goto('/')
    const initial = saved === 'dark' ? 'dark' : 'light'
    await expect(page.locator('html')).toHaveAttribute('data-theme', initial)
    await expect(page.locator('html')).toHaveAttribute('data-surface', initial)
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/)
    await expect(page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute('content', 'black-translucent')
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest')
    await expect(page.getByRole('button', { name: '跟随系统主题', exact: true })).toHaveCount(0)
    await page.emulateMedia({ colorScheme: 'light' })
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('html')).toHaveAttribute('data-theme', initial)
    await page.evaluate(() => {
      document.querySelector('meta[name="theme-color"]')?.setAttribute('data-before-toggle', '1')
    })
    await page.getByRole('button', { name: initial === 'dark' ? '切换为浅色' : '切换为深色', exact: true }).click()
    const next = initial === 'dark' ? 'light' : 'dark'
    const color = next === 'dark' ? 'rgb(16, 20, 18)' : 'rgb(250, 248, 245)'
    const hex = next === 'dark' ? '#101412' : '#faf8f5'
    await expect(page.locator('html')).toHaveAttribute('data-surface', next)
    await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1)
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', hex)
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('data-before-toggle', '1')
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'light dark')
    for (const selector of ['html', 'body', '#pwa-top-surface']) {
      await expect(page.locator(selector)).toHaveCSS('background-color', color)
    }
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', next)
  })
}

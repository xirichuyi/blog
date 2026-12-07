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
    await expect(page.getByRole('button', { name: '跟随系统主题', exact: true })).toHaveCount(0)
    await page.emulateMedia({ colorScheme: 'light' })
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('html')).toHaveAttribute('data-theme', initial)
    await page.getByRole('button', { name: initial === 'dark' ? '切换为浅色' : '切换为深色', exact: true }).click()
    const next = initial === 'dark' ? 'light' : 'dark'
    const color = next === 'dark' ? 'rgb(16, 20, 18)' : 'rgb(250, 248, 245)'
    for (const selector of ['html', 'body', '#pwa-top-surface']) {
      await expect(page.locator(selector)).toHaveCSS('background-color', color)
    }
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', next)
  })
}

import { test, expect } from '@playwright/test'

test('a locked article asks for the password, shows a wrong one inline and opens with the right one', async ({ page }) => {
  const post = { id: 42, title: '写给未来的自己', created_at: '2026-11-20', tags: [], content: '', locked: true }
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/posts/42/unlock') {
      const { password } = route.request().postDataJSON() as { password: string }
      return password === 'open sesame'
        ? route.fulfill({ json: { code: 200, message: 'ok', data: { ...post, locked: true, content: '那年冬天，我第一次认真地给自己写信。' } } })
        : route.fulfill({ status: 401, json: { code: 401, message: '密码不正确', data: null } })
    }
    const data = path === '/api/posts/42' ? post : path.endsWith('/adjacent') ? {} : []
    return route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
  await page.goto('/article/42')

  const field = page.getByLabel('访问密码')
  const unlock = page.getByRole('button', { name: '解锁', exact: true })
  await expect(field).toBeFocused()
  await expect(unlock).toBeDisabled()

  await field.fill('wrong')
  await field.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('密码不正确')
  await expect(field).toHaveAttribute('aria-invalid', 'true')

  // Typing again clears the error.
  await field.fill('open sesame')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await unlock.click()
  await expect(page.getByText('那年冬天，我第一次认真地给自己写信。')).toBeVisible()
  await expect(field).toHaveCount(0)
})

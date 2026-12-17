import { test, expect } from '@playwright/test'

test('a locked article asks for the password, shows a wrong one inline and opens with the right one', async ({ page }) => {
  const post = { id: 42, title: '写给未来的自己', created_at: '2026-11-20', tags: [], content: '', locked: true }
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    // A visitor: the signed-in owner would read the post without its password.
    if (path === '/api/auth/session') return route.fulfill({ status: 401, json: { code: 401, message: 'unauthorized', data: null } })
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

test('a locked article in the list asks for its password in a dialog, then opens unlocked', async ({ page }) => {
  const post = { id: 42, title: '写给未来的自己', created_at: '2026-11-20', tags: [], content: '', locked: true, status: 1 }
  let detailRequests = 0
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/auth/session') return route.fulfill({ status: 401, json: { code: 401, message: 'unauthorized', data: null } })
    if (path === '/api/posts/42/unlock') {
      const { password } = route.request().postDataJSON() as { password: string }
      return password === 'open sesame'
        ? route.fulfill({ json: { code: 200, message: 'ok', data: { ...post, content: '那年冬天，我第一次认真地给自己写信。' } } })
        : route.fulfill({ status: 401, json: { code: 401, message: '密码不正确', data: null } })
    }
    if (path === '/api/posts/42') detailRequests++
    const data = path === '/api/posts' ? { items: [post], total: 1, page: 1, page_size: 100 }
      : path === '/api/posts/archive' ? [{ ...post, tags: [] }]
        : path === '/api/posts/42' ? post : path.endsWith('/adjacent') ? {} : []
    return route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
  await page.goto('/articles')
  const link = page.getByRole('link', { name: /写给未来的自己/ })
  await link.click()

  // The dialog locks the article: the list stays where it is.
  const dialog = page.getByRole('dialog', { name: '这篇文章已加密' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('写给未来的自己')
  await expect(page).toHaveURL(/\/articles$/)
  const field = dialog.getByLabel('访问密码')
  await expect(field).toBeFocused()

  // Cancelling closes it, still on the list.
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page).toHaveURL(/\/articles$/)

  await link.click()
  await field.fill('wrong')
  await field.press('Enter')
  await expect(dialog.getByRole('alert')).toHaveText('密码不正确')
  await field.fill('open sesame')
  await dialog.getByRole('button', { name: '解锁', exact: true }).click()

  // It opens on the unlocked text, without asking the server for the sealed post.
  await expect(page).toHaveURL(/\/article\/42$/)
  await expect(page.getByText('那年冬天，我第一次认真地给自己写信。')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(detailRequests).toBe(0)
})

test('opened by its address, a locked article shows the password card centred in the column', async ({ page }) => {
  const post = { id: 42, title: '写给未来的自己', created_at: '2026-11-20', tags: [], content: '', locked: true, cover_url: 'https://example.com/cover.jpg' }
  await page.route('https://example.com/**', route => route.fulfill({ status: 204 }))
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/auth/session') return route.fulfill({ status: 401, json: { code: 401, message: 'unauthorized', data: null } })
    const data = path === '/api/posts/42' ? post : path.endsWith('/adjacent') ? {} : []
    return route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
  await page.goto('/article/42')
  const card = page.locator('.article-lock-card')
  await expect(card).toBeVisible()
  // The cover waits for the password, so the card is the first thing under the title.
  await expect(page.locator('.article-cover')).toHaveCount(0)
  const column = (await page.locator('.article-main').boundingBox())!
  const box = (await card.boundingBox())!
  expect(box.x - column.x).toBeCloseTo(column.x + column.width - (box.x + box.width), 0)
  expect(box.y + box.height).toBeLessThan(page.viewportSize()!.height)
})

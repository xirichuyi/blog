import { expect, test, type Page } from '@playwright/test'

const post = { id: 51, title: '加锁文章', excerpt: '', locked: true, status: 1, tags: [], created_at: '2026-01-01T00:00:00Z' }

async function routeHome(page: Page, signedIn: boolean) {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/auth/session') {
      return signedIn
        ? route.fulfill({ json: { code: 200, message: 'ok', data: { name: 'Owner', email: 'owner@example.com' } } })
        : route.fulfill({ status: 401, json: { code: 401, message: 'unauthorized', data: null } })
    }
    const data = path === '/api/posts' ? { items: [post], total: 1, page: 1, page_size: 10 }
      : path === '/api/about' ? { title: 'Owner', content: '' }
        : {}
    return route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
}

test('a visitor\'s home page does not load the owner menu, the lock dialog or the search', async ({ page }) => {
  await routeHome(page, false)
  const modules: string[] = []
  page.on('request', request => modules.push(new URL(request.url()).pathname))
  await page.goto('/')
  await expect(page.getByRole('button', { name: '登录以编辑' })).toBeVisible({ timeout: 15000 })
  await expect(page.getByText('加锁文章')).toBeVisible()
  await page.waitForLoadState('networkidle')
  expect(modules.filter(path => /OwnerMenu|LockedArticleDialog|SearchPalette|minisearch|dropdown-menu|ui\/dialog/.test(path))).toEqual([])

  // Clicking a locked article fetches the dialog then.
  await page.getByText('加锁文章').click()
  await expect(page.getByRole('dialog')).toContainText('需要访问密码')
})

test('the signed-in owner\'s avatar opens the owner menu', async ({ page }) => {
  await routeHome(page, true)
  await page.goto('/')
  const avatar = page.getByRole('button', { name: '编辑模式：owner@example.com' })
  await expect(avatar).toBeVisible({ timeout: 15000 })
  await avatar.click()
  await expect(page.getByRole('menuitem', { name: '写新文章' })).toBeVisible()
})

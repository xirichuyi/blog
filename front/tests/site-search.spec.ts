import { expect, test, type Page } from '@playwright/test'

const index = [
  { id: 61, title: '自托管字体', content: '把 **Noto Sans SC** 放到自己的服务器，国内访问更稳定。', category_name: '技术', tags: ['前端'], status: 1, locked: false, created_at: '2026-12-01T00:00:00Z' },
  { id: 62, title: '加锁的日记', content: '', category_name: '生活', tags: [], status: 1, locked: true, created_at: '2026-11-01T00:00:00Z' },
]
const posts = index.map((post) => ({ ...post, category_id: post.category_name === '技术' ? 1 : 2, tags: post.tags.map((name, i) => ({ id: i + 1, name })) }))

async function routeSite(page: Page, { failProjects = false } = {}) {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/auth/session') return route.fulfill({ status: 401, json: { code: 401, message: 'unauthorized', data: null } })
    if (path === '/api/projects' && failProjects) return route.fulfill({ status: 500, json: { code: 500, message: 'boom', data: null } })
    const data = path === '/api/search' ? index
      : path === '/api/projects' ? [
        { id: 1, name: '2FA 密钥与验证码', description: '在浏览器里生成一次性验证码', url: '/tools/2fa', tags: ['工具'], section: 'project', sort_order: 1 },
        { id: 2, name: 'Cloudflare', description: '域名、DNS、Workers 与 R2 管理控制台。', url: 'https://dash.cloudflare.com/', tags: ['服务'], section: 'link', sort_order: 10 },
        { id: 3, name: 'iLoveIMG', description: '压缩、调整大小、裁剪和转换图片。', url: 'https://www.iloveimg.com/', tags: ['工作台'], section: 'link', sort_order: 20 },
      ]
        : path === '/api/posts' ? { items: posts, total: posts.length, page: 1, page_size: 100 }
          : path === '/api/posts/archive' ? index.map(({ content: _content, ...entry }) => ({ ...entry, cover_url: null }))
            : path === '/api/posts/61' ? posts[0]
            : path === '/api/categories' ? [{ id: 1, name: '技术' }, { id: 2, name: '生活' }]
              : path === '/api/about' ? { title: 'Owner', subtitle: '', content: '周末常去**登山**。' }
                : path.endsWith('/adjacent') ? {} : []
    return route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
}

const palette = (page: Page) => page.getByRole('combobox', { name: '搜索' })

/** Opens a page and waits for the app, whose shortcut listener it brings. */
async function open(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('[data-dock-bar]')).toBeVisible({ timeout: 15000 })
}

test('Ctrl+K searches the full text of posts and opens the one chosen', async ({ page }) => {
  await routeSite(page)
  await open(page, '/about')
  await page.keyboard.press('Control+k')
  await expect(palette(page)).toBeFocused()
  // Before typing, like Spotlight, the bar alone.
  await expect(page.getByRole('option')).toHaveCount(0)

  // A word from the body, not the title, finds the post and is highlighted.
  await palette(page).fill('服务器')
  const hit = page.getByRole('option', { name: /自托管字体/ })
  await expect(hit).toBeVisible()
  await expect(hit.locator('mark')).toHaveText(['服务器'])
  // The best match leads, already chosen.
  await expect(page.getByRole('group', { name: '最佳匹配' })).toContainText('自托管字体')
  await expect(hit).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/article\/61$/)
  await expect(palette(page)).toHaveCount(0)

  // It remembers what was opened, and Esc closes it.
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('group', { name: '最近' }).getByRole('option', { name: /自托管字体/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(palette(page)).toHaveCount(0)
})

test('a category found by the search opens the archive filtered by it', async ({ page }) => {
  await routeSite(page)
  await open(page, '/')
  await page.keyboard.press('Control+k')
  await palette(page).fill('生活')
  // A title match leads: the category is the best match.
  await page.getByRole('group', { name: '最佳匹配' }).getByRole('option', { name: /^生活/ }).click()
  await expect(page).toHaveURL(/\/articles$/)
  await expect(page.getByText('加锁的日记')).toBeVisible()
  await expect(page.getByText('自托管字体')).toHaveCount(0)
})

test('a source that fails leaves the rest searchable; nothing found says so', async ({ page }) => {
  await routeSite(page, { failProjects: true })
  await open(page, '/')
  await page.keyboard.press('Control+k')
  await palette(page).fill('字体')
  await expect(page.getByRole('option', { name: /自托管字体/ })).toBeVisible()
  await palette(page).fill('完全不存在的词')
  await expect(page.getByText('没有找到「完全不存在的词」')).toBeVisible()
})

test('on a phone the Dock opens the search', async ({ page }) => {
  await routeSite(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: '搜索' }).click()
  await palette(page).fill('2fa')
  await expect(page.getByRole('option', { name: /2FA 密钥与验证码/ })).toBeVisible()
})

test('the bookmarked sites under the projects and the about page are found too', async ({ page }) => {
  await routeSite(page)
  await open(page, '/')
  await page.keyboard.press('Control+k')
  // By name, and by what its description says.
  await palette(page).fill('cloudflare')
  await expect(page.getByRole('option', { name: /^Cloudflare/ })).toBeVisible()
  await palette(page).fill('压缩图片')
  const site = page.getByRole('option', { name: /iLoveIMG/ })
  await expect(site).toBeVisible()
  // Matched in its description: that line shows, with the words marked.
  await expect(site.locator('mark').first()).toHaveText('压缩')
  await palette(page).fill('登山')
  await expect(page.getByRole('option', { name: /^关于/ })).toBeVisible()
})

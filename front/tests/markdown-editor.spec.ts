import { test, expect, type Page } from '@playwright/test'
import { serializeVideo } from '../src/lib/blog-video'

const markdown = `## 原文保真

| 名称 | 数量 |
| --- | --- |
| 视频 | 2 |

- [x] 完成
- [ ] 待办

[网站][blog]
![图片][photo]

[blog]: https://example.com "标题"
[photo]: https://example.com/photo.png

:::gallery
![一](<https://example.com/one.png>)
![二](<https://example.com/two.png>)
:::

:::video {src="https://example.com/movie.mp4" title="视频"} :::

\`\`\`rust
fn main() { println!("中文"); }
\`\`\`
`

interface Setup {
  writes: string[]
  payloads: Array<Record<string, unknown>>
}

async function setup(page: Page): Promise<Setup> {
  let content = markdown
  const writes: string[] = []
  const payloads: Array<Record<string, unknown>> = []
  await page.route('https://example.com/**', route => route.fulfill({ status: 204 }))
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    let data: unknown = []
    if (path === '/api/auth/session') data = { name: 'Owner', email: 'owner@example.com' }
    if (path === '/api/tags') data = [{ id: 7, name: 'Rust' }]
    if (path === '/api/posts/42/adjacent') data = {}
    if (path === '/api/admin/posts/42' || path === '/api/posts/42') {
      if (route.request().method() === 'PUT') {
        const body = route.request().postDataJSON()
        content = body.content
        writes.push(content)
        payloads.push(body)
      }
      data = { id: 42, title: '保真测试', content, status: 1, tags: [], created_at: '2026-01-01T00:00:00Z', updated_at: new Date().toISOString() }
    }
    await route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
  await page.goto('/article/42?edit')
  await expect(page.getByRole('textbox', { name: 'Markdown 原文' })).toBeVisible({ timeout: 15000 })
  return { writes, payloads }
}

const saveAndStay = (page: Page) => page.getByRole('textbox', { name: '文章标题' }).press('Control+s')

test('Markdown source survives preview, save and reload with custom media styles', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const { writes } = await setup(page)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const preview = page.getByLabel('文章预览')
  await expect(preview.locator('.md-table-wrap table')).toBeVisible()
  await expect(preview.locator('input[type=checkbox]').first()).toBeChecked()
  await expect(preview.locator('a[href="https://example.com"]')).toBeVisible()
  await expect(preview.locator('video')).toHaveAttribute('src', 'https://example.com/movie.mp4')
  await expect(preview.locator('.md-gallery')).toHaveCount(1)
  await saveAndStay(page)
  await expect.poll(() => writes.length).toBe(1)
  expect(writes[0]).toBe(markdown)
  await page.getByRole('button', { name: '源码', exact: true }).click()
  const source = page.getByRole('textbox', { name: 'Markdown 原文' })
  await source.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText('新增正文')
  await saveAndStay(page)
  await expect.poll(() => writes.length).toBe(2)
  expect(writes[1]).toBe(markdown + '新增正文')
  await page.reload()
  await expect(source).toContainText('新增正文')
  expect(errors).toEqual([])
})

test('existing toolbar inserts Markdown and undo restores the source', async ({ page }) => {
  const { writes } = await setup(page)
  const source = page.getByRole('textbox', { name: 'Markdown 原文' })
  await source.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Control+b')
  await expect(source).toContainText('**文字**')
  await page.getByRole('button', { name: '撤销 (⌘Z)', exact: true }).click()
  await saveAndStay(page)
  await expect.poll(() => writes.length).toBe(1)
  expect(writes[0]).toBe(markdown)
})

test('mobile source and preview stay within the viewport in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await setup(page)
  for (const dark of [false, true]) {
    await page.evaluate(dark => document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light'), dark)
    // Split view needs width; on phones the editor offers source and preview.
    await expect(page.getByRole('button', { name: '分屏', exact: true })).toBeHidden()
    for (const mode of ['源码', '预览']) {
      await page.getByRole('button', { name: mode, exact: true }).click()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    }
  }
  await page.screenshot({ path: '/tmp/markdown-editor-mobile-preview.png', fullPage: true })
})


test('image completion preserves the source and follows its original insertion position', async ({ page }) => {
  const { writes } = await setup(page)
  let finishSession!: () => void
  const pending = new Promise<void>(resolve => { finishSession = resolve })
  let started = false
  await page.route('**/api/admin/uploads', async route => {
    started = true
    await pending
    await route.fulfill({ json: { code: 200, message: 'ok', data: {
      mode: 'single', key: 'image.png', public_url: 'https://example.com/uploaded.png',
      upload_url: 'http://127.0.0.1:4175/mock-upload',
    } } })
  })
  await page.route('**/mock-upload', route => route.fulfill({ status: 200 }))
  const source = page.getByRole('textbox', { name: 'Markdown 原文' })
  await source.click()
  await page.keyboard.press('Control+End')
  await page.locator('.owner-editor-surface input[accept="image/*"]').first().setInputFiles({
    name: '测试.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uoAAAAASUVORK5CYII=', 'base64'),
  })
  await expect.poll(() => started).toBe(true)
  await source.click()
  await page.keyboard.press('Control+Home')
  await page.keyboard.insertText('前面补充\n')
  await page.keyboard.press('Control+A')
  finishSession()
  await expect(source).toContainText('uploaded.png')
  await saveAndStay(page)
  await expect.poll(() => writes.length).toBe(1)
  expect(writes[0]).toBe('前面补充\n' + markdown + '\n\n![测试](<https://example.com/uploaded.png>)\n\n')
})

test('new video directives render through the existing article component', async ({ page }) => {
  await setup(page)
  const source = page.getByRole('textbox', { name: 'Markdown 原文' })
  await source.click()
  await page.keyboard.press('Control+A')
  await page.keyboard.insertText(serializeVideo({ src: 'https://example.com/new.mp4', title: '原画视频', width: 1920, height: 1080 }))
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.getByLabel('文章预览').locator('video')).toHaveAttribute('src', 'https://example.com/new.mp4')
})

test('save is single-flight and preserves edits made while the request is pending', async ({ page }) => {
  await setup(page)
  let requests = 0
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/admin/posts/42', async route => {
    if (route.request().method() !== 'PUT') return route.fallback()
    requests++
    await pending
    await route.fulfill({ json: { code: 200, message: 'ok', data: { id: 42 } } })
  })
  const title = page.getByRole('textbox', { name: '文章标题' })
  await title.fill('第一次保存')
  await title.press('Control+s')
  await expect.poll(() => requests).toBe(1)
  await title.fill('请求期间的新标题')
  await title.press('Control+s')
  release()
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeEnabled()
  await expect(title).toHaveValue('请求期间的新标题')
  expect(requests).toBe(1)
  await expect(page.locator('.owner-save-state')).toContainText('已暂存在本机')
})

test('leaving immediately flushes the latest draft', async ({ page }) => {
  await setup(page)
  page.on('dialog', dialog => { throw new Error(`native dialog: ${dialog.message()}`) })
  await page.getByRole('textbox', { name: '文章标题' }).fill('离开前最后输入')
  // Unsaved changes: leaving does not ask; a note says they are kept on this device.
  await page.getByRole('button', { name: '退出编辑' }).click()
  await expect(page.getByRole('textbox', { name: 'Markdown 原文' })).toHaveCount(0)
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByText('修改还没保存，已暂存在本机')).toBeVisible()
  const draft = await page.evaluate(() => JSON.parse(localStorage.getItem('chuyi:post-draft:42') || 'null'))
  expect(draft.title).toBe('离开前最后输入')
})

test('the reading page is the editor: tags are chosen in place and saving returns to reading', async ({ page }) => {
  const { payloads } = await setup(page)
  await page.getByRole('button', { name: '标签', exact: true }).click()
  await page.getByRole('option', { name: 'Rust', exact: true }).click()
  await expect(page.locator('.article-tags').getByText('Rust')).toBeVisible()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect.poll(() => payloads.length).toBe(1)
  expect(payloads[0].tag_ids).toEqual([7])
  await expect(page.getByRole('textbox', { name: 'Markdown 原文' })).toHaveCount(0)
  await expect(page).toHaveURL(/\/article\/42$/)
  await expect(page.getByRole('button', { name: 'Edit article' })).toBeVisible()
})

test('the pencil opens editing in one step, already filled in, on the same page', async ({ page }) => {
  await setup(page)
  await page.getByRole('button', { name: '退出编辑' }).click()
  const title = page.getByRole('heading', { name: '保真测试' })
  await expect(title).toBeVisible()
  const columnBefore = await page.locator('.article-main').boundingBox()
  await page.getByRole('button', { name: 'Edit article' }).click()
  // The first editing frame already holds the post: no empty fields, no loading line.
  await expect(page.getByRole('textbox', { name: '文章标题' })).toHaveValue('保真测试')
  await expect(page.getByText('正在打开编辑')).toHaveCount(0)
  // Editing keeps the reading layout: the column stays where it was, as wide as it was.
  const columnAfter = await page.locator('.article-main').boundingBox()
  expect(columnAfter?.x).toBeCloseTo(columnBefore!.x, 0)
  expect(columnAfter?.width).toBeCloseTo(columnBefore!.width, 0)
  // The save state sits in the bottom-right corner, not in the article's header.
  const badge = (await page.locator('.owner-save-state').boundingBox())!
  const viewport = page.viewportSize()!
  expect(badge.x + badge.width).toBeGreaterThan(viewport.width - 40)
  expect(badge.y + badge.height).toBeGreaterThan(viewport.height - 40)
})

test('the guestbook is a section of the home page, not a tab of its own', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ json: { code: 200, message: 'ok', data: [] } }))
  await page.goto('/guestbook')
  await expect(page).toHaveURL(/\/#guestbook$/)
  await expect(page.locator('#guestbook')).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Guestbook' })).toHaveCount(0)
})

test('visitors get no editing controls and cannot open the editor', async ({ page }) => {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/auth/session') return route.fulfill({ status: 401, json: { code: 401, message: 'unauthorized', data: null } })
    const data = path === '/api/posts/42'
      ? { id: 42, title: '公开文章', content: '正文', status: 1, tags: [], created_at: '2026-01-01T00:00:00Z' }
      : path.endsWith('/adjacent') ? {} : []
    return route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
  await page.goto('/article/42?edit')
  await expect(page.getByRole('heading', { name: '公开文章' })).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('button', { name: 'Edit article' })).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'Markdown 原文' })).toHaveCount(0)
})

test('a new article is created from the public site and stays open for editing', async ({ page }) => {
  let created: Record<string, unknown> | null = null
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    let data: unknown = []
    if (path === '/api/auth/session') data = { name: 'Owner', email: 'owner@example.com' }
    if (path === '/api/admin/posts' && route.request().method() === 'POST') {
      created = route.request().postDataJSON()
      data = { id: 99 }
    }
    if (path === '/api/admin/posts/99' || path === '/api/posts/99') {
      data = { id: 99, title: created?.title ?? '', content: created?.content ?? '', status: 0, tags: [], created_at: '2026-01-01T00:00:00Z', updated_at: new Date().toISOString() }
    }
    if (path === '/api/posts/99/adjacent') data = {}
    await route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
  await page.goto('/article/new')
  const title = page.getByRole('textbox', { name: '文章标题' })
  await title.fill('新的一篇')
  await page.getByRole('button', { name: '保存草稿' }).click()
  await expect(page).toHaveURL(/\/article\/99\?edit$/)
  expect(created).toMatchObject({ title: '新的一篇', status: 0 })
  await expect(page.getByRole('textbox', { name: '文章标题' })).toHaveValue('新的一篇')
})

test('failed article image offers the original URL instead of opening a broken lightbox', async ({ page }) => {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    const data = path === '/api/posts/42'
      ? { id: 42, title: '图片失败提示', content: '![图片](https://example.com/missing.png)', status: 1, tags: [], created_at: '2026-01-01T00:00:00Z' }
      : path.endsWith('/adjacent') ? { newer: null, older: null } : []
    return route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
  await page.route('https://example.com/**', route => route.fulfill({ status: 404 }))
  await page.goto('/article/42')
  await expect(page.getByText('图片暂时无法加载，点击打开原图')).toBeVisible({ timeout: 15000 })
  const link = page.locator('.md-image-frame')
  await expect(link).not.toHaveAttribute('data-zoomable', 'true')
  await expect(link).toHaveAttribute('href', 'https://example.com/missing.png')
})

test('a missing gallery photo shows a readable fallback and cannot open the lightbox', async ({ page }) => {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    const data = path === '/api/posts/48'
      ? { id: 48, title: '相册加载失败', content: ':::gallery\n![5](<https://example.com/missing.webp>)\n![6](<https://example.com/ok.svg>)\n:::', status: 1, tags: [], created_at: '2026-01-01T00:00:00Z' }
      : path.endsWith('/adjacent') ? { newer: null, older: null } : []
    return route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
  await page.route('https://example.com/missing.webp', route => route.fulfill({ status: 404 }))
  await page.route('https://example.com/ok.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="green"/></svg>' }))
  await page.goto('/article/48')
  const gallery = page.locator('.md-gallery')
  await gallery.scrollIntoViewIfNeeded()
  await expect(gallery.getByText('图片暂时无法加载，点击打开原图')).toBeVisible()
  const missing = gallery.locator('.md-gallery-image').first()
  await expect(missing).not.toHaveAttribute('data-zoomable', 'true')
  await expect(missing).toHaveAttribute('href', 'https://example.com/missing.webp')
  await expect(missing).toHaveCSS('height', /\d+px/)
  const healthy = gallery.locator('.md-gallery-image').nth(1)
  await healthy.scrollIntoViewIfNeeded()
  await expect(healthy).toHaveAttribute('data-zoomable', 'true')
  await expect(healthy.locator('img')).toHaveJSProperty('naturalWidth', 400)
})

// Discourse "cooked" post markup, as copied from a linux.do topic.
const discoursePost = `<meta charset="utf-8"><div class="cooked">
<h2><a name="p-1-h-1" class="anchor" href="#p-1-h-1"></a>OCI Pilot 是什么</h2>
<p>集中管理多个<strong>甲骨文云</strong>账号，开源在 <a href="https://github.com/example/oci-pilot">GitHub</a> <img src="https://linux.do/images/emoji/twitter/tada.png?v=12" title=":tada:" class="emoji" alt=":tada:"></p>
<div class="lightbox-wrapper"><a class="lightbox" href="https://linux.do/uploads/default/original/4X/a/b/c/shot.png" data-download-href="/uploads/default/abc" title="shot"><img src="https://linux.do/uploads/default/optimized/4X/a/b/c/shot_2_690x388.png" alt="shot" width="690" height="388"><div class="meta"><svg class="fa"></svg><span class="filename">shot</span><span class="informations">1920×1080 120 KB</span></div></a></div>
<h3><a name="p-1-h-2" class="anchor" href="#p-1-h-2"></a>部署</h3>
<ol><li>准备 API 密钥</li><li>运行容器：</li></ol>
<pre><code class="lang-bash">docker run -d \\
  -p 8080:8080 oci-pilot
</code></pre>
<table><thead><tr><th>区域</th><th>实例</th></tr></thead><tbody><tr><td>东京</td><td>2</td></tr></tbody></table>
<aside class="onebox githubrepo" data-onebox-src="https://github.com/example/oci-pilot"><header class="source"><a href="https://github.com/example/oci-pilot">github.com</a></header><article class="onebox-body"><h3><a href="https://github.com/example/oci-pilot">example/oci-pilot</a></h3><p>OCI 控制面板</p></article></aside>
</div>`

test('pasting a linux.do post keeps its structure as Markdown', async ({ page }) => {
  await setup(page)
  const source = page.getByRole('textbox', { name: 'Markdown 原文' })
  await source.click()
  await page.keyboard.press('Control+A')
  await page.keyboard.press('Delete')
  await source.evaluate((element, html) => {
    const data = new DataTransfer()
    data.setData('text/html', html)
    data.setData('text/plain', 'OCI Pilot 是什么 集中管理多个甲骨文云账号 shot 1920×1080 120 KB docker run -d')
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, discoursePost)
  const text = await page.evaluate(() => (document.querySelector('.cm-content') as HTMLElement).innerText)
  expect(text).toContain('## OCI Pilot 是什么')
  expect(text).toContain('**甲骨文云**')
  expect(text).toContain('[GitHub](https://github.com/example/oci-pilot)')
  expect(text).toContain(':tada:')
  expect(text).not.toContain('emoji/twitter')
  expect(text).toContain('![shot](<https://linux.do/uploads/default/original/4X/a/b/c/shot.png>)')
  expect(text).not.toContain('1920×1080')
  expect(text).toContain('### 部署')
  expect(text).toContain('1. 准备 API 密钥')
  expect(text).toContain('```bash\ndocker run -d \\\n  -p 8080:8080 oci-pilot\n```')
  expect(text).toContain('| 区域 | 实例 |')
  expect(text).toContain('[example/oci-pilot](<https://github.com/example/oci-pilot>)')
})

test('code copied from an editor still pastes as its plain text', async ({ page }) => {
  await setup(page)
  const source = page.getByRole('textbox', { name: 'Markdown 原文' })
  await source.click()
  await page.keyboard.press('Control+A')
  await page.keyboard.press('Delete')
  await source.evaluate((element) => {
    const data = new DataTransfer()
    data.setData('text/html', '<div style="font-family: monospace; white-space: pre;"><div><span>let a = 1 * 2</span></div><div><span># not a heading</span></div></div>')
    data.setData('text/plain', 'let a = 1 * 2\n# not a heading')
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await expect(source).toContainText('let a = 1 * 2')
  await expect(source).not.toContainText('\\*')
})

test('an image dragged onto the cover zone becomes the cover', async ({ page }) => {
  const { payloads } = await setup(page)
  await page.route('**/api/admin/uploads', route => route.fulfill({ json: { code: 200, message: 'ok', data: {
    mode: 'single', key: 'cover.png', public_url: 'https://example.com/cover.png',
    upload_url: 'http://127.0.0.1:4175/mock-upload', headers: {},
  } } }))
  await page.route('**/mock-upload', route => route.fulfill({ status: 200 }))
  // Nothing marks the cover until an image is dragged over the page.
  const zone = page.getByRole('button', { name: '拖到这里，设为封面' })
  await expect(zone).toHaveCount(0)
  const data = await page.evaluateHandle(() => {
    const transfer = new DataTransfer()
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))
    transfer.items.add(new File([png], 'cover.png', { type: 'image/png' }))
    return transfer
  })
  await page.locator('h1, [aria-label="文章标题"]').first().dispatchEvent('dragenter', { dataTransfer: data })
  await expect(zone).toBeVisible()
  await zone.dispatchEvent('dragover', { dataTransfer: data })
  await zone.dispatchEvent('drop', { dataTransfer: data })
  await expect(page.getByRole('img', { name: '文章封面' })).toHaveAttribute('src', /cover\.png/)
  await expect(zone).toHaveCount(0)
  await saveAndStay(page)
  await expect.poll(() => payloads.at(-1)?.cover_url).toBe('https://example.com/cover.png')
})

test('a category is chosen or created in place, without a browser prompt', async ({ page }) => {
  const created: string[] = []
  const categories = [{ id: 1, name: '随笔' }]
  page.on('dialog', dialog => { throw new Error(`unexpected dialog: ${dialog.message()}`) })
  const { payloads } = await setup(page)
  await page.route('**/api/categories', route => route.fulfill({ json: { code: 200, message: 'ok', data: categories } }))
  await page.route('**/api/admin/categories', route => {
    const name = route.request().postDataJSON().name
    created.push(name)
    categories.push({ id: 2, name })
    return route.fulfill({ json: { code: 200, message: 'ok', data: { id: 2, name } } })
  })
  await page.reload()
  const picker = page.getByRole('button', { name: '分类', exact: true })
  await expect(picker).toHaveText('选择分类')
  await picker.click()
  await page.getByRole('option', { name: '随笔' }).click()
  await expect(picker).toHaveText('随笔')
  await picker.click()
  await page.getByRole('textbox', { name: '搜索或新建分类' }).fill('读书')
  await page.getByRole('textbox', { name: '搜索或新建分类' }).press('Enter')
  await expect(picker).toHaveText('读书')
  expect(created).toEqual(['读书'])
  await saveAndStay(page)
  await expect.poll(() => payloads.at(-1)?.category_id).toBe(2)
})

async function pasteInto(page: Page, html: string, plain: string): Promise<string> {
  const source = page.getByRole('textbox', { name: 'Markdown 原文' })
  await source.click()
  await page.keyboard.press('Control+A')
  await page.keyboard.press('Delete')
  await source.evaluate((element, [h, t]) => {
    const data = new DataTransfer()
    data.setData('text/html', h)
    data.setData('text/plain', t)
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, [html, plain])
  return page.evaluate(() => (document.querySelector('.cm-content') as HTMLElement).innerText)
}

test('a Gmail message pastes with its emphasis, links and quoted reply', async ({ page }) => {
  await setup(page)
  const gmail = `<div dir="ltr"><div>你好，</div><div><br></div><div>周五的分享改到 <span style="font-weight:bold">下午三点</span>，地点见<a href="https://example.com/room">这里</a>。</div><div><span style="font-style:italic">记得带电脑</span></div><div><br></div><div class="gmail_quote"><div dir="ltr" class="gmail_attr">On Mon, Dec 14, Jamie wrote:<br></div><blockquote class="gmail_quote" style="margin:0px 0px 0px 0.8ex;border-left:1px solid rgb(204,204,204)"><div dir="ltr">分享几点开始？</div></blockquote></div></div>`
  const text = await pasteInto(page, gmail, '你好，\n\n周五的分享改到 下午三点，地点见这里。\n记得带电脑')
  expect(text).toContain('**下午三点**')
  expect(text).toContain('[这里](https://example.com/room)')
  expect(text).toContain('*记得带电脑*')
  expect(text).toMatch(/^> .*分享几点开始？/m)
})

test('a newsletter laid out with tables pastes as readable blocks, data tables stay tables', async ({ page }) => {
  await setup(page)
  const newsletter = `<html><head><style>.x{color:red}</style><title>Weekly</title></head><body>
<div style="display:none;max-height:0">预览文字不应出现</div>
<table role="presentation" width="100%"><tr><td align="center">
  <table width="600"><tr><td><h1 style="font-size:28px">本周更新</h1></td></tr>
  <tr><td><p>新增了 <b>阅读进度同步</b>。</p><img src="https://example.com/hero.png" alt="hero" width="600"></td></tr>
  <tr><td><table><thead><tr><th>版本</th><th>日期</th></tr></thead><tbody><tr><td>1.2</td><td>12-14</td></tr></tbody></table></td></tr>
  </table>
</td></tr></table>
<img src="https://track.example.com/open.gif" width="1" height="1" alt="">
<o:p></o:p></body></html>`
  const text = await pasteInto(page, newsletter, '本周更新 新增了阅读进度同步。')
  expect(text).toContain('# 本周更新')
  expect(text).toContain('**阅读进度同步**')
  expect(text).toContain('![hero](<https://example.com/hero.png>)')
  expect(text).toContain('| 版本 | 日期 |')
  expect(text).not.toContain('预览文字不应出现')
  expect(text).not.toContain('track.example.com')
  expect(text).not.toContain('.x{color')
  // The layout tables themselves leave no pipes behind.
  expect(text.split('\n').filter(line => line.startsWith('|')).length).toBe(3)
})

test('Markdown source copied from a raw view pastes exactly as written', async ({ page }) => {
  const { writes } = await setup(page)
  const raw = '## 部署\n\n- 准备 **API 密钥**\n- 运行 [脚本](https://example.com)\n\n```bash\ndocker run oci-pilot\n```'
  await pasteInto(page, `<pre style="word-wrap: break-word; white-space: pre-wrap;">${raw.replace(/</g, '&lt;')}</pre>`, raw)
  await saveAndStay(page)
  await expect.poll(() => writes.at(-1)).toBe(raw)
})

test('a mistaken category or tag is deleted from the picker, after saying what it affects', async ({ page }) => {
  const { payloads } = await setup(page)
  const categories = [{ id: 1, name: '随笔' }, { id: 5, name: '写错的分类' }]
  const tags = [{ id: 7, name: 'Rust' }, { id: 9, name: '错字标签' }]
  const deleted: string[] = []
  await page.route('**/api/categories', route => route.fulfill({ json: { code: 200, message: 'ok', data: categories } }))
  await page.route('**/api/tags', route => route.fulfill({ json: { code: 200, message: 'ok', data: tags } }))
  await page.route('**/api/admin/posts?*', route => route.fulfill({ json: { code: 200, message: 'ok', data: { items: [
    { id: 42, title: 'a', content: '', status: 1, category_id: 5, tags: [{ id: 9, name: '错字标签' }], created_at: '2026-01-01' },
    { id: 43, title: 'b', content: '', status: 0, category_id: 5, tags: [], created_at: '2026-01-01' },
  ], total: 2, page: 1, page_size: 500 } } }))
  await page.route(/\/api\/admin\/(categories|tags)\/\d+$/, route => {
    deleted.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`)
    return route.fulfill({ json: { code: 200, message: 'ok', data: null } })
  })
  await page.reload()

  // Choose the mistaken category, then delete it: the post falls back to no category.
  const picker = page.getByRole('button', { name: '分类', exact: true })
  await picker.click()
  await page.getByRole('option', { name: '写错的分类' }).click()
  await expect(picker).toHaveText('写错的分类')
  await picker.click()
  await page.getByRole('option', { name: '写错的分类' }).hover()
  await page.getByRole('button', { name: '删除分类 写错的分类' }).click()
  await expect(page.getByText('2 篇文章在用，这些文章会变为未分类。')).toBeVisible()
  // Cancel keeps it; Escape works too.
  await page.getByRole('button', { name: '取消' }).click()
  await expect(page.getByRole('option', { name: '写错的分类' })).toBeVisible()
  await page.getByRole('option', { name: '写错的分类' }).hover()
  await page.getByRole('button', { name: '删除分类 写错的分类' }).click()
  await page.getByRole('button', { name: '删除', exact: true }).click()
  await expect(page.getByRole('option', { name: '写错的分类' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(picker).toHaveText('选择分类')

  // Tags: the same, and the tag leaves this post too.
  await page.getByRole('button', { name: '标签', exact: true }).click()
  await page.getByRole('option', { name: '错字标签' }).click()
  await expect(page.locator('.owner-tag', { hasText: '错字标签' })).toBeVisible()
  await page.getByRole('option', { name: 'Rust' }).hover()
  // A tag no article uses goes at once, without a confirmation.
  await page.getByRole('button', { name: '删除标签 Rust' }).click()
  await expect(page.getByRole('option', { name: 'Rust' })).toHaveCount(0)
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByText('已删除标签「Rust」')).toBeVisible()
  await expect(page.locator('.owner-tag', { hasText: '错字标签' })).toBeVisible()

  expect(deleted).toEqual(['DELETE /api/admin/categories/5', 'DELETE /api/admin/tags/7'])
  await saveAndStay(page)
  await expect.poll(() => payloads.at(-1)?.category_id).toBeNull()
})

test('leaving an editor opened by its address keeps the column in place', async ({ page }) => {
  // setup() opens /article/42?edit directly: no reading view was laid out before.
  await setup(page)
  const before = (await page.locator('.article-main').boundingBox())!
  await page.getByRole('button', { name: '退出编辑' }).click()
  await expect(page.getByRole('button', { name: 'Edit article' })).toBeVisible()
  const after = (await page.locator('.article-main').boundingBox())!
  expect(after.x).toBeCloseTo(before.x, 0)
  expect(after.y).toBeCloseTo(before.y, 0)
})


test('on a phone the editor toolbar stays on the bottom of the screen, opened by the pencil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page)
  await page.getByRole('button', { name: '退出编辑' }).click()
  await expect(page.getByRole('heading', { name: '保真测试' })).toBeVisible()
  // Let the entrance finish, so the reading column holds its kept transform.
  await page.waitForTimeout(600)
  // Record the toolbar on the first frame it is painted, not only once it settles.
  await page.evaluate(() => {
    const w = window as unknown as { firstToolbarBottom?: number }
    const observer = new MutationObserver(() => {
      const bar = document.querySelector('.owner-editor-toolbar')
      if (!bar) return
      observer.disconnect()
      requestAnimationFrame(() => { w.firstToolbarBottom = bar.getBoundingClientRect().bottom })
    })
    observer.observe(document.body, { childList: true, subtree: true })
  })
  await page.getByRole('button', { name: 'Edit article' }).click()
  await expect(page.getByRole('textbox', { name: 'Markdown 原文' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as unknown as { firstToolbarBottom?: number }).firstToolbarBottom)).toBeCloseTo(844, 0)
  const bar = (await page.locator('.owner-editor-toolbar').boundingBox())!
  expect(bar.y + bar.height).toBeCloseTo(844, 0)
})

async function routeLockedPost(page: Page, signedIn: boolean) {
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/auth/session') {
      return signedIn
        ? route.fulfill({ json: { code: 200, message: 'ok', data: { name: 'Owner', email: 'owner@example.com' } } })
        : route.fulfill({ status: 401, json: { code: 401, message: 'unauthorized', data: null } })
    }
    const sealed = { id: 43, title: '加锁文章', content: '', locked: true, status: 1, tags: [], created_at: '2026-01-01T00:00:00Z' }
    const data = path === '/api/posts/43' ? sealed
      : path === '/api/admin/posts/43' ? (signedIn ? { ...sealed, content: '只有密码才能看到的正文' } : null)
        : path.endsWith('/adjacent') ? {} : []
    return route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
}

test('the signed-in owner reads a locked article without its password', async ({ page }) => {
  await routeLockedPost(page, true)
  await page.goto('/article/43')
  await expect(page.getByText('只有密码才能看到的正文')).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('textbox', { name: '访问密码' })).toHaveCount(0)
})

test('the opening paragraph keeps its reading size and ink while editing', async ({ page }) => {
  const content = '第一段是导语，阅读时比正文稍大，用墨色。\n第二行仍属于导语。\n\n第二段是普通正文。'
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    let data: unknown = []
    if (path === '/api/auth/session') data = { name: 'Owner', email: 'owner@example.com' }
    if (path === '/api/posts/44/adjacent') data = {}
    if (path === '/api/posts/44' || path === '/api/admin/posts/44') data = { id: 44, title: '导语', content, status: 1, tags: [], created_at: '2026-01-01T00:00:00Z' }
    return route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
  const style = (el: Element) => { const c = getComputedStyle(el); return [c.fontSize, c.color, c.lineHeight].join(' ') }
  await page.goto('/article/44')
  const lead = page.locator('.article-read-body p').first()
  await expect(lead).toBeVisible({ timeout: 15000 })
  const readLead = await lead.evaluate(style)
  const readBody = await page.locator('.article-read-body p').nth(1).evaluate(style)
  await page.getByRole('button', { name: 'Edit article' }).click()
  const lines = page.locator('.cm-line')
  await expect(lines.first()).toBeVisible()
  expect(await lines.nth(0).evaluate(style)).toBe(readLead)
  expect(await lines.nth(1).evaluate(style)).toBe(readLead)
  expect(await lines.nth(3).evaluate(style)).toBe(readBody)
})

test('line breaks in a pasted post stay line breaks', async ({ page }) => {
  await setup(page)
  const html = `<meta charset="utf-8"><div class="cooked"><p>别再对 codex 说“修复这个 bug”了。<br>
别再对 codex 说“让它能用”了。<br>
不如复制这 7 条提示词<br></p>
<p>2. 证明这个 bug 确实存在<br>
“写一个能复现这个 bug 的失败测试。”</p></div>`
  const plain = '别再对 codex 说“修复这个 bug”了。\n别再对 codex 说“让它能用”了。\n不如复制这 7 条提示词\n\n2. 证明这个 bug 确实存在\n“写一个能复现这个 bug 的失败测试。”'
  const source = await pasteInto(page, html, plain)
  // Each <br> is a Markdown hard break; the one closing a paragraph adds nothing.
  expect(source).toContain('别再对 codex 说“修复这个 bug”了。  \n别再对 codex 说“让它能用”了。  \n不如复制这 7 条提示词\n')
  expect(source).toContain('存在  \n“写一个')
  expect(source).not.toContain('')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const preview = page.locator('.owner-preview .markdown-body')
  await expect(preview.locator('p').first().locator('br')).toHaveCount(2)
  await expect(preview.locator('p').nth(1).locator('br')).toHaveCount(1)
})

test('a line in the source is a line on the reading page, as in the editor', async ({ page }) => {
  const content = '完整功能清单\n一、多账号与集群治理\n批量导入 & 自动补全\n\n第二段'
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/auth/session') return route.fulfill({ status: 401, json: { code: 401, message: 'unauthorized', data: null } })
    const data = path === '/api/posts/45' ? { id: 45, title: '换行', content, status: 1, tags: [], created_at: '2026-01-01T00:00:00Z' } : path.endsWith('/adjacent') ? {} : []
    return route.fulfill({ json: { code: 200, message: 'ok', data } })
  })
  await page.goto('/article/45')
  const first = page.locator('.article-read-body p').first()
  await expect(first).toBeVisible({ timeout: 15000 })
  await expect(first.locator('br')).toHaveCount(2)
  expect(await first.evaluate((p) => p.innerText.split('\n'))).toEqual(['完整功能清单', '一、多账号与集群治理', '批量导入 & 自动补全'])
  await expect(page.locator('.article-read-body p')).toHaveCount(2)
})

test('article settings open in a small panel: who can see it, a password, delete', async ({ page }) => {
  const { payloads } = await setup(page)
  await page.getByRole('button', { name: '文章设置' }).click()
  const panel = page.getByRole('group', { name: '文章设置' })
  await expect(panel).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(panel.getByRole('radio', { name: '公开' })).toHaveAttribute('aria-checked', 'true')
  await panel.getByRole('radio', { name: '仅自己可见' }).click()
  await expect(page.locator('.owner-status-mark')).toHaveText('仅自己可见')
  await panel.getByRole('button', { name: '随机' }).click()
  await expect(panel.getByRole('textbox', { name: '访问密码' })).toHaveValue(/^\d{6}$/)
  const password = await panel.getByRole('textbox', { name: '访问密码' }).inputValue()
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await page.getByRole('button', { name: '保存草稿' }).click()
  await expect.poll(() => payloads.length).toBe(1)
  expect(payloads[0]).toMatchObject({ status: 0, password })

  // Deleting still asks, in the site's confirmation dialog.
  await page.getByRole('button', { name: '文章设置' }).click()
  await panel.getByRole('button', { name: '删除文章' }).click()
  await expect(panel).toHaveCount(0)
  await expect(page.getByRole('alertdialog')).toContainText('永久删除')
})

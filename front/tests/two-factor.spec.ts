import { test, expect } from '@playwright/test'
import path from 'node:path'
import { decodeBase32, encodeBase32 } from '../src/lib/totp'

const secret = 'JBSWY3DPEHPK3PXP'
const fixture = (name: string) => path.join(process.cwd(), 'tests/fixtures/2fa', name)

test('Base32 preserves secret bytes including partial groups', () => {
  for (const text of ['MY', 'MZXQ', 'MZXW6', 'MZXW6YQ', 'MZXW6YTB', secret]) {
    expect(encodeBase32(decodeBase32(text))).toBe(text)
  }
})

test('extracts a real QR image, copies the secret and generates codes on request', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/tools/2fa')
  await expect(page.getByRole('button', { name: '选择二维码图片' })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles(fixture('account.png'))
  await expect(page.getByLabel('2FA 密钥或 otpauth 链接')).toHaveValue(secret)
  await expect(page.getByText('Example:alice', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: '验证码', exact: true })).toBeVisible()
  await expect(page.locator('textarea')).toHaveCount(1)
  await page.getByRole('button', { name: '复制密钥', exact: true }).click()
  await expect(page.getByText('密钥已复制', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(secret)
  await expect(page.getByRole('button', { name: /复制验证码 \d{6}/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles(fixture('not-otp.png'))
  await expect(page.getByText(/这张二维码不是 2FA 密钥/)).toBeVisible()
  await expect(page.getByLabel('2FA 密钥或 otpauth 链接')).toHaveValue('')
  await page.locator('input[type=file]').setInputFiles(fixture('missing-secret.png'))
  await expect(page.getByText('otpauth 链接里没有 secret 参数')).toBeVisible()
})

test('text extraction clears stale results and offers manual copy when clipboard is blocked', async ({ page }) => {
  await page.goto('/tools/2fa')
  await expect(page.getByRole('button', { name: '选择二维码图片' })).toBeVisible()
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async () => { throw new Error('blocked') } }, configurable: true,
  }))
  const input = page.getByLabel('2FA 密钥或 otpauth 链接')
  await input.fill(`otpauth://totp/Test?secret=${secret}`)
  await page.getByRole('button', { name: '获取验证码', exact: true }).click()
  await page.getByRole('button', { name: '复制密钥', exact: true }).click()
  await expect(page.getByText('复制失败，请选中输入框中的密钥手动复制')).toBeVisible()
  await expect(page.getByLabel('2FA 密钥或 otpauth 链接')).toHaveValue(secret)
  await input.fill('otpauth://totp/Test')
  await expect(page.getByText('复制失败，请选中输入框中的密钥手动复制')).toHaveCount(0)
  await page.getByRole('button', { name: '获取验证码', exact: true }).click()
  await expect(page.getByText('otpauth 链接里没有 secret 参数')).toBeVisible()
})

test('pastes and drops images, and clears the result for a blank image', async ({ page }) => {
  const { readFile } = await import('node:fs/promises')
  const bytes = Array.from(await readFile(fixture('account.png')))
  await page.goto('/tools/2fa')
  await expect(page.getByRole('button', { name: '选择二维码图片' })).toBeVisible()
  for (const kind of ['paste', 'drop']) {
    await page.evaluate(({ bytes, kind }) => {
      const data = new DataTransfer()
      data.items.add(new File([new Uint8Array(bytes)], 'qr.png', { type: 'image/png' }))
      if (kind === 'paste') window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
      else {
        const target = Array.from(document.querySelectorAll('div')).find((el) => el.textContent?.startsWith('拖入二维码图片，或'))!
        target.dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }))
      }
    }, { bytes, kind })
    await expect(page.getByLabel('2FA 密钥或 otpauth 链接')).toHaveValue(secret)
    await page.getByLabel('2FA 密钥或 otpauth 链接').fill('')
  }
  await page.locator('input[type=file]').setInputFiles(fixture('account.png'))
  await expect(page.getByLabel('2FA 密钥或 otpauth 链接')).toHaveValue(secret)
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 100
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!)))
    const data = new DataTransfer()
    data.items.add(new File([blob], 'blank.png', { type: 'image/png' }))
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }))
  })
  await expect(page.getByLabel('2FA 密钥或 otpauth 链接')).toHaveValue('')
  await expect(page.getByText(/没有在图片里找到二维码/)).toBeVisible()
})

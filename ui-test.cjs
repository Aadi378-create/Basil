// Run against a throwaway, loopback-only demo. Never sends an order or payment to production.
const { spawn } = require('node:child_process')
const { strict: assert } = require('node:assert')
const { once } = require('node:events')
const { chromium } = require('playwright-core')
const origin = 'http://127.0.0.1:8818'

async function test() {
  const server = spawn(process.execPath, ['Basil.cjs', '--demo'], {
    env: { ...process.env, BASIL_MEMORY: '1', BASIL_PORT: '8818' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  let browser
  try {
    await once(server.stdout, 'data')
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    const errors = []
    const open = async (path, diner = false) => {
      const page = await browser.newPage({ viewport: diner ? { width: 380, height: 800 } : { width: 1240, height: 850 } })
      page.setDefaultTimeout(16000)
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(path.startsWith('/') ? origin + path : path)
      if (diner) {
        await page.locator('#arrival').waitFor()
        await page.mouse.wheel(0, 15000)
        await page.locator('#arrival').waitFor({ state: 'detached' })
        assert.equal(await page.locator('.food article').count(), 10)
        assert.equal(await page.locator('.food .combo').count(), 2)
        assert.equal(await page.locator('[data-a=join]').count(), 0)
      } else await page.locator('[data-a=tab]').first().waitFor()
      return page
    }
    const button = (p, a, n) => p.locator('button[data-a="' + a + '"]' + (n === undefined ? '' : '[data-n="' + n + '"]'))
    const click = async (p, a, n) => {
      await button(p, a, n).last().click()
      await p.waitForFunction(() => !busy)
    }
    const close = (p) => p.locator('#sheet .x').click()
    const owner = await open('/owner'), chef = await open('/kitchen')
    await click(owner, 'tab', 'Settings')
    await click(owner, 'brand')
    await owner.fill('#upi', 'example@bank')
    await owner.fill('#payee', 'Example cafe')
    await click(owner, 'saveBrand')
    const one = await open('/', true), two = await open('/', true)
    for (const p of [one, two]) {
      await click(p, 'plus', p === one ? 1 : 9)
      await click(p, 'cart')
      await click(p, 'checkout')
      assert.equal(await p.locator('[name=tableNo]').count(), 4)
      await p.locator('input[name=tableNo][value="2"]').check()
      await click(p, 'connect')
    }
    await two.fill('#diner', 'Tea guest')
    await click(two, 'requestSeat')
    await click(one, 'admit')
    await two.locator('#sheet [data-a=order]').waitFor()
    await one.locator('#sheet').getByText('1 × Peach iced tea', { exact: true }).first().waitFor()
    await click(one, 'order')
    for (let i = 0; i < 3; i++) await click(chef, 'advance', '1|' + i)
    await close(one)
    await owner.reload()
    await click(owner, 'tab', 'Tables')
    await click(owner, 'manage')
    await click(owner, 'finalise')
    await one.locator('#dock [data-a=bill]').click()
    await one.waitForFunction(() => !busy)
    await click(one, 'upi')
    assert.match(await one.locator('#payTarget a').getAttribute('href'), /am=418.00/)
    assert.ok(await one.locator('img.qr').evaluate((img) => img.naturalWidth > 0))
    await one.fill('#ref', '123456789012')
    await click(one, 'report')
    await click(owner, 'checkpay')
    await click(owner, 'settle')
    await click(one, 'receipt')
    await one.getByText('Paid in full').waitFor()
    console.log('Two phones, ticket, counter review and diner receipt passed')
    await close(owner)
    await click(owner, 'tab', 'Settings')
    await click(owner, 'billingDestination')
    await click(owner, 'saveDestination')
    await click(owner, 'newVenue')
    await owner.fill('#venueName', 'Example venue')
    await owner.fill('#slug', 'example-venue')
    await click(owner, 'createVenue')
    const link = await owner.inputValue('#ownerLink')
    assert.ok(link.startsWith(origin + '/r/example-venue/'))
    await close(owner)
    await click(owner, 'subscription')
    await owner.fill('#rate', '800')
    await click(owner, 'renew')
    await click(owner, 'subscription')
    await click(owner, 'issueNow')
    await click(owner, 'issueYes')
    const other = await open(link)
    await click(other, 'tab', 'Settings')
    await click(other, 'renewalQr')
    assert.match(await other.locator('#sheet a').getAttribute('href'), /am=800.00/)
    await other.fill('#renewalRef', '123456789013')
    await click(other, 'reportRenewal')
    await owner.getByText('Review payment', { exact: false }).first().waitFor()
    await click(owner, 'subscription')
    await click(owner, 'approveRenewal')
    await click(owner, 'reviewRenewal')
    await click(other, 'planReceipt')
    await other.getByText('123456789013').waitFor()
    assert.deepEqual(errors, [])
    console.log('Subscription issue, report, confirmation and receipt passed')
  } finally {
    if (browser) await browser.close()
    server.kill()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

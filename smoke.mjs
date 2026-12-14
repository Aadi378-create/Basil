// Public, read-only smoke check after the Cloudflare build. No staff credentials.
import assert from 'node:assert/strict'
import { setTimeout as pause } from 'node:timers/promises'
import { guest } from './core.mjs'
const origin = 'https://basil-trattoria.aadijainffm.workers.dev'
async function read(path, init) {
  const response = await fetch(origin + path, { signal: AbortSignal.timeout(10000), ...init })
  assert.equal(response.status, 200, 'Unexpected response on ' + path)
  return response
}
async function verify() {
  const health = await (await read('/health')).json()
  assert.ok(health.version >= 6 && health.configured, 'Waiting for configured v6')
  const html = await (await read('/')).text()
  assert.ok(html.includes('tablePicker') && html.includes('requestSeat') && html.includes('renewalQr'))
  assert.doesNotMatch(html, /joinCode|Share code|8-character table code/)
  const d = await (await read('/', {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ auth: guest, action: 'read' }),
  })).json()
  assert.equal(d.role, 'guest')
  assert.ok(d.menu.length && d.menu.every((item) => item.veg))
  assert.ok(!('upi' in d.profile) && !('payee' in d.profile) && !d.session && !d.orders.length)
  const cards = await (await read('/cards')).text()
  const count = cards.split('<article>').length - 1
  assert.equal(count, d.profile.tables)
  console.log('Live service v' + health.version + ' · ' + d.menu.length + ' vegetarian dishes · ' +
    d.menu.filter((item) => item.category === 'Combos').length + ' combos · ' + count +
    ' table cards · no join code · guest view checked')
}
for (let attempt = 0; attempt < 18; attempt++) {
  try {
    await verify()
    break
  } catch (error) {
    if (attempt === 17) throw error
    console.log('Waiting for Cloudflare deployment')
    await pause(10000)
  }
}

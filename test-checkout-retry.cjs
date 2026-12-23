const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const js = fs.readFileSync(require('node:path').join(__dirname, 'app.js'), 'utf8')
const act = js.slice(js.indexOf('async function act('), js.indexOf("document.addEventListener('click', async"))
let next = 0, fail = false, snap
const seen = []
const ctx = {
  data: {}, local: { sid: 'visit-a', token: 'legacy' }, session: { revision: 1 },
  random: () => 'token-' + (++next), save: () => { snap = JSON.stringify(ctx.local) },
  val: () => '', closeSheet: () => {}, sync: async () => {}, tracking: () => {},
  call: async (action) => {
    assert.equal(action, 'order')
    seen.push(ctx.local.token)
    if (fail) throw Error('response lost')
  }
}
vm.runInNewContext(act + '\nthis.run = act', ctx);
(async () => {
  ctx.save()
  fail = true
  await assert.rejects(ctx.run('order', '1'), /response lost/)
  ctx.local = JSON.parse(snap)
  await assert.rejects(ctx.run('order', '1'), /response lost/)
  assert.equal(seen[0], seen[1], 'same round retry after reload keeps its token')
  ctx.local = JSON.parse(snap)
  fail = false
  ctx.session.revision = 3
  await ctx.run('order', '3')
  assert.notEqual(seen[2], seen[1], 'new cart revision gets a new token after lost acknowledgement')
  await assert.rejects(ctx.run('order', '2'), /Review the shared cart/)
  assert.equal(seen.length, 3, 'stale button does not submit')
  ctx.local.sid = 'visit-b'
  await ctx.run('order', '3')
  assert.notEqual(seen[3], seen[2], 'a different visit gets a new token')
  console.log('PASS: checkout retry and new-round idempotency')
})().catch(err => { console.error(err); process.exitCode = 1 })

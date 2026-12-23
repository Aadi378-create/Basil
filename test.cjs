const assert = require('node:assert/strict'),
  { DatabaseSync } = require('node:sqlite')
const { create, key, guest } = require('./core.mjs'),
  { route } = require('./routes.mjs')
const env = { OWNER_KEY: key(), CHEF_KEY: key() },
  O = env.OWNER_KEY,
  K = env.CHEF_KEY
const rooms = new Map()
function room(slug) {
  if (rooms.has(slug)) return rooms.get(slug)
  const db = new DatabaseSync(':memory:')
  // Simulate an existing v1 database.
  db.exec(
    "CREATE TABLE settings(k TEXT PRIMARY KEY,v TEXT);INSERT INTO settings VALUES('open','1');CREATE TABLE orders(id INTEGER PRIMARY KEY,token TEXT UNIQUE,t INTEGER,items TEXT,note TEXT,total INTEGER,state INTEGER DEFAULT 0,created INTEGER);INSERT INTO orders VALUES(1,'old',4,'[]','existing',100,0,1)",
  )
  const api = create(
    (q) => db.exec(q),
    (q, ...args) => db.prepare(q).all(...args),
    (q, ...args) => db.prepare(q).run(...args),
  )
  const fn = (b, ctx) => {
    db.exec('BEGIN')
    try {
      const result = api(b, ctx)
      db.exec('COMMIT')
      return result
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  rooms.set(slug, fn)
  return fn
}
const origin = 'https://example.invalid'
function fetchLocal(path, body) {
  return route(
    new Request(
      origin + path,
      body
        ? {
            method: 'POST',
            headers: { origin, 'Content-Type': 'application/json', 'Content-Length': String(body.length) },
            body,
          }
        : {},
    ),
    env,
    'html',
    (slug, b, c) => {
      assert.equal(Object.hasOwn(b, 'orderPosition'), false)
      return room(slug)(b, c)
    },
  )
}
async function call(auth, action = 'read', args = {}, path = '/') {
  const r = await fetchLocal(path, JSON.stringify({ auth, action, ...args })),
    d = await r.json()
  if (!r.ok) throw Error(d.error)
  return d
}
const token = () => key().slice(0, 32)
async function checkRequestEnvelopes() {
  let calls = 0
  const invoke = async (body, declaredLength = Buffer.byteLength(body)) => route(
    new Request(origin + '/', { method: 'POST',
      headers: { origin, 'Content-Type': 'application/json', 'Content-Length': String(declaredLength) }, body }),
    env, 'html', async () => { calls++; return { ok: true } },
  )
  // These isolated fixtures verify the adapter's contracts; no production requests.
  const request = JSON.stringify({ auth: guest, action: 'read', sample: 'é' })
  assert.equal((await invoke(request)).status, 200)
  assert.equal((await invoke('[]')).status, 400)
  assert.equal((await invoke('not JSON')).status, 400)
  const padded = request + ' '.repeat(16000 - Buffer.byteLength(request))
  assert.equal((await invoke(padded)).status, 200)
  assert.equal((await invoke(padded + ' ')).status, 413)
  assert.equal((await invoke(padded + 'é', 10)).status, 413)
  assert.equal(calls, 2)
  const response = await fetchLocal('/')
  assert.match(response.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/)
  assert.match(response.headers.get('Permissions-Policy'), /geolocation=\(self\)/)
}
async function test() {
  await checkRequestEnvelopes()
  const A = { member: token(), name: 'Anya', table: 2 },
    B = { member: token(), name: 'Uma' }
  const g = (action, args = {}, user = A) => call(guest, action, { ...user, ...args })
  const chef = (action, args) => call(K, action, args),
    owner = (action, args) => call(O, action, args)
  const stampKey=key()+key().slice(0,16), anotherCard=key()+key().slice(0,16)
  assert.deepEqual(await g('clubRead',{card:stampKey}), {stamps:0})
  await assert.rejects(g('clubRead',{card:'bogus'}))
  await assert.rejects(owner('clubRead',{card:stampKey}))
  await assert.rejects(chef('clubSettings',{items:[9]}))
  await assert.rejects(g('clubSettings',{items:[9]}))
  await assert.rejects(owner('clubSettings',{items:[2147483647]}))
  const first = await owner()
  assert.deepEqual(first.clubEligibleItems,[])
  await owner('clubSettings',{items:[9]})
  assert.deepEqual((await owner()).clubEligibleItems,[9])
  assert.equal((await g('read')).clubEligibleItems,undefined)
  const clubPage=await (await fetchLocal('/loyalty')).text()
  assert.match(clubPage,/My stamp card/)
  assert.doesNotMatch(clubPage,new RegExp(stampKey))
  assert.equal(first.orders[0].note, 'existing')
  assert.equal(first.menu.length, 10)
  assert.ok(first.menu.every((d) => d.veg))
  assert.ok(!('cost' in (await g('read')).menu[0]))
  assert.ok(!('stock' in (await chef())))
  assert.equal((await g('read')).guestWifi, undefined)
  await assert.rejects(g('guestWifi', { ssid: 'Unauthorised', access: 'open' }))
  await assert.rejects(chef('guestWifi', { ssid: 'Unauthorised', access: 'open' }))
  await assert.rejects(owner('guestWifi', { ssid: 'Guest', access: 'password' }))
  await assert.rejects(owner('guestWifi', { ssid: 'x'.repeat(33), access: 'open' }))
  await owner('guestWifi', { ssid: ' Basil Guests ', access: 'portal', password: 'not-a-public-field' })
  assert.deepEqual((await g('read')).guestWifi, { ssid: 'Basil Guests', access: 'portal' })
  assert.equal((await g('read')).guestWifi.password, undefined)
  const cards = await (await fetchLocal('/cards')).text()
  assert.equal(cards.split('<article>').length - 1, 4)
  const links = [...cards.matchAll(/<a href="([^"]+)"><img alt="QR for table (\d+)" src="([^"]+)"/g)]
  assert.deepEqual(links.map((x) => x[1]), [1, 2, 3, 4].map((n) => origin + '/?table=' + n))
  assert.equal(new Set(links.map((x) => x[3])).size, 4, 'each printed QR encodes a different destination')
  await fetchLocal('/?table=2')
  assert.equal((await owner()).visits.length, 0, 'opening a table QR does not reserve it')
  await assert.rejects(g('start', { table: 5 }))
  await assert.rejects(g('venues'))
  await assert.rejects(chef('stats'))
  await assert.rejects(g('resolve', { slug: 'basil' }))
  await assert.rejects(
    owner('dish', {
      name: 'invalid',
      category: 'Side',
      price: 1,
      minutes: 1,
      spice: 1,
      ingredients: '',
      recipe: {},
      veg: false,
    }),
  )
  await owner('profile', { ...first.profile, upi: 'test@bank', payee: 'Demo only' })
  A.sid = (await g('start')).sid
  assert.equal((await g('start')).sid, A.sid)
  assert.equal((await g('read')).session.code, undefined)
  assert.equal((await g('read', { member: token() })).session, null)
  await assert.rejects(g('join', { code: '00000000' }, B))
  B.table = 2
  assert.deepEqual(await g('start', {}, B), { occupied: true })
  assert.deepEqual(await g('requestSeat', {}, B), { waiting: true })
  assert.equal((await g('read', { sid: A.sid }, B)).session, null)
  const request = (await g('read')).session.seats[0].id
  await assert.rejects(g('admit', { sid: A.sid, request }, B))
  await assert.rejects(chef('admit', { sid: A.sid, request }))
  await g('decline', { request })
  assert.equal((await g('seatStatus', {}, B)).waiting, false)
  await g('requestSeat', {}, B)
  await g('withdrawSeat', {}, B)
  assert.equal((await g('read')).session.seats.length, 0)
  await g('requestSeat', {}, B)
  await g('admit', { request: (await owner()).visits[0].seats[0].id })
  B.sid = (await g('seatStatus', {}, B)).sid
  assert.equal(B.sid, A.sid)
  const apple = { id: 13, q: 1, price: 499, note: 'No salt' }
  const tea = { id: 9, q: 1, price: 119, note: '' }
  const add = async (user, items) =>
    g('cart', { items, revision: (await g('read', {}, user)).session.revision }, user)
  await assert.rejects(add(A, [{ ...tea, price: 1 }]))
  await add(A, [apple])
  await add(B, [tea])
  const joined = await g('read'),
    rev = joined.session.revision
  assert.equal(joined.session.cart.length, 2)
  await assert.rejects(g('order', { revision: rev - 1, token: token(), note: '' }))
  const ord = { token: token(), revision: rev, note: 'Together' }
  // Synthetic center and handset locations; no requests go to production.
  const locate = (metres, accuracy = 10) => ({
    latitude: metres / 6371008.8 * 180 / Math.PI, longitude: 0, accuracy, capturedAt: Date.now(),
  })
  env.BASIL_ORDER_LATITUDE = '0'
  assert.equal((await g('read')).orderLocationUnavailable, true)
  assert.equal((await g('read')).orderRadiusMeters, 200)
  assert.equal((await owner()).orderRadiusMeters, undefined)
  await assert.rejects(g('order', ord), /restaurant location is being configured/)
  env.BASIL_ORDER_LONGITUDE = '0'
  assert.equal((await g('read')).orderRadiusMeters, 200)
  await assert.rejects(g('order', ord), /allow location access/)
  await assert.rejects(g('order', {...ord, orderPosition: locate(201, 1)}), /within 200 metres/)
  await assert.rejects(g('order', {...ord, orderPosition: locate(195)}), /move closer/)
  await assert.rejects(g('order', {...ord, orderPosition: locate(0, 51)}), /precise location/)
  await assert.rejects(g('order', {...ord, orderPosition: {...locate(0), capturedAt: Date.now() - 61000}}), /allow location access/)
  await assert.rejects(g('order', {...ord, orderPosition: {...locate(0), latitude: '0'}}), /allow location access/)
  assert.equal((await g('read')).session.cart.length, 2)
  assert.equal((await owner()).stock.Dough.qty, 60)
  ord.orderPosition = locate(190) // 190 m + 10 m uncertainty: inclusive 200 m boundary.
  const o = await call(guest, 'order', { ...A, ...ord }, '/?table=2')
  assert.equal((await chef()).orders.find((ticket) => ticket.id === o.id).t, 2)
  assert.equal((await g('order', ord)).id, o.id)
  assert.equal((await g('read', {}, B)).orders[0].total, 618)
  assert.equal((await g('read')).orders.find((x) => x.id === o.id).state, 0)
  assert.equal((await owner()).stock.Dough.qty, 59)
  assert.equal((await owner()).stock.Lime.qty, 59)
  assert.equal((await g('read', { sid: '' })).orders.length, 0)
  await g('help', { kind: 'Water' })
  const s = (await chef()).visits[0]
  assert.equal(s.requests.length, 1)
  assert.deepEqual(Object.keys(s).sort(), ['billed','diners','id','requests','t'])
  assert.equal(s.diners, 2)
  assert.equal(s.billed, false)
  await chef('resolveRequest', { sid: s.id, at: s.requests[0].at })
  await assert.rejects(g('help', { kind: 'Water' }), /wait a minute/)
  await assert.rejects(g('help', { kinds: ['Cutlery', 'Cutlery'] }), /valid services/)
  await assert.rejects(g('help', { kinds: ['Unknown'] }), /valid services/)
  await assert.rejects(g('help', { kinds: ['Water', 'Cutlery'] }), /wait a minute/)
  assert.equal((await g('read')).session.requests.length, 0)
  await g('help', { kinds: ['Napkins', 'Clean table'] })
  const batch = (await chef()).visits[0].requests
  assert.deepEqual(batch.map((r) => r.kind), ['Napkins', 'Clean table'])
  assert.notEqual(batch[0].at, batch[1].at)
  await assert.rejects(g('help', { kinds: ['Napkins'] }), /Already requested/)
  await assert.rejects(g('resolveRequest', { sid: s.id, at: batch[0].at }))
  await chef('resolveRequest', { sid: s.id, at: batch[0].at })
  assert.deepEqual((await g('read')).session.requests.map((r) => r.kind), ['Clean table'])
  await chef('resolveRequest', { sid: s.id, at: batch[1].at })
  assert.ok((await g('read')).session.requestCooldowns['Clean table'] > Date.now())
  await assert.rejects(g('advance', { id: o.id, state: 0 }))
  await assert.rejects(g('bill', { mode: 'single', parts: 1 }))
  const serve = async (id) => {
    for (let state = 0; state < 3; state++) await chef('advance', { id, state })
  }
  await serve(o.id)
  const round = async (user, x) => {
    await add(user, [x])
    return (
      await g(
        'order',
        { revision: (await g('read', {}, user)).session.revision, token: token(), note: '', orderPosition: locate(0) },
        user,
      )
    ).id
  }
  const cancelled = await round(A, tea)
  await owner('cancel', { id: cancelled, state: 0 })
  assert.equal((await owner()).stock['Peach tea'].qty, 59)
  const waste = await round(A, tea)
  await chef('advance', { id: waste, state: 0 })
  await owner('cancel', { id: waste, state: 1 })
  await serve(await round(B, tea))
  await g('bill', { mode: 'items', parts: 2 })
  const bill = (await g('read')).session
  assert.deepEqual(
    bill.shares.map((x) => x.amount),
    [49900, 23800],
  )
  await assert.rejects(add(A, [tea]))
  await assert.rejects(owner('close', { sid: s.id }))
  const pay = await g('pay', { i: 0 })
  assert.match(pay.uri, /am=499.00/)
  assert.ok(pay.qr.startsWith('data:image/svg'))
  await assert.rejects(g('pay', { i: 0 }, B))
  await assert.rejects(g('report', { i: 0, ref: '111111111111' }, B))
  await assert.rejects(owner('settle', { sid: s.id, i: 0, ref: '', amount: 49900 }))
  await g('releaseShare', { i: 0 })
  await g('pay', { i: 0 }, B)
  const ref = '123456789012'
  await g('report', { i: 0, ref }, B)
  assert.equal((await g('read')).session.shares[0].ref, undefined)
  await assert.rejects(owner('reject', { sid: s.id, i: 0, ref: '', amount: 49900 }))
  await owner('reject', { sid: s.id, i: 0, ref, amount: 49900 })
  assert.equal((await g('read')).session.shares[0].rejected, true)
  await g('report', { i: 0, ref })
  await assert.rejects(g('report', { i: 1, ref }))
  await assert.rejects(g('settle', { i: 0, ref, amount: 49900 }))
  await assert.rejects(chef('settle', { sid: s.id, i: 0, ref, amount: 49900 }))
  await owner('settle', { sid: s.id, i: 0, ref, amount: 49900 })
  await owner('settle', { sid: s.id, i: 1, ref: '', amount: 23800 })
  await g('feedback', { stars: 5, text: 'Nice' })
  await assert.rejects(g('clubClaim',{card:stampKey,amount:100}))
  await owner('close', { sid: s.id })
  const closed = (await g('read')).session
  assert.equal(closed.closed > 0,true)
  assert.equal(closed.clubEarned,2)
  assert.equal((await g('read',{},B)).session.clubEarned,undefined)
  await assert.rejects(g('clubClaim',{card:stampKey},B))
  await assert.rejects(g('clubClaim',{card:stampKey,member:token()}))
  await assert.rejects(g('clubClaim',{card:stampKey,sid:''}))
  await assert.rejects(owner('clubClaim',{card:stampKey,sid:s.id,member:A.member}))
  // Snapshotted at verified close; changing eligible items does not alter this claim.
  await owner('clubSettings',{items:[]})
  const claims=await Promise.all([g('clubClaim',{card:stampKey,amount:100}),g('clubClaim',{card:stampKey})])
  assert.deepEqual(claims.map(x=>x.added).sort(),[0,2])
  assert.ok(claims.every(x=>x.stamps===2))
  await assert.rejects(g('clubClaim',{card:anotherCard}))
  assert.deepEqual(await g('clubRead',{card:anotherCard}),{stamps:0})
  assert.deepEqual(await g('clubRead',{card:stampKey}),{stamps:2})
  assert.equal((await owner()).clean[2], true)
  await owner('clean', { table: 2 })
  const stats = await owner('stats', { days: 1 })
  assert.equal(stats.collected, 737)
  assert.equal(stats.revenue, 737)
  assert.equal(stats.waste, 18)
  assert.equal(stats.feedback.length, 1)
  const C = { member: token(), name: 'C', table: 1 }
  C.sid = (await g('start', {}, C)).sid
  await serve(await round(C, tea))
  await g('bill', { mode: 'equal', parts: 3 }, C)
  assert.deepEqual(
    (await g('read', {}, C)).session.shares.map((x) => x.amount),
    [3967, 3967, 3966],
  )
  // Expired payment holds must not block settlement or require a diner to pay twice.
  const realTime = Date.now
  try {
    const hold = await g('pay', { i: 0 }, C)
    Date.now = () => hold.until + 1
    assert.equal((await g('read', {}, C)).session.shares[0].holdUntil, undefined)
    await g('report', { i: 0, ref: '123456789020' }, C)
    await assert.rejects(owner('reopen', { sid: C.sid }))
    await owner('reject', { sid: C.sid, i: 0, ref: '123456789020', amount: 3967 })
    await owner('reopen', { sid: C.sid })
  } finally { Date.now = realTime }
  const D = { member: token(), table: 3 }
  D.sid = (await g('start', {}, D)).sid
  const E = { member: token(), table: 3, name: 'E' }
  await g('requestSeat', {}, E)
  const expiring = (await g('read', {}, D)).session.seats[0]
  try {
    const later = realTime() + 121000
    Date.now = () => later
    await assert.rejects(owner('admit', { sid: D.sid, request: expiring.id }))
    assert.equal((await g('seatStatus', {}, E)).waiting, false)
    assert.equal((await g('read', {}, D)).session.seats.length, 0)
  } finally { Date.now = realTime }
  await g('requestSeat', {}, E)
  const seat = (await g('read', {}, D)).session.seats[0]
  await owner('admit', { sid: D.sid, request: seat.id })
  assert.equal((await g('seatStatus', {}, E)).sid, D.sid)
  await owner('stock', { name: 'Dough', kind: 'set', previous: 59, qty: 0, cost: 33, min: 2 })
  const unavailable = (await owner()).menu.filter((x) => !x.available).map((x) => x.id)
  assert.deepEqual(unavailable, [1, 2, 5, 13, 15])
  const slug = 'test-room',
    path = '/r/' + slug + '/'
  const v = await owner('createVenue', { slug, name: 'Demo Cafe' })
  assert.equal((await call(guest, 'read', {}, path)).orderRadiusMeters, undefined)
  const venueCards = await (await fetchLocal(path+'cards')).text()
  assert.ok(venueCards.includes('href="' + origin + path + '?table=2"'))
  assert.ok(!venueCards.includes('href="' + origin + '/?table=2"'))
  const other = await call(v.links.owner, 'read', {}, path)
  assert.equal(other.profile.name, 'Demo Cafe')
  assert.equal(other.stock.Dough.qty, 60)
  await assert.rejects(call(O, 'read', {}, path))
  await assert.rejects(call(v.links.owner, 'venues', {}, path))
  await owner('subscribe', { slug, tier: 'Pro', days: 14, fee: 0, paused: true })
  assert.equal((await call(guest, 'read', {}, path)).open, false)
  const tenant = (a, args) => call(v.links.owner, a, args, path)
  await assert.rejects(tenant('clubSettings',{items:[9]}))
  await assert.rejects(call(guest,'clubRead',{card:stampKey},path))
  assert.equal((await call(guest, 'read', {}, path)).guestWifi, undefined)
  await tenant('guestWifi', { ssid: 'Demo Guest', access: 'ask_staff' })
  assert.deepEqual((await call(guest, 'read', {}, path)).guestWifi, { ssid: 'Demo Guest', access: 'ask_staff' })
  assert.equal((await g('read')).guestWifi.ssid, 'Basil Guests')
  await tenant('guestWifi', { ssid: '', access: 'ask_staff' })
  assert.equal((await call(guest, 'read', {}, path)).guestWifi, undefined)
  await owner('subscribe', { slug, tier: 'Pro', days: 0, fee: 0, rate: 650, period: 30, paused: false })
  await assert.rejects(owner('issueNow', { slug }))
  await owner('billingDestination', { on: true })
  const issued = await owner('issueNow', { slug })
  const invoice = issued.invoice.id
  await assert.rejects(call(guest, 'myRenewals', {}, path))
  await assert.rejects(call(v.links.chef, 'renewalQr', { invoice }, path))
  await assert.rejects(owner('myRenewals', { slug }))
  assert.equal((await tenant('read')).plan.invoice, undefined)
  const payPlan = await tenant('renewalQr', { invoice })
  assert.match(payPlan.uri, /am=650.00/)
  assert.ok(payPlan.qr.startsWith('data:image/svg'))
  await assert.rejects(tenant('reportRenewal', { invoice, ref }))
  const renewal = { slug, invoice, ref: '123456789099', fee: 650, approve: true }
  await tenant('reportRenewal', renewal)
  await assert.rejects(tenant('reviewRenewal', renewal))
  await assert.rejects(owner('reviewRenewal', { ...renewal, fee: 640 }))
  await owner('reviewRenewal', { ...renewal, approve: false })
  assert.ok((await tenant('myRenewals')).invoice.rejected)
  await tenant('reportRenewal', renewal)
  assert.equal((await tenant('myRenewals')).expires, issued.expires)
  await owner('reviewRenewal', renewal)
  await assert.rejects(owner('reviewRenewal', renewal))
  const renewed = await tenant('myRenewals')
  assert.equal(renewed.expires, issued.expires + 30 * 86400000)
  assert.equal(renewed.ledger[0].ref, renewal.ref)
  assert.equal(renewed.invoice, undefined)
  const early = await owner('createVenue', { slug: 'other-room', name: 'Other' })
  await owner('subscribe', { slug: early.slug, tier: 'Pro', days: 0, fee: 0, rate: 250, period: 30, paused: false })
  const time = Date.now
  try {
    Date.now = () => early.expires - 5 * 86400000
    const next = await call(early.links.owner, 'myRenewals', {}, '/r/other-room/')
    assert.equal(next.invoice.fee, 250)
    assert.equal((await call(early.links.owner, 'myRenewals', {}, '/r/other-room/')).invoice.id, next.invoice.id)
    await assert.rejects(call(early.links.owner, 'renewalQr', { invoice }, '/r/other-room/'))
  } finally { Date.now = time }
  await assert.rejects(g('clubRewardCode', { card: stampKey }), /7 stamps/)
  assert.match(await (await fetchLocal('/loyalty')).text(), /7 stamps = one free drink/)
  await owner('clubSettings', { items: [9] })
  const R = { member: token(), name: 'Reward test', table: 2 }
  const opened = await g('start', {}, R)
  assert.ok(opened.sid)
  R.sid = opened.sid
  await serve(await round(R, { ...tea, q: 7 }))
  await g('bill', { mode: 'single', parts: 1 }, R)
  await owner('settle', { sid: R.sid, i: 0, ref: '', amount: 83300 })
  await owner('close', { sid: R.sid })
  assert.deepEqual(await g('clubClaim', { card: stampKey }, R), { stamps: 9, added: 7 })
  const expired = await g('clubRewardCode', { card: stampKey })
  const rewardClock = Date.now
  try {
    Date.now = () => expired.expires
    await assert.rejects(owner('clubRedeemReward', { code: expired.code }), /expiry/)
  } finally { Date.now = rewardClock }
  const rotated = await g('clubRewardCode', { card: stampKey })
  const code = (await g('clubRewardCode', { card: stampKey })).code
  await assert.rejects(owner('clubRedeemReward', { code: rotated.code }), /Check reward code/)
  await assert.rejects(g('clubRedeemReward', { code }))
  await assert.rejects(chef('clubRedeemReward', { code }))
  await assert.rejects(tenant('clubRedeemReward', { code }))
  await assert.rejects(g('clubCheckReward', { code }))
  await assert.rejects(owner('clubRedeemReward', { code: 'a'.repeat(64) }))
  assert.equal((await owner('clubCheckReward', { code })).stamps,7)
  assert.deepEqual(await g('clubRead', { card: stampKey }), { stamps: 9 })
  const attempts = await Promise.allSettled([owner('clubRedeemReward', { code }), owner('clubRedeemReward', { code })])
  assert.deepEqual(attempts.map(x=>x.status).sort(),['fulfilled','rejected'])
  assert.deepEqual(attempts.find(x=>x.status==='fulfilled').value,{redeemed:true,stampsSpent:7})
  await assert.rejects(owner('clubRedeemReward', { code }), /Already redeemed/)
  assert.deepEqual(await g('clubRead', { card: stampKey }), { stamps: 2 })
  await assert.rejects(g('clubRewardCode', { card: stampKey }), /7 stamps/)
  await owner('rotateKeys', { slug })
  await assert.rejects(call(v.links.owner, 'read', {}, path))
  console.log(
    'PASS: order geofence and privacy, migration, access boundaries, QR cards, cart revisions, idempotency, group orders, table approvals, waiter calls, stock, cancellation, tracking, UPI, manual settlement, splits, feedback, analytics, venue-scoped guest Wi-Fi, verified and idempotent Basil stamps/rewards, tenants, plans, renewal checks, key rotation',
  )
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})


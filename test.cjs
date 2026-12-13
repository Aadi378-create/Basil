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
    (slug, b, c) => room(slug)(b, c),
  )
}
async function call(auth, action = 'read', args = {}, path = '/') {
  const r = await fetchLocal(path, JSON.stringify({ auth, action, ...args })),
    d = await r.json()
  if (!r.ok) throw Error(d.error)
  return d
}
const token = () => key().slice(0, 32)
async function test() {
  const A = { member: token(), name: 'Anya', table: 2 },
    B = { member: token(), name: 'Uma' }
  const g = (action, args = {}, user = A) => call(guest, action, { ...user, ...args })
  const chef = (action, args) => call(K, action, args),
    owner = (action, args) => call(O, action, args)
  const first = await owner()
  assert.equal(first.orders[0].note, 'existing')
  assert.equal(first.menu.length, 10)
  assert.ok(first.menu.every((d) => d.veg))
  assert.ok(!('cost' in (await g('read')).menu[0]))
  assert.ok(!('stock' in (await chef())))
  assert.equal((await (await fetchLocal('/cards')).text()).split('<article>').length - 1, 4)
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
  const code = (await g('read')).session.code
  assert.equal((await g('read', { member: token() })).session, null)
  await assert.rejects(g('join', { code: '00000000' }, B))
  B.sid = (await g('join', { code }, B)).sid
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
  const o = await g('order', ord)
  assert.equal((await g('order', ord)).id, o.id)
  assert.equal((await g('read', {}, B)).orders[0].total, 618)
  assert.equal((await owner()).stock.Dough.qty, 59)
  assert.equal((await owner()).stock.Lime.qty, 59)
  assert.equal((await g('read', { sid: '' })).orders.length, 0)
  await g('help', { kind: 'Water' })
  const s = (await chef()).visits[0]
  assert.equal(s.requests.length, 1)
  await chef('resolveRequest', { sid: s.id, at: s.requests[0].at })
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
        { revision: (await g('read', {}, user)).session.revision, token: token(), note: '' },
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
  const ref = '123456789012'
  await g('report', { i: 0, ref })
  await assert.rejects(g('report', { i: 1, ref }))
  await assert.rejects(g('settle', { i: 0, ref, amount: 49900 }))
  await assert.rejects(chef('settle', { sid: s.id, i: 0, ref, amount: 49900 }))
  await owner('settle', { sid: s.id, i: 0, ref, amount: 49900 })
  await owner('settle', { sid: s.id, i: 1, ref: '', amount: 23800 })
  await g('feedback', { stars: 5, text: 'Nice' })
  await owner('close', { sid: s.id })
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
  await owner('stock', { name: 'Dough', kind: 'set', previous: 59, qty: 0, cost: 33, min: 2 })
  const unavailable = (await owner()).menu.filter((x) => !x.available).map((x) => x.id)
  assert.deepEqual(unavailable, [1, 2, 5, 13, 15])
  const slug = 'test-room',
    path = '/r/' + slug + '/'
  const v = await owner('createVenue', { slug, name: 'Demo Cafe' })
  const other = await call(v.links.owner, 'read', {}, path)
  assert.equal(other.profile.name, 'Demo Cafe')
  assert.equal(other.stock.Dough.qty, 60)
  await assert.rejects(call(O, 'read', {}, path))
  await assert.rejects(call(v.links.owner, 'venues', {}, path))
  await owner('subscribe', { slug, tier: 'Pro', days: 14, fee: 0, paused: true })
  assert.equal((await call(guest, 'read', {}, path)).open, false)
  await owner('rotateKeys', { slug })
  await assert.rejects(call(v.links.owner, 'read', {}, path))
  console.log(
    'PASS: migration, access boundaries, QR cards, cart revisions, idempotency, group orders, waiter calls, stock, cancellation, tracking, UPI, manual settlement, splits, feedback, analytics, tenants, plans, key rotation',
  )
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

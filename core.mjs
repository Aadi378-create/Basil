// Synchronous operations run inside one SQLite transaction per request.
export const guest = 'basil-public-guest-00000000000000000'
export const key = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(24)), (v) => v.toString(16).padStart(2, '0')).join('')
export function check(ok, msg = 'Access denied') {
  if (!ok) throw new Error(msg)
}
const valid = (x, limit = 60) => typeof x === 'string' && x.trim() && x.length <= limit
const int = (x, min = 0, max = 1000000) => Number.isSafeInteger(x) && x >= min && x <= max
const day = 86400000,
  ist = 19800000
const defaults = [
  [
    1,
    'Margherita',
    'Pizza',
    299,
    14,
    'Tomato, mozzarella, basil, olive oil, wheat dough',
    0,
    { Dough: 1, Tomato: 1, Mozzarella: 1 },
  ],
  [
    2,
    'Pesto & burrata',
    'Pizza',
    449,
    16,
    'Basil pesto, pine nuts, burrata, tomato, wheat dough',
    0,
    { Dough: 1, Tomato: 1, Burrata: 1, Pesto: 1 },
  ],
  [4, 'Truffle fries', 'Sides', 179, 9, 'Potatoes, truffle oil, parsley, sea salt', 0, { Fries: 1 }],
  [
    5,
    'Garlic knots',
    'Sides',
    149,
    10,
    'Wheat dough, garlic butter, parsley',
    0,
    { Dough: 1, 'Garlic butter': 1 },
  ],
  [
    7,
    'Penne arrabbiata',
    'Pasta',
    249,
    13,
    'Durum wheat penne, tomato, garlic, chilli',
    2,
    { Penne: 1, Tomato: 1 },
  ],
  [9, 'Peach iced tea', 'Drinks', 119, 4, 'Black tea, peach, mint, ice', 0, { 'Peach tea': 1 }],
  [10, 'Fresh lime soda', 'Drinks', 89, 3, 'Lime, sparkling water, mint', 0, { Lime: 1 }],
  [12, 'Chocolate mousse', 'Dessert', 159, 3, 'Dark chocolate, cream, cocoa, sugar', 0, { Mousse: 1 }],
  [13, 'Margherita + truffle fries + lime soda', 'Combos', 499, 16, '', 0, {}, [1, 4, 10]],
  [15, 'Pesto & burrata + chocolate mousse', 'Combos', 549, 17, '', 0, {}, [2, 12]],
]
const stockSeed = {
  Dough: 35,
  Tomato: 16,
  Mozzarella: 55,
  Burrata: 104,
  Pesto: 36,
  Fries: 44,
  'Garlic butter': 11,
  Penne: 39,
  'Peach tea': 18,
  Lime: 14,
  Mousse: 49,
}
const sum = (arr, fn) => arr.reduce((n, x) => n + fn(x), 0)
function combine(items) {
  const out = {}
  for (const [recipe, mult] of items)
    for (const [k, v] of Object.entries(recipe)) out[k] = (out[k] || 0) + v * mult
  return out
}
function view(row) {
  const { token, meta, items, ...o } = row
  return { ...o, items: JSON.parse(items), ...JSON.parse(meta || '{}') }
}
function bill(s, orders) {
  const due = orders.filter((o) => o.state !== 4),
    total = sum(due, (o) => o.total) * 100
  const people = s.people.map((p) => p.name)
  const shares =
    s.mode === 'items'
      ? people.map((name, i) => ({
          name,
          amount:
            sum(due, (o) =>
              sum(
                o.items.filter((x) => x.who === i),
                (x) => x.price * x.q,
              ),
            ) * 100,
        }))
      : Array.from({ length: s.parts || 1 }, (_, i) => ({
          name: s.parts > 1 ? 'Share ' + (i + 1) : 'Full bill',
          amount: Math.floor(total / (s.parts || 1)) + (i < total % (s.parts || 1) ? 1 : 0),
        }))
  return { total, shares: shares.map((x, i) => ({ ...x, i, ...s.paid[i] })).filter((x) => x.amount > 0) }
}
export function create(exec, all, run) {
  const one = (q, ...p) => all(q, ...p)[0]
  exec(`CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY,v TEXT);
 CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,token TEXT UNIQUE,t INTEGER,items TEXT,note TEXT,total INTEGER,state INTEGER DEFAULT 0,created INTEGER);
 CREATE TABLE IF NOT EXISTS dishes(id INTEGER PRIMARY KEY,name TEXT,category TEXT,price INTEGER,veg INTEGER,available INTEGER DEFAULT 1);
 CREATE TABLE IF NOT EXISTS details(id INTEGER PRIMARY KEY,info TEXT);
 CREATE TABLE IF NOT EXISTS rounds(id INTEGER PRIMARY KEY,sid TEXT,meta TEXT);
 CREATE INDEX IF NOT EXISTS by_session ON rounds(sid);
 CREATE INDEX IF NOT EXISTS placed ON orders(created);
 CREATE TABLE IF NOT EXISTS visits(id TEXT PRIMARY KEY,code TEXT UNIQUE,updated INTEGER,closed INTEGER,body TEXT);
 CREATE TABLE IF NOT EXISTS tenants(slug TEXT PRIMARY KEY,body TEXT);
 CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY,at INTEGER,kind TEXT,body TEXT);
 CREATE INDEX IF NOT EXISTS by_time ON entries(at);
 CREATE TABLE IF NOT EXISTS codes(ref TEXT PRIMARY KEY,sid TEXT);`)
  const get = (k, d) => {
    const r = one('SELECT v FROM settings WHERE k=?', k)
    return r ? JSON.parse(r.v) : d
  }
  const put = (k, v) => run('INSERT OR REPLACE INTO settings VALUES(?,?)', k, JSON.stringify(v))
  if (!get('diningV5', false)) {
    for (const [id, name, category, price, minutes, ingredients, spice, recipe, parts] of defaults) {
      run(
        'INSERT OR IGNORE INTO dishes(id,name,category,price,veg) VALUES(?,?,?,?,1)',
        id,
        name,
        category,
        price,
      )
      run(
        'INSERT OR IGNORE INTO details VALUES(?,?)',
        id,
        JSON.stringify({ minutes, ingredients, spice, recipe, parts }),
      )
    }
    put(
      'pantry',
      Object.fromEntries(Object.entries(stockSeed).map(([k, cost]) => [k, { cost, qty: 60, min: 8 }])),
    )
    put('open', get('open', 1))
    put('diningV5', true)
  }
  const select = 'SELECT o.*,r.meta,r.sid FROM orders o LEFT JOIN rounds r ON r.id=o.id '
  const tickets = (sid) => all(select + 'WHERE r.sid=? ORDER BY o.id DESC', sid).map(view)
  const visit = (id) => {
    const r = one('SELECT body FROM visits WHERE id=?', id)
    return r ? JSON.parse(r.body) : null
  }
  const save = (s) =>
    run(
      'INSERT INTO visits VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET code=excluded.code,updated=excluded.updated,closed=excluded.closed,body=excluded.body',
      s.id,
      s.closed ? null : s.code,
      Date.now(),
      +!!s.closed,
      JSON.stringify(s),
    )
  const log = (kind, item) =>
    run('INSERT INTO entries(at,kind,body) VALUES(?,?,?)', Date.now(), kind, JSON.stringify(item))
  const tenant = (slug) => {
    let r = one('SELECT body FROM tenants WHERE slug=?', slug)
    return r ? JSON.parse(r.body) : null
  }
  const publicPlan = ({ admin, kitchen, ...p }) => p
  return function api(b, ctx) {
    const { role, slug, enabled, plan } = ctx,
      admin = role === 'owner',
      staff = admin || role === 'chef',
      platform = admin && slug === 'basil'
    const a = b.action,
      now = Date.now()
    if (a === 'resolve') {
      check(ctx.internal === true)
      return tenant(b.slug)
    }
    if (['createVenue', 'subscribe', 'rotateKeys', 'venues'].includes(a)) {
      check(platform)
      if (a === 'venues') return all('SELECT body FROM tenants').map((r) => publicPlan(JSON.parse(r.body)))
      const k = b.slug
      check(
        typeof k === 'string' && /^[a-z][a-z0-9-]{2,31}$/.test(k) && k !== 'basil',
        'Check restaurant address',
      )
      let p = tenant(k)
      if (a === 'createVenue') {
        check(!p && valid(b.name, 36), 'Check name or address already used')
        p = {
          slug: k,
          name: b.name.trim(),
          tier: 'Trial',
          expires: now + 14 * day,
          paused: false,
          ledger: [],
        }
      }
      check(p)
      if (a === 'subscribe') {
        check(
          ['Trial', 'Essentials', 'Pro'].includes(b.tier) && int(b.days, 0, 730) && int(b.fee),
          'Check plan',
        )
        Object.assign(p, { tier: b.tier, paused: !!b.paused })
        if (b.days) {
          p.expires = Math.max(now, p.expires) + day * b.days
          p.ledger.unshift({ at: now, fee: b.fee, days: b.days, tier: p.tier })
          log('renewal', { slug: k, ...p.ledger[0] })
          p.ledger = p.ledger.slice(0, 24)
        }
      } else {
        check(ctx.keys)
        Object.assign(p, ctx.keys)
      }
      run('INSERT OR REPLACE INTO tenants VALUES(?,?)', k, JSON.stringify(p))
      return publicPlan(p)
    }
    const profile = get('profile', {
      name: plan?.name || 'Basil',
      accent: '#174b3a',
      tagline: 'Trattoria',
      upi: '',
      payee: '',
      specials: [],
      tables: 4,
    })
    const open = !!get('open', 1) && enabled,
      stock = get('pantry', {}),
      clean = get('clean', {})
    const menu = all(
      'SELECT d.*,i.info FROM dishes d LEFT JOIN details i ON i.id=d.id WHERE veg=1 ORDER BY d.id',
    ).map(({ info, available, ...d }) => ({
      ...d,
      minutes: 10,
      spice: 0,
      ingredients: '',
      recipe: {},
      ...JSON.parse(info || '{}'),
      listed: !!available,
    }))
    const find = (id) => menu.find((d) => d.id === id)
    for (const d of menu) {
      const parts = d.parts?.map(find) || []
      if (parts.length && parts.every(Boolean)) {
        d.ingredients = parts.map((x) => x.ingredients).join(' · ')
        d.recipe = combine(parts.map((x) => [x.recipe, 1]))
        d.saving = sum(parts, (x) => x.price) - d.price
      }
      d.cost = sum(Object.entries(d.recipe), ([k, v]) => stock[k].cost * v)
      d.available =
        d.listed &&
        parts.every((x) => x?.listed) &&
        Object.entries(d.recipe).every(([k, n]) => stock[k].qty >= n)
    }
    const membersOnly = () => {
      check(!staff && s && who >= 0 && !s.closed, 'Please start a new table')
    }
    const sid = typeof b.sid === 'string' && /^[a-f0-9]{48}$/.test(b.sid) ? b.sid : ''
    let s = sid ? visit(sid) : null,
      who = s ? s.people.findIndex((x) => x.key === b.member) : -1
    // A party that never sent an order must not block the next seating indefinitely.
    if (a === 'start' || a === 'join' || (staff && a === 'read')) {
      for (const row of all('SELECT id,body FROM visits WHERE closed=0 AND updated<?', now - 30 * 60000)) {
        if (!one('SELECT id FROM rounds WHERE sid=? LIMIT 1', row.id)) {
          const v = JSON.parse(row.body)
          v.closed = now
          v.cart = []
          v.requests = []
          save(v)
        }
      }
    }
    const active = () =>
      all('SELECT body FROM visits WHERE closed=0 ORDER BY updated DESC').map((r) => JSON.parse(r.body))
    function publicVisit(v, list, idx) {
      const { people, paid, feedback, code, ...plain } = v
      const balance = bill(v, list)
      if (!admin) balance.shares = balance.shares.map(({ ref, ...share }) => share)
      if (staff && !admin) {
        delete plain.upi
        delete plain.payee
      }
      return {
        ...plain,
        people: people.map((p) => p.name),
        who: idx,
        code: staff || v.closed ? '' : code,
        rated: !!feedback?.[idx],
        ...balance,
      }
    }
    if (a === 'read') {
      let orders = [],
        session = null
      if (staff)
        orders = all(select + 'WHERE o.state<3 OR o.created>? ORDER BY o.id DESC', now - day).map(view)
      else if (s && who >= 0) {
        orders = tickets(s.id)
        session = publicVisit(s, orders, who)
      } else if (typeof b.token === 'string' && /^[a-f0-9]{32}$/.test(b.token))
        orders = all(select + 'WHERE token=? AND r.id IS NULL', b.token).map(view)
      if (!admin) orders = orders.map(({ cost, used, ...o }) => o)
      const specials = profile.specials.filter((id) => find(id)?.available)
      if (!specials.length) {
        const picks = menu.filter((d) => d.available && !d.parts)
        for (let i = 0; i < Math.min(2, picks.length); i++)
          specials.push(picks[(Math.floor((now + ist) / day) + i) % picks.length].id)
      }
      const { upi, payee, ...brand } = profile
      return {
        role,
        platform,
        open,
        menu: admin ? menu : menu.map(({ recipe, cost, listed, ...d }) => d),
        profile: admin ? profile : brand,
        specials,
        orders,
        session,
        ...(staff ? { visits: active().map((v) => publicVisit(v, tickets(v.id), -1)), clean } : {}),
        ...(admin
          ? {
              stock,
              plan,
              enabled,
              events: all(
                'SELECT at,kind,body FROM entries WHERE at>? ORDER BY id DESC LIMIT 25',
                now - day,
              ).map((x) => ({ ...x, ...JSON.parse(x.body) })),
            }
          : {}),
      }
    }
    if (a === 'start' || a === 'join') {
      check(!staff && open, 'Ordering paused')
      check(
        typeof b.member === 'string' && /^[a-f0-9]{32}$/.test(b.member) && valid(b.name, 24),
        'Check display name',
      )
      if (a === 'join') {
        check(typeof b.code === 'string' && /^[A-F0-9]{8}$/.test(b.code), 'Check table code')
        const id = one('SELECT id FROM visits WHERE code=? AND closed=0', b.code)?.id
        s = id ? visit(id) : null
        check(s && !s.mode, 'Check table code or bill status')
      } else {
        check(int(b.table, 1, profile.tables), 'Choose table number')
        const live = active()
        const existing = live.find((v) => v.people.some((p) => p.key === b.member))
        if (existing) {
          check(existing.t === b.table, 'Please finish your existing visit first')
          return { sid: existing.id }
        }
        check(!clean[b.table], 'Please ask staff to reset the table')
        check(!live.some((v) => v.t === b.table), 'Please join with the table code or ask your server')
        s = {
          id: key(),
          code: key().slice(0, 8).toUpperCase(),
          t: b.table,
          people: [],
          cart: [],
          requests: [],
          revision: 0,
          created: now,
          paid: {},
          feedback: {},
        }
      }
      if (!s.people.some((p) => p.key === b.member)) {
        check(
          !active().some((v) => v.people.some((p) => p.key === b.member)),
          'Please finish your existing visit first',
        )
        check(s.people.length < 12, 'Limit 12 diners')
        check(
          !s.people.some((p) => p.name.toLowerCase() === b.name.trim().toLowerCase()),
          'Choose a different name',
        )
        s.people.push({ key: b.member, name: b.name.trim() })
        s.revision++
        save(s)
      }
      return { sid: s.id }
    }
    if (a === 'clearCart') {
      if (!admin) membersOnly()
      check(s && !s.mode && !s.closed && s.revision === b.revision, 'Check latest basket')
      s.cart = admin ? [] : s.cart.filter((x) => x.who !== who)
      s.revision++
      save(s)
      return {}
    }
    if (a === 'cart') {
      membersOnly()
      check(!s.mode && open, 'Ordering paused')
      check(b.revision === s.revision, 'Menu changed. Refresh your basket.')
      check(Array.isArray(b.items) && b.items.length <= 24, 'Check basket')
      const mine = b.items.map((x) => {
        const d = find(x.id)
        check(d?.available && d.price === x.price, 'Menu changed. Review your basket.')
        check(
          int(x.q, 1, 20) && typeof x.note === 'string' && x.note.length <= 100,
          'Check quantity or instructions',
        )
        return { id: d.id, name: d.name, q: x.q, price: d.price, who, note: x.note.trim() }
      })
      s.cart = s.cart.filter((x) => x.who !== who).concat(mine)
      check(s.cart.length <= 60, 'Limit 60 lines per round')
      s.revision++
      save(s)
      return {}
    }
    if (a === 'order') {
      membersOnly()
      check(typeof b.token === 'string' && /^[a-f0-9]{32}$/.test(b.token))
      const old = one('SELECT o.id,r.sid FROM orders o JOIN rounds r ON r.id=o.id WHERE o.token=?', b.token)
      if (old) {
        check(old.sid === s.id)
        return { id: old.id }
      }
      check(open && !s.mode, 'Ordering paused')
      check(s.cart.length && s.revision === b.revision, 'Menu changed. Review the shared cart.')
      check(typeof b.note === 'string' && b.note.length <= 200, 'Check instructions')
      check(
        one('SELECT count(*) n FROM orders WHERE t=? AND state<3', s.t).n < 8,
        'Please ask your server for help',
      )
      const items = s.cart.map((x) => {
        const d = find(x.id)
        check(d?.available && d.price === x.price && d.name === x.name, 'Menu changed. Update your basket.')
        return {
          ...x,
          guest: s.people[x.who].name,
          minutes: d.minutes,
          parts: d.parts?.map((i) => find(i).name),
        }
      })
      const used = combine(items.map((x) => [find(x.id).recipe, x.q]))
      for (const [k, n] of Object.entries(used)) {
        check(stock[k].qty >= n, 'Menu changed. Not enough stock.')
        stock[k].qty -= n
      }
      put('pantry', stock)
      const meta = {
        used,
        cost: sum(items, (x) => find(x.id).cost * x.q),
        eta: Math.max(...items.map((x) => x.minutes)),
      }
      run(
        'INSERT INTO orders(token,t,items,note,total,created) VALUES(?,?,?,?,?,?)',
        b.token,
        s.t,
        JSON.stringify(items),
        b.note,
        sum(items, (x) => x.price * x.q),
        now,
      )
      const id = one('SELECT id FROM orders WHERE token=?', b.token).id
      run('INSERT INTO rounds VALUES(?,?,?)', id, s.id, JSON.stringify(meta))
      s.cart = []
      s.revision++
      save(s)
      return { id }
    }
    if (a === 'advance' || a === 'cancel') {
      check(staff && int(b.id, 1, 2147483647))
      const o = one(select + 'WHERE o.id=?', b.id)
      check(o && o.state === b.state && o.state < 3, 'Ticket already updated')
      const meta = JSON.parse(o.meta || '{}')
      if (a === 'cancel') {
        check(admin)
        if (o.sid) check(!visit(o.sid).mode, 'Check bill before cancelling')
        if (!o.state) {
          for (const [k, n] of Object.entries(meta.used || {})) stock[k].qty += n
          put('pantry', stock)
        } else log('waste', { cost: meta.cost || 0, name: 'Ticket #' + o.id })
        log('cancel', { id: o.id, t: o.t })
      } else meta[['started', 'ready', 'served'][o.state]] = now
      run('UPDATE orders SET state=? WHERE id=?', a === 'cancel' ? 4 : o.state + 1, o.id)
      run('UPDATE rounds SET meta=? WHERE id=?', JSON.stringify(meta), o.id)
      return {}
    }
    if (a === 'help') {
      membersOnly()
      check(['Water', 'Cutlery', 'Napkins', 'Assistance', 'Bill'].includes(b.kind))
      check(!s.requests.some((x) => x.kind === b.kind), 'Already requested')
      s.requests.push({ kind: b.kind, at: now })
      save(s)
      return {}
    }
    if (a === 'resolveRequest') {
      check(staff && s && !s.closed)
      s.requests = s.requests.filter((x) => x.at !== b.at)
      save(s)
      return {}
    }
    if (a === 'bill') {
      if (!admin) membersOnly()
      check(s && !s.closed && !s.mode && !s.cart.length, 'Check the shared cart or current bill')
      const list = tickets(s.id)
      check(
        list.every((o) => o.state >= 3) && list.some((o) => o.state === 3),
        'Please wait for all dishes to be served',
      )
      check(['equal', 'items', 'single'].includes(b.mode) && int(b.parts, 1, 12), 'Check split')
      s.parts = b.mode === 'equal' ? b.parts : 1
      s.mode = b.mode
      s.billed = now
      s.payee = profile.payee
      s.upi = profile.upi
      save(s)
      return {}
    }
    if (['report', 'settle', 'reject', 'pay'].includes(a)) {
      if (!admin) membersOnly()
      check(s && !s.closed && s.mode)
      const share = bill(s, tickets(s.id)).shares.find((x) => x.i === b.i)
      check(share && !share.confirmed, 'Already settled')
      if (a === 'pay') {
        check(!share.pending, 'Already reported')
        check(s.upi, 'Please pay at the counter')
        const params = {
          pa: s.upi,
          pn: s.payee,
          tr: 'B' + s.id.slice(0, 18) + b.i,
          tn: 'Table ' + s.t + ' share ' + (b.i + 1),
          am: (share.amount / 100).toFixed(2),
          cu: 'INR',
        }
        return {
          uri:
            'upi://pay?' +
            Object.entries(params)
              .map(([k, v]) => k + '=' + encodeURIComponent(v))
              .join('&'),
        }
      }
      if (a === 'report') {
        check(
          s.upi && !share.pending && typeof b.ref === 'string' && /^[0-9]{12}$/.test(b.ref),
          'Check 12-digit bank reference',
        )
        check(!one('SELECT ref FROM codes WHERE ref=?', b.ref), 'Already reported')
        run('INSERT INTO codes VALUES(?,?)', b.ref, s.id)
        s.paid[b.i] = { pending: true, at: now, ref: b.ref }
      } else {
        check(admin)
        if (a === 'reject') {
          check(share.pending)
          run('DELETE FROM codes WHERE ref=?', share.ref)
          delete s.paid[b.i]
        } else {
          check(b.amount === share.amount && b.ref === (share.ref || ''), 'Check amount and reference again')
          s.paid[b.i] = {
            confirmed: true,
            at: now,
            method: share.pending ? 'UPI' : 'Counter',
            ref: share.ref,
          }
          log('payment', { sid: s.id, t: s.t, amount: share.amount, method: s.paid[b.i].method })
        }
      }
      save(s)
      return {}
    }
    if (a === 'reopen') {
      check(
        admin && s && !s.closed && s.mode && Object.keys(s.paid).length === 0,
        'Check existing payments before reopening',
      )
      delete s.mode
      delete s.billed
      delete s.upi
      delete s.payee
      s.revision++
      save(s)
      return {}
    }
    if (a === 'close') {
      check(s && !s.closed)
      const list = tickets(s.id)
      if (!admin) {
        membersOnly()
        check(who === 0 && !list.length && s.people.length === 1 && !s.requests.length)
      }
      check(
        list.every((o) => o.state >= 3) && bill(s, list).shares.every((x) => x.confirmed),
        'Please settle the bill and serve all dishes',
      )
      if (list.length) {
        clean[s.t] = true
        put('clean', clean)
      }
      s.requests = []
      s.cart = []
      s.closed = now
      save(s)
      return {}
    }
    if (a === 'clean') {
      check(staff && int(b.table, 1, 40))
      delete clean[b.table]
      put('clean', clean)
      return {}
    }
    if (a === 'feedback') {
      check(
        !staff &&
          s &&
          who >= 0 &&
          !s.feedback[who] &&
          tickets(s.id).some((o) => o.state === 3) &&
          int(b.stars, 1, 5) &&
          typeof b.text === 'string' &&
          b.text.length <= 240,
        'Check rating',
      )
      log('feedback', { stars: b.stars, text: b.text, t: s.t })
      s.feedback[who] = true
      save(s)
      return {}
    }
    check(admin)
    if (a === 'pause') {
      put('open', +!!b.open)
      return {}
    }
    if (a === 'profile') {
      check(
        typeof b.accent === 'string' &&
          valid(b.name, 36) &&
          valid(b.tagline, 48) &&
          /^#[0-9a-f]{6}$/i.test(b.accent) &&
          int(b.tables, 1, 40),
        'Check restaurant details',
      )
      check(
        active().every((v) => v.t <= b.tables),
        'Check active tables before reducing capacity',
      )
      check(
        typeof b.upi === 'string' &&
          (b.upi === '' || (/^[a-z0-9._-]{2,64}@[a-z0-9.-]{2,32}$/i.test(b.upi) && valid(b.payee, 45))),
        'Check merchant UPI ID and name',
      )
      put('profile', {
        ...profile,
        name: b.name,
        tagline: b.tagline,
        accent: b.accent,
        tables: b.tables,
        upi: b.upi,
        payee: b.upi ? b.payee : '',
      })
      return {}
    }
    if (a === 'special') {
      check(find(b.id))
      let ids = profile.specials.filter((i) => i !== b.id)
      if (!profile.specials.includes(b.id)) ids.push(b.id)
      profile.specials = ids.slice(-2)
      put('profile', profile)
      return {}
    }
    if (a === 'dish') {
      check(
        valid(b.name) &&
          valid(b.category, 24) &&
          b.veg === true &&
          int(b.price, 1, 99999) &&
          int(b.minutes, 1, 120) &&
          int(b.spice, 0, 3) &&
          typeof b.ingredients === 'string' &&
          b.ingredients.length <= 360,
        'Check vegetarian dish details',
      )
      check(
        b.recipe && Object.entries(b.recipe).every(([k, n]) => Object.hasOwn(stock, k) && int(n, 1, 100)),
        'Check recipe portions',
      )
      const values = [b.name.trim(), b.category.trim(), b.price, +!!b.available]
      let id = b.id
      if (id) {
        check(find(id))
        run('UPDATE dishes SET name=?,category=?,price=?,available=? WHERE id=? AND veg=1', ...values, id)
      } else {
        run('INSERT INTO dishes(name,category,price,available,veg) VALUES(?,?,?,?,1)', ...values)
        id = one('SELECT max(id) id FROM dishes').id
      }
      run(
        'INSERT OR REPLACE INTO details VALUES(?,?)',
        id,
        JSON.stringify({
          minutes: b.minutes,
          spice: b.spice,
          ingredients: b.ingredients,
          recipe: b.recipe,
          parts: find(id)?.parts,
        }),
      )
      return {}
    }
    if (a === 'stock') {
      const k = b.name
      check(
        valid(k, 32) &&
          !(k in Object.prototype) &&
          int(b.qty) &&
          int(b.min) &&
          int(b.cost) &&
          ['add', 'waste', 'set'].includes(b.kind),
        'Check stock amounts',
      )
      const old = stock[k]?.qty || 0
      if (b.kind === 'set') check(old === b.previous, 'Check latest stock and retry')
      const qty = b.kind === 'set' ? b.qty : old + (b.kind === 'add' ? 1 : -1) * b.qty
      check(int(qty), 'Check remaining stock')
      if (b.kind === 'waste') log('waste', { name: k, qty: b.qty, cost: b.qty * (stock[k]?.cost || 0) })
      stock[k] = { qty, min: b.min, cost: b.cost }
      put('pantry', stock)
      return {}
    }
    if (a === 'stats') {
      const start =
        Math.floor((now + ist) / day) * day - ist - ([7, 30].includes(b.days) ? b.days - 1 : 0) * day
      const list = all(select + 'WHERE o.created>=?', start).map(view)
      const sales = list.filter((x) => x.state === 3),
        events = all('SELECT at,kind,body FROM entries WHERE at>=? ORDER BY at DESC', start).map((x) => ({
          ...x,
          ...JSON.parse(x.body),
        }))
      const hours = Array(24).fill(0),
        byTable = {},
        counts = new Map(menu.map((d) => [d.name, 0]))
      for (const o of sales) {
        hours[new Date(o.created + ist).getUTCHours()]++
        byTable[o.t] = (byTable[o.t] || 0) + o.total
        for (const item of o.items) counts.set(item.name, (counts.get(item.name) || 0) + item.q)
      }
      const timed = sales.filter((o) => o.ready)
      const suggestions = menu
        .filter((d) => d.available && Object.keys(d.recipe).length && !d.parts)
        .map((d) => ({
          id: d.id,
          name: d.name,
          capacity: Math.min(...Object.entries(d.recipe).map(([k, v]) => Math.floor(stock[k].qty / v))),
        }))
        .sort((x, y) => y.capacity - x.capacity)
        .slice(0, 3)
      return {
        revenue: sum(sales, (x) => x.total),
        collected:
          sum(
            events.filter((x) => x.kind === 'payment'),
            (x) => x.amount,
          ) / 100,
        cost: sum(sales, (x) => x.cost || 0),
        waste: sum(
          events.filter((x) => x.kind === 'waste'),
          (x) => x.cost,
        ),
        count: sales.length,
        cancelled: list.filter((o) => o.state === 4).length,
        avg: timed.length ? Math.round(sum(timed, (o) => o.ready - o.created) / timed.length / 60000) : null,
        hours,
        byTable,
        popularity: [...counts].sort((x, y) => y[1] - x[1]),
        suggestions,
        feedback: events.filter((x) => x.kind === 'feedback').slice(0, 30),
        losses: events.filter((x) => x.kind === 'waste').slice(0, 20),
      }
    }
    throw Error('Access denied')
  }
}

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
function paymentLink(upi, payee, tr, tn, amount) {
  const params = { pa: upi, pn: payee, tr, tn, am: (amount / 100).toFixed(2), cu: 'INR' }
  return 'upi://pay?' + Object.entries(params).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&')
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
 CREATE TABLE IF NOT EXISTS seat_requests(id TEXT PRIMARY KEY,sid TEXT,member TEXT UNIQUE,name TEXT,expires INTEGER);
 CREATE INDEX IF NOT EXISTS by_visit ON seat_requests(sid);
 CREATE TABLE IF NOT EXISTS codes(ref TEXT PRIMARY KEY,sid TEXT);
 CREATE TABLE IF NOT EXISTS club_stamps(visit_hash TEXT PRIMARY KEY,card_hash TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0));
 CREATE INDEX IF NOT EXISTS club_stamps_card ON club_stamps(card_hash);
 CREATE TABLE IF NOT EXISTS club_rewards(code_hash TEXT PRIMARY KEY,card_hash TEXT NOT NULL,expires INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);
 CREATE INDEX IF NOT EXISTS club_rewards_card ON club_rewards(card_hash,used);
 CREATE INDEX IF NOT EXISTS club_rewards_expiry ON club_rewards(used,expires);`)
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
      null,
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
  const storeVenue = (p) => run('INSERT OR REPLACE INTO tenants VALUES(?,?)', p.slug, JSON.stringify(p))
  const publicPlan = ({ admin, kitchen, ...p }) => p
  return function api(b, ctx) {
    const { role, slug, enabled, plan } = ctx,
      admin = role === 'owner',
      staff = admin || role === 'chef',
      platform = admin && slug === 'basil'
    const a = b.action,
      now = Date.now()
    const profile = get('profile', {
      name: plan?.name || 'Basil',
      accent: '#174b3a',
      tagline: 'Trattoria',
      upi: '',
      payee: '',
      specials: [],
      tables: 4,
    })
    const wifi = get('guestWifi', null)
    const guestWifi = wifi && valid(wifi.ssid, 32) && ['ask_staff', 'open', 'portal'].includes(wifi.access)
      ? { ssid: wifi.ssid, access: wifi.access } : null
    const clubItems = slug === 'basil' ? get('clubEligibleItems', []) : []
    const digestOk = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
    const rewardStamps = 7
    const clubCount = (hash) => one('SELECT COALESCE(SUM(amount),0) n FROM club_stamps WHERE card_hash=?', hash).n -
      rewardStamps * one('SELECT count(*) n FROM club_rewards WHERE card_hash=? AND used=1', hash).n
    if (a === 'clubRewardCode') {
      check(slug === 'basil' && role === 'guest' && digestOk(ctx.cardHash) && digestOk(ctx.rewardHash) &&
        typeof ctx.rewardCode === 'string' && /^[a-f0-9]{12}$/.test(ctx.rewardCode))
      check(clubCount(ctx.cardHash) >= rewardStamps, 'Please collect 7 stamps for a free drink')
      run('DELETE FROM club_rewards WHERE used=0 AND (expires<=? OR card_hash=?)', now, ctx.cardHash)
      const expires = now + 5 * 60000
      run('INSERT INTO club_rewards(code_hash,card_hash,expires) VALUES(?,?,?)', ctx.rewardHash, ctx.cardHash, expires)
      return { code: ctx.rewardCode, expires }
    }
    if (a === 'clubCheckReward' || a === 'clubRedeemReward') {
      check(platform && digestOk(ctx.rewardHash))
      const reward = one('SELECT card_hash,expires,used FROM club_rewards WHERE code_hash=?', ctx.rewardHash)
      check(reward, 'Check reward code')
      check(!reward.used, 'Already redeemed')
      check(reward.expires > now, 'Check expiry: ask the diner for a new reward code')
      const balance = clubCount(reward.card_hash)
      check(balance >= rewardStamps, 'Please collect 7 stamps for a free drink')
      if (a === 'clubCheckReward') return { ready: true, expires: reward.expires, stamps: rewardStamps }
      run('UPDATE club_rewards SET used=1 WHERE code_hash=? AND used=0', ctx.rewardHash)
      return { redeemed: true, stampsSpent: rewardStamps }
    }
    if (a === 'clubRead') {
      check(slug === 'basil' && role === 'guest' && digestOk(ctx.cardHash))
      return { stamps: clubCount(ctx.cardHash) }
    }
    const renewalsEnabled = !!(profile.upi && profile.payee && get('billingDestination', false))
    function issue(p, immediate = false) {
      if (p && !p.invoice && p.rate && !p.paused && renewalsEnabled &&
          (immediate || now >= p.expires - 7 * day)) {
        p.invoice = {
          id: key().slice(0, 20), at: now, due: p.expires, ...p.rate,
          upi: profile.upi, payee: profile.payee,
        }
        storeVenue(p)
      }
      return p
    }
    function extend(p, entry) {
      p.expires = Math.max(now, p.expires) + day * entry.days
      p.tier = entry.tier
      p.ledger.unshift({ at: now, ...entry, until: p.expires })
      log('renewal', { slug: p.slug, ...p.ledger[0] })
      p.ledger = p.ledger.slice(0, 24)
    }
    function recordReference(ref, target) {
      check(typeof ref === 'string' && /^[0-9]{12}$/.test(ref), 'Check 12-digit bank reference')
      check(!one('SELECT ref FROM codes WHERE ref=?', ref), 'Already reported')
      run('INSERT INTO codes VALUES(?,?)', ref, target)
    }
    if (a === 'resolve') {
      check(ctx.internal === true)
      return issue(tenant(b.slug))
    }
    if (['myRenewals', 'renewalQr', 'reportRenewal'].includes(a)) {
      check(ctx.internal === true && ctx.tenant)
      const p = issue(tenant(ctx.tenant))
      check(p)
      if (a === 'myRenewals') return publicPlan(p)
      const x = p.invoice
      check(x && !p.paused && x.id === b.invoice && !x.ref, 'Check the current renewal')
      if (a === 'renewalQr') {
        check(renewalsEnabled && x.upi === profile.upi && x.payee === profile.payee, 'Please contact Basil')
        return { uri: paymentLink(x.upi, x.payee, 'R' + x.id, 'Renewal ' + x.id, x.fee * 100) }
      }
      recordReference(b.ref, 'renewal:' + x.id)
      x.ref = b.ref
      x.reported = now
      delete x.rejected
      log('renewalReported', { slug: p.slug, invoice: x.id })
      storeVenue(p)
      return {}
    }
    if (a === 'billingDestination') {
      check(platform && (!b.on || (profile.upi && profile.payee)), 'Check merchant payment settings')
      put('billingDestination', !!b.on)
      return {}
    }
    if (['createVenue', 'subscribe', 'rotateKeys', 'venues', 'issueNow', 'reviewRenewal', 'voidRenewal'].includes(a)) {
      check(platform)
      if (a === 'venues')
        return all('SELECT body FROM tenants').map((r) => publicPlan(issue(JSON.parse(r.body))))
      const k = b.slug
      check(
        typeof k === 'string' && /^[a-z][a-z0-9-]{2,31}$/.test(k) && k !== 'basil',
        'Check restaurant address',
      )
      let p = tenant(k)
      if (a === 'createVenue') {
        check(!p && valid(b.name, 36), 'Check name or address already used')
        p = { slug: k, name: b.name.trim(), tier: 'Trial', expires: now + 14 * day, paused: false, ledger: [] }
      }
      check(p)
      if (a === 'subscribe') {
        check(['Trial', 'Essentials', 'Pro'].includes(b.tier) && int(b.days, 0, 730) && int(b.fee), 'Check plan')
        if (b.rate !== undefined) {
          check(int(b.rate) && int(b.period, 1, 730), 'Check renewal amount and days')
          p.rate = b.rate ? { fee: b.rate, days: b.period, tier: b.tier } : null
        }
        p.paused = !!b.paused
        if (b.days) {
          check(!p.invoice, 'Check the open invoice before extending access')
          extend(p, { fee: b.fee, days: b.days, tier: b.tier, method: 'Offline' })
        }
        issue(p)
      } else if (a === 'issueNow') {
        check(!p.invoice && !p.paused && p.rate && renewalsEnabled, 'Check the plan and renewal payment settings')
        issue(p, true)
      } else if (a === 'reviewRenewal' || a === 'voidRenewal') {
        const x = p.invoice
        check(x && x.id === b.invoice, 'Check the current renewal')
        if (a === 'voidRenewal') {
          check(!x.ref, 'Check pending transfer first')
          delete p.invoice
          p.rate = null
          log('voidRenewal', { slug: k, invoice: x.id })
        } else {
          check(x.ref && b.ref === x.ref && x.fee === b.fee && typeof b.approve === 'boolean', 'Check amount and reference again')
          if (b.approve) {
            extend(p, { fee: x.fee, days: x.days, tier: x.tier, id: x.id, ref: x.ref, method: 'UPI' })
            delete p.invoice
          } else {
            run('DELETE FROM codes WHERE ref=?', x.ref)
            delete x.ref
            delete x.reported
            x.rejected = now
            log('renewalRejected', { slug: k, invoice: x.id })
          }
        }
      } else {
        check(ctx.keys)
        Object.assign(p, ctx.keys)
      }
      storeVenue(p)
      return publicPlan(p)
    }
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
    if (a === 'clubClaim') {
      check(slug === 'basil' && role === 'guest' && who === 0 && s?.closed && int(s.clubEarned, 1, 1000000) &&
        digestOk(ctx.cardHash) && digestOk(ctx.clubVisitHash), 'Please use the eligible paid receipt on the table host’s device')
      const paid = s.mode && bill(s, tickets(s.id))
      check(paid?.total > 0 && paid.shares.length > 0 && paid.shares.every((x) => x.confirmed),
        'Please wait until staff confirms the full payment')
      const before = one('SELECT card_hash FROM club_stamps WHERE visit_hash=?', ctx.clubVisitHash)
      check(!before || before.card_hash === ctx.cardHash, 'Already claimed on a different stamp card')
      if (!before) run('INSERT INTO club_stamps(visit_hash,card_hash,amount) VALUES(?,?,?)', ctx.clubVisitHash, ctx.cardHash, s.clubEarned)
      return { stamps: clubCount(ctx.cardHash), added: before ? 0 : s.clubEarned }
    }
    // A party that never sent an order must not block the next seating indefinitely.
    if (a === 'start' || a === 'requestSeat' || (staff && a === 'read')) {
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
      const { people, paid, feedback, code, clubEarned, ...plain } = v
      const balance = bill(v, list)
      balance.shares = balance.shares.map(({ ref, payer, holdUntil, ...share }) => ({
        ...share,
        ...(admin && ref ? { ref } : {}),
        ...(holdUntil > now ? { holdUntil, mine: idx === payer } : {}),
      }))
      if (staff && !admin) {
        delete plain.upi
        delete plain.payee
      }
      return {
        ...plain,
        people: people.map((p) => p.name),
        who: idx,
        seats: (admin || idx === 0) && !v.closed && !v.mode
          ? all('SELECT id,name FROM seat_requests WHERE sid=? AND expires>? ORDER BY expires', v.id, now)
          : [],
        rated: !!feedback?.[idx],
        ...(slug === 'basil' && idx === 0 && int(clubEarned, 1, 1000000) ? { clubEarned } : {}),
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
        ...(guestWifi ? { guestWifi } : {}),
        specials,
        orders,
        session,
        ...(admin ? { visits: active().map((v) => publicVisit(v, tickets(v.id), -1)), clean } : {}),
        ...(role === 'chef' ? { visits: active().map((v) => ({
          id: v.id, t: v.t, requests: v.requests, diners: v.people.length, billed: !!v.mode,
        })), clean } : {}),
        ...(admin
          ? {
              stock,
              plan,
              enabled,
              ...(platform ? { renewalsEnabled, clubEligibleItems: clubItems } : {}),
              events: all(
                'SELECT at,kind,body FROM entries WHERE at>? ORDER BY id DESC LIMIT 25',
                now - day,
              ).map((x) => ({ ...x, ...JSON.parse(x.body) })),
            }
          : {}),
      }
    }
    if (['start', 'requestSeat', 'seatStatus', 'withdrawSeat'].includes(a)) {
      check(!staff && typeof b.member === 'string' && /^[a-f0-9]{32}$/.test(b.member))
      check(int(b.table, 1, profile.tables), 'Choose table number')
      const live = active()
      const existing = live.find((v) => v.people.some((p) => p.key === b.member))
      if (existing) {
        check(existing.t === b.table, 'Please finish your existing visit first')
        return { sid: existing.id }
      }
      if (a === 'withdrawSeat') {
        run('DELETE FROM seat_requests WHERE member=?', b.member)
        return {}
      }
      const here = live.find((v) => v.t === b.table)
      if (a === 'seatStatus') {
        return { waiting: !!(here && !here.mode &&
          one('SELECT id FROM seat_requests WHERE member=? AND sid=? AND expires>?', b.member, here.id, now)) }
      }
      check(open, 'Ordering paused')
      check(!clean[b.table], 'Please ask staff to reset the table')
      run('DELETE FROM seat_requests WHERE expires<=?', now)
      const name = typeof b.name === 'string' ? b.name.trim() : ''
      if (here) {
        check(!here.mode, 'Please ask staff about this table’s bill')
        if (a === 'start') return { occupied: true }
        check(valid(name, 24), 'Check display name')
        check(!here.people.some((p) => p.name.toLowerCase() === name.toLowerCase()), 'Choose a different name')
        const pending = all('SELECT member,name FROM seat_requests WHERE sid=?', here.id)
        if (pending.some((x) => x.member === b.member)) return { waiting: true }
        check(!pending.some((x) => x.name.toLowerCase() === name.toLowerCase()), 'Choose a different name')
        check(here.people.length + pending.length < 12, 'Limit 12 diners')
        run('INSERT OR REPLACE INTO seat_requests VALUES(?,?,?,?,?)', key(), here.id, b.member, name, now + 120000)
        return { waiting: true }
      }
      check(a === 'start', 'Please choose your table again')
      check(!name || valid(name, 24), 'Check display name')
      run('DELETE FROM seat_requests WHERE member=?', b.member)
      s = {
        id: key(), t: b.table, people: [{ key: b.member, name: name || 'Diner 1' }],
        cart: [], requests: [], revision: 1, created: now, paid: {}, feedback: {},
      }
      save(s)
      return { sid: s.id }
    }
    if (a === 'admit' || a === 'decline') {
      check(admin || (!staff && who === 0))
      check(s && !s.closed && !s.mode && typeof b.request === 'string')
      const seat = one('SELECT member,name FROM seat_requests WHERE id=? AND sid=? AND expires>?', b.request, s.id, now)
      check(seat, 'Please refresh the table requests')
      if (a === 'admit') {
        check(open && s.people.length < 12, 'Check seating availability')
        check(!active().some((v) => v.people.some((p) => p.key === seat.member)))
        s.people.push({ key: seat.member, name: seat.name })
        s.revision++
        save(s)
      }
      run('DELETE FROM seat_requests WHERE id=?', b.request)
      return {}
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
      const allowed = ['Water', 'Napkins', 'Cutlery', 'Clean table', 'Bill', 'Assistance']
      const kinds = b.kinds === undefined ? [b.kind] : b.kinds
      check(Array.isArray(kinds) && kinds.length >= 1 && kinds.length <= allowed.length &&
        new Set(kinds).size === kinds.length && kinds.every((kind) => allowed.includes(kind)), 'Choose valid services')
      const cooldowns = s.requestCooldowns || {}
      check(kinds.every((kind) => !s.requests.some((x) => x.kind === kind)), 'Already requested')
      check(kinds.every((kind) => !(cooldowns[kind] > now)), 'Please wait a minute before requesting that service again')
      let at = Math.max(now, ...s.requests.map((x) => x.at + 1))
      kinds.forEach((kind) => s.requests.push({ kind, at: at++ }))
      save(s)
      return {}
    }
    if (a === 'resolveRequest') {
      check(staff && s && !s.closed)
      const resolved = s.requests.filter((x) => x.at === b.at)
      check(resolved.length > 0, 'Request already cleared')
      s.requestCooldowns ||= {}
      for (const x of resolved) s.requestCooldowns[x.kind] = now + 60000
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
      run('DELETE FROM seat_requests WHERE sid=?', s.id)
      s.billed = now
      s.payee = profile.payee
      s.upi = profile.upi
      save(s)
      return {}
    }
    if (['report', 'settle', 'reject', 'pay', 'releaseShare'].includes(a)) {
      if (!admin) membersOnly()
      check(s && !s.closed && s.mode)
      const share = bill(s, tickets(s.id)).shares.find((x) => x.i === b.i)
      check(share && !share.confirmed, 'Already settled')
      const held = share.holdUntil > now
      if (a === 'pay' || a === 'report' || a === 'releaseShare') {
        membersOnly()
        check(!share.pending, 'Already reported')
        check(s.upi, 'Please pay at the counter')
        check(!held || share.payer === who, 'Please wait while another diner pays')
        if (a === 'pay') {
          s.paid[b.i] = { payer: who, holdUntil: held ? share.holdUntil : now + 300000 }
          save(s)
          return {
            uri: paymentLink(s.upi, s.payee, 'B' + s.id.slice(0, 18) + b.i,
              'Table ' + s.t + ' share ' + (b.i + 1), share.amount),
            until: s.paid[b.i].holdUntil,
          }
        }
        if (a === 'releaseShare') {
          check(share.payer === who)
          delete s.paid[b.i]
        } else {
          recordReference(b.ref, s.id)
          s.paid[b.i] = { pending: true, at: now, ref: b.ref }
        }
      } else {
        check(admin && !held, 'Please wait for the payment hold to end')
        check(b.ref === (share.ref || '') && b.amount === share.amount, 'Check amount and reference again')
        if (a === 'reject') {
          check(share.pending)
          run('DELETE FROM codes WHERE ref=?', share.ref)
          s.paid[b.i] = { rejected: true }
          log('paymentRejected', { sid: s.id, t: s.t, amount: share.amount })
        } else {
          s.paid[b.i] = { confirmed: true, at: now, method: share.pending ? 'UPI' : 'Counter', ref: share.ref }
          log('payment', { sid: s.id, t: s.t, amount: share.amount, method: s.paid[b.i].method })
        }
      }
      save(s)
      return {}
    }
    if (a === 'reopen') {
      check(
        admin && s && !s.closed && s.mode &&
          Object.values(s.paid).every((x) => !x.pending && !x.confirmed && !(x.holdUntil > now)),
        'Check existing payments before reopening',
      )
      s.paid = {}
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
      if (admin && slug === 'basil' && s.mode && clubItems.length) {
        const paid = bill(s, list)
        if (paid.total > 0 && paid.shares.length > 0 && paid.shares.every((x) => x.confirmed))
          s.clubEarned = sum(list.filter((o) => o.state === 3),
            (o) => sum(o.items.filter((x) => int(x.q, 1, 100) && clubItems.includes(x.id)), (x) => x.q))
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
    if (a === 'clubSettings') {
      check(platform)
      check(Array.isArray(b.items) && b.items.length <= 30 &&
        b.items.every((id) => int(id, 1, 2147483647) && !!find(id)), 'Choose up to 30 existing menu items')
      put('clubEligibleItems', [...new Set(b.items)])
      return {}
    }
    if (a === 'guestWifi') {
      const ssid = typeof b.ssid === 'string' ? b.ssid.trim() : null
      check(ssid !== null && new TextEncoder().encode(ssid).length <= 32 &&
        !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(ssid), 'Check guest network name')
      check(b.access === 'ask_staff' || b.access === 'open' || b.access === 'portal', 'Choose a guest access method')
      put('guestWifi', ssid ? { ssid, access: b.access } : null)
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
      if (platform && (profile.upi !== b.upi || profile.payee !== b.payee)) put('billingDestination', false)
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


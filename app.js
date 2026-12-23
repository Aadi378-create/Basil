'use strict'
const $ = (id) => document.getElementById(id),
  esc = (v) =>
    String(v ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
const money = (x) => '₹' + Number(x).toLocaleString('en-IN', { maximumFractionDigits: 2 }),
  stamp = (t) =>
    new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
const auth = location.hash.slice(1) || 'basil-public-guest-00000000000000000'
const prefix = location.pathname.match(/^\/r\/[a-z0-9-]+/)?.[0] || '',
  endpoint = prefix + '/'
const clubSlipKey = 'basil:club-slips:v1'
function saveClubSlip(visit, member, claimed = false) {
  if ((prefix && prefix !== '/r/basil') || !visit?.clubEarned ||
    !/^[a-f0-9]{48}$/.test(visit.id) || !/^[a-f0-9]{32}$/.test(member || '')) return
  try {
    const store = JSON.parse(localStorage.getItem(clubSlipKey) || '{}')
    if (claimed) store[visit.id] = true
    else if (!store[visit.id]) store[visit.id] = member
    localStorage.setItem(clubSlipKey, JSON.stringify(store))
  } catch {}
}
const random = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('')
const storeKey = 'basil:visit:' + prefix,
  fresh = () => ({ member: random(), token: random(), sid: '', cart: [] })
let local = fresh()
try {
  const current = JSON.parse(localStorage.getItem(storeKey))
  if (current) local = current
  else if (!prefix && auth.startsWith('basil-public-guest-')) {
    const legacy = JSON.parse(localStorage.getItem(auth))
    if (legacy?.token && /^[a-f0-9]{32}$/.test(legacy.token)) local.token = legacy.token
  }
} catch {}
function save() {
  try {
    localStorage.setItem(storeKey, JSON.stringify(local))
  } catch {
    toast('Keep this tab open. Browser storage is unavailable.')
  }
}
const btn = (label, a, n = '', cls = '', disabled = false) =>
  '<button type="button" class="' +
  cls +
  '" data-a="' +
  a +
  '" data-n="' +
  esc(n) +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  label +
  '</button>'
const primary = (label, a, n = '', off = false) => btn(label, a, n, 'primary', off)
const input = (label, id, value = '', type = 'text', attr = '') =>
  '<label>' +
  label +
  '<input id="' +
  id +
  '" type="' +
  type +
  '" value="' +
  esc(value) +
  '" ' +
  attr +
  '></label>'
const note = (id, hint, value = '', max = 200) =>
  '<textarea id="' +
  id +
  '" rows="2" maxlength="' +
  max +
  '" placeholder="' +
  esc(hint) +
  '" aria-label="' +
  esc(hint) +
  '">' +
  esc(value) +
  '</textarea>'
const select = (label, id, choices, active = '') =>
  '<label>' +
  label +
  '<select id="' +
  id +
  '">' +
  choices
    .map(
      ([v, name]) =>
        '<option value="' +
        esc(v) +
        '" ' +
        (String(v) === String(active) ? 'selected' : '') +
        '>' +
        esc(name) +
        '</option>',
    )
    .join('') +
  '</select></label>'
const checked = (id, label, on) =>
  '<label><input type="checkbox" id="' + id + '" ' + (on ? 'checked' : '') + '>' + label + '</label>'
const val = (id) => $(id).value.trim(),
  num = (id) => Number(val(id))
const empty = (s) => '<div class="empty">' + s + '</div>',
  msg = (s) => '<div class="note">' + s + '</div>',
  actions = (s) => '<div class="actions">' + s + '</div>',
  panel = (s) => '<div class="panel">' + s + '</div>'
const flag = (s, warn = false) => '<span class="flag ' + (warn ? 'warn' : '') + '">' + s + '</span>'
const row = (left, right = '') =>
  '<div class="spread line"><div>' + left + '</div><div>' + right + '</div></div>'
const price = (xs) => xs.reduce((n, x) => n + x.q * x.price, 0),
  qty = (xs) => xs.reduce((n, x) => n + x.q, 0)
const states = ['Received', 'Preparing', 'Ready', 'Served', 'Cancelled']
let data,
  session,
  category = '',
  menuQuery = '',
  view = 'Tickets',
  busy = false,
  timer,
  modal = '',
  sound,
  lastAlert = '',
  lastState = '',
  first = true,
  polling = false,
  seq = 0,
  stats,
  days = 1,
  venues = [],
  myPlan,
  activeInvoice,
  managing,
  lastSeatAlert = '',
  printBody = '',
  activeShare,
  waitDisconnected = false
const guest = () => data?.role === 'guest',
  admin = () => data?.role === 'owner',
  dish = (id) => data.menu.find((x) => x.id === id)
const live = () => session && !session.closed,
  items = () => (live() ? session.cart : local.cart)
const mine = () => (live() ? session.cart.filter((x) => x.who === session.who) : local.cart)
const mineCount = (id) => qty(mine().filter((x) => x.id === id))
const toast = (s) => {
  const t = $('toast')
  t.textContent = s
  if (t.showPopover && !t.matches(':popover-open')) t.showPopover()
  clearTimeout(timer)
  timer = setTimeout(() => {
    t.hidePopover?.()
    t.textContent = ''
  }, 4600)
}
function show(title, content, kind = '') {
  const p = $('sheet'),
    old = p.open && kind === modal ? p.scrollTop : 0
  modal = kind
  p.innerHTML =
    '<div class="spread"><h2>' +
    title +
    '</h2><button class="x" aria-label="Close" data-a="close">×</button></div>' +
    content
  if (!p.open) p.showModal()
  p.scrollTop = old
}
function closeSheet() {
  $('sheet').close()
  modal = ''
}
$('sheet').onclose = () => {
  if (!$('sheet').open) modal = ''
}
$('sheet').addEventListener('click', (e) => {
  if (e.target === $('sheet')) {
    const b = e.target.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) closeSheet()
  }
})
onhashchange = () => location.reload()
async function call(action, args = {}) {
  const r = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ auth, action, sid: local.sid, member: local.member, token: local.token, ...args }),
    signal: AbortSignal.timeout(12000),
  })
  const d = await r.json()
  if (!r.ok || d.error) throw Error(d.error || 'Please retry')
  return d
}
function currentOrderPosition() {
  if (!navigator.geolocation) return Promise.reject(Error('Location access is needed to order. Ask staff for help.'))
  toast('Checking your location…')
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords, timestamp }) => resolve({
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
        capturedAt: timestamp,
      }),
      (error) => reject(Error(error.code === 1
        ? 'Allow precise location in your browser, then try again.'
        : 'Could not get a precise location. Try again closer to the restaurant or ask staff.')),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 },
    )
  })
}
function ping() {
  if (!sound) return
  const o = sound.createOscillator(),
    g = sound.createGain()
  o.frequency.value = 740
  g.gain.setValueAtTime(0.2, sound.currentTime)
  g.gain.exponentialRampToValueAtTime(0.001, sound.currentTime + 0.8)
  o.connect(g).connect(sound.destination)
  o.start()
  o.stop(sound.currentTime + 0.85)
}
async function sync(background = false) {
  const n = ++seq,
    d = await call('read')
  if (n !== seq) return
  const wasDisconnected = waitDisconnected
  waitDisconnected = false
  const prev = data?.orders[0]?.id
  data = d
  session = d.session
  if (d.role === 'guest' && session?.closed && local.sid === session.id) saveClubSlip(session, local.member)
  if (first) {
    first = false
    if (guest()) {
      save()
      entrance()
    }
  }
  if (guest() && live()) {
    const pending = session.seats.map((x) => x.id).join(',')
    if (pending && pending !== lastSeatAlert) toast('Someone at table ' + session.t + ' wants to join.')
    lastSeatAlert = pending
  }
  if (
    guest() &&
    lastState &&
    session?.closed &&
    JSON.stringify(d) !== lastState &&
    modal &&
    !['receipt', 'bill'].includes(modal)
  ) {
    closeSheet()
    toast('Table closed. Your last bill is available in the menu.')
  }
  if (!guest()) {
    const id = d.orders[0]?.id
    const alerts = alertText()
    if (prev !== id && id && lastState) {
      ping()
      toast('New ticket #' + id + ' · Table ' + d.orders[0].t)
    } else if (lastState && alerts && alerts !== lastAlert) {
      ping()
      toast(alerts.slice(0, 115))
    }
    lastAlert = alerts
  }
  if ((!background || canPoll()) && admin() && view === 'Settings' && !modal) {
    if (data.platform) venues = await call('venues')
    else myPlan = await call('myRenewals')
    if (n !== seq) return
    render()
  }
  if ((!background || canPoll()) && admin() && view === 'Insights' && d.orders.length && JSON.stringify(d) !== lastState)
    stats = await call('stats', { days })
  const state = JSON.stringify(d)
  if (state !== lastState || (!guest() && view === 'Tickets')) {
    lastState = state
    render()
    if (modal === 'track') tracking()
    if (modal === 'help') refreshServiceState()
    if (modal === 'bill') billing()
    if (modal === 'cart' && live()) basket()
    if (modal === 'table') tableInfo()
    if (modal === 'manage') manage(data.visits.find((x) => x.id === managing))
    if (modal === 'payment') {
      const x = session?.shares.find((x) => x.i === Number($('ref')?.dataset.share))
      if (!x?.mine || x.pending || x.confirmed) {
        const ref = $('ref')?.value || ''
        if (x && !x.confirmed && !x.pending && !x.holdUntil) {
          $('payTarget').innerHTML = msg('Your hold ended. If you paid, send the reference below. Otherwise reopen the bill.')
          $('ref').value = ref
        } else billing()
      }
    }
  }
  if (wasDisconnected && modal === 'track') refreshWaitConnection()
  if (guest() && local.waiting && !$('arrival') && !busy) await checkSeat(false)
}
async function refresh() {
  if (polling || busy || !canPoll()) return
  polling = true
  try {
    await sync(true)
  } catch (e) {
    if (!data) $('main').innerHTML = msg(esc(e.message)) + btn('Retry', 'refresh')
    else if (e.message === 'Access denied') {
      closeSheet()
      $('main').innerHTML = msg('Access changed. Open the current staff link.')
      $('dock').innerHTML = ''
      $('tools').innerHTML = ''
      data = null
      lastState = ''
    } else if (modal === 'track' && guest()) {
      waitDisconnected = true
      refreshWaitConnection()
    } else toast('Reconnecting… ' + e.message)
  } finally {
    polling = false
  }
}
async function mutate(action, args = {}, after) {
  const result = await call(action, args)
  closeSheet()
  await sync()
  render()
  if (after) await after(result)
}
function art(d) {
  const pos = [1, 2, 4, 5, 7, 9, 10, 12]
  return (
    '<div class="art" aria-hidden="true">' +
    (d.parts || [d.id])
      .map((id) => {
        const i = pos.includes(id) ? pos.indexOf(id) : 8
        return (
          '<i class="paint" style="background-position:' +
          (i % 3) * 50 +
          '% ' +
          Math.floor(i / 3) * 50 +
          '%"></i>'
        )
      })
      .join('') +
    '</div>'
  )
}
function counter(d) {
  const q = mineCount(d.id)
  if (!d.available) return flag('Sold out', true)
  return q
    ? '<div class="count">' + btn('−', 'minus', d.id) + '<b>' + q + '</b>' + btn('+', 'plus', d.id) + '</div>'
    : primary('Add +', 'plus', d.id, !data.open || !!(live() && session.mode))
}
const heat = (d) => ['Mild', 'Light heat', 'Spicy', 'Hot'][d.spice]
function card(d) {
  return (
    '<article class="card ' +
    (d.parts ? 'combo' : '') +
    '"><button class="artBtn" data-a="details" data-n="' +
    d.id +
    '">' +
    art(d) +
    '<div class="desc"><div class="eyebrow"><i class="veg" aria-label="Vegetarian"></i>' +
    d.minutes +
    ' min · ' +
    (d.saving > 0 ? 'Save ' + money(d.saving) : esc(d.category)) +
    '</div><h2>' +
    esc(d.name) +
    '</h2><p>' +
    esc(d.ingredients || 'Ask the kitchen about ingredients') +
    '</p></div></button><div class="spread"><span class="cash">' +
    money(d.price) +
    '</span>' +
    counter(d) +
    '</div></article>'
  )
}
function menuResults() {
  const query = menuQuery.trim().toLocaleLowerCase()
  const list = data.menu
    .filter((d) => (!category || category === d.category) &&
      (!query || [d.name, d.category, d.ingredients].some((v) => String(v || '').toLocaleLowerCase().includes(query))))
    .sort((a, b) => Number(b.category === 'Combos') - Number(a.category === 'Combos'))
  return list.length ? list.map(card).join('') : '<p class="muted" role="status">No dishes found. Try another search or category.</p>'
}
function offers() {
  const deals = data.menu.filter((d) => d.available && d.saving > 0)
  const specials = data.specials.map(dish).filter((d) => d?.available && !deals.some((x) => x.id === d.id))
  const list = [...deals, ...specials]
  show('Available offers',
    (!prefix || prefix === '/r/basil'
      ? panel('<h3>Basil Club</h3><p>Earn stamps on qualifying paid visits. Seven stamps earn a free drink.</p>' +
        '<a class="btn primary" href="/loyalty">View my stamp card</a>') : '') +
    (list.length ? list.map((d) => row(esc(d.name) + ' · ' + money(d.price) +
      (d.saving > 0 ? ' · Save ' + money(d.saving) : ' · Today’s special'), btn('View', 'details', d.id))).join('') :
      empty('No menu offers available right now.')) +
    actions(btn('Back to menu', 'close')), 'offers')
}
function menu() {
  const categories = [...new Set(data.menu.map((d) => d.category))].sort(
    (a, b) => Number(b === 'Combos') - Number(a === 'Combos'),
  )
  const specials = data.specials.map(dish).filter(Boolean)
  const seated = live()
  $('tools').innerHTML = seated
    ? btn('Table ' + session.t, 'table') + btn('Call waiter', 'help')
    : local.waiting ? btn('View request', 'waiting') : btn('Service', 'help')
  $('main').innerHTML =
    (!data.open ? msg('Ordering is paused. You can still browse the menu.') : '') +
    (local.waiting ? msg('Waiting for table ' + local.waiting.table + ' · ' + btn('View request', 'waiting')) : '') +
    (session?.closed
      ? panel(
          'Table ' +
            session.t +
            ' closed. ' +
            (session.total ? btn('Last receipt', 'bill') : '') +
            btn('New visit', 'fresh'),
        )
      : '') +
    (specials.length
      ? '<div class="strip"><strong>Today’s specials</strong>' +
        specials.map((x) => btn(esc(x.name) + ' · ' + money(x.price), 'details', x.id)).join('') +
        '</div>'
      : '') +
    (seated
      ? '<div class="spread">' +
        btn(esc(session.people.join(' · ')), 'table', '', 'link') +
        (session.mode ? primary('View bill', 'bill') : btn('Table details', 'table')) +
        '</div>' + seatList(session)
      : '') +
    '<div class="menu-discovery">' +
      input('Search the menu', 'menuSearch', menuQuery, 'search', 'maxlength="80" autocomplete="off"') +
      btn('Check available offers', 'offers') +
    '</div><nav aria-label="Menu categories">' +
    ['', ...categories]
      .map((c) => btn(esc(c || 'All dishes'), 'category', c, category === c ? 'on' : ''))
      .join('') +
    '</nav>' +
    '<div class="spread title"><h1>' +
    esc(category || 'The menu') +
    '</h1><small><i class="veg"></i>Vegetarian</small></div><div id="menuResults" class="grid food">' +
    menuResults() +
    '</div><p class="muted">Please ask the kitchen about allergies before ordering.</p>'
  const basketItems = items()
  $('dock').innerHTML =
    (seated && data.orders.length
      ? btn(data.orders.some((o) => o.state < 3) ? 'While you wait' : 'Your orders', 'track') : '') +
    (seated && session.mode
      ? btn('Bill · ' + money(session.total / 100), 'bill', '', 'hot')
      : basketItems.length
        ? btn(
            (seated ? 'Table cart' : 'Basket') + ' · ' + qty(basketItems) + ' · ' + money(price(basketItems)),
            'cart',
            '',
            'hot',
          )
        : seated
          ? btn('Table ' + session.t, 'table', '', 'hot')
          : '')
  if (!session && data.orders.length) $('dock').innerHTML += btn('Previous order', 'track')
}
function details(d) {
  show(
    esc(d.name),
    art(d) +
      '<div class="spread"><span class="cash">' +
      money(d.price) +
      '</span>' +
      flag('Vegetarian') +
      flag(d.minutes + ' min · ' + heat(d)) +
      '</div><p>' +
      esc(d.ingredients || 'Ask your server for ingredients.') +
      '</p>' +
      note('custom', 'Preferences for this dish, e.g. less chilli', '', 100) +
      actions(
        primary(
          d.available ? 'Add to basket · ' + money(d.price) : 'Sold out',
          'custom',
          d.id,
          !d.available || !data.open || !!(live() && session.mode),
        ),
      ),
  )
}
async function change(id, delta, custom = '', index = -1) {
  if (session?.closed) {
    local = fresh()
    save()
    session = null
    data.orders = []
  }
  if (live() && session.mode) return billing()
  const xs = mine().map((x) => ({ ...x })),
    d = dish(id)
  let i = index >= 0 ? index : xs.findIndex((x) => x.id === id && x.note === custom)
  if (i < 0 && delta < 0) i = xs.findIndex((x) => x.id === id)
  if (i < 0 && delta > 0) xs.push({ id, q: 1, note: custom, name: d.name, price: d.price })
  else if (i >= 0) {
    xs[i].q += delta
    if (xs[i].q <= 0) xs.splice(i, 1)
  }
  if (xs.some((x) => x.q > 20)) throw Error('Limit 20 per dish')
  const reopen = modal === 'cart'
  if (live()) {
    await call('cart', { revision: session.revision, items: xs })
    await sync()
  } else {
    local.cart = xs
    save()
  }
  render()
  if (reopen) basket()
  else {
    closeSheet()
    if ($('arrival')) {
      const y = $('arrival').offsetHeight
      window.scrollTo({ top: y, behavior: 'instant' })
    }
  }
}
function qrTableHint(search, tableCount) {
  const values = new URLSearchParams(search).getAll('table')
  if (values.length !== 1 || !/^[1-9]\d*$/.test(values[0])) return null
  const table = Number(values[0])
  return Number.isSafeInteger(table) && table <= tableCount ? table : null
}
function choice(service = false) {
  if (local.waiting) return waiting()
  const suggested = qrTableHint(location.search, data.profile.tables)
  const tables = Array.from({ length: data.profile.tables }, (_, i) =>
    '<label><input type="radio" name="tableNo" value="' + (i + 1) + '"' +
      (suggested === i + 1 ? ' checked' : '') + '><span>' + (i + 1) + '</span></label>',
  ).join('')
  show(
    'Where are you seated?',
    (suggested
      ? '<p>Your QR suggests table ' + suggested + '. Confirm it or choose another table.</p>'
      : '<p>Choose the number printed below your QR.</p>') +
      '<fieldset class="tablePicker" aria-label="Table number">' + tables + '</fieldset>' +
      input('First name or nickname · optional', 'diner', local.name || '', 'text', 'maxlength="24" autocomplete="given-name"') +
      actions(primary(service ? 'Continue to service' : 'Review order', 'connect', service ? 'help' : 'start')),
    'choice',
  )
}
function seatList(s) {
  return s.seats.map((x) => panel(
    '<strong>' + esc(x.name) + ' wants to join table ' + s.t + '</strong>' +
    '<p>Only allow diners you recognise. They can see the bill and order with you.</p>' +
    actions(primary('Allow', 'admit', s.id + '|' + x.id) + btn('Decline', 'decline', s.id + '|' + x.id)),
  )).join('')
}
function waiting() {
  if (!local.waiting) return closeSheet()
  show('Table ' + local.waiting.table,
    msg('Waiting for the first diner or the restaurant to approve your request. It expires in two minutes.') +
    actions(btn('Keep browsing', 'close') + btn('Cancel request', 'withdrawSeat')), 'waiting')
}
async function checkSeat(withdraw) {
  const next = local.waiting
  if (!next) return
  const r = await call(withdraw ? 'withdrawSeat' : 'seatStatus', { table: next.table })
  if (next !== local.waiting || r.waiting) return
  delete local.waiting
  save()
  if (r.sid) return finishSeat(r.sid, next.mode, next.name)
  if (modal === 'waiting') closeSheet()
  render()
  toast(withdraw ? 'Request cancelled' : 'Request ended. Your basket is saved.')
}
async function connect(mode, occupiedTable) {
  const table = occupiedTable || Number(document.querySelector('input[name="tableNo"]:checked')?.value)
  if (!table) throw Error('Choose your table number')
  const name = val('diner')
  if (session?.closed && local.sid) {
    local = { ...fresh(), cart: local.cart }
    save()
  }
  const r = await call(occupiedTable ? 'requestSeat' : 'start', { table, name })
  if (r.occupied) return show('Table ' + table + ' is in use',
    '<p>Eating together? Ask the first diner or the restaurant to approve you. Your basket stays private until then.</p>' +
    input('Your first name or nickname', 'diner', name, 'text', 'maxlength="24"') +
    actions(primary('Request access', 'requestSeat', table + '|' + mode) + btn('Change table', 'backTable', mode)))
  if (r.waiting) {
    local.waiting = { mode, table, name }
    save()
    render()
    return waiting()
  }
  return finishSeat(r.sid, mode, name)
}
async function finishSeat(id, mode, name) {
  local.sid = id
  local.name = name
  save()
  closeSheet()
  await sync()
  if (local.cart.length) {
    try {
      await mergeCart()
    } catch (e) {
      basket()
      throw e
    }
  }
  if (mode === 'help') help()
  else if (items().length) basket()
  else tableInfo()
}
async function mergeCart() {
  const xs = local.cart
  if (!xs.length) return
  const combined = mine().concat(xs)
  await call('cart', { revision: session.revision, items: combined })
  local.cart = []
  save()
  await sync()
}
function basket() {
  const xs = items()
  let own = -1
  const sorted = xs
    .map((x) => {
      const editable = !live() || x.who === session.who
      if (editable) own++
      return row(
        '<b>' +
          x.q +
          ' × ' +
          esc(x.name) +
          '</b> · ' +
          money(x.q * x.price) +
          (live() ? '<br><small>' + esc(session.people[x.who]) + '</small>' : '') +
          (x.note ? '<br>' + esc(x.note) : ''),
        editable ? '<div class="count">' + btn('−', 'dec', own) + btn('+', 'inc', own) + '</div>' : '',
      )
    })
    .join('')
  const ids = xs.map((x) => x.id)
  const pair = ids.includes(1) ? [4, 10, 9] : ids.includes(2) ? [12, 9] : ids.includes(7) ? [5, 9] : [10, 4]
  const rec = pair.map(dish).find((d) => d?.available && !ids.includes(d.id))
  const combo = data.menu.find(
    (d) =>
      d.parts &&
      d.available &&
      d.saving > 0 &&
      d.parts.every((id) => mine().some((x) => x.id === id && !x.note)),
  )
  const text = $('ticketNote')?.value || ''
  show(
    live() ? 'Table ' + session.t + ' · Shared cart' : 'Your basket',
    (live() ? seatList(session) + (session.people.length > 1
      ? msg('Placing this round sends everyone’s items together.') : '') : '') +
      (live() && local.cart.length
        ? msg('Your earlier basket hasn’t synced. ' + btn('Retry', 'merge') + btn('Discard', 'discard'))
        : '') +
      (xs.length
        ? sorted +
          (combo
            ? actions(btn('Group as combo · save ' + money(combo.saving), 'combine', combo.id))
            : rec
              ? actions(
                  btn('Pairs well with ' + esc(rec.name) + ' · ' + money(rec.price) + ' +', 'plus', rec.id),
                )
              : '') +
          (live() ? note('ticketNote', 'Instructions for the kitchen', text) : '') +
          row('<b>Round total</b>', '<b>' + money(price(xs)) + '</b>') +
          (live() && data.orderRadiusMeters
            ? msg(data.orderLocationUnavailable
              ? 'Online ordering is temporarily unavailable. Ask staff for help.'
              : 'When you place this order, we check that you are within ' + data.orderRadiusMeters + ' metres of the restaurant.')
            : '') +
          actions(
            primary(
              live() ? 'Place order for table ' + session.t : 'Choose table at checkout',
              live() ? 'order' : 'checkout',
              live() ? session.revision : '',
              !data.open || (live() && data.orderLocationUnavailable),
            ),
          ) +
          actions(
            btn('Keep browsing', 'close') +
              (mine().length ? btn('Clear my items', 'clearMine', '', 'danger') : ''),
          )
        : empty('Your basket is empty.')),
    'cart',
  )
}
function tableInfo() {
  if (!session || session.closed) return closeSheet()
  show(
    'Table ' + session.t,
    seatList(session) + msg('Anyone else at your table can select this number at checkout. The first diner or restaurant approves each request.') +
      '<p>' +
      session.people.map(esc).join(' · ') +
      '</p>' +
      actions(
        btn('Call waiter', 'help') +
          btn('Shared cart', 'cart') +
          (data.orders.length ? btn('Orders', 'track') + primary('Bill & split', 'bill') : ''),
      ) +
      (!data.orders.length && session.people.length === 1
        ? actions(btn('Release this table', 'release'))
        : ''),
    'table',
  )
}
const serviceKinds = ['Water', 'Napkins', 'Cutlery', 'Clean table', 'Bill', 'Assistance']
function serviceState(kind) {
  if (session.requests.some((x) => x.kind === kind)) return 'Requested'
  const remaining = Math.ceil(((session.requestCooldowns?.[kind] || 0) - Date.now()) / 1000)
  return remaining > 0 ? 'Try again in ' + remaining + 's' : ''
}
function help(selected = []) {
  if (!live()) return choice(true)
  show('Call a waiter',
    '<p>Table ' + session.t + ' · Pick what you need, then send one request.</p>' +
    '<div class="service-grid">' + serviceKinds.map((kind, i) => {
      const status = serviceState(kind)
      return '<label class="service-option"><input type="checkbox" name="serviceKinds" value="' + esc(kind) +
        '" id="serviceKind' + i + '"' + (status ? ' disabled' : selected.includes(kind) ? ' checked' : '') +
        '><span>' + esc(kind) + '</span><small>' + esc(status) + '</small></label>'
    }).join('') + '</div>' +
    actions(primary('Call waiter', 'helpBatch') + btn('View bill & split', 'bill')), 'help')
}
function selectedServiceKinds() {
  return Array.from(document.querySelectorAll('input[name="serviceKinds"]:checked:not(:disabled)'), (el) => el.value)
}
function refreshServiceState() {
  if (modal !== 'help' || !live()) return
  serviceKinds.forEach((kind, i) => {
    const input = $('serviceKind' + i)
    if (!input) return
    const status = serviceState(kind)
    input.disabled = !!status
    if (status) input.checked = false
    input.parentElement.querySelector('small').textContent = status
  })
}
const orderLines = (o) =>
  o.items
    .map((x) =>
      row(
        '<b>' +
          x.q +
          ' × ' +
          esc(x.name) +
          '</b>' +
          (x.guest ? '<br><small>' + esc(x.guest) + '</small>' : '') +
          (x.note ? msg(esc(x.note)) : ''),
        money(x.price * x.q),
      ),
    )
    .join('') + (o.note ? msg(esc(o.note)) : '')
function tracking() {
  const waiting = guest() && data.orders.some((o) => o.state < 3)
  const wifi = data.guestWifi
  const resources = waiting ? '<section class="wait-resources" aria-label="While you wait">' +
    (wifi
      ? '<div><h3>Guest Wi-Fi</h3><p><b>' + esc(wifi.ssid) + '</b><br><small>' +
        ({ ask_staff: 'Ask staff how to connect.', open: 'Select this network in Wi-Fi settings.', portal: 'Select this network, then follow its sign-in page.' }[wifi.access] || 'Ask staff how to connect.') +
        '</small></p></div>'
      : '<div><h3>Guest Wi-Fi</h3><p><small>Ask staff whether guest Wi-Fi is available.</small></p></div>') +
    ((!prefix || prefix === '/r/basil')
      ? '<a class="btn" href="/loyalty" target="_blank" rel="noopener noreferrer">Basil Club</a>'
      : '') + '</section>' : ''
  show(
    waiting ? 'While you wait' : 'Your orders',
    '<p id="wait-connection" class="muted" role="status" hidden></p>' +
    data.orders
      .map((o) =>
        panel(
          '<div class="spread"><b>#' +
            o.id +
            ' · Table ' +
            o.t +
            '</b>' +
            flag(states[o.state]) +
            '</div>' +
            (o.state < 4
              ? '<div class="track">' +
                states
                  .slice(0, 4)
                  .map(
                    (t, i) =>
                      '<span class="' +
                      (i === o.state ? 'now' : i < o.state ? 'done' : '') +
                      '"' + (i === o.state ? ' aria-current="step"' : '') + '>' +
                      t +
                      '</span>',
                  )
                  .join('') +
                '</div>'
              : '') +
            (o.state < 2 && o.eta
              ? '<small>Estimated ready by ' + esc(stamp(o.created + o.eta * 60000)) + '</small>'
              : '') +
            orderLines(o) +
            row('Total', money(o.total)),
        ),
      )
      .join('') + resources +
      actions(
        (!session?.mode ? btn('Order another round', 'close') : '') +
          (session ? primary('Bill & split', 'bill') : ''),
      ),
    'track',
  )
  refreshWaitConnection()
}
function refreshWaitConnection() {
  const hint = $('wait-connection')
  if (!hint) return
  hint.hidden = !waitDisconnected
  hint.textContent = waitDisconnected ? 'Reconnecting. The statuses below are from the last successful check.' : ''
}
function guestWifiSettings() {
  const wifi = data.guestWifi
  show('Guest Wi-Fi',
    msg('These details are public to diners at this venue. Enter only your dedicated guest network. Never enter a private Wi-Fi password.') +
      input('Public guest network name', 'guestWifiSsid', wifi?.ssid || '', 'text', 'maxlength="32"') +
      select('How guests connect', 'guestWifiAccess', [
        ['ask_staff', 'Ask staff how to connect'],
        ['open', 'Select the network in Wi-Fi settings'],
        ['portal', 'Open the network’s sign-in page'],
      ], wifi?.access || 'ask_staff') +
      '<p class="muted">Leave the network name blank to remove it from the diner screen.</p>' +
      actions(primary('Save public Wi-Fi details', 'saveGuestWifi')), 'guest-wifi')
}
function billOptions(s) {
  return (
    select('How would you like to pay?', 'mode', [
      ['single', 'One bill'],
      ['equal', 'Split equally'],
      ['items', 'Each diner pays for their items'],
    ]) +
    input(
      'Number of shares for equal split',
      'parts',
      Math.max(2, s.people.length),
      'number',
      'min=1 max=12',
    ) +
    msg('Finalising closes ordering for everyone at this table.') +
    actions(primary('Finalise bill', 'finalise', s.id))
  )
}
function billing() {
  if (!session) return
  const s = session,
    settled = s.mode && s.shares.every((x) => x.confirmed)
  const list = data.orders.filter((o) => o.state !== 4)
  let html =
    list
      .map(
        (o) =>
          '<div class="line"><small>Round #' +
          o.id +
          ' · ' +
          stamp(o.created) +
          '</small>' +
          orderLines(o) +
          '</div>',
      )
      .join('') + row('<b>Total</b>', '<b>' + money(s.total / 100) + '</b>')
  if (!s.mode)
    html +=
      !s.total || list.some((o) => o.state !== 3) || s.cart.length
        ? msg('Finish your cart and wait for all dishes to be served before finalising.')
        : billOptions(s)
  else
    html +=
      s.shares
        .map((x) =>
          row(
            esc(x.name) + ' · ' + money(x.amount / 100),
            x.confirmed
              ? flag('Paid · ' + x.method)
              : x.pending
                ? flag('Awaiting verification', true)
                : x.holdUntil && !x.mine
                  ? flag('Payment in progress', true)
                  : s.upi
                    ? (x.rejected ? msg('Reference declined. Check with staff before paying again.') : '') +
                      primary(x.mine ? 'Resume UPI' : 'Pay via UPI', 'upi', x.i)
                    : flag('Pay at counter', true),
          ),
        )
        .join('') +
      (settled
        ? actions(primary('Digital receipt', 'receipt'))
        : msg('You can pay at the counter. The owner confirms each payment after checking it.')) +
      (!s.rated ? actions(btn('Rate your meal', 'feedback')) : flag('Thanks for your feedback'))
  if (s.closed) html += actions(btn('Start a new visit', 'fresh'))
  show('Table ' + s.t + ' · Bill', html, 'bill')
}
function receipt() {
  const s = session
  printBody =
    '<h1>' +
    esc(data.profile.name) +
    '</h1><p>Payment receipt · Table ' +
    s.t +
    '<br>' +
    stamp(Math.max(...s.shares.map((x) => x.at))) +
    ' IST · ' +
    s.id.slice(0, 10).toUpperCase() +
    '</p>' +
    data.orders
      .filter((o) => o.state === 3)
      .map((o) => '<b>Round #' + o.id + '</b>' + orderLines(o))
      .join('') +
    row('<b>Paid in full</b>', money(s.total / 100)) +
    s.shares.map((x) => row(esc(x.name) + ' · ' + x.method, money(x.amount / 100))).join('') +
    '<p>Thank you for dining with us.</p>'
  show(
    'Receipt',
    panel(printBody) + actions(primary('Print / Save PDF', 'print') + btn('Download', 'download')) +
      (guest() && s.clubEarned && (!prefix || prefix === '/r/basil')
        ? panel('<h3>Basil Club</h3><p>This paid visit qualifies for ' + Number(s.clubEarned) +
          (s.clubEarned === 1 ? ' stamp.' : ' stamps.') + '</p>' +
          actions(primary('Claim visit stamps', 'claimClubStamp') + '<a class="btn" href="/loyalty">Open my stamp card</a>'))
        : ''),
    'receipt',
  )
}
const delay = (o) => o.state < 2 && Date.now() - o.created > ((o.eta || 15) + 5) * 60000
const low = () =>
  Object.entries(data.stock || {})
    .filter(([, x]) => x.qty <= x.min)
    .map(([k]) => k)
const requests = () => data.visits.flatMap((s) => s.requests.map((x) => ({ ...x, t: s.t, id: s.id })))
function alertText() {
  const lines = requests().map((x) => 'T' + x.t + ' · ' + x.kind)
  if (admin()) {
    const seats = admin() ? data.visits.filter((v) => v.seats?.length) : []
    if (seats.length) lines.push('Seating requests · ' + seats.map((v) => 'T' + v.t).join(', '))
    if (data.platform && data.events.some((x) => x.kind === 'renewalReported' &&
      !data.events.some((y) => ['renewal', 'renewalRejected'].includes(y.kind) && (y.invoice || y.id) === x.invoice && y.at >= x.at)))
      lines.push('Review subscription payments in Settings')
    if (data.plan && data.plan.expires <= Date.now() + 7 * 86400000) lines.push('Subscription due · Settings')
  }
  const late = data.orders.filter(delay)
  if (late.length) lines.push('Delayed ' + late.map((x) => '#' + x.id).join(', '))
  if (low().length) lines.push('Low stock · ' + low().join(', '))
  const n = data.events?.filter((x) => x.kind === 'cancel').length
  if (n >= 3) lines.push('Check cancellations · ' + n + ' recent tickets')
  const pending = admin() ? data.visits.filter((s) => s.shares.some((x) => x.pending)) : []
  if (admin() && pending.length) lines.push('Verify payments · ' + pending.map((s) => 'T' + s.t).join(', '))
  return lines.join('  /  ')
}
function ticket(o) {
  const age = Math.floor((Date.now() - o.created) / 60000)
  return (
    '<article class="card"><div class="spread"><h2>T' +
    o.t +
    ' · #' +
    o.id +
    '</h2>' +
    flag(states[o.state], delay(o)) +
    '</div><small>' +
    stamp(o.created) +
    ' · ' +
    age +
    ' min ago</small>' +
    orderLines(o) +
    '<div class="spread"><b>' +
    money(o.total) +
    '</b>' +
    (admin() && o.state < 3 ? btn('Cancel', 'cancel', o.id, 'danger') : '') +
    '</div>' +
    (o.state < 3
      ? primary(['Start cooking', 'Ready to serve', 'Mark served'][o.state], 'advance', o.id + '|' + o.state)
      : '') +
    '</article>'
  )
}
function kitchen() {
  const open = data.orders
    .filter((o) => o.state < 3)
    .sort((a, b) => Number(delay(b)) - Number(delay(a)) || a.id - b.id)
  const batches = new Map()
  for (const o of open.filter((o) => o.state < 2))
    for (const x of o.items)
      for (const name of x.parts || [x.name]) {
        const label = name + (x.note ? ' · ' + x.note : '') + (o.note ? ' · ' + o.note : '')
        const item = batches.get(label) || { count: 0, refs: [] }
        item.count += x.q
        item.refs.push('T' + o.t + ' #' + o.id)
        batches.set(label, item)
      }
  return (
    (batches.size
      ? panel(
          '<h3>Prep together</h3>' +
            [...batches]
              .map(([k, x]) => row('<b>' + x.count + ' × ' + esc(k) + '</b>', esc(x.refs.join(' · '))))
              .join(''),
        )
      : '') +
    '<div class="grid">' +
    (open.map(ticket).join('') || empty('All caught up. New tickets appear here.')) +
    '</div>'
  )
}
function kitchenTables() {
  const tickets = new Map()
  for (const order of data.orders) {
    if (order.state < 0 || order.state > 2) continue
    const counts = tickets.get(order.t) || [0, 0, 0]
    counts[order.state]++
    tickets.set(order.t, counts)
  }
  return '<section aria-labelledby="kitchen-table-title"><h2 id="kitchen-table-title">Live tables</h2>' +
    '<p class="muted">Read-only overview. Tickets and waiter requests update automatically while this screen is visible.</p>' +
    '<div class="grid kitchen-table-grid">' +
    Array.from({ length: data.profile.tables }, (_, i) => {
      const t = i + 1
      const visit = data.visits.find((v) => v.t === t)
      const [queued, cooking, ready] = tickets.get(t) || [0, 0, 0]
      const state = queued || cooking || ready ? 'In service' : data.clean[t] ? 'Cleaning due' :
        visit?.billed ? 'Dining finished' : visit ? 'Seated' : 'Available'
      return '<article class="card"><div class="spread"><h3>Table ' + t + '</h3>' +
        flag(state, !!ready || state === 'Cleaning due') + '</div>' +
        (visit ? '<p>' + visit.diners + (visit.diners === 1 ? ' diner' : ' diners') + '</p>' : '') +
        '<dl><div><dt>Queued</dt><dd>' + queued + '</dd></div><div><dt>Cooking</dt><dd>' + cooking +
        '</dd></div><div><dt>Ready</dt><dd>' + ready + '</dd></div></dl>' +
        (visit?.requests.length ? '<p>' + visit.requests.length + ' open service request(s)</p>' : '') + '</article>'
    }).join('') + '</div></section>'
}
function tables() {
  if (!admin()) return kitchenTables()
  return (
    '<div class="grid">' +
    Array.from({ length: data.profile.tables }, (_, i) => {
      const t = i + 1,
        live = data.visits.filter((s) => s.t === t),
        dirty = data.clean[t]
      const label = dirty
        ? 'Cleaning'
        : !live.length
          ? 'Available'
          : live[0].mode
            ? live[0].shares.some((x) => !x.confirmed)
              ? 'Awaiting payment'
              : 'Paid'
            : 'Occupied'
      return (
        '<article class="card"><div class="spread"><h2>Table ' +
        t +
        '</h2>' +
        flag(label, dirty || label === 'Awaiting payment') +
        '</div>' +
        (dirty ? btn('Mark clean', 'clean', t) : '') +
        live
          .map(
            (s) =>
              '<p>' +
              esc(s.people.join(', ')) +
              '</p><small>' +
              qty(s.cart) +
              ' items in cart · Ordered ' +
              money(s.total / 100) +
              '</small>' +
              (admin() ? (s.seats.length ? flag('Seating request', true) : '') + actions(primary('Manage table', 'manage', s.id)) : ''),
          )
          .join('') +
        '</article>'
      )
    }).join('') +
    '</div>'
  )
}
function manage(s) {
  if (!s) return closeSheet()
  managing = s.id
  show(
    'Table ' + s.t + ' · ' + money(s.total / 100),
    seatList(s) + '<p>' +
      esc(s.people.join(', ')) +
      '</p>' +
      (s.mode
        ? s.shares
            .map((x) =>
              panel(
                row(esc(x.name), money(x.amount / 100)) +
                  (x.confirmed
                    ? flag('Paid · ' + x.method)
                    : x.pending
                      ? msg('UPI ref ' + esc(x.ref)) +
                        actions(
                          primary('Check transfer', 'checkpay', s.id + '|' + x.i) +
                            btn('Reject', 'reject', s.id + '|' + x.i),
                        )
                      : x.holdUntil ? flag('UPI in progress', true)
                        : actions(primary('Record counter payment', 'checkpay', s.id + '|' + x.i))),
              ),
            )
            .join('')
        : s.total && !s.cart.length
          ? billOptions(s)
          : msg('Cart · ' + qty(s.cart) + ' items')) +
      (s.cart.length ? actions(btn('Clear draft cart', 'clearAll', s.id + '|' + s.revision)) : '') +
      (s.mode && s.shares.every((x) => !x.pending && !x.confirmed && !x.holdUntil)
        ? actions(btn('Reopen ordering', 'reopen', s.id))
        : '') +
      actions(
        btn(
          'Close table',
          'closeTable',
          s.id,
          'danger',
          s.shares.some((x) => !x.confirmed),
        ),
      ),
    'manage',
  )
}
function catalog() {
  return (
    actions(
      primary('New vegetarian dish', 'edit', 0) +
        btn(data.open ? 'Pause ordering' : 'Resume ordering', 'pause'),
    ) +
    data.menu
      .map((d) =>
        row(
          '<b>' +
            esc(d.name) +
            '</b> · ' +
            money(d.price) +
            '<br><small>' +
            esc(d.category) +
            ' · ' +
            (d.available ? 'Available' : d.listed ? 'Out of stock' : 'Hidden') +
            ' · Cost ' +
            money(d.cost) +
            '</small>',
          btn(data.profile.specials.includes(d.id) ? '★ Special' : '☆ Special', 'pin', d.id) +
            btn('Edit', 'edit', d.id),
        ),
      )
      .join('')
  )
}
function edit(d = {}) {
  const recipe = d.parts
    ? msg('Ingredient portions come from the individual dishes in this combo.')
    : '<h3>Portions per order</h3><div class="pair">' +
      Object.keys(data.stock)
        .map((k, i) => input(esc(k), 'r' + i, d.recipe?.[k] || 0, 'number', 'min="0"'))
        .join('') +
      '</div>'
  show(
    d.id ? 'Edit dish' : 'New dish',
    input('Dish name', 'dishname', d.name) +
      input('Category', 'category', d.category) +
      '<div class="pair">' +
      input('Price in ₹', 'price', d.price, 'number') +
      input('Minutes', 'minutes', d.minutes || 10, 'number') +
      '</div>' +
      select(
        'Spice',
        'spice',
        [
          [0, 'Mild'],
          [1, 'Light heat'],
          [2, 'Spicy'],
          [3, 'Hot'],
        ],
        d.spice,
      ) +
      note('ingredients', 'Ingredients and allergens', d.ingredients, 360) +
      checked('veg', 'I confirm the dish is vegetarian', d.veg) +
      checked('listed', 'List for sale', d.listed ?? true) +
      recipe +
      actions(primary('Save dish', 'saveDish', d.id || 0)),
  )
}
function pantry() {
  return (
    actions(primary('Add ingredient', 'stock')) +
    msg('Stock uses portions. Start by replacing the sample levels and costs with your kitchen’s values.') +
    Object.entries(data.stock)
      .map(([k, x]) =>
        row(
          '<b>' +
            esc(k) +
            '</b> ' +
            flag(x.qty + ' left', x.qty <= x.min) +
            '<br><small>Reorder at ' +
            x.min +
            ' · ' +
            money(x.cost) +
            ' per portion</small>',
          btn('Adjust', 'stock', k),
        ),
      )
      .join('')
  )
}
function inventory(k) {
  const x = data.stock[k] || {}
  show(
    esc(k || 'New ingredient'),
    input('Ingredient', 'ingredient', k, 'text', k ? 'readonly' : '') +
      select('Stock change', 'kind', [
        ['add', 'Add portions'],
        ['waste', 'Record waste'],
        ['set', 'Set exact quantity'],
      ]) +
      input('Portions', 'quantity', 0, 'number') +
      input('Low stock threshold', 'min', x.min ?? 5, 'number') +
      input('Cost per portion in ₹', 'cost', x.cost ?? 0, 'number') +
      actions(primary('Update stock', 'saveStock', x.qty || 0)),
  )
}
function insights() {
  if (!stats) return empty('Loading report…')
  const s = stats,
    peak = Math.max(...s.hours),
    hour = s.hours.indexOf(peak)
  return (
    actions(
      [1, 7, 30].map((n) => btn(n === 1 ? 'Today' : n + ' days', 'days', n, n === days ? 'on' : '')).join(''),
    ) +
    '<p class="muted">India time · Sales count served tickets by order date. Estimates exclude labour, rent and taxes.</p><div class="grid">' +
    [
      ['Served sales', money(s.revenue)],
      ['Collected', money(s.collected)],
      ['Estimated gross profit', money(s.revenue - s.cost - s.waste)],
      ['Recorded waste', money(s.waste)],
      ['Served / cancelled', s.count + ' / ' + s.cancelled],
      ['Average time to ready', s.avg === null ? '—' : s.avg + ' min'],
    ]
      .map(([k, v]) => '<div class="card"><small>' + k + '</small><b class="metric">' + v + '</b></div>')
      .join('') +
    '</div>' +
    panel(
      '<h3>Peak hour · ' +
        (peak ? hour + ':00 IST' : 'No orders yet') +
        '</h3><div class="chart">' +
        s.hours
          .map(
            (n, i) =>
              '<div title="' +
              i +
              ':00 · ' +
              n +
              ' tickets" style="height:' +
              Math.round((100 * n) / (peak || 1)) +
              '%"></div>',
          )
          .join('') +
        '</div><div class="spread"><small>Midnight</small><small>Noon</small><small>23:00</small></div>',
    ) +
    '<div class="grid">' +
    panel('<h3>Best to least sold</h3>' + s.popularity.map(([name, n]) => row(esc(name), n)).join('')) +
    panel(
      '<h3>Sales by table</h3>' +
        (Object.entries(s.byTable)
          .map(([k, n]) => row('Table ' + k, money(n)))
          .join('') || empty('No sales yet.')),
    ) +
    panel(
      '<h3>Suggested specials</h3><p>Based on portions in stock</p>' +
        s.suggestions
          .map((x) =>
            row(
              esc(x.name) + ' · ' + x.capacity + ' left',
              btn(data.profile.specials.includes(x.id) ? 'Unpin' : 'Feature', 'pin', x.id),
            ),
          )
          .join(''),
    ) +
    '</div>' +
    panel(
      '<h3>Guest feedback</h3>' +
        (s.feedback.map((x) => row('★ ' + x.stars + ' · ' + esc(x.text), 'T' + x.t)).join('') ||
          empty('No reviews yet.')),
    ) +
    panel(
      '<h3>Waste log</h3>' +
        (s.losses.map((x) => row(esc(x.name) + ' · ' + stamp(x.at), money(x.cost))).join('') ||
          empty('No recorded waste.')),
    )
  )
}
function settings() {
  const p = data.profile
  return (
    panel(
      '<h2>' +
        esc(p.name) +
        '</h2><p>' +
        esc(p.tagline) +
        ' · ' +
        p.tables +
        ' tables</p><p>' +
        esc(p.upi || 'Counter payments only') +
        '</p>' +
        (data.plan
          ? msg(
              esc(data.plan.tier) +
                ' · ' +
                (data.enabled ? 'Active until ' : 'Paused or expired · ') +
                stamp(data.plan.expires),
            )
          : '') +
        actions(
          primary('Brand & payments', 'brand') +
            btn('Guest Wi-Fi', 'guestWifiSettings') +
            (data.platform ? btn('Basil Club stamps', 'clubSettings') + btn('Redeem free drink', 'clubReward') : '') +
            '<a class="btn" target="_blank" rel="noopener" href="' +
            prefix +
            '/cards">Print table QRs</a>',
        ),
    ) +
    (data.platform
      ? panel('<h3>Restaurant subscriptions</h3>' +
          msg('Send renewal bills to restaurant dashboards. Owners pay by UPI and you verify the bank credit. No automatic debits.') +
          (p.upi ? actions(btn(data.renewalsEnabled ? 'Stop issuing UPI renewals' : 'Use Basil’s UPI for renewals', 'billingDestination')) :
            '<p>Set up Basil’s UPI in Brand & payments to offer paid renewals.</p>') +
          actions(primary('Create restaurant', 'newVenue'))) +
        venues
          .map((p) =>
            panel(
              '<h3>' +
                esc(p.name) +
                '</h3><p>' +
                esc(p.tier) +
                ' · ' +
                (p.paused ? 'Paused' : p.expires < Date.now() ? 'Expired' : 'Active') +
                ' · ' +
                stamp(p.expires) +
                '</p>' +
                (p.invoice ? flag((p.invoice.ref ? 'Review payment' : 'Renewal due') + ' · ' + money(p.invoice.fee), true) : '') +
                actions(
                  '<a class="btn" href="/r/' +
                    p.slug +
                    '/" target="_blank" rel="noopener">Menu</a>' +
                    btn('Subscription', 'subscription', p.slug) +
                    btn('Rotate access', 'rotate', p.slug),
                ),
            ),
          )
          .join('')
      : myPlan ? renewalPanel(myPlan) : '')
  )
}
function staff() {
  const tabs = [
    'Tickets',
    'Tables',
    'History',
    ...(admin() ? ['Menu', 'Inventory', 'Insights', 'Settings'] : []),
  ]
  $('tools').innerHTML = flag(admin() ? 'Owner' : 'Kitchen') + btn(sound ? 'Mute' : 'Enable chime', 'chime')
  const r = requests(),
    alerts = alertText()
  const old = $('main').querySelector('nav')?.scrollLeft || 0
  $('main').innerHTML =
    '<nav>' +
    tabs.map((x) => btn(x, 'tab', x, x === view ? 'on' : '')).join('') +
    '</nav>' +
    (!data.open
      ? msg('Ordering paused' + (!data.enabled && admin() ? ' · Check plan or staff configuration' : ''))
      : '') +
    (alerts ? msg(esc(alerts)) : '') +
    (r.length
      ? panel(
          '<h3>Waiter requests</h3>' +
            r
              .map((x) =>
                row(
                  'Table ' + x.t + ' · ' + x.kind + ' · ' + stamp(x.at),
                  btn('Done', 'done', x.id + '|' + x.at),
                ),
              )
              .join(''),
        )
      : '') +
    '<div class="spread title"><h1>' +
    view +
    '</h1><small>Live · ' +
    data.orders.filter((o) => o.state < 3).length +
    ' open tickets</small></div>' +
    {
      Tickets: kitchen,
      Tables: tables,
      History: () =>
        '<div class="grid">' +
        (data.orders
          .filter((o) => o.state >= 3)
          .map(ticket)
          .join('') || empty('No closed tickets in the past 24 hours.')) +
        '</div>',
      Menu: catalog,
      Inventory: pantry,
      Insights: insights,
      Settings: settings,
    }[view]()
  $('main').querySelector('nav').scrollLeft = old
}
function render() {
  const searchFocused = document.activeElement?.id === 'menuSearch'
  const p = data.profile
  document.documentElement.style.setProperty('--green', p.accent)
  document.title = p.name + ' · ' + (guest() ? 'Menu' : view)
  $('logo').innerHTML = esc(p.name) + '<small>' + esc(p.tagline) + '</small>'
  if (guest()) {
    menu()
    if (searchFocused) $('menuSearch')?.focus()
  } else staff()
}
async function loadTab(name) {
  view = name
  if (view === 'Insights') stats = await call('stats', { days })
  if (view === 'Settings') {
    if (data.platform) venues = await call('venues')
    else myPlan = await call('myRenewals')
  }
  render()
}
function access(r) {
  const base = location.origin + '/r/' + r.slug + '/'
  show(
    'Restaurant access',
    msg('Save these private links now. They are shown once. Never put staff links on table cards.') +
      input('Menu', 'publicLink', base, 'text', 'readonly') +
      input('Owner', 'ownerLink', base + '#' + r.links.owner, 'text', 'readonly') +
      input('Kitchen', 'chefLink', base + '#' + r.links.chef, 'text', 'readonly') +
      actions(btn('Done', 'close')),
  )
}
function brand() {
  const p = data.profile
  show(
    'Brand & payments',
    input('Restaurant', 'name', p.name) +
      input('Subtitle', 'tagline', p.tagline) +
      input('Dark brand colour', 'accent', p.accent, 'color') +
      input('Tables · 1 to 40', 'tables', p.tables, 'number') +
      input('Merchant UPI ID · optional', 'upi', p.upi) +
      input('Registered payee name', 'payee', p.payee) +
      msg('Use a verified merchant ID. Confirm payments against your bank before marking a bill paid.') +
      actions(primary('Save settings', 'saveBrand')),
  )
}
function ledger(p) {
  return '<h3>Recent renewals</h3>' + (p.ledger.map((x, i) =>
    row(stamp(x.at) + ' · ' + x.days + ' days', money(x.fee) + ' ' +
      btn('Receipt', 'planReceipt', p.slug + '|' + i, 'link'))).join('') || empty('No renewals yet.'))
}
function invoiceSummary(x) {
  return row('<strong>' + esc(x.tier) + ' · ' + x.days + ' days</strong>', '<b>' + money(x.fee) + '</b>') +
    '<p>Due ' + stamp(x.due) + ' IST<br><small>Invoice ' + esc(x.id) + '</small></p>'
}
function renewalPanel(p) {
  const x = p.invoice
  return panel('<h3>Subscription</h3>' +
    (x ? invoiceSummary(x) + (x.ref ? msg('Awaiting confirmation · UPI reference ' + esc(x.ref)) :
      p.paused ? msg('Contact Basil to resume your service.') :
        (x.rejected ? msg('Reference declined. Check the transfer before resubmitting.') : '') +
        actions(primary('View UPI bill', 'renewalQr', x.id))) :
      msg(p.rate ? 'Next renewal · ' + money(p.rate.fee) + ' for ' + p.rate.days + ' days. Payment opens one week before expiry.' :
        'No renewal bill is due.')) + ledger(p))
}
function subscription(p) {
  const x = p.invoice
  show(
    'Manage ' + esc(p.name),
    (x ? panel(invoiceSummary(x) +
      (x.ref ? msg('UPI reference <b>' + esc(x.ref) + '</b><br>Check the credit to ' + esc(x.upi) + '.') +
        actions(primary('Check transfer', 'approveRenewal', p.slug) + btn('Decline', 'declineRenewal', p.slug)) :
        msg('Awaiting payment to ' + esc(x.upi)) + actions(btn('Cancel invoice', 'voidRenewal', p.slug)))) : '') +
    select('Plan for next renewal', 'tier', ['Trial', 'Essentials', 'Pro'].map((v) => [v, v]), p.rate?.tier || p.tier) +
    checked('paused', 'Pause new orders', p.paused) +
    '<h3>Renewal terms</h3>' +
    input('Price in ₹ · set 0 to stop future bills', 'rate', p.rate?.fee || 0, 'number', 'min="0"') +
    input('Days per renewal', 'period', p.rate?.days || 30, 'number', 'min="1" max="730"') +
    msg('A bill appears within seven days of expiry. Saved terms apply to the next bill. No automatic debits.') +
    (!x ? '<details><summary>Record an offline extension</summary>' +
      input('Days to add now', 'days', 0, 'number') + input('Amount already collected in ₹', 'fee', 0, 'number') +
      '</details>' : '') +
    actions(primary('Save subscription', 'renew', p.slug) +
      (!x && p.rate && data.renewalsEnabled && !p.paused ? btn('Issue saved plan now', 'issueNow', p.slug) : '')) +
    ledger(p),
  )
}
async function renewSettings() {
  await loadTab('Settings')
  toast('Subscription updated')
}
function planReceipt(p, i) {
  const x = p.ledger[i]
  printBody = '<h1>Basil</h1><p>Subscription receipt · ' + esc(p.name) + '</p>' +
    row(esc(x.tier) + ' · ' + x.days + ' days', money(x.fee)) +
    row('Confirmed', stamp(x.at) + ' IST') + (x.until ? row('Extended to', stamp(x.until) + ' IST') : '') +
    row('Method', esc(x.method || 'Offline')) +
    (x.id ? row('Invoice', esc(x.id)) + row('Reference', esc(x.ref)) : '')
  show('Receipt', panel(printBody) + actions(primary('Print / Save PDF', 'print') + btn('Download', 'download')), 'receipt')
}
function confirmAction(title, body, action, n) {
  show(title, msg(body) + actions(btn('Go back', 'close') + primary('Confirm', action, n)))
}
async function act(a, n) {
  const id = Number(n),
    [sid, part] = n.split('|'),
    visit = data?.visits?.find((x) => x.id === sid)
  switch (a) {
    case 'close':
      return closeSheet()
    case 'refresh':
      return sync()
    case 'category': {
      const old = $('main').querySelector('nav').scrollLeft
      category = n
      render()
      $('main').querySelector('nav').scrollLeft = old
      return
    }
    case 'offers':
      return offers()
    case 'details':
      return details(dish(id))
    case 'custom':
      return change(id, 1, val('custom'))
    case 'plus':
    case 'minus':
      return change(id, a === 'plus' ? 1 : -1)
    case 'inc':
    case 'dec':
      return change(mine()[id].id, a === 'inc' ? 1 : -1, '', id)
    case 'merge':
      await mergeCart()
      return basket()
    case 'discard':
      local.cart = []
      save()
      return basket()
    case 'combine': {
      const d = dish(id),
        xs = mine().map((x) => ({ ...x }))
      for (const component of d.parts) xs.find((x) => x.id === component && !x.note).q--
      const combined = xs.filter((x) => x.q > 0).concat({ id, q: 1, name: d.name, price: d.price, note: '' })
      if (live()) {
        await call('cart', { items: combined, revision: session.revision })
        await sync()
      } else {
        local.cart = combined
        save()
      }
      render()
      return basket()
    }
    case 'backTable':
      return choice(n === 'help')
    case 'requestSeat':
      return connect(part, Number(sid))
    case 'waiting':
      return waiting()
    case 'withdrawSeat':
      return checkSeat(true)
    case 'admit':
    case 'decline':
      await call(a, { sid, request: part })
      await sync()
      return toast(a === 'admit' ? 'Diner added' : 'Request declined')
    case 'checkout':
      return choice()
    case 'connect':
      return connect(n)
    case 'clearMine':
      if (live()) return mutate('clearCart', { revision: session.revision }, basket)
      local.cart = []
      save()
      render()
      return closeSheet()
    case 'clearAll':
      return confirmAction(
        'Clear unsubmitted items?',
        'This removes the shared draft for every diner. Placed orders stay on the bill.',
        'clearYes',
        n,
      )
    case 'clearYes':
      return mutate('clearCart', { sid, revision: Number(part) })
    case 'reopen':
      return confirmAction(
        'Reopen this table?',
        'Check with the diners that no transfer is in progress. The current split will be removed.',
        'reopenYes',
        n,
      )
    case 'reopenYes':
      return mutate('reopen', { sid })
    case 'cart':
      return basket()
    case 'table':
      return tableInfo()
    case 'order': {
      const note = val('ticketNote'), originalSid = local.sid
      if (data.orderLocationUnavailable) throw Error('Online ordering is temporarily unavailable. Ask staff for help.')
      const position = data.orderRadiusMeters ? { orderPosition: await currentOrderPosition() } : {}
      if (originalSid !== local.sid) throw Error('Menu changed. Review the shared cart.')
      if (!session || id !== session.revision) throw Error('Menu changed. Review the shared cart.')
      const attempt = JSON.stringify([local.sid, id])
      if (local.orderAttempt !== attempt) {
        local.token = random()
        local.orderAttempt = attempt
        save()
      }
      await call('order', { revision: id, note, ...position })
      closeSheet()
      await sync()
      return tracking()
    }
    case 'track':
      return tracking()
    case 'help':
      return help()
    case 'helpBatch': {
      const kinds = selectedServiceKinds()
      if (!kinds.length) return toast('Select at least one service.')
      return mutate('help', { kinds }, () => { toast('Requests sent to staff'); help() })
    }
    case 'helpSend':
      return mutate('help', { kind: n }, () => toast('Request sent to staff'))
    case 'release':
      await call('close')
    case 'fresh':
      local = fresh()
      save()
      closeSheet()
      await sync()
      return render()
    case 'bill':
      return billing()
    case 'finalise':
      return mutate('bill', { sid: n, mode: val('mode'), parts: num('parts') }, () =>
        guest() ? billing() : manage(data.visits.find((x) => x.id === n)),
      )
    case 'upi': {
      const x = session.shares.find((x) => x.i === id),
        r = await call('pay', { i: id })
      show(
        'Pay ' + money(x.amount / 100),
        '<div id="payTarget"><p>Check payee <b>' +
          esc(session.payee) +
          '</b><br>' +
          esc(session.upi) +
          '</p><img class="qr" alt="UPI payment QR" src="' +
          esc(r.qr) +
          '">' +
          actions('<a class="btn primary" href="' + esc(r.uri) + '">Open UPI app</a>') +
          '<small>This share is reserved for you until ' + stamp(r.until) + '.</small></div>' +
          input(
            'After paying, enter 12-digit UPI reference',
            'ref',
            '',
            'text',
            'inputmode="numeric" maxlength="12" data-share="' + id + '"',
          ) +
          actions(primary('Send for verification', 'report', id) + btn('I haven’t paid · Release share', 'releaseShare', id)) +
          '<small>Never enter a PIN or OTP here. The owner checks your reference against the bank credit.</small>',
        'payment',
      )
      return
    }
    case 'releaseShare':
      return mutate('releaseShare', { i: id }, billing)
    case 'report':
      return mutate('report', { i: id, ref: val('ref') }, billing)
    case 'feedback':
      return show(
        'How was your meal?',
        select(
          'Rating',
          'stars',
          [5, 4, 3, 2, 1].map((x) => [x, '★'.repeat(x)]),
        ) +
          note('comment', 'Tell us about your visit', '', 240) +
          actions(primary('Submit feedback', 'review')),
      )
    case 'review':
      return mutate('feedback', { stars: num('stars'), text: val('comment') }, () =>
        toast('Thank you for your feedback'),
      )
    case 'receipt':
      return receipt()
    case 'claimClubStamp': {
      if (!guest() || !session?.clubEarned || (prefix && prefix !== '/r/basil')) return
      const storageKey = 'basil:club-card:v1'
      let card
      try {
        card = localStorage.getItem(storageKey)
        if (!/^[a-f0-9]{64}$/.test(card || '')) card = random() + random()
        localStorage.setItem(storageKey, card)
        if (localStorage.getItem(storageKey) !== card) throw Error()
      } catch {
        toast('Allow browser storage before claiming your stamp. This keeps the card on this device.')
        return
      }
      const result = await call('clubClaim', { card })
      saveClubSlip(session, local.member, true)
      show('Basil Club stamp', '<p>' +
        (result.added ? Number(result.added) + (result.added === 1 ? ' stamp added.' : ' stamps added.') : 'This visit is already on your card.') +
        '</p><p><b>' + Number(result.stamps) + '</b> total stamps.</p>' +
        actions('<a class="btn primary" href="/loyalty">Open my stamp card</a>' + btn('Back to receipt', 'receipt')), 'receipt')
      return
    }
    case 'clubReward':
      if (!data.platform) return
      return show('Redeem a free drink',
        '<p>Ask the diner for their 5-minute Basil Club code, never their recovery code.</p>' +
        input('12-character reward code', 'clubRewardCode', '', 'text', 'maxlength="14" autocomplete="off" spellcheck="false" autocapitalize="none"') +
        actions(primary('Check code', 'clubCheckReward')))
    case 'clubCheckReward': {
      if (!data.platform) return
      const code = val('clubRewardCode').toLowerCase().replace(/[ -]/g,'')
      if (!/^[a-f0-9]{12}$/.test(code)) throw Error('Check the 12-character reward code.')
      await call('clubCheckReward', { code })
      return confirmAction('Handing over the free drink?',
        'Confirm only when you’re handing over one eligible drink. It uses 7 stamps and does not change the bill.',
        'clubRedeemReward', code)
    }
    case 'clubRedeemReward':
      if (!data.platform) return
      await call('clubRedeemReward', { code: n })
      return show('Free drink redeemed', '<p>7 stamps used. The bill is unchanged.</p>' + actions(btn('Done', 'close')))
    case 'clubSettings':
      if (!data.platform) return
      return show('Basil Club stamps',
        msg('Choose qualifying menu items. A table host can claim one stamp per qualifying serving after the bill is fully confirmed by staff and the table is closed. Leave all unchecked to pause future stamps.') +
        '<div id="club-menu-items">' + data.menu.map((x) => checked('club-item-' + x.id, esc(x.name), data.clubEligibleItems?.includes(x.id))).join('') + '</div>' +
        actions(primary('Save qualifying items', 'saveClubSettings')))
    case 'saveClubSettings':
      if (!data.platform) return
      return mutate('clubSettings', { items: data.menu.filter((x) => $('club-item-' + x.id)?.checked).map((x) => x.id) })

    case 'print':
      return window.print()
    case 'download': {
      const file = new Blob(
        [
          '<!doctype html><meta charset="utf-8"><title>Receipt</title><style>body{max-width:540px;margin:40px auto;font:16px system-ui}.spread{display:flex;justify-content:space-between;border-bottom:1px solid #ddd;padding:10px 0}</style>' +
            printBody,
        ],
        { type: 'text/html' },
      )
      const el = document.createElement('a')
      el.href = URL.createObjectURL(file)
      el.download = 'receipt-' + (session?.id || 'subscription').slice(0, 12) + '.html'
      el.click()
      setTimeout(() => URL.revokeObjectURL(el.href), 1500)
      return
    }
    case 'tab':
      return loadTab(n)
    case 'days':
      days = id
      return loadTab('Insights')
    case 'chime':
      if (sound) {
        await sound.close()
        sound = null
      } else {
        sound = new AudioContext()
        await sound.resume()
        ping()
      }
      return render()
    case 'advance':
      return mutate('advance', { id: Number(sid), state: Number(part) })
    case 'cancel':
      return confirmAction(
        'Cancel #' + id + '?',
        'Cooking already started counts as waste. Unstarted ingredients return to stock.',
        'cancelYes',
        id + '|' + data.orders.find((o) => o.id === id).state,
      )
    case 'cancelYes':
      return mutate('cancel', { id: Number(sid), state: Number(part) })
    case 'done':
      return mutate('resolveRequest', { sid, at: Number(part) })
    case 'manage':
      return manage(visit)
    case 'closeTable':
      return confirmAction(
        'Close this table?',
        'Any unsubmitted cart and waiter requests will be cleared.',
        'closeYes',
        n,
      )
    case 'closeYes':
      return mutate('close', { sid })
    case 'clean':
      return mutate('clean', { table: id })
    case 'checkpay': {
      const x = visit.shares.find((x) => x.i === Number(part))
      activeShare = { sid, i: x.i, amount: x.amount, ref: x.ref || '' }
      return confirmAction(
        'Confirm ' + money(x.amount / 100) + ' received?',
        x.pending
          ? 'Verify reference ' + esc(x.ref) + ' and amount in your bank first.'
          : 'Only confirm after collecting this amount at the counter.',
        'settle',
        '',
      )
    }
    case 'settle':
      try {
        return await mutate('settle', activeShare, () => manage(data.visits.find((x) => x.id === activeShare.sid)))
      } catch (error) {
        await sync()
        manage(data.visits.find((x) => x.id === activeShare.sid))
        throw error
      }
    case 'reject': {
      const x = visit.shares.find((x) => x.i === Number(part))
      activeShare = { sid, i: x.i, amount: x.amount, ref: x.ref }
      return confirmAction('Decline this report?', 'Reference ' + esc(x.ref) + ' · ' + money(x.amount / 100) +
        '. The diner can correct the reference. No refund will be sent.', 'rejectYes', '')
    }
    case 'rejectYes':
      return mutate('reject', activeShare, () => manage(data.visits.find((x) => x.id === activeShare.sid)))
    case 'pause':
      return mutate('pause', { open: !data.open })
    case 'edit':
      return edit(dish(id))
    case 'pin':
      return mutate('special', { id })
    case 'saveDish': {
      const recipe = {}
      if (!dish(id)?.parts)
        Object.keys(data.stock).forEach((k, i) => {
          if (num('r' + i)) recipe[k] = num('r' + i)
        })
      return mutate('dish', {
        id,
        name: val('dishname'),
        category: val('category'),
        price: num('price'),
        minutes: num('minutes'),
        spice: num('spice'),
        ingredients: val('ingredients'),
        veg: $('veg').checked,
        available: $('listed').checked,
        recipe,
      })
    }
    case 'stock':
      return inventory(n)
    case 'saveStock':
      return mutate('stock', {
        kind: val('kind'),
        qty: num('quantity'),
        previous: id,
        cost: num('cost'),
        min: num('min'),
        name: val('ingredient'),
      })
    case 'guestWifiSettings':
      if (admin()) return guestWifiSettings()
      return
    case 'saveGuestWifi':
      if (admin()) return mutate('guestWifi', {
        ssid: val('guestWifiSsid'), access: val('guestWifiAccess'),
      })
      return
    case 'brand':
      return brand()
    case 'saveBrand':
      return mutate('profile', {
        name: val('name'),
        tagline: val('tagline'),
        accent: val('accent'),
        tables: num('tables'),
        upi: val('upi'),
        payee: val('payee'),
      })
    case 'newVenue':
      return show(
        'New restaurant',
        input('Name', 'venueName') +
          input('Address · lowercase letters, numbers and hyphens', 'slug') +
          msg('Starts a 14-day trial with its own demo menu, inventory and staff access.') +
          actions(primary('Create restaurant', 'createVenue')),
      )
    case 'createVenue':
    case 'rotateYes': {
      const r = await call(
        a === 'createVenue' ? 'createVenue' : 'rotateKeys',
        a === 'createVenue' ? { slug: val('slug'), name: val('venueName') } : { slug: n },
      )
      access(r)
      return loadTab('Settings')
    }
    case 'subscription':
      return subscription(venues.find((x) => x.slug === n))
    case 'planReceipt':
      return planReceipt(data.platform ? venues.find((x) => x.slug === sid) : myPlan, Number(part))
    case 'renew':
      if ($('fee') && num('fee') && !num('days')) throw Error('Enter the extension in days')
      return mutate('subscribe', {
        slug: n, tier: val('tier'), paused: $('paused').checked, rate: num('rate'), period: num('period'),
        days: $('days') ? num('days') : 0, fee: $('fee') ? num('fee') : 0,
      }, renewSettings)
    case 'billingDestination':
      return confirmAction(data.renewalsEnabled ? 'Stop issuing renewal bills?' : 'Use this payee for subscriptions?',
        data.renewalsEnabled ? 'Existing invoices stay on record. Check any transfers already in progress.' :
          esc(data.profile.payee) + ' · ' + esc(data.profile.upi) + '. Other restaurant owners will see this on their bills.',
        'saveDestination', data.renewalsEnabled ? 'off' : 'on')
    case 'saveDestination':
      return mutate('billingDestination', { on: n === 'on' }, renewSettings)
    case 'issueNow': {
      const p = venues.find((v) => v.slug === n)
      return confirmAction('Issue renewal bill?', esc(p.name) + ' · ' + money(p.rate.fee) + ' for ' +
        p.rate.days + ' days. The bill will appear in their dashboard.', 'issueYes', n)
    }
    case 'issueYes':
      return mutate('issueNow', { slug: n }, renewSettings)
    case 'approveRenewal':
    case 'declineRenewal':
    case 'voidRenewal': {
      const p = venues.find((v) => v.slug === n), x = p.invoice
      activeInvoice = { slug: n, invoice: x.id, fee: x.fee, ref: x.ref, approve: a === 'approveRenewal' }
      if (a === 'voidRenewal') return confirmAction('Cancel this renewal bill?',
        'Check for transfers first. This also stops future bills until you save new terms.', 'voidYes', '')
      return confirmAction(activeInvoice.approve ? 'Confirm bank credit?' : 'Decline the reference?',
        esc(p.name) + ' · ' + money(x.fee) + ' · ' + esc(x.ref) + '<br>' +
        (activeInvoice.approve ? 'Verify the bank credit before adding ' + x.days + ' days.' :
          'The restaurant can correct its reference. No money will move.'), 'reviewRenewal', '')
    }
    case 'voidYes':
      return mutate('voidRenewal', activeInvoice, renewSettings)
    case 'reviewRenewal':
      return mutate('reviewRenewal', activeInvoice, renewSettings)
    case 'renewalQr': {
      const x = myPlan.invoice
      const r = await call('renewalQr', { invoice: n })
      return show('Renew subscription', invoiceSummary(x) +
        '<p>Check payee <b>' + esc(x.payee) + '</b><br>' + esc(x.upi) + '</p>' +
        '<img class="qr" alt="Renewal QR" src="' + esc(r.qr) + '">' +
        actions('<a class="btn primary" href="' + esc(r.uri) + '">Open UPI app</a>') +
        input('After paying, enter your 12-digit UPI reference', 'renewalRef', '', 'text', 'inputmode="numeric" maxlength="12"') +
        msg('Basil will verify your payment before extending access. Never enter a PIN or OTP here.') +
        actions(primary('Send for verification', 'reportRenewal', n)))
    }
    case 'reportRenewal':
      return mutate('reportRenewal', { invoice: n, ref: val('renewalRef') }, renewSettings)
    case 'rotate':
      return confirmAction(
        'Replace staff links?',
        'Both current owner and kitchen links for ' + esc(n) + ' will stop working.',
        'rotateYes',
        n,
      )
  }
}
document.addEventListener('click', async (e) => {
  const el = e.target.closest('button[data-a]')
  if (!el || busy || el.disabled) return
  busy = true
  seq++
  try {
    await act(el.dataset.a, el.dataset.n || '')
  } catch (err) {
    toast(err.message)
    try {
      await sync()
    } catch {}
  } finally {
    busy = false
  }
})
document.addEventListener('input', (e) => {
  if (e.target.id !== 'menuSearch' || !guest()) return
  menuQuery = e.target.value.slice(0, 80)
  $('menuResults').innerHTML = menuResults()
})
// Background polling policy. Deliberate mutations and their syncs remain independent.
const guestIdleLimit = 60 * 1000
let lastInteraction = Date.now(), pollWasActive = false, pollDue = 0
function canPoll(now = Date.now()) {
  if (document.hidden || !document.hasFocus()) return false
  // A visible, focused staff screen is a dashboard; staff need not touch it for tickets to arrive.
  return data?.role === 'chef' || data?.role === 'owner' || now - lastInteraction < guestIdleLimit
}
function backgroundTick() {
  const now = Date.now(), active = canPoll(now)
  if (!active) {
    pollWasActive = false
    return
  }
  if (!pollWasActive) pollDue = now
  pollWasActive = true
  if (now < pollDue || polling || busy) return
  const quietGuest = guest() && !local.waiting && (!session || session.closed) &&
    !data?.orders?.some(o => o.state < 3)
  pollDue = now + (quietGuest ? 30000 : 4000)
  void refresh()
}
function returningToTab() {
  if (!document.hidden && document.hasFocus()) lastInteraction = Date.now()
  backgroundTick()
}
function pollInteraction() {
  if (!canPoll()) pollWasActive = false
  lastInteraction = Date.now()
  if (!pollWasActive) backgroundTick()
}
// Register only in the real page; UI rendering tests omit this bootstrap.
function startBackgroundPolling() {
  document.addEventListener('visibilitychange', returningToTab)
  window.addEventListener('focus', returningToTab)
  window.addEventListener('blur', backgroundTick)
  for (const event of ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel']) {
    window.addEventListener(event, pollInteraction, { passive: true })
  }
  setInterval(() => {
    if (!document.hidden && document.hasFocus()) refreshServiceState()
    backgroundTick()
  }, 1000)
  backgroundTick()
}
startBackgroundPolling()

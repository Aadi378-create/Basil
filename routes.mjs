import QR from 'qrcode/lib/core/qrcode.js'
import { check, guest, key } from './core.mjs'
import { loyaltyPage } from './loyalty.mjs'
import { basilOrderCenter, checkOrderPosition, orderRadiusMeters } from './order-location.mjs'
const maxJsonBytes = 16000
class RequestTooLarge extends Error {}
async function readJson(request) {
  const reader = request.body?.getReader()
  if (!reader) throw Error('Check request body')
  const bytes = new Uint8Array(maxJsonBytes)
  let used = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value.byteLength > maxJsonBytes - used) {
        // Do not parse or pass an oversized payload to the restaurant database.
        void reader.cancel().catch(() => {})
        throw new RequestTooLarge('Request is too large')
      }
      bytes.set(value, used)
      used += value.byteLength
    }
  } finally {
    reader.releaseLock()
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, used)))
}
const headers = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
}
function html(s) {
  return new Response(s, { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } })
}
function qr(target) {
  const { modules: m } = QR.create(target, { errorCorrectionLevel: 'M' })
  let path = ''
  for (let y = 0; y < m.size; y++)
    for (let x = 0; x < m.size; x++) if (m.get(y, x)) path += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z'
  return (
    'data:image/svg+xml,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" viewBox="0 0 ' +
        (m.size + 8) +
        ' ' +
        (m.size + 8) +
        '"><rect width="100%" height="100%" fill="white"/><path d="' +
        path +
        '"/></svg>',
    )
  )
}

const sha = async (value) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('')
export async function route(request, env, page, call) {
  const url = new URL(request.url),
    match = url.pathname.match(/^\/r\/([a-z][a-z0-9-]{2,31})(?:\/(cards))?\/?$/)
  const slug = match?.[1] || 'basil',
    root = slug === 'basil',
    prefix = root ? '' : '/r/' + slug
  const valid = (k) => typeof k === 'string' && /^[a-f0-9]{48,128}$/.test(k)
  const configured = valid(env.OWNER_KEY) && valid(env.CHEF_KEY) && env.CHEF_KEY !== env.OWNER_KEY
  const json = (v, status = 200) => Response.json(v, { status, headers })
  try {
    if (/^\/loyalty(?:\/stand)?\/?$/.test(url.pathname)) {
      if (request.method !== 'GET') return new Response(null, { status: 405, headers: { ...headers, Allow: 'GET' } })
      return html(loyaltyPage({ env, origin: url.origin, stand: url.pathname.includes('/stand'), qr }))
    }
    if (url.pathname === '/health') return json({ version: 6, configured })
    if (!match && !['/', '/menu', '/cards'].includes(url.pathname))
      return new Response('Not found', { status: 404 })
    const cards = url.pathname.endsWith('/cards')
    if (request.method === 'GET' && !cards) return html(page)
    if (
      request.method !== 'GET' &&
      (request.method !== 'POST' ||
        request.headers.get('origin') !== url.origin ||
        request.headers.get('content-type') !== 'application/json' ||
        !/^\d{1,5}$/.test(request.headers.get('content-length') || ''))
    )
      return json({ error: 'Access denied' }, 403)
    if (!cards && Number(request.headers.get('content-length')) > maxJsonBytes)
      return json({ error: 'Request is too large' }, 413)
    const b = cards ? { action: 'read', auth: guest } : await readJson(request)
    check(typeof b === 'object' && b !== null && !Array.isArray(b) && typeof b.action === 'string', 'Check request body')
    check(b && typeof b.auth === 'string' && b.auth.length <= 128 && b.action !== 'resolve')
    let role = 'guest',
      plan = null,
      enabled = configured
    if (root) {
      if (configured && b.auth === env.OWNER_KEY) role = 'owner'
      else if (configured && b.auth === env.CHEF_KEY) role = 'chef'
    } else {
      const tenant = await call('basil', { action: 'resolve', slug }, { internal: true })
      check(tenant, 'Check restaurant address')
      const { admin, kitchen, ledger, invoice, rate, ...p } = tenant
      plan = p
      enabled = enabled && !p.paused && p.expires > Date.now()
      const digest = await sha(b.auth)
      if (digest === admin) role = 'owner'
      if (digest === kitchen) role = 'chef'
    }
    check(role !== 'guest' || b.auth === guest)
    const ctx = { role, slug, enabled, plan }
    const center = root && role === 'guest' ? basilOrderCenter(env) : null
    const position = b.orderPosition
    // Do not forward a device's location to the Durable Object or any stored order.
    delete b.orderPosition
    if (b.action === 'order') checkOrderPosition(center, position)
    if (['clubRead', 'clubClaim', 'clubRewardCode'].includes(b.action)) {
      check(root && role === 'guest' && request.method === 'POST' &&
        typeof b.card === 'string' && /^[a-f0-9]{64}$/.test(b.card))
      ctx.cardHash = await sha('basil.club.card.v1:' + b.card)
      delete b.card
      if (b.action === 'clubRewardCode') {
        ctx.rewardCode = key().slice(0, 12)
        ctx.rewardHash = await sha('basil.club.reward.v1:' + ctx.rewardCode)
      }
      if (b.action === 'clubClaim') {
        check(typeof b.sid === 'string' && /^[a-f0-9]{48}$/.test(b.sid))
        ctx.clubVisitHash = await sha('basil.club.visit.v1:' + b.sid)
      }
    }

    if (['clubCheckReward', 'clubRedeemReward'].includes(b.action)) {
      check(root && role === 'owner' && request.method === 'POST' &&
        typeof b.code === 'string' && /^[a-f0-9]{12}$/.test(b.code))
      ctx.rewardHash = await sha('basil.club.reward.v1:' + b.code)
      delete b.code
    }
    let links
    if (root && role === 'owner' && ['rotateKeys', 'createVenue'].includes(b.action)) {
      const owner = key(),
        chef = key()
      ctx.keys = { admin: await sha(owner), kitchen: await sha(chef) }
      links = { owner, chef }
    }
    delete b.auth
    const renewal = ['myRenewals', 'renewalQr', 'reportRenewal'].includes(b.action)
    if (renewal) check(!root && role === 'owner')
    const result = renewal
      ? await call('basil', b, { internal: true, tenant: slug })
      : await call(slug, b, ctx)
    if (cards) {
      const { name, tables } = result.profile
      const title = name.replace(/[<>&"]/g, '')
      const tableLink = (table) => url.origin + prefix + '/?table=' + table
      return html(
        `<!doctype html><meta charset="utf-8"><title>${title} · Table cards</title><style>@page{size:A4;margin:12mm}body{color:#163a31;text-align:center;font:16px system-ui}main{display:grid;grid-template-columns:1fr 1fr;gap:4mm}article{border:1px dashed #809387;padding:6mm;break-inside:avoid}b{font:italic bold 32px Georgia}img{display:block;width:56mm;margin:auto}h2{margin:0;font:32px Georgia}@media print{button,.noprint{display:none}}</style><button onclick="print()">Print / Save PDF</button>${root ? ' <a class="noprint" href="/loyalty/stand">Basil Club counter sign</a>' : ''}<main>${Array.from({ length: tables }, (_, i) => '<article><b>' + title + '</b><div>Scan to order</div><a href="' + tableLink(i + 1) + '"><img alt="QR for table ' + (i + 1) + '" src="' + qr(tableLink(i + 1)) + '"></a><h2>Table ' + (i + 1) + '</h2>Confirm this table at checkout</article>').join('')}</main>`,
      )
    }
    if (b.action === 'pay' || b.action === 'renewalQr') result.qr = qr(result.uri)
    if (center && b.action === 'read' && !cards) {
      result.orderRadiusMeters = orderRadiusMeters
      if (center.invalid) result.orderLocationUnavailable = true
    }
    if (links) result.links = links
    return json(result)
  } catch (e) {
    if (e instanceof RequestTooLarge) return json({ error: e.message }, 413)
    return json(
      {
        error:
          /^(Ordering paused|Choose |Menu changed|Check |Limit |Already |Please |Ticket already|Access denied)/.test(
            e.message,
          )
            ? e.message
            : 'Unable to process request',
      },
      400,
    )
  }
}

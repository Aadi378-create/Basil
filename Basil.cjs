// Local demo server. Same router and transaction boundaries as the Worker.
const http = require('node:http'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { DatabaseSync } = require('node:sqlite')
const { route } = require('./routes.mjs'),
  { create, key } = require('./core.mjs')
const { html } = require('./build.cjs')
process.chdir(__dirname)
const tour = process.argv.includes('--tour'),
  demo = tour || process.argv.includes('--demo')
const port = Number(process.env.BASIL_PORT) || (tour ? 8791 : demo ? 8788 : 8787)
const rooms = new Map()
function room(slug) {
  if (rooms.has(slug)) return rooms.get(slug)
  const base = demo ? 'demo' : 'basil'
  const db = new DatabaseSync(
    process.env.BASIL_MEMORY ? ':memory:' : base + (slug === 'basil' ? '' : '-' + slug) + '.db',
  )
  const all = (q, ...p) => db.prepare(q).all(...p),
    run = (q, ...p) => db.prepare(q).run(...p)
  const atomic = (fn) => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const value = fn()
      db.exec('COMMIT')
      return value
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  const api = atomic(() => create((q) => db.exec(q), all, run))
  const secret = (k) => {
    let v = all('SELECT v FROM settings WHERE k=?', k)[0]?.v
    if (!v || v.length < 48) {
      v = key()
      run('INSERT OR REPLACE INTO settings VALUES(?,?)', k, v)
    }
    return v
  }
  const r = { call: (b, ctx) => atomic(() => api(b, ctx)), secret }
  rooms.set(slug, r)
  return r
}
const db = room('basil'),
  env = {
    OWNER_KEY: db.secret('ownerV5'),
    CHEF_KEY: db.secret('chefV5'),
    BASIL_ORDER_LATITUDE: process.env.BASIL_ORDER_LATITUDE,
    BASIL_ORDER_LONGITUDE: process.env.BASIL_ORDER_LONGITUDE,
  }
const ips = Object.values(os.networkInterfaces())
  .flat()
  .filter((x) => x.family === 'IPv4' && !x.internal)
  .map((x) => x.address)
const hosts = ['localhost', '127.0.0.1', ...(tour ? ips : [])].map((x) => x + ':' + port)
async function serve(req, res) {
  try {
    if (!hosts.includes(req.headers.host)) throw Error()
    const url = new URL(req.url, 'http://' + req.headers.host)
    if (url.host !== req.headers.host) throw Error()
    const local =
      req.socket.remoteAddress === '127.0.0.1' && ['localhost', '127.0.0.1'].includes(url.hostname)
    if (local && demo && ['/owner', '/kitchen'].includes(url.pathname)) {
      res.writeHead(302, {
        Location: '/#' + (url.pathname === '/owner' ? env.OWNER_KEY : env.CHEF_KEY),
        'Cache-Control': 'no-store',
      })
      return res.end()
    }
    if (/^\/(front|room|food)\.webp$/.test(url.pathname)) {
      const name = url.pathname.slice(1, -5),
        img = 'public/' + name + '.webp',
        src = 'paintings/' + name
      const webp = fs.existsSync(img)
      res.setHeader('Content-Type', webp ? 'image/webp' : 'image/png')
      return res.end(
        webp
          ? fs.readFileSync(img)
          : fs.existsSync(src + '.png')
            ? fs.readFileSync(src + '.png')
            : Buffer.from(fs.readFileSync(src + '.b64', 'utf8'), 'base64'),
      )
    }
    let body = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      body += chunk
      if (body.length > 16000) throw Error()
    }
    const request = new Request(url, { method: req.method, headers: req.headers, body: body || undefined })
    const response = await route(request, env, html(), (slug, b, ctx) => room(slug).call(b, ctx))
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch {
    res.writeHead(400)
    res.end('Request failed')
  }
}
for (const host of ['127.0.0.1', ...(tour ? ips : [])])
  http
    .createServer(serve)
    .on('error', (e) => console.error(e.message))
    .listen(port, host)
console.log(
  'Basil on http://localhost:' + port + ' · demo staff shortcuts /owner and /kitchen on this PC only',
)
if (!demo)
  console.log(
    'Owner http://localhost:' + port + '/#' + env.OWNER_KEY,
    'Kitchen http://localhost:' + port + '/#' + env.CHEF_KEY,
  )

// Mayank UPI Gateway sandbox only. This is not imported by the live Worker.
function requireValue(condition, label) {
  if (!condition) throw new Error(label)
}
function plainOrigin(value) {
  let u
  try { u = new URL(value) } catch { throw new Error('Configure a gateway HTTPS origin') }
  requireValue(u.protocol === 'https:' && !u.username && !u.password &&
    u.pathname === '/' && !u.search && !u.hash, 'Configure a gateway HTTPS origin')
  return u.origin
}
const identifier = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(s)
function rupees(paise) {
  requireValue(Number.isSafeInteger(paise) && paise >= 100 && paise <= 10_000_000, 'Amount must be 100 to 10000000 paise')
  return (paise / 100).toFixed(2)
}
function toPaise(amount) {
  if (typeof amount !== 'string' && typeof amount !== 'number') return null
  const m = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(String(amount))
  return m ? Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0')) : null
}
export function sandboxGateway({ origin, key, secret, fetcher = fetch }) {
  const base = plainOrigin(origin)
  requireValue(typeof key === 'string' && /^test_key_[\w-]{8,200}$/.test(key) &&
    typeof secret === 'string' && /^test_sec_[\w-]{8,200}$/.test(secret), 'Use sandbox credentials only')
  async function call(method, suffix, { clientOrderId, paise, orderId }) {
    requireValue(identifier(clientOrderId), 'Invalid client order ID')
    const amount = rupees(paise)
    const response = await fetcher(base + '/api/v1/orders' + suffix, {
      method, redirect:'error', signal:AbortSignal.timeout(8000),
      headers:{Accept:'application/json','Content-Type':'application/json','X-Api-Key':key,'X-Api-Secret':secret},
      ...(method === 'POST' ? { body: JSON.stringify({ amount, client_order_id:clientOrderId }) } : {})
    })
    requireValue(response.ok, 'Gateway sandbox request failed (' + response.status + ')')
    const result = await response.json()
    const d = result?.data
    requireValue(result?.success === true && d && d.test === true && d.environment === 'sandbox' && d.currency === 'INR', 'Not a sandbox INR response')
    requireValue(identifier(d.order_id) && (!orderId || d.order_id === orderId) && d.client_order_id === clientOrderId &&
      toPaise(d.amount) === paise, 'Order ID or amount mismatch')
    requireValue(['pending','paid','failed','expired'].includes(d.status), 'Unexpected sandbox status')
    requireValue(d.status !== 'paid' || (d.verified_by === 'sandbox' && typeof d.paid_at === 'string' &&
      Number.isFinite(Date.parse(d.paid_at))), 'Missing sandbox settlement evidence')
    requireValue(d.upi_intent === null, 'Sandbox orders must not provide a UPI payment link')
    const checkout = new URL(d.payment_url)
    requireValue(checkout.origin === base && !checkout.username && !checkout.password &&
      checkout.pathname.startsWith('/sandbox/'), 'Unexpected sandbox checkout URL')
    return { orderId:d.order_id, clientOrderId, paise, status:d.status, checkout:checkout.href, test:true }
  }
  return {
    create: (binding) => call('POST','',binding),
    status: (binding) => {
      requireValue(identifier(binding.orderId), 'Invalid gateway order ID')
      return call('GET','/'+encodeURIComponent(binding.orderId),binding)
    }
  }
}

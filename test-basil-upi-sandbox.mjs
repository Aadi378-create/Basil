import assert from 'node:assert/strict'
import { sandboxGateway } from './basil-upi-sandbox.mjs'
const origin='https://gateway.example', key='test_key_12345678', secret='test_sec_12345678'
const binding={clientOrderId:'basil_test_01',paise:12550,orderId:'UPI12345'}
const pending={environment:'sandbox',test:true,currency:'INR',status:'pending',amount:'125.50',
  client_order_id:binding.clientOrderId,order_id:binding.orderId,payment_url:origin+'/sandbox/pay/UPI12345',upi_intent:null}
const get=(d=pending)=>sandboxGateway({origin,key,secret,fetcher:async (url, options)=>{
  assert.equal(options.redirect,'error')
  assert.equal(options.headers['X-Api-Key'],key)
  if (options.method==='POST') {
    assert.equal(url,origin+'/api/v1/orders')
    assert.deepEqual(JSON.parse(options.body),{client_order_id:binding.clientOrderId,amount:'125.50'})
  } else assert.equal(url,origin+'/api/v1/orders/UPI12345')
  return Response.json({success:true,data:d})
}})
assert.equal((await get().create({clientOrderId:binding.clientOrderId,paise:binding.paise})).status,'pending')
assert.equal((await get({...pending,status:'paid',verified_by:'sandbox',paid_at:'2026-12-14T01:00:00Z'}).status(binding)).status,'paid')
assert.equal((await get({...pending,status:'failed'}).status(binding)).status,'failed')
for (const edit of [{environment:'live'}, {test:false}, {amount:'125.51'}, {order_id:'Other123'},
  {client_order_id:'Other123'}, {currency:'USD'}, {status:'paid'}, {payment_url:'https://other.example/sandbox/pay'},
  {payment_url:origin+'/pay/1'}, {upi_intent:'upi://pay?pa=test'}]) await assert.rejects(get({...pending,...edit}).status(binding))
assert.throws(()=>sandboxGateway({origin,key:'live_key_12345678',secret}), /sandbox credentials/)
assert.throws(()=>sandboxGateway({origin:'http://gateway.example',key,secret}), /HTTPS origin/)
console.log('PASS: sandbox create and status, terminal status evidence, wrong order, wrong amount, live data and payment URL rejection')

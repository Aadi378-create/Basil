const assert = require('node:assert/strict')
const { route } = require('./routes.mjs')
const origin = 'https://basil.example'
const open = (path, env = {}, method = 'GET') => route(new Request(origin+path,{method}), env, '', () => { throw Error('Loyalty must not access the orders database') })
async function test() {
 const fallback = await (await open('/loyalty')).text()
 assert.match(fallback,/Bookmark this page/)
 assert.doesNotMatch(fallback,/Add to (Apple|Google) Wallet/)
 const env = {BASIL_GOOGLE_WALLET_URL:'https://pay.google.com/gp/v/save/abc.def.ghi'}
 const page = await (await open('/loyalty/',env)).text()
 assert.match(page,/href="https:\/\/pay\.google\.com\/gp\/v\/save\/abc\.def\.ghi"/)
 assert.match(page,/precise background location/)
 assert.match(page,/Bookmark this page/)
 assert.doesNotMatch(page,/<script|navigator\.geolocation|<form/i)
 const sign = await (await open('/loyalty/stand')).text()
 assert.match(sign,/img src="data:image\/svg\+xml,/)
 assert.match(sign,/href="https:\/\/basil\.example\/loyalty"/)
 assert.doesNotMatch(await (await open('/loyalty',{BASIL_GOOGLE_WALLET_URL:'https://pay.google.com.invalid/gp/v/save/abc.def.ghi'})).text(),/Add to Google Wallet/)
 assert.equal((await open('/loyalty',env,'POST')).status,405)
 assert.equal((await open('/r/other-room/loyalty')).status,404)
 console.log('PASS: Basil Club counter sign, browser fallback, configured Google Wallet, and route isolation')
}
test().catch(e=>{console.error(e);process.exitCode=1})

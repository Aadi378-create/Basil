require('./build.cjs')
const assert=require('node:assert/strict')
const sql=new (require('node:sqlite').DatabaseSync)(':memory:')
const all=(q,...p)=>sql.prepare(q).all(...p)
const run=(q,...p)=>sql.prepare(q).run(...p)
import('./generated/core.mjs').then(({create})=>{
const api=create(sql,all,run,'owner','chef')
const auth='basil-public-guest-00000000000000000'
const data={auth,action:'read'}
const d=api(data).menu.find(x=>x.category==='Combos')
const order={auth,action:'order',items:[{id:d.id,q:1,price:d.price}],note:'demo',token:'a'.repeat(32),table:4}
assert.throws(()=>api({...order,table:5}))
assert.throws(()=>api({...order,items:[{id:d.id,q:1,price:1}]}))
const {id}=api(order)
assert.equal(api(order).id,id)
assert.equal(api({...data,auth:'chef'}).orders[0].t,4)
assert.equal(api(data).orders.length,0)
assert.throws(()=>api({action:'cancel',id,auth}))
for(let state=0;state<3;state++)api({action:'advance',state,id,auth:'chef'})
assert.equal(api({...data,token:order.token}).orders[0].state,3)
console.log('Order lifecycle passed')
})

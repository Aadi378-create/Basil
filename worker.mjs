import {DurableObject} from 'cloudflare:workers'
import QR from 'qrcode/lib/core/qrcode.js'
import page from './generated/menu.html'
import {create,cards} from './generated/core.mjs'
const headers={'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff'}
function html(s){return new Response(s,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})}
function qr(target){
 const {modules:m}=QR.create(target,{errorCorrectionLevel:'M'})
 let path=''
 for(let y=0;y<m.size;y++)for(let x=0;x<m.size;x++)if(m.get(y,x))path+='M'+(x+4)+' '+(y+4)+'h1v1h-1z'
 return 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" viewBox="0 0 '+(m.size+8)+' '+(m.size+8)+'"><rect width="100%" height="100%" fill="white"/><path d="'+path+'"/></svg>')
}
export default {async fetch(request,env){
 const url=new URL(request.url)
 if(request.method==='GET'){
 if(url.pathname==='/cards')return html(cards(url.origin,qr(url.origin+'/')))
 if(['/','/menu'].includes(url.pathname))return html(page)
 return new Response('Not found',{status:404})
 }
 if(request.method!=='POST'||url.pathname!=='/'||request.headers.get('origin')!==url.origin||request.headers.get('content-type')!=='application/json'||Number(request.headers.get('content-length')||Infinity)>16000)return new Response(null,{status:403})
 return env.SERVICE.getByName('basil').fetch(request)
}}
export class DiningRoom extends DurableObject{
 constructor(ctx,env){
 super(ctx,env)
 const sql=ctx.storage.sql
 const all=(q,...p)=>sql.exec(q,...p).toArray()
 const run=(q,...p)=>{
 const result=sql.exec(q,...p)
 return {changes:result.rowsWritten,lastInsertRowid:q.startsWith('INSERT INTO orders')?all('SELECT last_insert_rowid() AS id')[0].id:null}
 }
 const valid=k=>typeof k==='string'&&/^[a-f0-9]{48,128}$/.test(k)
 const admin=valid(env.OWNER_KEY)?env.OWNER_KEY:Symbol()
 const chef=valid(env.CHEF_KEY)&&env.CHEF_KEY!==admin?env.CHEF_KEY:Symbol()
 this.api=ctx.storage.transactionSync(()=>create(sql,all,run,admin,chef))
 this.enabled=typeof admin==='string'&&typeof chef==='string'
 }
 async fetch(request){
 try{
 const b=await request.json()
 if(!this.enabled&&b.action==='order')throw Error('Ordering paused')
 const value=this.api(b)
 if(!this.enabled&&b.action==='read')value.open=false
 return Response.json(value,{headers})
 }catch(e){
 const safe=/^(Ordering paused|Choose table|Menu changed|Check |Limit |Already |Please ask|Ticket already|Access denied)/
 return Response.json({error:safe.test(e.message)?e.message:'Unable to process request'},{status:400,headers})
 }
 }
}

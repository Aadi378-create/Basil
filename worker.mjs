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
 if(url.pathname==='/health')return Response.json({version:2,configured:[env.OWNER_KEY,env.CHEF_KEY].every(k=>typeof k==='string'&&/^[a-f0-9]{48,128}$/.test(k))&&env.OWNER_KEY!==env.CHEF_KEY},{headers})
 if(url.pathname==='/cards')return html(cards(url.origin,qr(url.origin+'/')))
 if(['/','/menu'].includes(url.pathname))return html(page)
 return new Response('Not found',{status:404})
 }
 if(request.method!=='POST'||url.pathname!=='/'||request.headers.get('origin')!==url.origin||request.headers.get('content-type')!=='application/json'||Number(request.headers.get('content-length')||Infinity)>16000)return new Response(null,{status:403})
 // Check the current deployment's secrets for each request, before routing to storage.
 const valid=k=>typeof k==='string'&&/^[a-f0-9]{48,128}$/.test(k)
 const enabled=valid(env.OWNER_KEY)&&valid(env.CHEF_KEY)&&env.OWNER_KEY!==env.CHEF_KEY
 const input=await request.json().catch(()=>null)
 if(!input||typeof input.auth!=='string')return Response.json({error:'Access denied'},{status:403,headers})
 const role=enabled&&input.auth===env.OWNER_KEY?'owner':enabled&&input.auth===env.CHEF_KEY?'chef':'guest'
 if(role==='guest'&&input.auth!=='basil-public-guest-00000000000000000')return Response.json({error:'Access denied'},{status:403,headers})
 if(role!=='guest')input.auth=role
 return env.SERVICE.getByName('basil').fetch(new Request(request.url,{method:'POST',body:JSON.stringify({...input,enabled})}))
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
 this.api=ctx.storage.transactionSync(()=>create(sql,all,run,'owner','chef'))
 }
 async fetch(request){
 try{
 const b=await request.json(),enabled=b.enabled===true
 if(!enabled&&b.action==='order')throw Error('Ordering paused')
 const value=this.api(b)
 if(!enabled&&b.action==='read')value.open=false
 return Response.json(value,{headers})
 }catch(e){
 const safe=/^(Ordering paused|Choose table|Menu changed|Check |Limit |Already |Please ask|Ticket already|Access denied)/
 return Response.json({error:safe.test(e.message)?e.message:'Unable to process request'},{status:400,headers})
 }
 }
}

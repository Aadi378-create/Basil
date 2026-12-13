const http=require('node:http'), crypto=require('node:crypto'), os=require('node:os')
const tour=process.argv.includes('--tour'),demo=tour||process.argv.includes('--demo')
const db=new (require('node:sqlite').DatabaseSync)(require('node:path').join(__dirname,demo?'demo.db':'basil.db'))
const port=tour?8791:demo?8788:8787, key=()=>crypto.randomBytes(18).toString('hex')
const all=(s,...p)=>db.prepare(s).all(...p), run=(s,...p)=>db.prepare(s).run(...p)
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY,v TEXT);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, token TEXT UNIQUE,t INTEGER,items TEXT,note TEXT,total INTEGER,state INTEGER DEFAULT 0,created INTEGER);
CREATE TABLE IF NOT EXISTS dishes(id INTEGER PRIMARY KEY,name TEXT,category TEXT,price INTEGER,veg INTEGER,available INTEGER DEFAULT 1);`)
function setting(k,v){
 run('INSERT OR IGNORE INTO settings VALUES(?,?)',k,v)
 return all('SELECT v FROM settings WHERE k=?',k)[0].v
}
const owner=setting('owner',key()), chef=setting('chef',key()), secret=setting('secret',key()),guest=setting('walkin',key())
const tables=Array.from({length:20},(_,i)=>crypto.createHmac('sha256',secret).update(String(i+1)).digest('hex').slice(0,32))
if(!all('SELECT id FROM dishes').length)for(const row of [
 [1,'Margherita','Pizza',299,1],[2,'Pesto & burrata','Pizza',449,1],[4,'Truffle fries','Sides',179,1],[5,'Garlic knots','Sides',149,1],[7,'Penne arrabbiata','Pasta',249,1],[9,'Peach iced tea','Drinks',119,1],[10,'Fresh lime soda','Drinks',89,1],[12,'Chocolate mousse','Dessert',159,1]
])run('INSERT INTO dishes(id,name,category,price,veg) VALUES(?,?,?,?,?)',...row)
const origins=['http://localhost:'+port,...Object.values(os.networkInterfaces()).flat().filter(x=>x.family==='IPv4'&&!x.internal).map(x=>'http://'+x.address+':'+port)]
const wifi=Object.entries(os.networkInterfaces()).find(([n,list])=>/^wi-?fi$|wireless lan|^wlan/i.test(n)&&list.some(a=>a.family==='IPv4'))?.[1].find(a=>a.family==='IPv4')
const lan=wifi?'http://'+wifi.address+':'+port:origins.find(x=>x.startsWith('http://192.168.')&&!x.endsWith('.1:'+port))
if(!setting('bundles','')){
 db.exec("BEGIN; INSERT OR IGNORE INTO dishes(id,name,category,price,veg) VALUES(13,'Margherita + truffle fries + lime soda','Combos',499,1),(15,'Pesto & burrata + chocolate mousse','Combos',549,1); UPDATE settings SET v='1' WHERE k='bundles'; COMMIT;")
}
const check=(ok,msg='Access denied')=>{if(!ok)throw new Error(msg)}
function quote(items,menu){
 check(Array.isArray(items)&&items.length&&items.length<=40,'Check your basket')
 let total=0
 const lines=items.map(({id,q,price})=>{
 const d=menu.find(x=>x.id===id)
 check(d?.available&&price===d.price,'Menu changed. Review your basket.')
 check(Number.isInteger(q)&&q>0&&q<=20,'Limit 20 per dish')
 total+=q*d.price
 return {id,q,name:d.name,price:d.price}
 })
 check(new Set(lines.map(x=>x.id)).size===lines.length,'Duplicate dish')
 return {lines,total}
}
function api(b){
 const admin=b.auth===owner, staff=admin||b.auth===chef,walk=b.auth===guest,t=walk?b.table:tables.indexOf(b.auth)+1
 check(staff||walk||t)
 if(walk&&b.action==='order')check([1,2,3,4].includes(t),'Choose table 1–4')
 const menu=all('SELECT * FROM dishes WHERE veg=1'), open=setting('open','1')==='1'
 if(b.action==='order'){
 check(t&&/^[a-f0-9]{32}$/.test(b.token)&&typeof b.note==='string'&&b.note.length<=200)
 const old=all('SELECT id FROM orders WHERE token=? AND t=?',b.token,t)[0]
 if(old)return old
 check(open,'Ordering paused')
 const {lines,total}=quote(b.items,menu)
 check(all('SELECT count(*) n FROM orders WHERE t=? AND state<3',t)[0].n<8,'Please ask your server for help')
 return {id:run('INSERT INTO orders(token,t,items,note,total,created) VALUES(?,?,?,?,?,?)',b.token,t,JSON.stringify(lines),b.note,total,Date.now()).lastInsertRowid}
 }
 if(b.action==='advance'){
 check(staff&&[0,1,2].includes(b.state))
 check(run('UPDATE orders SET state=state+1 WHERE id=? AND state=?',b.id,b.state).changes,'Already updated')
 return {}
 }
 if(b.action==='cancel'){
 check(admin)
 check(run('UPDATE orders SET state=4 WHERE id=? AND state<3',b.id).changes,'Ticket already closed')
 return {}
 }
 if(b.action==='pause'){check(admin);run("UPDATE settings SET v=? WHERE k='open'",b.open?'1':'0');return {}}
 if(b.action==='dish'){
 check(admin&&typeof b.name==='string'&&b.name.trim()&&b.name.length<=60&&typeof b.category==='string'&&b.category.trim()&&b.category.length<=30&&Number.isInteger(b.price)&&b.price>0&&b.price<=99999,'Check dish details')
 check(b.veg===true,'Check vegetarian ingredients before saving')
 const args=[b.name.trim(),b.category.trim(),b.price,+!!b.veg,+!!b.available]
 if(b.id)run('UPDATE dishes SET name=?,category=?,price=?,veg=?,available=? WHERE id=?',...args,b.id)
 else run('INSERT INTO dishes(name,category,price,veg,available) VALUES(?,?,?,?,?)',...args)
 return {}
 }
 check(b.action==='read')
 const orders=staff?all('SELECT * FROM orders WHERE state<3 OR created>? ORDER BY id DESC',Date.now()-86400000):walk?all('SELECT * FROM orders WHERE token=?',b.token||''):all('SELECT * FROM orders WHERE t=? AND token=?',t,b.token||'')
 if(walk)return {role:'Menu',walk:true,t:orders[0]?.t||-1,menu,open,orders:orders.map(({token,...x})=>({...x,items:JSON.parse(x.items)}))}
 return {role:admin?'Owner':staff?'Kitchen':'Menu',t,menu,open,orders:orders.map(({token,...x})=>({...x,items:JSON.parse(x.items)})),...(admin?{tables,origins,chef}:{})}
}
const serve=async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('X-Frame-Options','DENY')
 try{
 check(origins.includes('http://'+req.headers.host))
 if(req.method==='GET'&&/^\/(front|room)\.webp$/.test(req.url)){
 const path=require('node:path'),files=require('node:fs')
 const asset=path.join(__dirname,'public',req.url.slice(1))
 const packed=files.existsSync(asset)
 res.setHeader('Content-Type',packed?'image/webp':'image/png')
 return res.end(files.readFileSync(packed?asset:path.join(__dirname,'paintings',req.url.slice(1,-5)+'.png')))
 }
 if(req.method==='GET'&&tour&&req.socket.remoteAddress==='127.0.0.1'&&req.url==='/cards'){
 const target=(lan||origins[0])+'/#'+guest
 const src=await require('qrcode').toDataURL(target,{width:640,margin:4,errorCorrectionLevel:'M'})
 res.setHeader('Content-Type','text/html; charset=utf-8')
 return res.end(`<!doctype html><title>Basil | Table cards</title><style>@page{size:A4;margin:10mm}body{color:#163a31;text-align:center;font:16px system-ui}main{display:grid;grid-template-columns:1fr 1fr;gap:4mm;max-width:185mm;margin:auto}article{border:1px dashed #789;padding:6mm;break-inside:avoid}b{font:italic bold 32px Georgia}img{display:block;width:56mm;margin:auto}h2{margin:0;font:32px Georgia}button{padding:12px;margin:14px}@media print{header{display:none}body{margin:0}}</style><header>${lan||'No Wi-Fi address detected. Reconnect and restart.'} <button onclick="print()">Print / Save PDF</button></header><main>${[1,2,3,4].map(n=>'<article><b>Basil</b><div>Scan to order</div><img src="'+src+'"><h2>Table '+n+'</h2>Choose this number at checkout</article>').join('')}</main>`)
 }
 if(req.method==='GET'&&tour&&req.url==='/menu'){res.writeHead(302,{Location:'/#'+guest});return res.end()}
 if(req.method==='GET'&&demo&&req.socket.remoteAddress==='127.0.0.1'&&['/menu','/kitchen','/owner'].includes(req.url)){
 res.writeHead(302,{Location:'/#'+({'/menu':tables[0],'/kitchen':chef,'/owner':owner})[req.url]});return res.end()
 }
 if(req.method==='GET'&&req.url==='/'){
 res.setHeader('Content-Type','text/html; charset=utf-8')
 return res.end(page)
 }
 check(req.method==='POST'&&req.headers['content-type']==='application/json'&&req.headers.origin==='http://'+req.headers.host)
 let raw=''
 req.setEncoding('utf8')
 for await(const chunk of req){raw+=chunk;check(raw.length<16000)}
 const b=JSON.parse(raw)
 res.setHeader('Content-Type','application/json')
 if(b.action==='qr'){
 const qr=require('qrcode')
 check(b.auth===owner&&origins.includes(b.origin)&&tables.includes(b.code))
 return res.end(JSON.stringify({src:await qr.toDataURL(b.origin+'/#'+b.code,{width:400,margin:4})}))
 }
 res.end(JSON.stringify(api(b)))
 }catch(e){res.statusCode=400;res.end(JSON.stringify({error:e.code?'Request failed':e.message}))}
}
if(tour&&lan)http.createServer(serve).listen(port,new URL(lan).hostname)
http.createServer(serve).listen(port,demo?'127.0.0.1':'0.0.0.0',()=>{
 console.log('Basil | Keep this window open. Staff links are private.')
 for(const url of origins)console.log('Owner',url+'/#'+owner,'\nKitchen',url+'/#'+chef,'\nTable 1',url+'/#'+tables[0])
})
function client(){
function entrance(){
 const scene=document.createElement('div')
 scene.id='arrival'
 const deco=`<div id="terrace" role="img" aria-label="Candlelit table overlooking the Amalfi coast at sunset">
 <img src="/room.webp" alt=""><i></i><i></i></div>
 <div id="facade" role="img" aria-label="Basil Trattoria, with lemon trees and flowering vines at sunset">
 <img src="/front.webp" fetchpriority="high" alt="">
 <div class="hinge"><div id="leftDoor"></div><div id="rightDoor"></div></div>
 <b></b><b></b></div><div id="dusk"></div>`
 scene.innerHTML=`<style>
 #arrival{height:325svh;background:#fffbf4}
 #stage{height:100dvh;position:sticky;top:0;overflow:hidden;perspective:1200px;background:#102d28}
 #stage:before{content:"";position:absolute;inset:-30px;background:linear-gradient(#24150e77,#130b07aa),url(/front.webp) center/cover;filter:blur(23px);opacity:var(--outside,1)}
 #terrace,#facade{position:absolute;top:50%;left:50%;aspect-ratio:1.5;transform:translate(-50%,-50%);will-change:transform}
 #terrace img,#facade img{width:100%;height:100%;display:block}
 #facade img{clip-path:polygon(0 0,100% 0,100% 100%,0 100%,0 33.4%,36.85% 33.4%,36.85% 88.1%,63.15% 88.1%,63.15% 33.4%,0 33.4%)}
 .hinge{position:absolute;inset:33.3% 36.75% 11.8%;perspective:85vh}
 .hinge div{position:absolute;top:0;bottom:0;width:50.15%;background:url(/front.webp) no-repeat;background-size:752.46% 182.15%;backface-visibility:hidden}
 #leftDoor{left:0;transform-origin:left;background-position:42.38% 73.84%}
 #rightDoor{right:0;transform-origin:right;background-position:57.62% 73.84%}
 .hinge div:after{content:"";position:absolute;inset:0;background:#170e09;opacity:var(--shadow,0)}
 #facade b,#terrace i{position:absolute;top:42.7%;left:30.5%;width:13%;aspect-ratio:1;transform:translate(-50%,-50%);background:radial-gradient(#fff5ab99, #ff922333 34%,transparent 70%);mix-blend-mode:screen;animation:ember 3.7s ease-in-out infinite alternate}
 #facade b:last-child{left:69.5%;animation-delay:-2s}
 #terrace i{left:17.6%;top:39.7%;width:10%;animation-duration:1.3s}
 #terrace i:last-child{left:84%;animation-delay:-.8s}
 @keyframes ember{from{opacity:.33}to{opacity:.86}}
 #dusk{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 44%,transparent 45%,#210a0970),linear-gradient(transparent 80%,#170c09a8);opacity:var(--dusk,1)}
 #stage #hint{padding:9px 20px 6px;background:#10271edb;border:1px solid #ffe1a473;border-radius:32px;font-size:16px;bottom:3%}
 #stage #hint:after{width:7px;height:7px;margin:3px auto}
 #book .cover:before{content:"";position:absolute;inset:14px;border:1px solid #dfbb7159;border-radius:48% 48% 8px 8px / 22% 22% 8px 8px}
 @media(prefers-reduced-motion:reduce){#facade b,#terrace i{animation:none}}
 #stage:after{content:"";position:absolute;inset:0;background:#fffbf4;opacity:var(--fade,0);pointer-events:none}
 #book{width:min(42vw,29vh,280px);aspect-ratio:.705;position:absolute;left:50%;top:50%;transform-style:preserve-3d;box-shadow:0 24px 42px #240e0c66;border-radius:4px 15px 15px 4px;background:linear-gradient(90deg,#d2b582,#fff3d8 12%,#fffaee)}
 #book>*{position:absolute;inset:0;display:grid;align-content:center;justify-items:center;text-align:center}
 #book .leaf{transform-origin:left;transform:rotateY(var(--turn,0deg));transform-style:preserve-3d}
 #book .cover,#book .inside{position:absolute;inset:0;backface-visibility:hidden;display:grid;align-content:center;justify-items:center;border-radius:3px 12px 12px 3px}
 #book .cover{background:linear-gradient(102deg,#0a211d,#285545 16%,#12382e 85%);color:#ffe0a2;outline:1px solid #b79255;outline-offset:-9px;border-left:5px solid #102c25;box-shadow:inset 0 0 0 13px #172f260f}
 #book .inside{transform:rotateY(180deg);background:linear-gradient(90deg,#fff8e6 86%,#c9ad82);color:#973924}
 #book b{font:bold italic clamp(31px,7vw,64px) Georgia;letter-spacing:-2px}
 #book span{font:12px Georgia;letter-spacing:.32em;margin:9px 0}
 #book em{font:italic clamp(18px,3vw,30px) Georgia;padding:15px}
 #book .paper{font:italic clamp(15px,2.3vw,25px)/1.9 Georgia;color:#2c4735}
 #hint{position:absolute;bottom:4.5%;left:50%;transform:translateX(-50%);color:#fff2cd;text-align:center;font:italic 20px Georgia;white-space:nowrap;text-shadow:0 2px 7px #110b09}
 #hint:after{content:"";display:block;width:10px;height:10px;border:solid #ffdda0;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);margin:8px auto;animation:invite 2s ease-in-out infinite}
 @keyframes invite{50%{transform:translateY(5px) rotate(45deg)}}
 @media(prefers-reduced-motion:reduce){#hint:after{animation:none}}
 article[data-kind] i{float:right;margin-left:8px}article[data-kind] p small{color:#226645}article[data-kind] p{gap:5px;flex-wrap:wrap}
 body{background:#fffbf4}header b{color:#1d4c38}section{background:linear-gradient(115deg,#163c31,#2c5943)}article[data-kind]{border:1px solid #eae1d4;box-shadow:0 5px 22px #60412508;transition:transform .2s}article[data-kind=Combos]{background:linear-gradient(140deg,#fff4df,#ffe5ba)}
 article[data-kind] i{width:66px;height:66px}article[data-kind] h2{font-family:Georgia;line-height:1.22}article[data-kind] p{clear:both;padding-top:10px}article[data-kind] p small{background:#fff9;padding:5px;border-radius:8px}button.primary{background:#b34125;color:white}nav button{border-color:#e7ded0}nav{scrollbar-width:thin}@media(hover:hover){article[data-kind]:hover{transform:translateY(-3px)}}@media(max-width:560px){section button{white-space:normal;text-align:left}article[data-kind] i{width:54px;height:54px}}
 </style><div id="stage">${deco}<div id="book"><div class="paper">✦<br>Pizza<br>Pasta<br>Dolci</div><div class="leaf"><div class="inside"><em>Buon appetito!</em></div><div class="cover">✦<b>Basil</b><span>MENU</span></div></div></div><div id="hint">Scroll to step inside</div></div>`
 document.head.append(scene.querySelector('style'))
 document.body.prepend(scene)
 history.scrollRestoration='manual'
 scrollTo(0,0)
 const stage=$('stage'),book=$('book'),front=$('facade'),room=$('terrace')
 let width,height,fw,rw
 const ease=(x,a,b)=>{let t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
 let busy=false
 function paint(){
 busy=false
 if(!scene.isConnected)return
 const past=scrollY-scene.offsetHeight
 if(past>=-1){
  removeEventListener('scroll',queuePaint)
  removeEventListener('resize',fit)
  scene.remove()
  scrollTo({top:Math.max(0,past),behavior:'instant'})
  return
 }
 const p=scrollY/Math.max(1,scene.offsetHeight-stage.offsetHeight)
 const door=ease(p,.035,.29),zoom=ease(p,0,.48),inside=ease(p,.18,.61),up=ease(p,.55,.76),open=ease(p,.75,.92),end=ease(p,.92,1)
 const z=1+(Math.min(4.1,Math.max(2.6,width/fw*4.1))-1)*zoom*zoom
 front.style.transform='translate(-50%,-50%) scale('+z+') translateY('+(-10.7*zoom)+'%)'
 front.style.opacity=1-ease(p,.37,.47)
 stage.style.setProperty('--outside',1-ease(p,.1,.38))
 front.style.visibility=p>=.47?'hidden':'visible'
 $('leftDoor').style.transform='rotateY('+(89.9*door)+'deg)'
 $('rightDoor').style.transform='rotateY('+(-89.9*door)+'deg)'
 front.style.setProperty('--shadow',.53*door)
 room.style.transform='translate(-50%,-50%) scale('+(1+.02*inside)+')'
 room.style.opacity=ease(p,.025,.23)
 room.style.boxShadow='0 0 95px #0009'
 stage.style.setProperty('--dusk',1-.65*inside+.5*up)
 book.style.opacity=ease(p,.36,.47)
 book.style.transform='translate(-50%,-50%) translateY('+((height*(.294-.02*(1-inside)))*(1-up))+'px) scale('+(.7+.3*up+.08*end)+') translateX('+(50*open)+'%) rotateX('+(61*(1-up))+'deg) rotateZ('+(-6*(1-up))+'deg)'
 book.style.setProperty('--turn',-180*open+'deg')
 stage.style.setProperty('--fade',.08*end)
 $('hint').style.opacity=1-ease(p,.005,.09)
 }
 function fit(){
 width=stage.clientWidth;height=stage.clientHeight
 fw=1.5*height
 rw=1.5*height
 front.style.width=fw+'px'
 room.style.width=rw+'px'
 paint()
 }
 function queuePaint(){if(!busy){busy=true;requestAnimationFrame(paint)}}
 addEventListener('scroll',queuePaint,{passive:true})
 addEventListener('resize',fit);fit()
}
const theme=document.createElement('style')
theme.textContent='body{background:#fcfcfa;color:#172f26}header{padding-top:26px}main{padding-top:6px}section{display:flex;align-items:center;flex-wrap:wrap;gap:8px;background:#133f32;padding:14px 22px;border-radius:16px}section small{margin-right:auto;color:#e5efbc;letter-spacing:2px}section button{background:#ffffff12;color:white;border-color:#ffffff33;font-size:15px}article{border-radius:14px;padding:22px}article h2{font-weight:500;font-size:25px;letter-spacing:-.6px}nav{padding:24px 0}nav button{font-size:15px}nav button:last-child{margin-left:auto}#net{margin-left:auto;margin-right:16px;color:#477865}#role{background:#eff3eb;padding:7px 14px;border-radius:20px;font-size:14px}button{transition:background .15s}.outline{padding:8px 19px}article small{font-size:12px}article p{margin-top:20px}@media(max-width:640px){section{padding:14px}section button{font-size:14px;padding:7px 10px}section small{width:100%}#net{margin-right:0}article{padding:16px}nav{padding:14px 0}}'
document.head.append(theme)
const auth=location.hash.slice(1), $=id=>document.getElementById(id),money=x=>'₹'+x.toLocaleString('en-IN')
onhashchange=()=>location.reload()
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
let data,cat='',view='',sound,latest,stamp='',busy=false,timer
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
let local=JSON.parse(localStorage.getItem(auth)||'null')||{cart:{},token:random(),note:''}
function save(){localStorage.setItem(auth,JSON.stringify(local))}
function toast(s){if($('toast').showPopover)$('toast').showPopover();$('toast').textContent=s;clearTimeout(timer);timer=setTimeout(()=>{$('toast').textContent='';$('toast').hidePopover?.()},5500)}
async function call(action,body={}){
 const r=await fetch('/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({auth,action,...body}),signal:AbortSignal.timeout(8000)})
 const d=await r.json()
 if(d.error)throw Error(d.error)
 return d
}
function ping(){
 if(!sound)return
 const o=sound.createOscillator(),g=sound.createGain()
 o.frequency.value=740;g.gain.setValueAtTime(.22,sound.currentTime);g.gain.exponentialRampToValueAtTime(.001,sound.currentTime+.85)
 o.connect(g).connect(sound.destination);o.start();o.stop(sound.currentTime+.9)
}
const states=['Received','Preparing','Ready','Served','Cancelled']
async function sync(){
 try{
 const d=await call('read',{token:local.token})
 $('net').textContent='Connected'
 if(d.orders[0]&&latest!==undefined&&d.orders[0].id>latest&&!d.t){
 toast('New order · Table '+d.orders[0].t+' · '+money(d.orders[0].total));ping()
 }
 latest=Math.max(latest||0,d.orders[0]?.id||0)
 if(d.t&&d.orders.length){local.cart={};local.note='';save()}
 const next=JSON.stringify(d)
 data=d
 if(next!==stamp||!d.t&&view===''){stamp=next;render()}
 }catch(e){$('net').textContent=e.message==='Access denied'?'Scan your table code':'Offline · retrying'}
}
async function mutate(a,b){
 if(busy)return
 busy=true
 try{await call(a,b);$('modal').close();await sync()}
 catch(e){toast(e.message);await sync()}finally{busy=false}
}
const btn=(label,action,n='',cls='')=>'<button class="'+cls+'" data-act="'+action+'" data-n="'+n+'">'+label+'</button>'
const lines=o=>o.items.map(i=>'<p><b>'+i.q+' × '+esc(i.name)+'</b><span>'+money(i.price*i.q)+'</span></p>').join('')+(o.note?'<aside>'+esc(o.note)+'</aside>':'')
function render(){
 const {t,role,menu,orders,open}=data,admin=role==='Owner'
 $('role').textContent=t===-1?'Dine in':t?'Table '+String(t).padStart(2,'0'):role
 $('bar').innerHTML=''
 let html=''
 if(t){
 const o=orders[0]
 if(o){
 html='<article><small>TABLE '+t+' / ORDER #'+o.id+'</small><h1>'+states[o.state]+'</h1><progress max="4" value="'+(o.state===4?0:o.state+1)+'"></progress>'+lines(o)+'<h2>'+money(o.total)+'</h2>'+(o.state>=3?btn('Back to menu','again','','primary'):'Updates automatically · Pay at the counter')+'</article>'
 }else{
 const cats=[...new Set(menu.map(d=>d.category))].sort((a,b)=>Number(b==='Combos')-Number(a==='Combos'))
 if(!cats.includes(cat))cat=''
 const picks=menu.filter(x=>x.available&&x.category!=='Combos')
 const specials=[...new Set([picks[new Date().getDate()%picks.length],picks[(new Date().getDate()+4)%picks.length]])].filter(Boolean)
 html=(specials.length?'<section><small>TODAY’S SPECIALS</small>'+specials.map(x=>btn(esc(x.name)+' · '+money(x.price)+' ＋','plus',x.id)).join('')+'</section>':'')+(!open?'<aside>Ordering is paused</aside>':'')+'<nav>'+['',...cats].map((c,i)=>btn(esc(c||'All dishes'),'cat',i,c===cat?'active':'')).join('')+'</nav><div class="grid">'
 let count=0,total=0
 for(const d of menu){
 const q=local.cart[d.id]||0
 count+=q;total+=q*d.price
 if(cat&&cat!==d.category)continue
 html+='<article><small class="green">● VEG · '+esc(d.category)+'</small><h2>'+esc(d.name)+'</h2><p><strong>'+money(d.price)+'</strong><span>'+(!d.available&&!q?'Sold out':q?btn('−','minus',d.id)+' '+q+' '+btn('+','plus',d.id):btn('Add +','plus',d.id,'outline'))+'</span></p></article>'
 }
 html+='</div>'
 if(count)$('bar').innerHTML=btn('Review basket ('+count+') &nbsp; · &nbsp; '+money(total),'basket','','primary')
 }
 }else{
 html='<nav>'+btn('Tickets','tickets','',!view?'active':'')+btn('History','history','',view==='history'?'active':'')+(admin?btn('Menu','menu','',view==='menu'?'active':'')+btn('Table QR','codes')+btn(open?'Pause orders':'Resume orders','pause'):'')+btn(sound?'Mute':'Enable chime','sound')+'</nav>'
 if(view==='menu')html+=btn('New dish','edit',0,'primary')+menu.map(d=>'<p>'+esc(d.name)+' · '+money(d.price)+btn(d.available?'Edit':'Sold out · Edit','edit',d.id)+'</p>').join('')
 else{
 const list=orders.filter(o=>view?o.state>=3:o.state<3)
 if(!view)list.reverse()
 html+='<h2>'+(view?'Closed · last 24 hours':'Open tickets')+' ('+list.length+')</h2>'+(admin?'<p>Served value · orders placed in last 24h <b>'+money(orders.filter(o=>o.state===3).reduce((s,o)=>s+o.total,0))+'</b></p>':'')+'<div class="grid">'+list.map(o=>{
 const min=Math.max(0,Math.floor((Date.now()-o.created)/60000))
 return '<article><small class="'+(min>=15&&!view?'red':'green')+'">#'+o.id+' · '+states[o.state]+' · '+(view?new Date(o.created).toLocaleTimeString():min+' min')+'</small><h2>Table '+o.t+'</h2>'+lines(o)+'<p><b>'+money(o.total)+'</b>'+(admin&&!view?btn('Cancel','cancel',o.id):'')+'</p>'+(!view?btn(['Start cooking','Mark ready','Mark served'][o.state],'advance',o.id,'primary'):'')+'</article>'
 }).join('')+'</div>'+(!list.length?'No tickets here yet.':'')
 }
 }
 $('main').innerHTML=html
 if(t&&!orders.length){
 const grid=$('main').querySelector('.grid')
 const list=menu.filter(d=>(!cat||cat===d.category))
 const plate='<circle cx="40" cy="40" r="37" fill="#fffdf1" stroke="#dfc99e" stroke-width="2"/><circle cx="40" cy="40" r="31" fill="none" stroke="#50715c"/>'
 const pie='<circle cx="40" cy="40" r="27" fill="#e8a259"/><circle cx="40" cy="40" r="23" fill="#c34c28"/>'+[0,72,144,216,288].map(r=>'<g transform="rotate('+r+' 40 40)"><circle cx="40" cy="26" r="7" fill="#fff1bd"/><ellipse cx="48" cy="31" rx="3" ry="6" fill="#36683c"/></g>').join('')
 const glass='<path d="M23 20h34l-5 47H28Z" fill="#ef9a36" stroke="#a95730" stroke-width="2"/><path d="M40 52L53 8h14" fill="none" stroke="#26513d" stroke-width="4"/><circle cx="27" cy="21" r="12" fill="#fff59e" stroke="#659448" stroke-width="4"/>'
 const icons={Pizza:pie,Combos:pie+'<g transform="translate(38 31) scale(.6)">'+glass+'</g>',Drinks:glass,Dessert:'<path d="M16 38l33-18 14 16v20H16Z" fill="#783525"/><path d="M16 39l33-19 14 16Z" fill="#d99669"/><path d="M16 47h47" stroke="#ffe1ab" stroke-width="5"/><circle cx="44" cy="24" r="6" fill="#d4382a"/>',Sides:'<path d="M21 34l-3-13 9-3 3 14 1-17 9 1 3 18 6-17 8 3-4 15 9-9 4 7-8 18H24Z" fill="#ecac37"/><path d="M17 32h46l-7 30H24Z" fill="#c94d30"/>',Pasta:[0,42,85,132].map(r=>'<ellipse transform="rotate('+r+' 40 40)" cx="40" cy="40" rx="23" ry="12" fill="none" stroke="#e79735" stroke-width="6"/>').join('')+'<circle cx="40" cy="40" r="9" fill="#ba452b"/>'}
 Array.from(grid.children).forEach((el,i)=>{
 const item=list[i]
 el.dataset.kind=item.category
 el.querySelector('small').insertAdjacentHTML('beforebegin','<i aria-hidden="true"><svg viewBox="0 0 80 80">'+plate+(Object.hasOwn(icons,item.category)?icons[item.category]:pie)+'</svg></i>')
 if(item.category==='Combos'&&[13,15].includes(item.id)){
 const parts=item.id===13?[1,4,10]:[2,12]
 const amount=parts.reduce((s,id)=>s+menu.find(d=>d.id===id)?.price,0)-item.price
 if(amount>0)el.querySelector('strong').insertAdjacentHTML('afterend','<small>Save '+money(amount)+'</small>')
 }
 })
 if(!cat)Array.from(grid.children).filter(el=>el.dataset.kind==='Combos').reverse().forEach(el=>grid.prepend(el))
 }
}
function show(s){
 $('modal').innerHTML=btn('Close','close','','close')+s
 $('modal').showModal()
}
let draft
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-act]');if(!b||busy)return
 const a=b.dataset.act,n=+b.dataset.n,{menu,orders}=data,d=menu.find(x=>x.id===n)
 if(a==='close')return $('modal').close()
 if(a==='cat')cat=['',...[...new Set(menu.map(x=>x.category))].sort((a,b)=>Number(b==='Combos')-Number(a==='Combos'))][n]

 if(a==='plus'||a==='minus'){
 if(a==='plus'&&!d.available)return toast('Sold out')
 local.cart[n]=Math.min(20,Math.max(0,(local.cart[n]||0)+(a==='plus'?1:-1)));save()
 }
 if(a==='again'){local.token=random();save();stamp='';return sync()}
 if(a==='basket'){
 draft=menu.filter(x=>local.cart[x.id]).map(x=>({...x,q:local.cart[x.id]}))
 if(draft.some(x=>!x.available))return toast('Remove sold-out dishes first')
 show((data.walk?'<h2>Your order</h2><label>Which table are you at?<select id="table" required><option value="">Choose your table</option>'+[1,2,3,4].map(i=>'<option value="'+i+'">Table '+i+'</option>').join('')+'</select></label>':'<h2>Table '+data.t+'</h2>')+lines({items:draft})+'<label>Kitchen notes<textarea maxlength="200" id="notes" placeholder="No onions, extra spicy…">'+esc(local.note)+'</textarea></label>'+btn('Place order · '+money(draft.reduce((s,x)=>s+x.price*x.q,0)),'order','','primary'))
 $('notes').oninput=e=>{local.note=e.target.value;save()}
 return
 }
 if(a==='order'){
 if(data.walk&&!$('table').reportValidity())return
 return mutate('order',{table:Number($('table')?.value),items:draft.map(({id,q,price})=>({id,q,price})),note:local.note,token:local.token})
 }
 if(a==='advance')return mutate(a,{id:n,state:orders.find(x=>x.id===n).state})
 if(a==='cancel'&&confirm('Cancel order #'+n+'?'))return mutate(a,{id:n})
 if(a==='pause')return mutate(a,{open:!data.open})
 if(a==='sound'){if(sound){sound.close();sound=null}else{sound=new AudioContext();sound.resume();ping()}}
 if(['tickets','history','menu'].includes(a))view=a==='tickets'?'':a
 if(a==='edit'){
 show('<h2>Dish details</h2>'+['name','category','price'].map(k=>'<label>'+k+'<input id="'+k+'" value="'+esc(d?.[k]??'')+'"></label>').join('')+'<label><input type="checkbox" id="v" '+(d?.veg?'checked':'')+'> Confirm vegetarian ingredients</label><label><input type="checkbox" id="av" '+(!d||d.available?'checked':'')+'> Available</label>'+btn('Save dish','save',n,'primary'));return
 }
 if(a==='save')return mutate('dish',{id:n,name:$('name').value,category:$('category').value,price:Number($('price').value),veg:$('v').checked,available:$('av').checked})
 if(a==='codes'&&(location.port==='8791'||location.protocol==='https:'))return window.open('/cards','_blank')
 if(a==='codes'){
 show('<h2>Table cards</h2>Choose the laptop Wi-Fi address<select id="origin">'+data.origins.slice(1).map(x=>'<option>'+x+'</option>').join('')+'</select>'+btn('Generate cards','generate')+'<div id="cards"></div>');return
 }
 if(a==='generate'){
 const origin=$('origin').value
 if(!origin)return toast('Connect laptop to Wi-Fi')
 const cards=$('cards');cards.innerHTML=''
 b.disabled=true
 try{
 for(const [i,code] of data.tables.entries()){
 const {src}=await call('qr',{origin,code})
 cards.insertAdjacentHTML('beforeend','<article><b>Basil · Table '+(i+1)+'</b><img src="'+src+'">Scan to order</article>')
 }
 cards.insertAdjacentHTML('beforebegin',btn('Print cards','print'))
 }catch(e){toast(e.message)}finally{b.disabled=false}
 return
 }
 if(a==='print')window.print()
 render()
})
 if((location.port==='8791'||location.protocol==='https:')&&auth.length===36){
 const first=awaitFirst()
 async function awaitFirst(){await sync();if(data?.walk)entrance()}
 }
 if(auth){sync();setInterval(()=>{if(!busy)sync()},2000)}
else $('net').textContent='Scan your table code'
}
const page=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Basil · Table service</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f8f8f3;color:#14392d;font:16px/1.45 system-ui}header,main{max-width:1080px;margin:auto;padding:18px}header,p{display:flex;align-items:center;justify-content:space-between;gap:8px}header b{font:bold italic 36px Georgia;letter-spacing:-2px}small,#net{font-size:13px;font-weight:650;letter-spacing:.05em}section{background:radial-gradient(circle at 94% 0,#ffa277 0 13%,transparent 13.2%),radial-gradient(circle at 101% 90%,#668851 0 18%,transparent 18.2%),#123f31;color:white;padding:34px 6%;border-radius:24px}section div{max-width:72%}h1,h2{font-family:Georgia;margin:10px 0;line-height:1.1}h1{font-size:clamp(36px,6vw,68px);letter-spacing:-.04em}nav{display:flex;gap:8px;overflow:auto;padding:20px 0}button,select,input,textarea{font:inherit;border:1px solid #d5dfd6;border-radius:24px;padding:10px 15px;background:white;color:inherit}button{cursor:pointer;font-weight:600;white-space:nowrap}button:hover,.active,.primary{background:#164c38;color:white}.primary,textarea,select,input:not([type=checkbox]),progress{width:100%;margin:10px 0}textarea,input:not([type=checkbox]){border-radius:12px;display:block}label{display:block;margin:12px 0}.outline{border-color:#24634c}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px}article,dialog{background:white;border:1px solid #e1e5da;border-radius:20px;padding:20px;overflow-wrap:anywhere;color:inherit}article p:last-child{margin-bottom:0}.green{color:#237349}.red{color:#af3926}aside,#toast:not(:empty){background:#ffe1ad;color:#512b16;padding:12px;border-radius:12px}dialog{width:min(94%,520px)}dialog::backdrop{background:#001b1899}.close{float:right}main{padding-bottom:110px}#bar,#toast{position:fixed;bottom:8px;left:50%;transform:translateX(-50%);width:min(92%,480px);text-align:center}#toast{inset:auto auto 88px 50%;margin:0;border:0;bottom:88px;pointer-events:none}#cards{display:grid;grid-template-columns:1fr 1fr;text-align:center}img{width:100%;display:block}#cards article{break-inside:avoid}
@media print{body>*:not(dialog),dialog>*:not(#cards){display:none!important}dialog:modal{position:static;display:block;overflow:visible;width:100%;max-height:none;max-width:none;border:none}dialog::backdrop{background:white}#cards{grid-template-columns:repeat(2,1fr)}#cards img{width:46mm;margin:auto}}
</style><header><b>Basil</b><span id="net">Connecting…</span><strong id="role"></strong></header><main id="main">Use a table QR or private staff link to begin.</main><div id="bar"></div><dialog id="modal"></dialog><div id="toast" role="status" popover="manual"></div><script>(${client.toString()})()</script></html>`
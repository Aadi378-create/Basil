// Share the local client and validated operations without shipping the Node server.
const fs=require('node:fs')
const src=fs.readFileSync('Basil.cjs','utf8').replaceAll('\r','')
function part(a,b){
 const i=src.indexOf(a),j=src.indexOf(b,i+1)
 if(i<0||j<0)throw Error('Source section missing: '+a)
 return src.slice(i,j)
}
const html=new Function(src.slice(src.indexOf('function client()'))+'\nreturn page')()
 .replace('const auth=location.hash.slice(1),',"const auth=location.hash.slice(1)||'basil-public-guest-00000000000000000',")
 .replace("location.port==='8791'||location.protocol==='https:'","true")
 .replace("location.port==='8791'||location.protocol==='https:'","true")
 .replace("auth.length===36","auth.startsWith('basil-public-guest-')")
 .replace("if(!busy)sync()},2000","if(!busy&&!document.hidden)sync()},4000")
 .replace("if(a==='again'){","if(a==='again'){scrollTo(0,0);")
const schema=part('CREATE TABLE',';\x60)')+';'
const service=part('function setting','const owner=')+part("if(!all('SELECT id","const origins=")+part("if(!setting('bundles'",'const serve=')
 .replace('BEGIN; ','').replace(' COMMIT;','')
 .replace('tables.indexOf(b.auth)+1','0')
 .replace('...(admin?{tables,origins,chef}:{})','')
const cards=part('<!doctype html><title>Basil','\x60)')
fs.mkdirSync('generated',{recursive:true})
fs.writeFileSync('generated/menu.html',html)
fs.writeFileSync('generated/core.mjs','export function create(db,all,run,owner,chef){\nconst guest="basil-public-guest-00000000000000000";db.exec('+JSON.stringify(schema)+');\n'+service+'\nreturn api}\nexport function cards(lan,src){return \x60'+cards+'\x60}')

async function renderArtwork(){
 let sharp
 try {sharp=require('sharp')} catch {
  require('node:child_process').execSync('npm install --prefix .art-tools --no-audit --no-fund --no-save sharp@0.34.5',{stdio:'inherit'})
  sharp=require('./.art-tools/node_modules/sharp')
 }
 fs.mkdirSync('public',{recursive:true})
 for(const name of ['front','room']){
  await sharp('paintings/'+name+'.png').webp({quality:87,effort:5}).toFile('public/'+name+'.webp')
 }
}
renderArtwork().catch(error=>{console.error(error);process.exitCode=1})

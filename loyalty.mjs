function walletUrl(raw) {
  if (typeof raw !== 'string' || raw.length > 12288) return ''
  try {
    const url = new URL(raw)
    if (url.origin !== 'https://pay.google.com' || url.username || url.password || url.search || url.hash ||
        !/^\/gp\/v\/save\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(url.pathname)) return ''
    return url.href
  } catch { return '' }
}
const esc = s => s.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
const css = 'html{background:#f8f4e8;color:#18382c;font:16px/1.55 system-ui,sans-serif}*{box-sizing:border-box}body{margin:0}main{max-width:34rem;margin:auto;padding:clamp(1.2rem,6vw,3rem)}header{background:#173a2d;color:#fff9e9;border-radius:1.4rem;padding:clamp(1.3rem,5vw,2rem)}h1{font:normal clamp(2.25rem,9vw,3.5rem)/1.1 Georgia,serif;margin:.6rem 0}h2{font-size:1.1rem}header b{font-size:.78rem;letter-spacing:.15em;text-transform:uppercase}a{color:#18382c}a:focus-visible,button:focus-visible{outline:3px solid #914a28;outline-offset:4px}.button,button{display:inline-block;border:1px solid #748a78;border-radius:.65rem;padding:.7rem 1rem;background:white;color:#18382c;font:inherit;font-weight:700}.actions{margin:1.4rem 0}.hint{color:#405b4e}img{display:block;width:min(13rem,100%);margin:1rem auto}.stand{text-align:center}.url{overflow-wrap:anywhere}.card-input{display:block;width:100%;max-width:100%;padding:.65rem;margin:.4rem 0;border:1px solid #748a78;border-radius:.5rem;font:inherit}.card-input[hidden]{display:none}#card-count{font-size:2rem}#card-status{overflow-wrap:anywhere}details{margin:1rem 0}@media print{.no-print{display:none}html,header{background:white;color:#111}header{border:1px solid #999}}'
const cardScript = `(() => {
 const $ = (id) => document.getElementById(id)
 const key = 'basil:club-card:v1', slipKey = 'basil:club-slips:v1'
 const valid = (v) => /^[a-f0-9]{64}$/.test(v || '')
 const read = () => { try { return localStorage.getItem(key) } catch { return null } }
 const status = $('card-status'), count = $('card-count'), recovery = $('recovery'), restore = $('restore')
 const current = () => { const t = read(); return valid(t) ? t : '' }
 function pendingSlips() {
   try { return Object.entries(JSON.parse(localStorage.getItem(slipKey) || '{}')).filter(([sid, member]) =>
     /^[a-f0-9]{48}$/.test(sid) && typeof member === 'string' && /^[a-f0-9]{32}$/.test(member)) } catch { return [] }
 }
 async function rewardRequest(card) {
   const result = await fetch('/', {method:'POST', headers:{'Content-Type':'application/json'},
     body:JSON.stringify({auth:'basil-public-guest-00000000000000000',action:'clubRewardCode', card}), cache:'no-store',
     signal:AbortSignal.timeout(10000)})
   const data = await result.json()
   if (!result.ok || !/^[a-f0-9]{12}$/.test(data.code) || !Number.isFinite(data.expires)) throw Error(data.error || 'Could not get a code. Try again.')
   return data
 }
 async function checkCard(card, slip) {
   const response = await fetch('/', {method:'POST', headers:{'Content-Type':'application/json'},
     body:JSON.stringify({auth:'basil-public-guest-00000000000000000', action:slip ? 'clubClaim' : 'clubRead', card, ...(slip ? {sid:slip[0], member:slip[1]} : {})}), cache:'no-store',
     signal:AbortSignal.timeout(10000)})
   const data = await response.json()
   if (!response.ok || !Number.isSafeInteger(data.stamps) || data.stamps < 0) throw Error('Could not check the card. Try again.')
   return data
 }
 function display(stamps) {
   count.hidden=false; count.textContent = stamps + (stamps === 1 ? ' stamp' : ' stamps')
   status.textContent=stamps ? 'Earned from eligible, verified visits.' : 'No stamps yet. Claim your first eligible visit from your paid receipt.'
   recovery.hidden=stamps===0
   $('reward-progress').value=Math.min(stamps,7)
   $('reward-status').textContent=stamps>=7 ? 'One free drink ready. Ask the counter which drinks qualify.' :
     stamps+' of 7 stamps. '+(7-stamps)+' more for a free drink.'
   $('reward-open').hidden=stamps<7
   if(stamps<7) $('reward-code').hidden=true
 }
 async function refresh() {
   const card = current()
   $('claim-saved').hidden = pendingSlips().length === 0
   $('reward-code').hidden=true
   $('reward-open').hidden=true
   $('reward-progress').value=0
   $('reward-status').textContent='Collect 7 stamps for one free drink.'
   $('my-code').hidden=true; $('my-code').value=''
   if (!card) {
     count.hidden=true;recovery.hidden=true
     status.textContent='No card on this browser yet. After a qualifying paid visit, the table host can claim from the receipt.'
     return
   }
   try { display((await checkCard(card)).stamps) } catch (error) { count.hidden=true;recovery.hidden=true;status.textContent=error.message }
 }
 $('reward-open').onclick=async()=> {
   const card=current(), button=$('reward-open'), code=$('reward-code')
   if(!card)return
   button.disabled=true;code.hidden=true
   try {
     const result=await rewardRequest(card)
     if(current()!==card)return
     code.textContent='Show the counter: '+result.code.match(/.{1,4}/g).join('-').toUpperCase()
     code.hidden=false
     $('reward-status').textContent='Code expires in 5 minutes. Stamps are only used when staff confirms.'
   } catch(error){$('reward-status').textContent=error.message}
   finally{button.disabled=false}
 }
 recovery.onclick=()=>{
   const input=$('my-code')
   if(!input.hidden){ input.hidden=true;input.value='';return }
   input.hidden=false;input.value=current();input.focus();input.select()
   status.textContent='This private code unlocks your card. Keep it somewhere safe and do not share it.'
 }
 restore.onsubmit=async event=>{
   event.preventDefault();const card=$('restore-code').value.trim().toLowerCase()
   if(!valid(card)){status.textContent='Enter the full 64-character recovery code.';return}
   if(current() && current()!==card && !window.confirm('Restore this card on this browser? Save and retain the current card’s recovery code first.'))return
   const button=restore.querySelector('button');button.disabled=true
   try {
     const {stamps}=await checkCard(card)
     if(!stamps){status.textContent='That recovery code does not identify a stamp card with any earned stamps.';return}
     localStorage.setItem(key,card)
     if(localStorage.getItem(key)!==card)throw Error('Browser storage is unavailable. The card was not restored.')
     $('restore-code').value='';await refresh()
   } catch(error){status.textContent=error.message||'Could not restore the card.'}
   finally{button.disabled=false}
 }
 $('claim-saved').onclick=async()=> {
   const button=$('claim-saved'), slips=pendingSlips()
   if (!slips.length) return
   const card=current() || Array.from(crypto.getRandomValues(new Uint8Array(32)), (n)=>n.toString(16).padStart(2,'0')).join('')
   try {
     localStorage.setItem(key,card)
     if (localStorage.getItem(key)!==card) throw Error()
   } catch { status.textContent='Allow browser storage before claiming stamps.';return }
   button.disabled=true
   let added=0,failed=false
   try {
     for (const slip of slips) {
       try {
         const result=await checkCard(card,slip)
         added+=Number.isSafeInteger(result.added) ? result.added : 0
         const store=JSON.parse(localStorage.getItem(slipKey) || '{}')
         store[slip[0]]=true
         localStorage.setItem(slipKey,JSON.stringify(store))
       } catch { failed=true;break }
     }
     await refresh()
     status.textContent=(added ? added+(added===1 ? ' stamp added.' : ' stamps added.') : 'No additional stamps.')+
       (failed ? ' Some visits could not be claimed. Try again, or use the original paid receipt.' : '')
   } finally { button.disabled=false }
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
 refresh()
})();`
export function loyaltyPage({env, origin, stand, qr}) {
  const google = walletUrl(env.BASIL_GOOGLE_WALLET_URL)
  const target = origin + '/loyalty'
  const header = greeting => '<header><b>Basil Trattoria</b><h1>Basil Club</h1><p>'+greeting+'</p></header>'
  const join = header('For your next visit.')+
    (google ? '<div class="actions"><a class="button" rel="noreferrer" href="'+esc(google)+'">Add to Google Wallet</a></div><p class="hint">On supported Android phones, Google Wallet may remind you nearby if you allow Wallet notifications and precise background location.</p>' : '')+
    '<section><h2>My stamp card</h2><strong id="card-count" hidden></strong><p id="card-status" role="status">Checking this browser for your card…</p>'+
    '<section aria-label="Free drink reward"><h3>7 stamps = one free drink</h3><progress id="reward-progress" max="7" value="0" aria-label="Stamps towards a free drink"></progress><p id="reward-status" role="status">Collect 7 stamps for one free drink.</p><button id="reward-open" type="button" hidden>Show a reward code</button><p><strong id="reward-code" hidden></strong></p></section>'+
    '<button id="claim-saved" type="button" hidden>Claim saved paid visits</button> <button id="recovery" type="button" hidden>Show / hide recovery code</button><input id="my-code" class="card-input" aria-label="Private recovery code" readonly hidden autocomplete="off">'+
    '<details><summary>Restore a card on this browser</summary><form id="restore"><label>Private recovery code<input id="restore-code" class="card-input" type="password" maxlength="64" autocomplete="off" spellcheck="false" required></label><button>Restore card</button></form></details>'+
    '<p>Bookmark this page to return without downloading an app. Keep your private recovery code if you change devices or clear browser data.</p>'+
    '<p class="hint">Stamp counts are shown on this browser card, not on the optional Google Wallet card. The counter confirms which drink qualifies. Unused stamps stay on your card after redemption.</p></section>'+
    '<p class="hint">Basil doesn’t request your location or sign you up for texts or emails on this page.</p><a href="/">Back to the menu</a><script>'+cardScript+'</script>'
  const sign = header('Tap or scan to keep the Basil Club card.')+
    '<img src="'+qr(target)+'" alt="QR code for Basil Club"><a class="url" href="'+esc(target)+'">'+esc(target)+'</a>'+
    '<div class="no-print"><p>Write the URL above to the NFC stand as an NDEF URL record. Test the tap and QR before printing.</p><button type="button" onclick="print()">Print counter sign</button> <a href="/cards">Back to table cards</a></div>'
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Basil Club'+(stand?' · Counter sign':'')+'</title><style>'+css+'</style></head><body><main'+(stand?' class="stand"':'')+'>'+
    (stand?sign:join)+'</main></body></html>'
}
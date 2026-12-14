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
const css = 'html{background:#f8f4e8;color:#18382c;font:16px/1.55 system-ui,sans-serif}*{box-sizing:border-box}body{margin:0}main{max-width:34rem;margin:auto;padding:clamp(1.2rem,6vw,3rem)}header{background:#173a2d;color:#fff9e9;border-radius:1.4rem;padding:clamp(1.3rem,5vw,2rem)}h1{font:normal clamp(2.25rem,9vw,3.5rem)/1.1 Georgia,serif;margin:.6rem 0}h2{font-size:1.1rem}header b{font-size:.78rem;letter-spacing:.15em;text-transform:uppercase}a{color:#18382c}a:focus-visible,button:focus-visible{outline:3px solid #914a28;outline-offset:4px}.button,button{display:inline-block;border:1px solid #748a78;border-radius:.65rem;padding:.7rem 1rem;background:white;color:#18382c;font:inherit;font-weight:700}.actions{margin:1.4rem 0}.hint{color:#405b4e}img{display:block;width:min(13rem,100%);margin:1rem auto}.stand{text-align:center}.url{overflow-wrap:anywhere}details{margin:1rem 0}@media print{.no-print{display:none}html,header{background:white;color:#111}header{border:1px solid #999}}'
export function loyaltyPage({env, origin, stand, qr}) {
  const google = walletUrl(env.BASIL_GOOGLE_WALLET_URL)
  const target = origin + '/loyalty'
  const header = greeting => '<header><b>Basil Trattoria</b><h1>Basil Club</h1><p>'+greeting+'</p></header>'
  const join = header('For your next visit.')+
    (google ? '<div class="actions"><a class="button" rel="noreferrer" href="'+esc(google)+'">Add to Google Wallet</a></div><p class="hint">On supported Android phones, Google Wallet may remind you nearby if you allow Wallet notifications and precise background location.</p>' : '')+
    '<section><h2>Keep the card in your browser</h2><p>No Wallet app needed. Bookmark this page to find Basil Club again.</p>'+
    '<details><summary>How to keep it handy</summary><p>On Chrome for Android, open the menu and tap the bookmark star. On iPhone, tap Share in Safari, then Add Bookmark.</p></details></section>'+
    '<p class="hint">Basil doesn’t request your location or sign you up for texts or emails on this page.</p><a href="/">Back to the menu</a>'
  const sign = header('Tap or scan to keep the Basil Club card.')+
    '<img src="'+qr(target)+'" alt="QR code for Basil Club"><a class="url" href="'+esc(target)+'">'+esc(target)+'</a>'+
    '<div class="no-print"><p>Write the URL above to the NFC stand as an NDEF URL record. Test the tap and QR before printing.</p><button type="button" onclick="print()">Print counter sign</button> <a href="/cards">Back to table cards</a></div>'
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Basil Club'+(stand?' · Counter sign':'')+'</title><style>'+css+'</style></head><body><main'+(stand?' class="stand"':'')+'>'+
    (stand?sign:join)+'</main></body></html>'
}
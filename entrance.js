function entrance() {
  const hour = +new Date().toLocaleTimeString('en-GB', {
    hour: '2-digit',
    timeZone: 'Asia/Kolkata',
    hourCycle: 'h23',
  })
  const night = hour >= 20 || hour < 6,
    morning = hour >= 6 && hour < 16
  const custom = data.profile.name !== 'Basil'
  const scene = document.createElement('div')
  scene.id = 'arrival'
  const deco = `<div id="terrace" role="img" aria-label="Candlelit table overlooking the Amalfi coast at sunset">
 <img src="/room.webp" alt=""><i></i><i></i></div>
 <div id="facade" role="img" aria-label="Basil Trattoria, with lemon trees and flowering vines at sunset">
 <img src="/front.webp" fetchpriority="high" alt="">
 <div class="hinge"><div id="leftDoor"></div><div id="rightDoor"></div></div>
 <b></b><b></b>${custom ? '<div class="sign">' + esc(data.profile.name) + '</div>' : ''}</div><div id="dusk"></div>`
  scene.innerHTML = `<style>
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
 </style><div id="stage">${deco}<div id="book"><div class="paper">✦<br>Pizza<br>Pasta<br>Dolci</div><div class="leaf"><div class="inside"><em>Buon appetito!</em></div><div class="cover">✦<b style="font-size:${custom ? 'clamp(14px,3vw,25px)' : ''};overflow-wrap:anywhere;max-width:85%">${esc(data.profile.name)}</b><span>MENU</span></div></div></div><div id="hint">Scroll to step inside</div></div>`
  document.head.append(scene.querySelector('style'))
  scene.className = night ? 'night' : morning ? 'day' : 'sunset'
  document.body.prepend(scene)
  history.scrollRestoration = 'manual'
  scrollTo(0, 0)
  const stage = $('stage'),
    book = $('book'),
    front = $('facade'),
    room = $('terrace')
  let width, height, fw, rw
  const ease = (x, a, b) => {
    let t = Math.max(0, Math.min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  let busy = false
  function paint() {
    busy = false
    if (!scene.isConnected) return
    const past = scrollY - scene.offsetHeight
    if (past >= -1) {
      removeEventListener('scroll', queuePaint)
      removeEventListener('resize', fit)
      scene.remove()
      document.body.classList.add('seated')
      scrollTo({ top: Math.max(0, past), behavior: 'instant' })
      return
    }
    const p = scrollY / Math.max(1, scene.offsetHeight - stage.offsetHeight)
    const door = ease(p, 0.035, 0.29),
      zoom = ease(p, 0, 0.48),
      inside = ease(p, 0.18, 0.61),
      up = ease(p, 0.55, 0.76),
      open = ease(p, 0.75, 0.92),
      end = ease(p, 0.92, 1)
    const z = 1 + (Math.min(4.1, Math.max(2.6, (width / fw) * 4.1)) - 1) * zoom * zoom
    front.style.transform = 'translate(-50%,-50%) scale(' + z + ') translateY(' + -10.7 * zoom + '%)'
    front.style.opacity = 1 - ease(p, 0.37, 0.47)
    stage.style.setProperty('--outside', 1 - ease(p, 0.1, 0.38))
    front.style.visibility = p >= 0.47 ? 'hidden' : 'visible'
    $('leftDoor').style.transform = 'rotateY(' + 89.9 * door + 'deg)'
    $('rightDoor').style.transform = 'rotateY(' + -89.9 * door + 'deg)'
    front.style.setProperty('--shadow', 0.53 * door)
    room.style.transform = 'translate(-50%,-50%) scale(' + (1 + 0.02 * inside) + ')'
    room.style.opacity = ease(p, 0.025, 0.23)
    room.style.boxShadow = '0 0 95px #0009'
    stage.style.setProperty('--dusk', 1 - 0.65 * inside + 0.5 * up)
    book.style.opacity = ease(p, 0.36, 0.47)
    book.style.transform =
      'translate(-50%,-50%) translateY(' +
      height * (0.294 - 0.02 * (1 - inside)) * (1 - up) +
      'px) scale(' +
      (0.7 + 0.3 * up + 0.08 * end) +
      ') translateX(' +
      50 * open +
      '%) rotateX(' +
      61 * (1 - up) +
      'deg) rotateZ(' +
      -6 * (1 - up) +
      'deg)'
    book.style.setProperty('--turn', -180 * open + 'deg')
    stage.style.setProperty('--fade', 0.08 * end)
    $('hint').style.opacity = 1 - ease(p, 0.005, 0.09)
  }
  function fit() {
    width = stage.clientWidth
    height = stage.clientHeight
    fw = 1.5 * height
    rw = 1.5 * height
    front.style.width = fw + 'px'
    room.style.width = rw + 'px'
    paint()
  }
  function queuePaint() {
    if (!busy) {
      busy = true
      requestAnimationFrame(paint)
    }
  }
  addEventListener('scroll', queuePaint, { passive: true })
  addEventListener('resize', fit)
  fit()
}

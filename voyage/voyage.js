// A short, public edition of the Semester at Sea scrapbook. Reads voyage.json
// and lays it out as a book of two-page spreads.

// ---------- shipmates ----------
// The way to the full, locked scrapbook is on the cover and the last page. On
// a browser that has opened it before, or that came by a friend's personal
// link (?from=name), it also stays in the bar on every page.
const from = (new URLSearchParams(location.search).get('from') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24)
const FULL = from ? `/sas/?from=${from}` : '/sas/'
const shipmate = (() => {
  try { return !!(from || localStorage.getItem('sas.answer') || localStorage.getItem('sas.from')) } catch { return !!from }
})()
if (shipmate) document.getElementById('count').insertAdjacentHTML('afterend', `<a class="full" href="${FULL}">Full scrapbook</a>`)

const COUNTRY = {
  NL: ['Hallo', 'Nederland', '#21468b'], PT: ['Olá', 'Portugal', '#046a38'],
  ES: ['Hola', 'España', '#aa151b'], MA: ['Salam', 'المغرب', '#c1272d'], GH: ['Akwaaba', 'Ghana', '#006b3f'],
  ZA: ['Sawubona', 'Mzansi', '#007749'], MU: ['Bonzour', 'Moris', '#1a206d'], IN: ['Namaste', 'भारत', '#c8661a'],
  VN: ['Xin chào', 'Việt Nam', '#da251d'], HK: ['Néih hóu', '香港', '#de2910'], TH: ['Sawasdee', 'ประเทศไทย', '#2d2a4a'],
}
const countryName = (cc) => (cc === 'HK' ? 'Hong Kong' : new Intl.DisplayNames(['en'], { type: 'region' }).of(cc))
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const day = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8, 10)}`
const range = (a, b) => (a === b ? day(a) : a.slice(5, 7) === b.slice(5, 7) ? `${day(a)}–${+b.slice(8, 10)}` : `${day(a)} – ${day(b)}`)
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// A small repeatable random, so the book looks hand-laid but identical on every visit.
const seeded = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

// ---------- maps ----------
let story
function mapSvg({ box, legs, dots = [], width = 400 }) {
  const [x0, y0, x1, y1] = box
  const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180)
  const height = Math.round((width * (y1 - y0)) / ((x1 - x0) * k))
  const px = (lng) => (((lng - x0) / (x1 - x0)) * width).toFixed(1)
  const py = (lat) => (((y1 - lat) / (y1 - y0)) * height).toFixed(1)
  const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${px(p[0])} ${py(p[1])}`).join('')
  const shore = story.land.map((r) => path(r) + 'Z').join('')
  const marks = dots.map(([, lng, lat]) => `<circle class="dot main" cx="${px(lng)}" cy="${py(lat)}" r="4.5"/>`).join('')
  return `<svg class="map" viewBox="0 0 ${width} ${height}" role="img" aria-label="Map of the route"><path class="land" d="${shore}"/>${legs.map((l) => `<path class="leg" d="${path(l)}"/>`).join('')}${marks}</svg>`
}
function seaChart(i) {
  const leg = story.legs[i]
  const xs = leg.map((p) => p[0]), ys = leg.map((p) => p[1])
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys)
  const half = Math.max(w / 2 + 3, (h / 2 + 2) / 0.75, 8), cx = Math.min(...xs) + w / 2, cy = Math.min(...ys) + h / 2
  return `<div class="pasted seachart" style="transform:rotate(${(i % 3) - 1.4}deg)">${mapSvg({ box: [cx - half, cy - half * 0.75, cx + half, cy + half * 0.75], legs: [leg], dots: [story.ports[i], story.ports[i + 1]] })}</div>`
}

function stamp(cc, port, date) {
  const [, native, ink] = COUNTRY[cc] || ['', '', '#333']
  const tilt = (hash(cc) % 15) - 7
  return `<svg class="stamp" viewBox="0 0 140 140" style="color:${ink};transform:rotate(${tilt}deg)" role="img" aria-label="${esc(countryName(cc))} stamp">
    <defs><path id="arc-${cc}" d="M 22 70 A 48 48 0 0 1 118 70"/></defs>
    <g fill="none" stroke="currentColor"><circle cx="70" cy="70" r="62" stroke-width="3"/><circle cx="70" cy="70" r="55" stroke-width="1"/></g>
    <g fill="currentColor" text-anchor="middle">
      <text class="s-en"><textPath href="#arc-${cc}" startOffset="50%">${esc(countryName(cc).toUpperCase())}</textPath></text>
      <text class="s-native" x="70" y="78" style="font-size:${native.length > 9 ? 15 : 23}px">${esc(native)}</text>
      <text class="s-port" x="70" y="98">${esc((port || '').toUpperCase())}</text>
      <text class="s-date" x="70" y="112">${esc(`${day(date)} ${date.slice(0, 4)}`.toUpperCase())}</text>
    </g></svg>`
}

// ---------- laying prints on a page ----------
const PAGE = 0.74 // page width / page height
const ratio = (m) => m.w / m.h
const PAD = 2.6, STRIP = 3.4, GX = 2.6, GY = 2.4 // frame, date strip and gaps, in percent of the page


// Every way of cutting a run of n prints into rows.
function cuts(n) {
  if (!n) return [[]]
  const out = []
  for (let k = 1; k <= Math.min(n, 3); k++) for (const rest of cuts(n - k)) out.push([k, ...rest])
  return out
}

// Prints fill the page the way they would on a real one: rows of equal
// height, or one tall print with the others stacked beside it. Each
// arrangement is tried and the one that shows the pictures largest wins.
// Returns [x, y, w, h] per print, in percent of the page.
function arrange(items, [X, Y, W, H]) {
  const ar = items.map(ratio)
  const weight = items.map(() => 1)
  const tries = []
  const score = (boxes) => {
    const area = boxes.map(([, , w, , ih], i) => ((w - PAD) * ih) / PAGE)
    const even = area.filter((_, i) => weight[i] === 1)
    const fair = even.length ? Math.min(...even) / (even.reduce((a, b) => a + b, 0) / even.length) : 1
    return area.reduce((sum, a, i) => sum + a * weight[i], 0) * Math.sqrt(fair)
  }
  for (const cut of cuts(items.length)) {
    let i = 0
    const rows = cut.map((k) => Array.from({ length: k }, () => i++))
    let scale = 1, boxes
    for (let pass = 0; pass < 3; pass++) {
      const laid = rows.map((row) => {
        const ih = (((W - GX * (row.length - 1) - PAD * row.length) * PAGE) / row.reduce((s, j) => s + ar[j], 0)) * scale
        const ws = row.map((j) => (ih * ar[j]) / PAGE + PAD)
        return { row, ih, ws, cap: STRIP }
      })
      const fixed = laid.reduce((s, r) => s + r.cap, 0) + GY * (rows.length - 1)
      const pics = laid.reduce((s, r) => s + r.ih, 0)
      if (fixed + pics > H) scale *= Math.max(0.05, (H - fixed) / pics)
      let y = Y + Math.max(0, H - fixed - Math.min(pics, H - fixed)) / 2
      boxes = []
      for (const r of laid) {
        const ih = Math.min(r.ih, r.ih * (fixed + pics > H ? (H - fixed) / pics : 1))
        const ws = r.row.map((j) => (ih * ar[j]) / PAGE + PAD)
        let x = X + (W - ws.reduce((a, b) => a + b, 0) - GX * (r.row.length - 1)) / 2
        for (const [n, j] of r.row.entries()) (boxes[j] = [x, y, ws[n], ih + r.cap, ih]), (x += ws[n] + GX)
        y += ih + r.cap + GY
      }
    }
    if (boxes.every((b) => b[4] > 6)) tries.push(boxes)
  }
  // One print the full height, the rest in a column beside it.
  if (items.length > 1 && items.length < 5) {
    for (const lead of [0, items.length - 1]) {
      const rest = items.map((_, j) => j).filter((j) => j !== lead)
      const k = rest.length
      const S = rest.reduce((s, j) => s + 1 / ar[j], 0)
      const caps = rest.reduce((s, j) => s + STRIP, 0)
      const capLead = STRIP
      const c = caps - capLead + GY * (k - 1)
      let ih = Math.min(H - capLead, (W - 2 * PAD - GX + c / (PAGE * S)) / (ar[lead] / PAGE + 1 / (PAGE * S)))
      const wc = PAD + (ih - c) / (PAGE * S)
      if (wc < PAD + 8 || ih < 10) continue
      const wl = (ih * ar[lead]) / PAGE + PAD
      const left = lead <= rest[0]
      const x0 = X + (W - wl - GX - wc) / 2, y0 = Y + (H - ih - capLead) / 2
      const boxes = []
      boxes[lead] = [left ? x0 : x0 + wc + GX, y0, wl, ih + capLead, ih]
      let y = y0
      for (const j of rest) {
        const h = ((wc - PAD) * PAGE) / ar[j]
        const cap = STRIP
        boxes[j] = [left ? x0 + wl + GX : x0, y, wc, h + cap, h]
        y += h + cap + GY
      }
      tries.push(boxes)
    }
  }
  return tries.reduce((best, b) => (score(b) > score(best) ? b : best))
}

function prints(items, area, seed, list) {
  const rnd = seeded(seed)
  const boxes = arrange(items, area)
  return items.map((m, i) => {
    const [left, top, w] = boxes[i]
    const tape = rnd() > 0.45 ? `<i class="tape" style="left:${(10 + rnd() * 50).toFixed(0)}%;transform:rotate(${(rnd() * 12 - 6).toFixed(1)}deg)"></i>` : ''
    return `<figure class="print" style="left:${left.toFixed(2)}%;top:${top.toFixed(2)}%;width:${w.toFixed(2)}%;transform:rotate(${(rnd() * 3 - 1.5).toFixed(2)}deg)" data-list="${list}" data-i="${i}" tabindex="0" role="button" aria-label="Open photograph: ${esc(m.alt)}">${tape}<img src="${m.src}" alt="${esc(m.alt)}" decoding="async" style="aspect-ratio:${m.w}/${m.h}"><figcaption><time>${day(m.d)}</time></figcaption></figure>`
  }).join('')
}

// ---------- the book ----------
const pages = [], lists = {}
const tilt = (s) => `style="transform:rotate(${(hash(s) % 5) - 2}deg)"`
const word = (w) => w.kind === 'hand'
  ? `<p class="hand" ${tilt(w.text)}>${esc(w.text)}</p>`
  : `<blockquote class="texthome" ${tilt(w.text)}><b>Text home · ${day(w.d)}</b>${esc(w.text)}</blockquote>`

// Laid out off-stage at the size of a real page, to learn how tall the words at its foot are.
const rig = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'page', innerHTML: '<div class="sheet"></div>' }))
function footHeight(html) {
  rig.style.cssText = `position:absolute;left:-9999px;top:0;width:${narrow() ? 370 : 740}px;height:${narrow() ? 500 : 1000}px;visibility:hidden`
  rig.firstChild.innerHTML = html
  return (rig.querySelector('.words').getBoundingClientRect().height / rig.getBoundingClientRect().height) * 100
}

function build() {
  pages.length = 0
  const add = (p) => pages.push(p)
  const land = story.beats.filter((b) => b.cc)
  add({ kind: 'endpaper', sea: true, html: '<div class="waves" aria-hidden="true"></div>' })
  add({ kind: 'cover', id: 'cover', html: `<div class="coverin"><p class="over">Voyage 136 · Fall 2025</p><h1>Semester<br>at Sea</h1><p class="ship">MV World Odyssey</p><p class="dates">${day(story.start)} – ${day(story.end)}, 2025</p><p class="tally">${story.days} days · ${land.length} countries · ${story.seaDays} days at sea</p><p class="by">Olli Mulchandani</p><p class="shipmates"><a href="${FULL}">Sailed with me? Open the full scrapbook</a></p></div>` })
  add({ kind: 'contents', id: 'route', html: `<h2 class="head">The route</h2><ol class="toc">${land.map((b) => `<li><a href="#${b.cc}"><span class="n">${esc(COUNTRY[b.cc][1])}</span><span class="c">${esc(countryName(b.cc))}</span><span class="d">${range(b.from, b.to)}</span></a></li>`).join('')}</ol>` })
  add({ kind: 'routepage', html: `<div class="pasted bigmap">${mapSvg({ box: [-25, -42, 128, 60], legs: story.legs, dots: story.ports, width: 560 })}</div><dl class="figures"><div><dt>${story.days}</dt><dd>days</dd></div><div><dt>${story.seaDays}</dt><dd>days at sea</dd></div></dl>` })
  for (const [n, b] of story.beats.entries()) {
    const hand = b.words.filter((w) => w.kind === 'hand').map(word).join(''), texts = b.words.filter((w) => w.kind === 'text').map(word).join('')
    if (b.cc) {
      const [hello, native] = COUNTRY[b.cc]
      add({ kind: 'chapter', id: b.cc, html: `<p class="over">Port of call · ${esc(b.port)}</p><h2 class="chapter">${esc(hello)},<br>${esc(countryName(b.cc))}</h2><p class="native" lang="und">${esc(native)}</p><p class="lede">${esc(b.text)}</p><p class="margin">${esc(b.fact)}</p>${hand}${stamp(b.cc, b.port, b.from)}` })
    } else {
      add({ kind: 'sea-open', sea: true, html: `<p class="over">At sea · ${range(b.from, b.to)}</p><h2 class="seatitle">${esc(b.sea)}</h2><p class="lede">${esc(b.text)}</p>${seaChart(b.route)}${hand}` })
    }
    lists[n] = b.media
    const foot = texts ? `<footer class="words one">${texts}</footer>` : ''
    const room = foot ? footHeight(foot) + 11 : 5
    add({ kind: 'prints', sea: !b.cc, html: prints(b.media, [5, 5, 90, 90 - room], hash(b.cc || b.sea), n) + foot })
  }
  add({ kind: 'ending', id: 'end', html: `<h2 class="head">What stayed with me</h2><ol class="takeaways">${story.ending.map((l) => `<li>${esc(l)}</li>`).join('')}</ol><p class="friends">Sailed with me? The full scrapbook is <a href="${FULL}">over here</a>.</p>` })
  add({ kind: 'stamps', html: `<div class="stampsheet">${land.map((b) => stamp(b.cc, b.port, b.from)).join('')}</div><p class="cap">${day(story.start)} – ${day(story.end)}, 2025</p>` })
}

// ---------- turning pages ----------
const book = document.getElementById('book')
function narrow() { return window.innerWidth < 820 }
const step = () => (narrow() ? 1 : 2)
const shown = () => pages.filter((p) => !(narrow() && p.kind === 'endpaper'))
let at = 0, playing = null

function render(dir = 0, quick = false) {
  const list = shown()
  at = Math.max(0, Math.min(at - (at % step()), Math.floor((list.length - 1) / step()) * step()))
  const old = dir && !narrow() ? [...book.querySelectorAll(':scope > .page:not(.ghost)')] : []
  book.className = `book${narrow() ? ' single' : ''}`
  book.innerHTML = list.slice(at, at + step()).map((p, i) => `<section class="page ${p.kind}${p.sea ? ' sea' : ''} ${narrow() ? '' : i ? 'right' : 'left'}"><div class="sheet">${p.html}</div><span class="folio">${at + i + 1}</span></section>`).join('')
  document.getElementById('count').textContent = `${Math.floor(at / step()) + 1} / ${Math.ceil(list.length / step())}`
  document.getElementById('prev').disabled = at === 0
  document.getElementById('next').textContent = at + step() >= list.length ? 'Close the book' : 'Turn →'
  history.replaceState(null, '', `#p${at}`)
  const current = list.slice(0, at + step()).filter((p) => p.kind === 'chapter').at(-1)?.id
  for (const a of document.querySelectorAll('#tabs a')) a.classList.toggle('on', a.dataset.id === current)
  const now = [...book.querySelectorAll(':scope > .page')]
  if (dir && !quick && old.length === 2 && now.length === 2 && !matchMedia('(prefers-reduced-motion: reduce)').matches) flip(old, now, dir)
  // Have the next spread's photographs ready before the page turns.
  for (const p of list.slice(at + step(), at + step() * 2)) for (const [, src] of p.html.matchAll(/<img src="([^"]+)"/g)) new Image().src = src
}
// Turning a page in two halves, the way a real leaf goes: the page being left
// swings up to the spine and out of sight, then the page arrived at swings
// down from the spine. Only pages already drawn are moved, never copies, so
// nothing has to be redrawn mid-turn.
function flip([oldL, oldR], [newL, newR], dir) {
  const fwd = dir > 0
  const still = fwd ? oldL : oldR, leaving = fwd ? oldR : oldL, arriving = fwd ? newL : newR
  for (const el of [still, leaving]) {
    el.removeAttribute('id')
    el.classList.add('ghost')
  }
  still.classList.add(fwd ? 'at-left' : 'at-right')
  leaving.classList.add(fwd ? 'at-right' : 'at-left', fwd ? 'out-fwd' : 'out-back')
  arriving.classList.add(fwd ? 'in-fwd' : 'in-back')
  book.append(still, leaving)
  setTimeout(() => (still.remove(), leaving.remove(), arriving.classList.remove('in-fwd', 'in-back')), 800)
}
let lastTurn = 0
function turn(dir) {
  const quick = performance.now() - lastTurn < 850
  lastTurn = performance.now()
  const closing = dir > 0 && at + step() >= shown().length // past the last page the book closes, back to its cover
  at = closing ? 0 : at + dir * step()
  render(dir, quick)
  if (closing && playing) togglePlay()
}
function goTo(id) {
  const i = shown().findIndex((p) => p.id === id)
  if (i >= 0) (at = i), render(1)
}
function togglePlay() {
  playing = playing ? (clearInterval(playing), null) : setInterval(() => turn(1), 7000)
  document.getElementById('play').textContent = playing ? 'Pause' : 'Play'
  document.body.classList.toggle('playing', !!playing)
}

// ---------- looking at one print up close ----------
const box = document.getElementById('lightbox')
let open = null
function show(list, i) {
  open = { list, i }
  const m = lists[list][i]
  box.hidden = false
  box.querySelector('.stage').innerHTML = `<img src="${m.src}" alt="${esc(m.alt)}">`
  box.querySelector('.meta').textContent = `${day(m.d)}, 2025 · ${i + 1} of ${lists[list].length}`
  box.querySelector('.close').focus()
}
const closeBox = () => ((box.hidden = true), (open = null))
const stepBox = (d) => open && show(open.list, (open.i + d + lists[open.list].length) % lists[open.list].length)

book.addEventListener('click', (e) => {
  const fig = e.target.closest('.print')
  if (fig) return show(fig.dataset.list, +fig.dataset.i)
  const link = e.target.closest('a[href^="#"]')
  if (link) return e.preventDefault(), goTo(link.getAttribute('href').slice(1))
  if (e.target.closest('a')) return
  const r = book.getBoundingClientRect()
  const x = (e.clientX - r.left) / r.width
  if (x < 0.07 && at) turn(-1)
  else if (x > 0.93) turn(1)
})
document.addEventListener('keydown', (e) => {
  if (!box.hidden) {
    if (e.key === 'Escape') closeBox()
    else if (e.key === 'ArrowRight') stepBox(1)
    else if (e.key === 'ArrowLeft') stepBox(-1)
    return
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('print')) return e.preventDefault(), e.target.click()
  if (e.key === 'ArrowRight' || e.key === 'PageDown') turn(1)
  else if ((e.key === 'ArrowLeft' || e.key === 'PageUp') && at) turn(-1)
  else if (e.key === 'Home') (at = 0), render(-1)
  else if (e.key.toLowerCase() === 'p' && !e.metaKey && !e.ctrlKey) togglePlay()
})
let touchX = 0
document.addEventListener('touchstart', (e) => (touchX = e.touches[0].clientX), { passive: true })
document.addEventListener('touchend', (e) => {
  const dx = e.changedTouches[0].clientX - touchX
  if (Math.abs(dx) < 50) return
  if (!box.hidden) stepBox(dx < 0 ? 1 : -1)
  else if (dx < 0 || at) turn(dx < 0 ? 1 : -1)
})
document.getElementById('prev').onclick = () => turn(-1)
document.getElementById('next').onclick = () => turn(1)
document.getElementById('play').onclick = togglePlay
box.querySelector('.close').onclick = closeBox
box.querySelector('.bprev').onclick = () => stepBox(-1)
box.querySelector('.bnext').onclick = () => stepBox(1)
let wasNarrow = narrow()
window.addEventListener('resize', () => wasNarrow !== narrow() && ((wasNarrow = narrow()), build(), render()))

const fonts = Promise.race([Promise.all(['500 20px Newsreader', '600 20px "Barlow Condensed"', '500 20px Caveat'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]).catch(() => {})
Promise.all([fetch('voyage.json').then((r) => (r.ok ? r.json() : Promise.reject())), fonts]).then(([s]) => {
  story = s
  build()
  document.getElementById('tabs').innerHTML = pages.filter((p) => p.kind === 'chapter').map((p) => `<a href="#${p.id}" data-id="${p.id}" style="--ink:${COUNTRY[p.id][2]}" title="${esc(countryName(p.id))}">${p.id}</a>`).join('')
  document.getElementById('tabs').onclick = (e) => {
    const a = e.target.closest('a')
    if (a) e.preventDefault(), goTo(a.dataset.id)
  }
  const m = /^#p(\d+)$/.exec(location.hash)
  if (m) at = +m[1]
  render()
  if (!m && location.hash.length > 1) goTo(location.hash.slice(1))
}).catch(() => (book.innerHTML = '<p class="fail">The book could not be opened.</p>'))

(() => {
  'use strict'
  const $ = query => document.querySelector(query)
  const $$ = query => Array.from(document.querySelectorAll(query))
  const html = document.documentElement
  const header = $('.masthead')
  const menu = $('.menu')
  const theme = $('.theme')
  const motion = $('.motion')
  const title = $('#name')
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const nav = $$('nav a')
  const sections = nav.map(link => $(link.hash))
  const dialog = $('dialog')
  const video = $('video')
  const setLabel = (button, label) => {
    button.setAttribute('aria-label', label)
    button.title = label
  }

  function updateHeader() {
    const open = menu.getAttribute('aria-expanded') === 'true'
    header.classList.toggle('solid', scrollY > 36 || open)
    const current = sections.filter(item => item.getBoundingClientRect().top < innerHeight * .36).pop()
    const bottom = innerHeight + scrollY >= html.scrollHeight - 3
    nav.forEach((item, i) => {
      if (bottom ? i === sections.length - 1 : sections[i] === current) {
        item.setAttribute('aria-current','location')
      } else item.removeAttribute('aria-current')
    })
  }
  function setMenu(open) {
    header.classList.toggle('open',open)
    menu.setAttribute('aria-expanded',String(open))
    menu.setAttribute('aria-label',open ? 'メニューを閉じる' : 'メニューを開く')
    updateHeader()
    if (open) nav[0].focus({preventScroll:true})
  }
  menu.addEventListener('click', () => setMenu(!header.classList.contains('open')))
  document.addEventListener('click', e => {
    if (header.classList.contains('open') && (!header.contains(e.target) || e.target.closest('a'))) setMenu(false)
  })
  document.addEventListener('focusin', e => {
    if (!header.contains(e.target) && header.classList.contains('open')) setMenu(false)
  })
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && header.classList.contains('open')) {
      setMenu(false)
      menu.focus()
    }
  })
  // Respect extra tracking and browser text zoom even on a narrow phone.
  function fitWordmark() {
    title.style.fontSize = ''
    const width = $('.hero-copy').clientWidth || $('.hero-body').clientWidth
    const available = width * .965
    if (title.scrollWidth > available) {
      const base = parseFloat(getComputedStyle(title).fontSize)
      title.style.fontSize = (base * available / title.scrollWidth) + 'px'
    }
    if (getComputedStyle(menu).display === 'none' && header.classList.contains('open')) setMenu(false)
  }
  document.fonts.ready.then(fitWordmark)
  addEventListener('resize',fitWordmark)
  addEventListener('scroll',updateHeader,{passive:true})
  addEventListener('resize',updateHeader)
  addEventListener('pageshow',updateHeader)
  updateHeader()

  function updateTheme() {
    const night = html.dataset.theme === 'night'
    setLabel(theme,night ? '昼の空に切り替える' : '夜空に切り替える')
    $('meta[name="theme-color"]').content = night ? '#0a103e' : '#1260d3'
    window.dispatchEvent(new Event('flightchange'))
  }
  theme.addEventListener('click', () => {
    html.dataset.theme = html.dataset.theme === 'night' ? 'day' : 'night'
    try {localStorage.setItem('flight-theme', html.dataset.theme)} catch {}
    updateTheme()
  })
  updateTheme()
  function pause(paused) {
    html.classList.toggle('paused',paused)
    setLabel(motion,paused ? 'アニメーションを再生' : 'アニメーションを停止')
    window.dispatchEvent(new Event('flightchange'))
  }
  let paused = reducedMotion.matches
  try {paused = paused || localStorage.getItem('flight-paused') === 'true'} catch {}
  pause(paused)
  motion.addEventListener('click', () => {
    pause(!html.classList.contains('paused'))
    try {localStorage.setItem('flight-paused', String(html.classList.contains('paused')))} catch {}
  })
  reducedMotion.addEventListener('change', e => pause(e.matches))

  const filters = $$('.filters button')
  const cards = $$('.gallery article')
  filters.forEach(button => button.addEventListener('click', () => {
    const filter = button.dataset.filter
    filters.forEach(item => item.setAttribute('aria-pressed', String(button === item)))
    cards.forEach(article => {
      article.hidden = filter !== 'all' && !article.dataset.category.split(' ').includes(filter)
    })
    $('#results').textContent = button.textContent + '、' + cards.filter(card=>!card.hidden).length + '件の作品を表示'
    updateHeader()
  }))

  // Local file URLs cannot always load a sibling caption file.
  if (location.protocol === 'file:') {
    const cues = "WEBVTT\n\n00:00.000 --> 00:03.000\n吹き出しちゃう？\n声にしなくても、ちゃんと届く。\n\n00:03.000 --> 00:06.500\n文字を表示。キャラクターのそばに、ひと言を。\n\n00:06.500 --> 00:10.000\n効果音で、ひと言にリアクションを。\n\n00:10.000 --> 00:13.000\n設定した時間で、吹き出しが消えます。\n\n00:13.000 --> 00:16.000\n吹き出しちゃう？\nあなたの配信を、より近くに。\n"
    const track = video.querySelector('track')
    track.src = URL.createObjectURL(new Blob([cues],{type:'text/vtt'}))
  }
  let opener
  $$('[data-detail]').forEach(button => button.addEventListener('click', () => {
    const target = $('#detail-' + button.dataset.detail)
    $$('dialog section').forEach(section => { section.hidden = section !== target })
    $('#detail-title').textContent = target.dataset.name
    opener = button
    dialog.showModal()
    dialog.scrollTop = 0
    window.dispatchEvent(new Event('flightchange'))
  }))
  $('.close').addEventListener('click', () => dialog.close())
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
  })
  dialog.addEventListener('close', () => {
    video.pause()
    opener?.focus({preventScroll:true})
    window.dispatchEvent(new Event('flightchange'))
  })
})()

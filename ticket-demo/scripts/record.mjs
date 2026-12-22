#!/usr/bin/env node
// Graba un recorrido de una app web siguiendo un guion JSON y lo exporta a MP4.
//
//   node grabar.mjs sesion <url> <archivo-sesion.json>
//       Abre un navegador visible para que UNA PERSONA inicie sesión. Al cerrar la ventana guarda la sesión
//       (cookies y almacenamiento) en el archivo, con permisos 0600. Así ninguna contraseña pasa por el guion.
//
//   node grabar.mjs grabar <guion.json> [--sesion <archivo>] [--salida <video.mp4>] [--visible]
//       Ejecuta el guion grabando la pantalla del navegador, con subtítulos y cursor visibles, y convierte a MP4.
//
// Requiere: playwright (npm install en la carpeta del skill) y ffmpeg en el PATH.

import { chromium } from 'playwright'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const OVERLAY = () => {
  if (window.top !== window || window.__vd) return
  const Z = '2147483647'
  let root, cap, cur
  const build = () => {
    if (root || !document.documentElement) return
    root = document.createElement('div')
    root.id = '__vd_root'
    root.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:${Z};font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif`
    cap = document.createElement('div')
    cap.style.cssText =
      'position:absolute;left:50%;bottom:28px;transform:translateX(-50%);max-width:82%;padding:12px 22px;border-radius:10px;' +
      'background:rgba(15,18,28,.9);color:#fff;font-size:22px;line-height:1.35;font-weight:500;text-align:center;' +
      'box-shadow:0 6px 24px rgba(0,0,0,.35);display:none'
    cur = document.createElement('div')
    cur.style.cssText =
      'position:absolute;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;' +
      'background:rgba(255,196,0,.55);border:2px solid rgba(40,40,40,.85);display:none;transition:transform .12s'
    root.append(cap, cur)
    document.documentElement.appendChild(root)
    apply()
  }
  const st = { text: '', top: false, x: -1, y: -1 }
  const apply = () => {
    if (!root) return
    cap.textContent = st.text
    cap.style.display = st.text && !window.opener ? 'block' : 'none'
    cap.style.bottom = st.top ? 'auto' : '28px'
    cap.style.top = st.top ? '70px' : 'auto'
    if (st.x >= 0) {
      cur.style.display = 'block'
      cur.style.left = st.x + 'px'
      cur.style.top = st.y + 'px'
    }
  }
  window.__vd = {
    caption(t, top) { st.text = t || ''; st.top = !!top; build(); apply() },
    cursor(x, y) { st.x = x; st.y = y; build(); apply() },
    ripple() {
      build()
      if (!cur) return
      cur.style.transform = 'scale(1.9)'
      setTimeout(() => (cur.style.transform = 'scale(1)'), 160)
    },
    highlight(r, ms) {
      build()
      if (!root) return
      const b = document.createElement('div')
      b.style.cssText =
        `position:absolute;left:${r.x - 6}px;top:${r.y - 6}px;width:${r.width + 12}px;height:${r.height + 12}px;` +
        'border:3px solid #ffc400;border-radius:8px;box-shadow:0 0 0 4px rgba(255,196,0,.25)'
      root.appendChild(b)
      setTimeout(() => b.remove(), ms)
    },
  }
  document.addEventListener('mousemove', (e) => window.__vd.cursor(e.clientX, e.clientY), true)
  // Atajo de teclado para reanudar un paso manual (ver "hastaTecla"): se avisa al grabador con la combinación pulsada.
  document.addEventListener('keydown', (e) => {
    if (!window.__vdKey || ['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return
    window.__vdKey([e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Meta', e.key.length === 1 ? e.key.toUpperCase() : e.key].filter(Boolean).join('+'))
  }, true)
  if (document.documentElement) build()
  document.addEventListener('DOMContentLoaded', build)
}

function fail(msg) {
  console.error('[video-demo] ' + msg)
  process.exit(1)
}

function arg(flag) {
  const i = process.argv.indexOf(flag)
  return i > -1 ? process.argv[i + 1] : undefined
}

async function launch(headless) {
  // Chrome del sistema si existe (no hay que descargar otro navegador); si no, el Chromium de Playwright.
  try {
    return await chromium.launch({ headless, channel: 'chrome' })
  } catch {
    return await chromium.launch({ headless })
  }
}

async function cmdSesion(url, file) {
  if (!url || !file) fail('uso: grabar.mjs sesion <url> <archivo-sesion.json>')
  const browser = await launch(false)
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  await page.goto(url)
  console.log('[video-demo] Inicia sesión en la ventana que se abrió y luego CIÉRRALA para guardar la sesión.')
  let last = null
  let lastUrl = url
  const timer = setInterval(async () => {
    try { last = await context.storageState(); lastUrl = page.url() } catch {}
  }, 1500)
  await new Promise((res) => {
    page.on('close', res)
    browser.on('disconnected', res)
  })
  clearInterval(timer)
  try { last = await context.storageState() } catch {}
  await browser.close().catch(() => {})
  if (!last) fail('no se pudo leer la sesión; no se guardó nada.')
  // Si la ventana se cerró todavía en la página de entrada, nadie inició sesión: guardar eso pisaría una sesión buena.
  const same = (a, b) => { try { const x = new URL(a), y = new URL(b); return x.origin + x.pathname === y.origin + y.pathname } catch { return a === b } }
  if (same(lastUrl, url)) fail('la ventana se cerró sin salir de la página de inicio de sesión: no se guardó nada' + (fs.existsSync(file) ? ' y el archivo anterior quedó intacto.' : '.'))
  fs.writeFileSync(file, JSON.stringify(last), { mode: 0o600 })
  fs.chmodSync(file, 0o600)
  console.log(`[video-demo] Sesión guardada en ${file} (0600). Trátala como una contraseña: da acceso a la cuenta.`)
}

function toMp4(src, dst, skip) {
  const args = ['-y', '-loglevel', 'error']
  if (skip > 0) args.push('-ss', String(skip))
  args.push('-i', src, '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', '30',
    '-movflags', '+faststart', '-an', dst)
  const r = spawnSync('ffmpeg', args, { stdio: 'inherit' })
  if (r.status !== 0) fail('ffmpeg falló al convertir ' + src)
}

async function cmdGrabar(guionPath) {
  if (!guionPath) fail('uso: grabar.mjs grabar <guion.json> [--sesion <archivo>] [--salida <video.mp4>] [--visible]')
  const guion = JSON.parse(fs.readFileSync(guionPath, 'utf8'))
  const pasos = guion.pasos || []
  const size = { width: guion.ancho || 1280, height: guion.alto || 720 }
  const pausa = guion.pausaMs ?? 900
  const salida = path.resolve(arg('--salida') || guionPath.replace(/\.json$/, '') + '.mp4')
  const sesion = arg('--sesion')
  const hayManual = pasos.some((p) => 'manual' in p)
  const visible = process.argv.includes('--visible') || hayManual
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'video-demo-'))

  const browser = await launch(!visible)
  const context = await browser.newContext({
    viewport: size,
    recordVideo: { dir: tmp, size: guion.movil ? { width: size.width * 2, height: size.height * 2 } : size },
    locale: guion.idioma || 'en-US',
    ...(guion.movil ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' } : {}),
    ...(sesion ? { storageState: sesion } : {}),
  })
  let lastKey = null
  await context.exposeBinding('__vdKey', (_src, combo) => { lastKey = combo })
  await context.addInitScript(OVERLAY)
  if (guion.subtituloCss) await context.addInitScript((css) => {
    const add = () => { if (document.getElementById('__vd_css') || !document.documentElement) return; const st = document.createElement('style'); st.id = '__vd_css'; st.textContent = '#__vd_root > div:first-child{' + css + '}'; document.documentElement.appendChild(st) }
    add(); document.addEventListener('DOMContentLoaded', add)
  }, guion.subtituloCss)
  const marcas = []
  // Simulated microphone: getUserMedia answers with a stream that plays the clip in window.__vdMic (base64 WAV).
  await context.addInitScript(() => {
    if (!navigator.mediaDevices) return
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext()
      await ctx.resume().catch(() => {})
      const dest = new MediaStreamAudioDestinationNode(ctx, { channelCount: 1, channelCountMode: 'explicit' })
      if (window.__vdMic) {
        const bin = atob(window.__vdMic), bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        const src = ctx.createBufferSource()
        src.buffer = await ctx.decodeAudioData(bytes.buffer)
        src.connect(dest)
        src.start(ctx.currentTime + 0.4)
      }
      return dest.stream
    }
  })
  const state = { caption: '', top: false, x: size.width / 2, y: size.height / 2 }
  const pages = []
  const sync = async (p) => {
    await p.evaluate(([c, x, y, top]) => { window.__vd?.caption(c, top); window.__vd?.cursor(x, y) }, [state.caption, state.x, state.y, state.top]).catch(() => {})
  }
  const host = (u) => { try { return new URL(u).host } catch { return u } }
  const meta = [] // por ventana: cuándo abrió/cerró (ms reales) y por dónde navegó
  context.on('page', (p) => {
    pages.push(p)
    const m = { open: Date.now(), close: null, navs: [], w: 0, h: 0 }
    meta.push(m)
    // La primera navegación de una ventana emergente puede ocurrir antes de que llegue este aviso: se anota la URL
    // cada vez que cambia, venga de donde venga.
    const note = () => { const u = p.url(); if (u && (!m.navs.length || m.navs[m.navs.length - 1].url !== u)) m.navs.push({ at: Date.now(), url: u }) }
    const measure = async () => { const v = await p.evaluate(() => [window.innerWidth, window.innerHeight]).catch(() => null); if (v && v[0] && v[1]) { m.w = v[0]; m.h = v[1] } }
    note(); measure()
    p.on('framenavigated', (f) => { if (f === p.mainFrame()) note() })
    p.on('domcontentloaded', () => { note(); measure() })
    p.on('load', () => { note(); measure() })
    p.on('close', () => { m.close = Date.now() })
    const n = pages.length
    p.on('domcontentloaded', () => sync(p))
    // Bitácora: sin esto, cuando un paso manual falla no se sabe si la ventana emergente abrió, a dónde fue o quién la cerró.
    if (n > 1) console.log(`[video-demo] ventana ${n} abierta`)
    p.on('framenavigated', (f) => { if (f === p.mainFrame() && n > 1) console.log(`[video-demo] ventana ${n} -> ${host(f.url())}`) })
    p.on('close', () => console.log(`[video-demo] ventana ${n} cerrada`))
    p.on('console', (m) => { if (m.type() === 'error') console.log(`[video-demo] error en consola (ventana ${n}): ${m.text().slice(0, 200)}`) })
  })
  const page = await context.newPage()
  const t0 = Date.now()
  // Marcas de tiempo (segundos de video, antes de recortarInicioSeg): sirven para editar después tramos concretos, p. ej. difuminar.
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log(`[video-demo] t=${((Date.now() - t0) / 1000).toFixed(1)}s -> ${host(f.url())}`) })
  const wait = (ms) => page.waitForTimeout(ms)

  const pointAt = async (sel, maxSeg) => {
    const loc = page.locator(sel).first()
    await loc.waitFor({ state: 'visible', timeout: maxSeg ? maxSeg * 1000 : guion.esperaMaxMs || 20000 })
    await loc.scrollIntoViewIfNeeded()
    const b = await loc.boundingBox()
    if (!b) throw new Error('el elemento no tiene caja visible: ' + sel)
    state.x = b.x + b.width / 2
    state.y = b.y + b.height / 2
    await page.mouse.move(state.x, state.y, { steps: 28 })
    await wait(250)
    return { loc, b }
  }

  let n = 0
  try {
    for (const p of pasos) {
      n++
      await sync(page)
      try {
      if ('ir' in p) {
        await page.goto(p.ir, { waitUntil: 'load' })
        await sync(page)
        await wait(pausa)
      } else if ('subtitulo' in p) {
        state.caption = p.subtitulo
        state.top = !!p.arriba
        await sync(page)
        marcas.push({ at: Date.now(), texto: p.subtitulo, audio: p.audio || null })
        // Tiempo de lectura: ~65 ms por carácter, mínimo 1,6 s. Quien revisa el video tiene que alcanzar a leer.
        await wait(p.ms ?? Math.max(1600, state.caption.length * 65))
      } else if ('clic' in p) {
        const { loc } = await pointAt(p.clic, p.maxSeg)
        await page.evaluate(() => window.__vd?.ripple()).catch(() => {})
        await wait(180)
        await loc.click()
        await wait(p.ms ?? pausa)
      } else if ('escribir' in p) {
        const texto = p.escribir.textoEnv ? process.env[p.escribir.textoEnv] : p.escribir.texto
        if (texto == null) throw new Error('falta el texto (o la variable ' + p.escribir.textoEnv + ')')
        const { loc } = await pointAt(p.escribir.en, p.maxSeg)
        await loc.click()
        if (p.escribir.limpiar) await loc.fill('')
        await loc.pressSequentially(texto, { delay: p.escribir.ritmoMs ?? 55 })
        await wait(p.ms ?? pausa)
      } else if ('adjuntar' in p) {
        await page.locator(p.adjuntar.en || 'input[type=file]').first().setInputFiles(p.adjuntar.archivos || p.adjuntar.archivo)
        await wait(p.ms ?? pausa)
      } else if ('tarjeta' in p) {
        // full-screen title card (HTML); "" removes it
        await page.evaluate((html) => {
          document.getElementById('__vd_card')?.remove(); { const r = document.getElementById('__vd_root'); if (r) r.style.visibility = '' }
          if (!html) return
          const d = document.createElement('div'); d.id = '__vd_card'
          d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:32px;background:linear-gradient(160deg,#0b1f3a,#123a6b 60%,#0e6ba8);color:#fff;font-family:-apple-system,Helvetica,Arial,sans-serif;transition:opacity .5s'
          d.innerHTML = html; document.body.appendChild(d); const r = document.getElementById('__vd_root'); if (r) r.style.visibility = 'hidden'
        }, p.tarjeta)
        await wait(p.ms ?? 400)
      } else if ('narrar' in p) {
        marcas.push({ at: Date.now(), texto: '', audio: p.audio || null })
        await wait(p.ms ?? 1500)
      } else if ('esperarOculto' in p) {
        await wait(p.antes ?? 1500)
        await page.locator(p.esperarOculto).first().waitFor({ state: 'hidden', timeout: (p.maxSeg || 60) * 1000 })
        await wait(p.ms ?? 700)
      } else if ('dictar' in p) {
        const d = p.dictar
        await page.evaluate((b64) => { window.__vdMic = b64 }, fs.readFileSync(d.audio).toString('base64'))
        const { loc } = await pointAt(d.boton || 'button[aria-label="Record voice"]', p.maxSeg)
        await page.evaluate(() => window.__vd?.ripple()).catch(() => {})
        await loc.click()
        await page.locator(d.grabando || 'button[aria-label="Stop recording"]').first().waitFor({ state: 'visible', timeout: 15000 })
        marcas.push({ at: Date.now() + 400, texto: '', audio: d.audio })
        await wait(d.durMs + 900)
        await page.evaluate(() => window.__vd?.ripple()).catch(() => {})
        await page.locator('button[aria-label="Stop recording"]').first().click()
        await page.waitForFunction(() => { const el = document.querySelector('[placeholder="Type, speak, or drop a PDF…"]'); return el && el.value.trim().length > 0 }, null, { timeout: 30000 })
        console.log('[video-demo] dictado -> ' + await page.locator('[placeholder="Type, speak, or drop a PDF…"]').first().inputValue())
        await wait(p.ms ?? 1500)
      } else if ('tecla' in p) {
        await page.keyboard.press(p.tecla)
        await wait(p.ms ?? pausa)
      } else if ('resaltar' in p) {
        const { b } = await pointAt(p.resaltar, p.maxSeg)
        const ms = p.ms ?? 1800
        await page.evaluate(([r, t]) => window.__vd?.highlight(r, t), [b, ms])
        await wait(ms)
      } else if ('desplazar' in p) {
        await page.mouse.wheel(0, p.desplazar)
        await wait(p.ms ?? pausa)
      } else if ('esperar' in p) {
        await wait(p.esperar)
      } else if ('esperarA' in p) {
        await page.locator(p.esperarA).first().waitFor({ state: 'visible', timeout: (p.maxSeg || 30) * 1000 })
        await wait(p.ms ?? 400)
      } else if ('manual' in p) {
        // La grabación sigue corriendo mientras una persona hace el paso (por ejemplo, iniciar sesión en un tercero).
        console.log(`[video-demo] PASO MANUAL ${n}: ${p.manual}`)
        const timeout = (p.maxSeg || 300) * 1000
        if (p.hastaTecla) {
          // Para pasos en sitios de terceros donde no hay un selector fiable: la persona avisa con un atajo de teclado.
          console.log(`[video-demo] cuando termines, pulsa ${p.hastaTecla} con el navegador en foco`)
          lastKey = null
          const t0 = Date.now()
          while (lastKey !== p.hastaTecla) {
            if (Date.now() - t0 > timeout) throw new Error(`no se pulsó ${p.hastaTecla} en ${p.maxSeg || 300} s`)
            await wait(200)
          }
        } else if (p.hastaUrl) await page.waitForURL(new RegExp(p.hastaUrl), { timeout })
        else if (p.hasta) await page.locator(p.hasta).first().waitFor({ state: 'visible', timeout })
        else throw new Error('un paso manual necesita "hasta" (selector), "hastaUrl" (expresión regular) o "hastaTecla" (atajo, p. ej. Control+Shift+Y)')
        await wait(p.ms ?? pausa)
      } else {
        throw new Error('paso desconocido: ' + JSON.stringify(p))
      }
      } catch (e) {
        // "opcional": true — para cosas que a veces aparecen y a veces no (un aviso que hay que cerrar).
        if (!p.opcional) throw e
        console.log(`[video-demo] paso opcional ${n} omitido`)
      }
    }
    await wait(guion.pausaFinalMs ?? 1500)
  } catch (e) {
    const shot = salida.replace(/\.mp4$/, '') + `-fallo-paso${n}.png`
    fs.mkdirSync(path.dirname(salida), { recursive: true })
    const hayCaptura = await page.screenshot({ path: shot }).then(() => true).catch(() => false)
    const visto = await page.locator('body').innerText().then((t) => t.replace(/\s+/g, ' ').slice(0, 300)).catch(() => '')
    const vids = pages.map((p) => p.video())
    await context.close().catch(() => {})
    await browser.close().catch(() => {})
    // Lo grabado hasta el fallo se conserva: suele mostrar exactamente qué salió mal.
    const parciales = []
    for (let i = 0; i < vids.length; i++) {
      try {
        const src = await vids[i].path()
        if (!fs.existsSync(src) || fs.statSync(src).size === 0) continue
        const dst = salida.replace(/\.mp4$/, `-parcial${i === 0 ? '' : '-ventana' + (i + 1)}.mp4`)
        if (spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', dst]).status === 0) parciales.push(dst)
      } catch {}
    }
    fs.rmSync(tmp, { recursive: true, force: true })
    fail(`el paso ${n} falló: ${e.message.split('\n')[0]}\n  paso: ${JSON.stringify(pasos[n - 1])}` +
      (hayCaptura ? `\n  captura: ${shot}` : '\n  sin captura: la ventana principal ya estaba cerrada') +
      (visto ? `\n  texto en pantalla: ${visto}` : '') +
      (parciales.length ? `\n  grabación parcial: ${parciales.join(', ')}` : ''))
  }

  const videos = pages.map((p) => p.video())
  const tEnd = Date.now()
  await context.close()
  await browser.close()
  fs.mkdirSync(path.dirname(salida), { recursive: true })
  // Las tomas crudas se conservan junto a la salida: si la composición hay que ajustarla (difuminado, ventanas), se
  // rehace con "recomponer" sin volver a grabar ni molestar a quien hizo los pasos manuales.
  const crudo = salida.replace(/\.mp4$/, '-crudo')
  fs.rmSync(crudo, { recursive: true, force: true })
  fs.mkdirSync(crudo, { recursive: true })
  const srcs = []
  for (let i = 0; i < videos.length; i++) {
    const dst = path.join(crudo, `ventana${i + 1}.webm`)
    fs.copyFileSync(await videos[i].path(), dst)
    srcs.push(dst)
  }
  fs.writeFileSync(path.join(crudo, 'tiempos.json'), JSON.stringify({ size, meta, tEnd }))
  fs.writeFileSync(path.join(crudo, 'subtitulos.json'), JSON.stringify({ base: meta[0].open, skip: guion.recortarInicioSeg || 0, marcas }))
  fs.rmSync(tmp, { recursive: true, force: true })
  componer({ guion, size, srcs, meta, tEnd, salida })
  console.log(`[video-demo] tomas crudas en ${crudo} (contienen TODO lo grabado, sin difuminar y con los inicios de sesión: bórralas al terminar)`)
}

const hostOf = (u) => { try { return new URL(u).host } catch { return u } }
const pathOf = (u) => { try { return new URL(u).pathname } catch { return u } }

function cmdRecomponer(guionPath, crudo) {
  if (!guionPath || !crudo) fail('uso: grabar.mjs recomponer <guion.json> <carpeta-crudo> [--salida <video.mp4>]')
  const guion = JSON.parse(fs.readFileSync(guionPath, 'utf8'))
  const t = JSON.parse(fs.readFileSync(path.join(crudo, 'tiempos.json'), 'utf8'))
  const srcs = t.meta.map((_, i) => path.join(crudo, `ventana${i + 1}.webm`))
  componer({ guion, size: t.size, srcs, meta: t.meta, tEnd: t.tEnd, salida: path.resolve(arg('--salida') || crudo.replace(/-crudo\/?$/, '') + '.mp4') })
}

function componer({ guion, size, srcs, meta, tEnd, salida }) {
  const skip = guion.recortarInicioSeg || 0
  const base = meta[0].open
  const sec = (ms) => Math.max(0, (ms - base) / 1000)
  const H = size.height, W = size.width

  // a) Tramos a difuminar en la ventana principal: mientras esté en un sitio dado (datos personales de terceros, etc.).
  const blurs = []
  for (const d of guion.difuminar || []) {
    const navs = meta[0].navs
    for (let i = 0; i < navs.length; i++) {
      if (!hostOf(navs[i].url).endsWith(d.sitio)) continue
      let j = i
      while (j + 1 < navs.length && hostOf(navs[j + 1].url).endsWith(d.sitio)) j++
      blurs.push({ ...d, from: sec(navs[i].at), to: sec(j + 1 < navs.length ? navs[j + 1].at : tEnd + 5000) })
      i = j
    }
  }

  // b) Ventanas emergentes: se superponen centradas sobre la principal mientras estuvieron abiertas. Se omiten los tramos
  //    cuya URL coincide con "ocultarEnVentanas" (por defecto, inicios de sesión: ahí se teclean correo y contraseña).
  const hide = new RegExp(guion.ocultarEnVentanas || 'login|checkpoint|two_step|recover', 'i')
  const overlays = []
  for (let i = 1; i < meta.length; i++) {
    const m = meta[i]
    if (!fs.existsSync(srcs[i]) || !m.w || !m.h) continue
    const close = m.close || tEnd
    const pts = [...m.navs, { at: close, url: '' }]
    for (let k = 0; k + 1 < pts.length; k++) {
      if (!pts[k].url || pts[k].url === 'about:blank' || hide.test(pathOf(pts[k].url))) continue
      const from = pts[k].at, to = pts[k + 1].at
      if (to - from < 400) continue
      const last = overlays[overlays.length - 1]
      if (last && last.i === i && Math.abs(last.toMs - from) < 50) last.toMs = to
      else overlays.push({ i, fromMs: from, toMs: to, open: m.open, w: m.w, h: m.h })
    }
  }

  const args = ['-y', '-loglevel', 'error']
  for (const sfile of [srcs[0], ...overlays.map((o) => srcs[o.i])]) args.push('-i', sfile)
  let cur = '[0:v]', fc = [], k = 0
  for (const b of blurs) {
    const en = `enable='between(t,${b.from.toFixed(2)},${b.to.toFixed(2)})'`
    fc.push(`${cur}split[m${k}][c${k}]`, `[c${k}]crop=${b.ancho}:${b.alto}:${b.x}:${b.y},boxblur=18:3[b${k}]`, `[m${k}][b${k}]overlay=${b.x}:${b.y}:${en}[v${k}]`)
    cur = `[v${k}]`; k++
  }
  overlays.forEach((o, idx) => {
    const a = sec(o.fromMs), z = sec(o.toMs), local = (o.fromMs - o.open) / 1000
    // Playwright graba la ventana emergente escalada a la altura del lienzo, pegada arriba a la izquierda
    const cw = Math.min(W, Math.round((o.w / o.h) * H / 2) * 2)
    const oh = Math.round(H * 0.9 / 2) * 2, ow = Math.round((cw / H) * oh / 2) * 2
    const en = `enable='between(t,${a.toFixed(2)},${z.toFixed(2)})'`
    fc.push(`${cur}drawbox=x=0:y=0:w=iw:h=ih:color=black@0.5:t=fill:${en}[d${k}]`,
      `[${idx + 1}:v]trim=start=${local.toFixed(2)}:end=${(local + z - a).toFixed(2)},setpts=PTS-STARTPTS+${a.toFixed(2)}/TB,crop=${cw}:${H}:0:0,scale=${ow}:${oh}[p${k}]`,
      `[d${k}][p${k}]overlay=(W-w)/2:(H-h)/2:${en}:eof_action=pass[v${k}]`)
    cur = `[v${k}]`; k++
  })
  if (fc.length) args.push('-filter_complex', fc.join(';'), '-map', cur)
  if (skip > 0) args.push('-ss', String(skip))
  args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', '30', '-movflags', '+faststart', '-an', salida)
  if (spawnSync('ffmpeg', args, { stdio: 'inherit' }).status !== 0) {
    // Si la composición falla no se pierde la toma: quedan los archivos sin componer.
    for (let i = 0; i < srcs.length; i++) toMp4(srcs[i], i === 0 ? salida.replace(/\.mp4$/, '-sin-componer.mp4') : salida.replace(/\.mp4$/, `-ventana${i + 1}.mp4`), 0)
    fail('ffmpeg no pudo componer el video; quedaron los archivos sin componer junto a la salida. Si se difuminó algo, esos archivos NO lo tienen.')
  }
  console.log('[video-demo] listo: ' + salida)
  if (blurs.length) console.log('[video-demo] difuminado: ' + blurs.map((b) => `${b.sitio} ${Math.max(0, b.from - skip).toFixed(0)}-${Math.max(0, b.to - skip).toFixed(0)}s`).join(', '))
  if (overlays.length) console.log('[video-demo] ventanas superpuestas: ' + overlays.map((o) => `${Math.max(0, sec(o.fromMs) - skip).toFixed(0)}-${Math.max(0, sec(o.toMs) - skip).toFixed(0)}s`).join(', ') + ' (se omiten los tramos de inicio de sesión)')
}

const [cmd, a, b] = process.argv.slice(2)
if (cmd === 'sesion') await cmdSesion(a, b)
else if (cmd === 'grabar') await cmdGrabar(a)
else if (cmd === 'recomponer') cmdRecomponer(a, b)
else fail('comandos: sesion <url> <archivo> | grabar <guion.json> [--sesion f] [--salida f] [--visible] | recomponer <guion.json> <carpeta-crudo> [--salida f]')

# Script format (`*.src.json`)

The keys are Spanish because the recorder came from the `video-demo` skill; meanings below.

## Top level

| Key | Meaning |
|---|---|
| `ancho`, `alto` | Viewport in CSS px. Desktop 1280×800; mobile 390×844 |
| `movil` | `true` = phone emulation (touch, iPhone UA), recorded at 2× |
| `idioma` | Browser locale, e.g. `en-US` |
| `pausaMs` | Pause after every action (default 900) |
| `pausaFinalMs` | Hold at the end |
| `recortarInicioSeg` | Seconds cut from the raw start (blank page while loading) |
| `subtituloCss` | Extra CSS for the subtitle box, e.g. move it to the top on mobile |
| `esperaMaxMs` | Default wait for an element |
| `difuminar` | Blur boxes per site: `[{ "sitio": "x.com", "x":0,"y":0,"ancho":300,"alto":600 }]` |

## Steps (`pasos`)

| Step | Meaning |
|---|---|
| `{ "ir": url }` | Navigate |
| `{ "tarjeta": "<html>" }` | Full-screen title/closing card over the app; `""` removes it |
| `{ "narrar": "text" }` | Voice only (no subtitle); waits for the clip length. Use over a card |
| `{ "subtitulo": "text", "voz": "spoken", "arriba": true }` | Subtitle + voice; waits for the clip. `voz` overrides the spoken words; `arriba` puts it at the top; `""` clears |
| `{ "clic": selector }` | Moves the visible cursor there, ripple, click |
| `{ "escribir": { "en": selector, "texto": "…", "limpiar": true } }` | Types at human speed (`textoEnv` reads an env var) |
| `{ "tecla": "Enter" }` | Key press |
| `{ "resaltar": selector }` | Yellow box around an element for a moment |
| `{ "desplazar": 400 }` | Scroll (negative = up) |
| `{ "esperar": ms }` | Pause |
| `{ "esperarA": selector }` | Wait until it appears |
| `{ "esperarOculto": selector, "maxSeg": 90 }` | Wait until it disappears, e.g. a Stop/spinner while an AI answers |
| `{ "dictar": { "texto": "…", "boton": selector, "grabando": selector } }` | Voice input: clicks the app's mic button (`boton`), waits for its recording state (`grabando`), and plays a spoken clip into a fake microphone |
| `{ "adjuntar": { "en": "input[type=file]", "archivo": "path.pdf" } }` | Attach a file |
| `{ "manual": true, "hasta": selector }` | A person acts by hand (e.g. a third-party sign-in); resumes on selector, `hastaUrl` or `hastaTecla` |

Any step: `"ms"` (pause after), `"maxSeg"` (how long to wait for the element), `"opcional": true`
(skip on failure, e.g. a dialog that only sometimes shows).

Selectors are Playwright's: `role=button[name="Save"]`, `button:has-text("Flag it") >> visible=true`,
`textarea:visible >> nth=0`. Prefer role and visible text; take them from the source, not guesses.

# Craft checklist pass — 2026-08-03

Product: **Pausey** (`pausey.lizliz.xyz`)  
Type: **calm utility** (desktop break gatekeeper + web preview)  
Starter: 附 A **light** — prm-first, soft selection + scrollbar, optional gentle progress; avoid flashy reveal

## Already present

- Autosave on rhythm settings (`debounce` ~450ms) + visible Saving / Saved
- Demo vs preview honesty notices (`?demo=1`, Tauri vs browser)
- OG / Twitter cards + icons (`index.html`)
- Break meters with real work/break progress (product meters, not scroll chrome)
- Safety / emergency copy with consequences on overlay buttons

## Implemented this pass

| Item | Files |
|---|---|
| 附 A: top scroll progress (gentle) | `src/styles/premium-one-pager.css`, `src/lib/premium-one-pager.ts`, wired in `src/main.tsx` |
| 附 A: soft SVG noise (dark `overlay` blend) | same |
| 附 A: `::selection` + thin scrollbar + smooth scroll + prm kill-switch | same (brand tokens: `#ff885b` → `#ffd36f`) |
| Skip chapter dots | `initPremiumOnePager({ enableChapters: false })` |
| Skip pop-reveal | `enableReveal: false` — calm utility; protect hero LCP |
| `prefers-reduced-motion` on pet / overlay / gatekeeper motion | `src/styles.css` |
| Error copy = fact + next step | `friendlyError()` in `src/main.tsx`; `role="alert"` |
| Empty audit = purpose + CTA hint | audit empty-state in `src/main.tsx` |
| Focus-visible + ≤100ms press feedback | `src/styles.css` buttons |
| theme-color aligned to brand bg | `index.html` `#14100f` |

## Explicitly skipped

- **Chapter dots** — utility dashboard, not narrative long-scroll; &lt;3 structural chapters
- **pop-reveal** — brief: avoid flashy reveal; hero must not blank
- Full 附 A package, Cmd+K, undo toast, OG regen — wrong stage / already covered / low ROI
- Overlay gatekeeper video rewrite — product media, not chrome craft

## Residual P2/P3 (do not implement now)

- Stronger empty states for disabled preview controls (could add one CTA to `?demo=1`)
- Align marketing OG title/description with “forced breaks” product voice (copy pass, not craft)
- Nested progress if overlay ever becomes a long scroller
- Status page / changelog — ops growth, out of this pass

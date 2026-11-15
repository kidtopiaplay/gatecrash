# Gatecrash

Lead a squad of paint-blob Dabs down a coloring-book road: burst through the paper gate
that makes your squad biggest (is +8 better than ×3?), color in the number blocks on the
way, and paint a giant picture at the end. Mental arithmetic at a run — 25 levels in five
regions, every banner pair generated for your squad's exact count, difficulty that follows
the kid. A first-party game for [kidtopiaplay.com](https://kidtopiaplay.com).

Three.js + TypeScript + Vite. Zero asset files: every mesh is a primitive, every texture
and numeral is drawn in code, every sound is synthesized with Web Audio. No network, no
accounts; progress lives in `localStorage` under `gatecrash:save`. Eight languages (en, es,
de, pt, fr, no, ko, zh); the language follows the site's `kidtopia:lang`, then the browser.

## Commands

```bash
npm install
npm run dev      # dev server at localhost:5191
npm test         # Vitest: generator property tests, dials, par, levels, pictures, save, i18n
npm run build    # tsc --noEmit + production build + license/asset/network gate
npm run smoke    # after a build: plays the real dist/ in headless Chromium (keyboard,
                 # touch, a later level, the site's iframe sandbox); SHOTS=<dir> for screenshots
```

Controls: drag, ← → or A D to steer · P or Esc pause · M sound · R restart.

See [VERIFICATION.md](./VERIFICATION.md) for the checks performed, measured bundle size,
visual review and the standalone release's scope.

## License

- Noncommercial use (personal, study, hobby, evaluation, noncommercial
  modifications and redistribution): free under
  [PolyForm Noncommercial 1.0.0](./LICENSE.md).
- **Any commercial use — anything that makes money, including ads,
  subscriptions, resale, SaaS hosting or revenue-supporting business use —
  requires a paid license.** See [COMMERCIAL-LICENSE.md](./COMMERCIAL-LICENSE.md).
- Third-party components keep their own licenses, see
  [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).

This is source-available, not OSI open source: you may download, read and
reuse it for free as long as you do not make money with it. Only the
licensor (© 2026 Aurelio Ochoa) may grant commercial rights.

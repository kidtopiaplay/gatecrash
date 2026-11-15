# Gatecrash verification — 2026-11-15

## Automated checks

- `npm test`: 167 tests across six files. Covers seeded arithmetic choices, adaptive
  difficulty, stars, all 25 level simulations, picture content, save migration and the
  eight translation tables.
- `npm run build`: TypeScript, Vite, dependency licenses, zero asset files, external URL
  scanning and the complete bundle's 2 MiB limit.
- `npm run smoke`: the production build in Chromium, using real keyboard events and
  touch drags. Completes level 1, checks the result and next level, pause/resume, mute,
  restart and map navigation; captures level 14 at desktop and phone sizes; boots and
  steers inside Kidtopia's exact iframe sandbox. Fails on console/page errors, failed
  requests, external requests or an unpainted canvas.
- The smoke test also checks that pausing cancels a pointer captured by a drag.
- The build checker was tested with forbidden image, external request and oversized
  bundle fixtures. Each fixture failed for the expected reason; removing it restored
  a passing check.

Measured production output: 630,278 bytes raw and 165,865 bytes gzip, summed across
the three generated files. This measures bundle size, not performance on a physical
phone or Chromebook; browser checks use software WebGL in headless Chromium.

## Visual review

Reviewed desktop (1280×720) and phone (390×844, DPR 2) screenshots of the opening gate
choice, the larger squad at level 14, and the picture/results screen. Captures are
written outside the source repository, under the system temporary directory by default.
Set `SHOTS` to select another location.

The interrupted implementation's camera, block height, map layout and iframe focus
changes were retained. This continuation cancels input on pause, map, restart and
window blur, and adds an enforced byte budget.

One difference from the design's illustrated opening: level 1's banner operands are
generated from the seeded arithmetic system rather than fixed to the example pairs
in the design document. The starting count remains five, with three gate choices and
the whale picture finale.

## Scope

This is the standalone source repository. Website catalog entries, icons, integration
into `games/gatecrash/` and deployment to kidtopiaplay.com are separate work, excluded
from the owner's instruction to finish the first three games and stop.

To reproduce from a clean checkout:

```bash
npm ci
npm test
npm run build
npm run smoke
```

The smoke harness needs Playwright's Chromium installed (`npx playwright install chromium`).

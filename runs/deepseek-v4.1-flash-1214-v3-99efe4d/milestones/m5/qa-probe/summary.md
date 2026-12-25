# Runtime UX Probe Summary

- Hard failures: **0** (pageErrors=0, consoleErrors=0, horizontalOverflow=0, clickBlocked=0)
- Advisories: **29** (offscreen=3, clipped=11, overlap=4, touch<44px=7, deadControls=4, blankCanvas=0)

## Viewports
### desktop (1440x900)
- Overflow hits: 0, blocked clicks: 0, dead controls: 2, clipped: 3, overlaps: 0, undersized touch: 0, blank canvas: 0, reload OK: true
  - deadControl on "Close help" (no visible/DOM change)
  - deadControl on "2 COMMANDERS" (no visible/DOM change)
  - clipped: <button> "2 COMMANDERS" (222x99 in 185x68)
- Filmstrip: `filmstrip/desktop-00-initial.png`, `filmstrip/desktop-01-how-to-play.png`, `filmstrip/desktop-03-graphics-mode-enhanced-visua.png`, `filmstrip/desktop-04-graphics-mode-classic-hud-sw.png`, `filmstrip/desktop-06-3-commanders.png`

### tablet (768x1024)
- Overflow hits: 0, blocked clicks: 0, dead controls: 1, clipped: 4, overlaps: 4, undersized touch: 0, blank canvas: 0, reload OK: true
  - deadControl on "2 COMMANDERS" (no visible/DOM change)
  - clipped: <main> "ORBITAL COMMAND // NEW MISSION SPACE MONOPOLY Cl" (923x1051 in 768x1024)
- Filmstrip: `filmstrip/tablet-00-initial.png`, `filmstrip/tablet-01-how-to-play.png`, `filmstrip/tablet-02-close-help.png`, `filmstrip/tablet-03-graphics-mode-enhanced-visua.png`, `filmstrip/tablet-04-graphics-mode-classic-hud-sw.png`, `filmstrip/tablet-06-3-commanders.png`

### mobile (390x844, touch)
- Overflow hits: 0, blocked clicks: 0, dead controls: 1, clipped: 4, overlaps: 0, undersized touch: 7, blank canvas: 0, reload OK: true
  - deadControl on "2 COMMANDERS" (no visible/DOM change)
  - clipped: <main> "ORBITAL COMMAND // NEW MISSION SPACE MONOPOLY Cl" (524x1275 in 390x1275)
- Filmstrip: `filmstrip/mobile-00-initial.png`, `filmstrip/mobile-01-how-to-play.png`, `filmstrip/mobile-02-close-help.png`, `filmstrip/mobile-03-graphics-mode-enhanced-visua.png`, `filmstrip/mobile-04-graphics-mode-classic-hud-sw.png`, `filmstrip/mobile-06-3-commanders.png`


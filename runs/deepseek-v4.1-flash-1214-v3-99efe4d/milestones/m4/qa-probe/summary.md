# Runtime UX Probe Summary

- Hard failures: **0** (pageErrors=0, consoleErrors=0, horizontalOverflow=0, clickBlocked=0)
- Advisories: **30** (offscreen=3, clipped=11, overlap=3, touch<44px=7, deadControls=6, blankCanvas=0)

## Viewports
### desktop (1440x900)
- Overflow hits: 0, blocked clicks: 0, dead controls: 2, clipped: 3, overlaps: 0, undersized touch: 0, blank canvas: 0, reload OK: true
  - deadControl on "2 COMMANDERS" (no visible/DOM change)
  - deadControl on "Ion Blue color" (no visible/DOM change)
  - clipped: <button> "2 COMMANDERS" (222x99 in 185x68)
- Filmstrip: `filmstrip/desktop-00-initial.png`, `filmstrip/desktop-01-how-to-play.png`, `filmstrip/desktop-02-close-help.png`, `filmstrip/desktop-04-3-commanders.png`, `filmstrip/desktop-05-4-commanders.png`

### tablet (768x1024)
- Overflow hits: 0, blocked clicks: 0, dead controls: 2, clipped: 4, overlaps: 3, undersized touch: 0, blank canvas: 0, reload OK: true
  - deadControl on "2 COMMANDERS" (no visible/DOM change)
  - deadControl on "Ion Blue color" (no visible/DOM change)
  - clipped: <main> "ORBITAL COMMAND // NEW MISSION SPACE MONOPOLY Cl" (924x1052 in 768x1024)
- Filmstrip: `filmstrip/tablet-00-initial.png`, `filmstrip/tablet-01-how-to-play.png`, `filmstrip/tablet-02-close-help.png`, `filmstrip/tablet-04-3-commanders.png`, `filmstrip/tablet-05-4-commanders.png`

### mobile (390x844, touch)
- Overflow hits: 0, blocked clicks: 0, dead controls: 2, clipped: 4, overlaps: 0, undersized touch: 7, blank canvas: 0, reload OK: true
  - deadControl on "2 COMMANDERS" (no visible/DOM change)
  - deadControl on "Ion Blue color" (no visible/DOM change)
  - clipped: <main> "ORBITAL COMMAND // NEW MISSION SPACE MONOPOLY Cl" (524x1275 in 390x1275)
- Filmstrip: `filmstrip/mobile-00-initial.png`, `filmstrip/mobile-01-how-to-play.png`, `filmstrip/mobile-02-close-help.png`, `filmstrip/mobile-04-3-commanders.png`, `filmstrip/mobile-05-4-commanders.png`


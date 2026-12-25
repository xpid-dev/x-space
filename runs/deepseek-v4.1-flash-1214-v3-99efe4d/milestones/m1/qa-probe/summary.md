# Runtime UX Probe Summary

- Hard failures: **0** (pageErrors=0, consoleErrors=0, horizontalOverflow=0, clickBlocked=0)
- Advisories: **14** (offscreen=0, clipped=11, overlap=0, touch<44px=0, deadControls=3, blankCanvas=0)

## Viewports
### desktop (1440x900)
- Overflow hits: 0, blocked clicks: 0, dead controls: 1, clipped: 3, overlaps: 0, undersized touch: 0, blank canvas: 0, reload OK: true
  - deadControl on "2 COMMANDERS" (no visible/DOM change)
  - clipped: <button> "2 COMMANDERS" (186x118 in 155x81)
- Filmstrip: `filmstrip/desktop-00-initial.png`, `filmstrip/desktop-02-3-commanders.png`, `filmstrip/desktop-03-4-commanders.png`, `filmstrip/desktop-04-start-mission.png`, `filmstrip/desktop-05-new-game.png`

### tablet (768x1024)
- Overflow hits: 0, blocked clicks: 0, dead controls: 1, clipped: 4, overlaps: 0, undersized touch: 0, blank canvas: 0, reload OK: true
  - deadControl on "2 COMMANDERS" (no visible/DOM change)
  - clipped: <main> "ORBITAL COMMAND // NEW MISSION SPACE MONOPOLY Cl" (924x1052 in 768x1024)
- Filmstrip: `filmstrip/tablet-00-initial.png`, `filmstrip/tablet-02-3-commanders.png`, `filmstrip/tablet-03-4-commanders.png`, `filmstrip/tablet-04-start-mission.png`, `filmstrip/tablet-05-new-game.png`

### mobile (390x844, touch)
- Overflow hits: 0, blocked clicks: 0, dead controls: 1, clipped: 4, overlaps: 0, undersized touch: 0, blank canvas: 0, reload OK: true
  - deadControl on "2 COMMANDERS" (no visible/DOM change)
  - clipped: <main> "ORBITAL COMMAND // NEW MISSION SPACE MONOPOLY Cl" (523x844 in 390x844)
- Filmstrip: `filmstrip/mobile-00-initial.png`, `filmstrip/mobile-02-3-commanders.png`, `filmstrip/mobile-03-4-commanders.png`, `filmstrip/mobile-04-start-mission.png`, `filmstrip/mobile-05-new-game.png`


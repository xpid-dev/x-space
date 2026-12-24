# Runtime UX Probe Summary

- Hard failures: **0** (pageErrors=0, consoleErrors=0, horizontalOverflow=0, clickBlocked=0)
- Advisories: **16** (offscreen=0, clipped=0, overlap=0, touch<44px=10, deadControls=6, blankCanvas=0)

## Viewports
### desktop (1440x900)
- Overflow hits: 0, blocked clicks: 0, dead controls: 2, clipped: 0, overlaps: 0, undersized touch: 0, blank canvas: 0, reload OK: true
  - deadControl on "2 players" (no visible/DOM change)
  - deadControl on "Hull color 1 for player 1" (no visible/DOM change)
- Filmstrip: `filmstrip/desktop-00-initial.png`, `filmstrip/desktop-02-3-players.png`, `filmstrip/desktop-03-4-players.png`, `filmstrip/desktop-05-hull-color-2-for-player-1.png`, `filmstrip/desktop-06-hull-color-3-for-player-1.png`

### tablet (768x1024)
- Overflow hits: 0, blocked clicks: 0, dead controls: 2, clipped: 0, overlaps: 0, undersized touch: 0, blank canvas: 0, reload OK: true
  - deadControl on "2 players" (no visible/DOM change)
  - deadControl on "Hull color 1 for player 1" (no visible/DOM change)
- Filmstrip: `filmstrip/tablet-00-initial.png`, `filmstrip/tablet-02-3-players.png`, `filmstrip/tablet-03-4-players.png`, `filmstrip/tablet-05-hull-color-2-for-player-1.png`, `filmstrip/tablet-06-hull-color-3-for-player-1.png`

### mobile (390x844, touch)
- Overflow hits: 0, blocked clicks: 0, dead controls: 2, clipped: 0, overlaps: 0, undersized touch: 10, blank canvas: 0, reload OK: true
  - deadControl on "2 players" (no visible/DOM change)
  - deadControl on "Hull color 1 for player 1" (no visible/DOM change)
  - touch target: "Name for player 1" (322x38px)
- Filmstrip: `filmstrip/mobile-00-initial.png`, `filmstrip/mobile-02-3-players.png`, `filmstrip/mobile-03-4-players.png`, `filmstrip/mobile-05-hull-color-2-for-player-1.png`, `filmstrip/mobile-06-hull-color-3-for-player-1.png`


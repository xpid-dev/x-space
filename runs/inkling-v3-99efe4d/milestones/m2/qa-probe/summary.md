# Runtime UX Probe Summary

- Hard failures: **0** (pageErrors=0, consoleErrors=0, horizontalOverflow=0, clickBlocked=0)
- Advisories: **6** (offscreen=0, clipped=0, overlap=0, touch<44px=3, deadControls=3, blankCanvas=0)

## Viewports
### desktop (1440x900)
- Overflow hits: 0, blocked clicks: 0, dead controls: 1, clipped: 0, overlaps: 0, undersized touch: 0, blank canvas: 0, reload OK: true
  - deadControl on "1 2 2 PLAYERS Quick · tight focus" (no visible/DOM change)
- Filmstrip: `filmstrip/desktop-00-initial.png`, `filmstrip/desktop-02-1-2-3-3-players-balanced-pac.png`, `filmstrip/desktop-03-1-2-3-4-4-players-every-seat.png`, `filmstrip/desktop-04-start-match.png`, `filmstrip/desktop-05-new-game.png`

### tablet (768x1024)
- Overflow hits: 0, blocked clicks: 0, dead controls: 1, clipped: 0, overlaps: 0, undersized touch: 0, blank canvas: 0, reload OK: true
  - deadControl on "1 2 2 PLAYERS Quick · tight focus" (no visible/DOM change)
- Filmstrip: `filmstrip/tablet-00-initial.png`, `filmstrip/tablet-02-1-2-3-3-players-balanced-pac.png`, `filmstrip/tablet-03-1-2-3-4-4-players-every-seat.png`, `filmstrip/tablet-04-start-match.png`, `filmstrip/tablet-05-new-game.png`

### mobile (390x844, touch)
- Overflow hits: 0, blocked clicks: 0, dead controls: 1, clipped: 0, overlaps: 0, undersized touch: 3, blank canvas: 0, reload OK: true
  - deadControl on "1 2 2 PLAYERS Quick · tight focus" (no visible/DOM change)
- Filmstrip: `filmstrip/mobile-00-initial.png`, `filmstrip/mobile-02-1-2-3-3-players-balanced-pac.png`, `filmstrip/mobile-03-1-2-3-4-4-players-every-seat.png`, `filmstrip/mobile-04-start-match.png`, `filmstrip/mobile-05-new-game.png`


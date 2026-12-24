# Runtime UX Probe Summary

- Hard failures: **0** (pageErrors=0, consoleErrors=0, horizontalOverflow=0, clickBlocked=0)
- Advisories: **6** (offscreen=0, clipped=0, overlap=0, touch<44px=3, deadControls=3, blankCanvas=0)

## Viewports
### desktop (1440x900)
- Overflow hits: 0, blocked clicks: 0, dead controls: 1, clipped: 0, overlaps: 0, undersized touch: 0, blank canvas: 0, reload OK: true
  - deadControl on "2 players" (no visible/DOM change)
- Filmstrip: `filmstrip/desktop-00-initial.png`, `filmstrip/desktop-02-3-players.png`, `filmstrip/desktop-03-4-players.png`, `filmstrip/desktop-04-launch-match.png`, `filmstrip/desktop-05-new-game-back-to-setup.png`

### tablet (768x1024)
- Overflow hits: 0, blocked clicks: 0, dead controls: 1, clipped: 0, overlaps: 0, undersized touch: 0, blank canvas: 0, reload OK: true
  - deadControl on "2 players" (no visible/DOM change)
- Filmstrip: `filmstrip/tablet-00-initial.png`, `filmstrip/tablet-02-3-players.png`, `filmstrip/tablet-03-4-players.png`, `filmstrip/tablet-04-launch-match.png`, `filmstrip/tablet-05-new-game-back-to-setup.png`

### mobile (390x844, touch)
- Overflow hits: 0, blocked clicks: 0, dead controls: 1, clipped: 0, overlaps: 0, undersized touch: 3, blank canvas: 0, reload OK: true
  - deadControl on "2 players" (no visible/DOM change)
- Filmstrip: `filmstrip/mobile-00-initial.png`, `filmstrip/mobile-02-3-players.png`, `filmstrip/mobile-03-4-players.png`, `filmstrip/mobile-04-launch-match.png`, `filmstrip/mobile-05-new-game-back-to-setup.png`


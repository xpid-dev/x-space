<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import { gameStore, type MovementEvent } from "$lib/stores/game.svelte";
	import { graphicsStore } from "$lib/stores/graphics.svelte";
	import HudPanel from "$lib/components/hud/HudPanel.svelte";
	import TurnBanner from "$lib/components/hud/TurnBanner.svelte";
	import GameDialogs from "$lib/components/hud/dialogs/GameDialogs.svelte";
	import TileInspector from "./TileInspector.svelte";
	import { shipColor, shipIcon } from "./visuals";
	import Tile from "./Tile.svelte";
	import { ringToCell } from "./layout";
	import SpaceBackdrop from "./SpaceBackdrop.svelte";
	import EffectsLayer from "./EffectsLayer.svelte";
	import { moveDurationMs } from "./movement";
	import { noteWaapiEnd, noteWaapiStart } from "./animation-stats";

	const players = $derived(gameStore.game?.players ?? []);
	// Enhanced Visuals (M5): the effective graphics mode — reduced motion
	// forces "classic" inside the store, so this flag alone gates the canvas
	// backdrop, the effects layer, and the trail-flavored movement variant.
	const enhanced = $derived(graphicsStore.mode === "enhanced");
	// Eliminated pilots leave the board (their tokens unmount; the engine keeps
	// their settled position for the record).
	const onBoard = $derived(players.filter((player) => !player.isEliminated));

	// Landscape (wider-than-tall) viewports get the full-bleed board with the HUD
	// in the center void; portrait viewports dock the HUD below. Exactly one
	// HudPanel is ever in the DOM (test/aria uniqueness); the board geometry
	// itself is driven by the same media query in CSS.
	const landscapeQuery =
		typeof window === "undefined" ? null : window.matchMedia("(min-aspect-ratio: 1/1)");
	let landscape = $state(landscapeQuery?.matches ?? false);

	let gridEl = $state<HTMLDivElement | null>(null);
	let reducedMotion = $state(false);

	// Non-reactive caches (rebuilt lazily; cleared on resize).
	const tileCache = new Map<number, HTMLElement>();
	const running = new Map<number, Animation>();
	// Enhanced-mode comet-tail ghosts in flight (cancelled + cleared on mode
	// toggle or unmount; every animation is tracked in waapiLive).
	const trails: Animation[] = [];
	const TRAIL_GHOSTS = 3;

	function tileEl(index: number): HTMLElement | null {
		const cached = tileCache.get(index);
		if (cached?.isConnected) return cached;
		const el = gridEl?.querySelector<HTMLElement>(`[data-tile-index="${index}"]`) ?? null;
		if (el) tileCache.set(index, el);
		return el;
	}

	function tokenEl(playerId: number): HTMLDivElement | null {
		return gridEl?.querySelector<HTMLDivElement>(`.token[data-player="${playerId}"]`) ?? null;
	}

	/**
	 * Center of a player's 2×2 sub-grid slot on a tile, in grid-local px.
	 * Derived from the tile's live .tile-slots element — the DOM is the single
	 * source of truth, so tokens always land exactly on the slot markers at
	 * every viewport and geometry.
	 */
	function slotCenter(tile: HTMLElement, playerId: number): { x: number; y: number } {
		const grid = gridEl?.getBoundingClientRect();
		const slots = tile.querySelector<HTMLElement>(".tile-slots");
		const rect = (slots ?? tile).getBoundingClientRect();
		if (!grid) return { x: 0, y: 0 };
		const col = playerId % 2;
		const row = Math.floor(playerId / 2) % 2;
		return {
			x: rect.left - grid.left + (rect.width * (col + 0.5)) / 2,
			y: rect.top - grid.top + (rect.height * (row + 0.5)) / 2,
		};
	}

	/** Token size in px: fits inside one sub-grid cell with a little air. */
	function tokenSize(tile: HTMLElement): number {
		const slots = tile.querySelector<HTMLElement>(".tile-slots");
		const rect = (slots ?? tile).getBoundingClientRect();
		return Math.max(9, Math.min(26, Math.min(rect.width / 2, rect.height / 2) * 0.85));
	}

	/**
	 * Center of a whole tile (not a sub-slot) in grid-local px — the anchor
	 * point for the enhanced effects layer (warp streaks, vortex, badges).
	 */
	function tileCenterOf(index: number): { x: number; y: number } | null {
		const tile = tileEl(index);
		const grid = gridEl?.getBoundingClientRect();
		if (!tile || !grid) return null;
		const rect = tile.getBoundingClientRect();
		return { x: rect.left - grid.left + rect.width / 2, y: rect.top - grid.top + rect.height / 2 };
	}

	function translate(x: number, y: number, size: number, scale = 1): string {
		return `translate(${x - size / 2}px, ${y - size / 2}px) scale(${scale})`;
	}

	/** Snaps one token to its settled slot (no animation). */
	function placeToken(playerId: number, position: number): void {
		const el = tokenEl(playerId);
		const tile = tileEl(position);
		if (!el || !tile) return;
		const center = slotCenter(tile, playerId);
		const size = tokenSize(tile);
		el.style.width = `${size}px`;
		el.style.height = `${size}px`;
		el.style.transform = translate(center.x, center.y, size);
	}

	function layoutAll(): void {
		for (const player of onBoard) {
			placeToken(player.id, player.position);
		}
	}

	/**
	 * Enhanced movement flavor (M5): comet-tail ghosts that replay the exact
	 * flight keyframes a beat behind the ship, fading as they go. Pure garnish
	 * — each ghost is a tracked WAAPI animation removed on finish/cancel.
	 */
	function spawnTrails(source: HTMLElement, frames: Keyframe[], duration: number): void {
		const layer = source.parentElement;
		if (layer === null) return;
		const ghostFrames = frames.map((frame, i) => ({
			...frame,
			opacity: i === 0 || i === frames.length - 1 ? 0 : 0.38,
		}));
		for (let i = 1; i <= TRAIL_GHOSTS; i += 1) {
			const ghost = source.cloneNode(true) as HTMLDivElement;
			// The clone is garnish: strip every test/selector hook so it can
			// never collide with the real token (data-player feeds tokenEl).
			ghost.removeAttribute("data-testid");
			ghost.removeAttribute("data-player");
			ghost.removeAttribute("data-position");
			ghost.removeAttribute("data-trapped");
			ghost.className = "token token--trail";
			const animation = ghost.animate(ghostFrames, {
				duration,
				delay: i * 75,
				fill: "backwards",
			});
			layer.append(ghost);
			trails.push(animation);
			noteWaapiStart();
			const settle = (): void => {
				const at = trails.indexOf(animation);
				if (at >= 0) trails.splice(at, 1);
				noteWaapiEnd();
				ghost.remove();
			};
			animation.finished.then(settle, settle);
		}
	}

	/**
	 * Animates a settled move: tile-by-tile hops along the ring path, or a
	 * collapse-and-reappear warp when a wormhole fired. Pure view layer —
	 * engine state is already final; gameplay never waits on this.
	 */
	function animateMove(ev: MovementEvent): void {
		const el = tokenEl(ev.playerId);
		const fromTile = tileEl(ev.from);
		if (!el || !fromTile) return;

		running.get(ev.playerId)?.cancel();

		const size = tokenSize(fromTile);
		const from = slotCenter(fromTile, ev.playerId);
		const frames: Keyframe[] = [
			{ transform: translate(from.x, from.y, size), easing: "cubic-bezier(0.3, 0.1, 0.3, 1)" },
		];

		if (ev.warp) {
			const [landedIndex, targetIndex] = ev.warp;
			const landedTile = tileEl(landedIndex);
			const targetTile = tileEl(targetIndex);
			if (!landedTile || !targetTile) return;
			const landed = slotCenter(landedTile, ev.playerId);
			const target = slotCenter(targetTile, ev.playerId);
			frames.push({ transform: translate(landed.x, landed.y, size), easing: "ease-out" });
			frames.push({
				transform: translate(landed.x, landed.y, size, 0.12),
				opacity: 0.25,
				easing: "cubic-bezier(0.7, 0, 0.84, 0)",
			});
			frames.push({
				transform: translate(target.x, target.y, size, 0.12),
				opacity: 0.25,
				easing: "cubic-bezier(0.16, 1, 0.3, 1)",
			});
			frames.push({ transform: translate(target.x, target.y, size), opacity: 1 });
			el.classList.add("token--warping");
		} else {
			const hop = size * 0.5;
			let previous = from;
			for (const index of ev.path) {
				const tile = tileEl(index);
				if (!tile) return;
				const center = slotCenter(tile, ev.playerId);
				frames.push({
					transform: translate((previous.x + center.x) / 2, (previous.y + center.y) / 2 - hop, size, 1.07),
				});
				frames.push({ transform: translate(center.x, center.y, size), easing: "ease-out" });
				previous = center;
			}
			el.classList.add("token--moving");
		}

		// Card-jump leg (M3): a card effect can hurl the ship somewhere else
		// entirely — collapse-and-reappear there with the same slipspace flavor
		// as a wormhole warp. Mutually exclusive with `warp` in practice.
		if (ev.cardJump) {
			const [jumpFrom, jumpTo] = ev.cardJump;
			const sourceTile = tileEl(jumpFrom);
			const targetTile = tileEl(jumpTo);
			if (sourceTile && targetTile) {
				const a = slotCenter(sourceTile, ev.playerId);
				const b = slotCenter(targetTile, ev.playerId);
				frames.push({ transform: translate(a.x, a.y, size), easing: "ease-out" });
				frames.push({
					transform: translate(a.x, a.y, size, 0.12),
					opacity: 0.25,
					easing: "cubic-bezier(0.7, 0, 0.84, 0)",
				});
				frames.push({
					transform: translate(b.x, b.y, size, 0.12),
					opacity: 0.25,
					easing: "cubic-bezier(0.16, 1, 0.3, 1)",
				});
				frames.push({ transform: translate(b.x, b.y, size), opacity: 1 });
				el.classList.add("token--warping");
			}
		}

		const duration = moveDurationMs(ev.path.length, ev.warp !== null, ev.cardJump !== null);
		const animation = el.animate(frames, { duration, fill: "none" });
		running.set(ev.playerId, animation);
		// Enhanced Visuals: comet-tail ghosts + the board-wide glow class
		// (.board--enhanced .token--moving in m5.css) ride along with the flight.
		if (enhanced) spawnTrails(el, frames, duration);
		animation.finished
			.then(() => {
				if (running.get(ev.playerId) === animation) {
					running.delete(ev.playerId);
					el.classList.remove("token--moving", "token--warping");
				}
			})
			.catch(() => undefined); // superseded by a newer move or canceled on unmount
	}

	// Track viewport resizes: rebuild tile cache and re-snap tokens.
	$effect(() => {
		const node = gridEl;
		if (!node) return;
		const observer = new ResizeObserver(() => {
			tileCache.clear();
			layoutAll();
		});
		observer.observe(node);
		return () => observer.disconnect();
	});

	// Track prefers-reduced-motion (live changes included).
	$effect(() => {
		const query = window.matchMedia("(prefers-reduced-motion: reduce)");
		reducedMotion = query.matches;
		const onChange = (event: MediaQueryListEvent) => {
			reducedMotion = event.matches;
		};
		query.addEventListener("change", onChange);
		return () => query.removeEventListener("change", onChange);
	});

	// Track landscape/portrait for HUD placement (same query the CSS uses).
	$effect(() => {
		if (!landscapeQuery) return;
		const onChange = (event: MediaQueryListEvent) => {
			landscape = event.matches;
		};
		landscape = landscapeQuery.matches;
		landscapeQuery.addEventListener("change", onChange);
		return () => landscapeQuery.removeEventListener("change", onChange);
	});

	// Snap tokens to settled positions whenever the engine state changes
	// (layoutAll reads player positions, so this effect tracks them).
	$effect(() => {
		tileCache.clear();
		layoutAll();
	});

	// Animate the latest settled move (declared after snapping so base
	// transforms are already final when the animation takes over).
	$effect(() => {
		const ev = gameStore.movement;
		if (!ev || reducedMotion) return;
		animateMove(ev);
	});

	// Cancel in-flight animations on unmount AND on graphics-mode flips
	// (mid-game toggles re-run this cleanup): every flight and trail ghost is
	// cancelled and tokens re-snap, so Enhanced ⇄ Classic never leaves a
	// half-finished ship or a stale ghost on the board.
	$effect(() => {
		void enhanced;
		return () => {
			for (const animation of running.values()) animation.cancel();
			running.clear();
			for (const animation of trails) animation.cancel();
			trails.length = 0;
			tileCache.clear();
			layoutAll();
		};
	});
</script>

<div class="board starfield" class:board--enhanced={enhanced}>
	{#if enhanced}
		<!-- M5: parallax starfield + nebula canvas BEHIND the board (negative
		z-index inside the isolated .board--enhanced stacking context). Pauses on
		visibilitychange; unmounting it (mode toggle) cancels the rAF loop. -->
		<SpaceBackdrop />
	{/if}
	<div class="board-frame">
		<div class="board-grid" bind:this={gridEl} data-testid="board">
			{#each BOARD as space (space.index)}
				<Tile {space} />
			{/each}

			{#if landscape}
				<div class="board-hud-center">
					<HudPanel variant="center" />
				</div>
			{:else}
				<div class="board-void-mark" aria-hidden="true">
					Space<br />
					Monopoly
				</div>
			{/if}

			<div class="token-layer" aria-hidden="true">
				{#each onBoard as player (player.id)}
					{@const ShipGlyph = shipIcon(player.icon)}
					<div
						class="token"
						class:token--trapped={player.inBlackHole}
						data-testid={`token-${player.id}`}
						data-player={player.id}
						data-position={player.position}
						data-trapped={player.inBlackHole}
						style="--ship: {shipColor(player.color, player.id)}"
					>
						<ShipGlyph class="token-icon" stroke-width={2.4} />
					</div>
				{/each}
			</div>

			{#if enhanced}
				<!-- M5 special effects: warp streaks, vortex rings, flyby badges.
				pointer-events:none garnish above the tokens, cancelled wholesale
				when the mode toggles off. -->
				<EffectsLayer tileCenter={tileCenterOf} />
			{/if}

			<!--
				M4 fix (QA-2): the handoff toast is a grid item placed in the grid's
				empty center void (rows/cols 2–7) — a region that provably holds no
				tiles — so it can never cover the perimeter at any viewport.
			-->
			<TurnBanner />
		</div>
	</div>

	<!--
		M4: read-only tile scan. Phone-portrait CSS makes it a scan card
		centered in the board's center void — it never compresses the board and
		never covers a tile (QA-8); tablet portrait keeps it as a flow child
		between the board and the dock; landscape docks it as a fixed side
		panel. Layered under dialogs, never blocks the turn.
	-->
	<TileInspector />

	{#if !landscape}
		<div class="board-dock">
			<HudPanel variant="dock" />
		</div>
	{/if}

	<GameDialogs />
</div>
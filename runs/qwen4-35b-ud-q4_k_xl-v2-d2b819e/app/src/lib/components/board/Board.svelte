<script lang="ts">
	import { BOARD, BLACK_HOLE_INDEX, EARTH_INDEX, WORMHOLE_BETA_INDEX } from '$lib/engine/board';
	import type { MoveSummary, Player } from '$lib/engine/types';
	import { sfx } from '$lib/audio/sfx';
	import { fx } from '$lib/graphics/fx';
	import { game } from '$lib/stores/game.svelte';
	import { graphics } from '$lib/stores/graphics.svelte';
	import { SHIP_COLORS } from '$lib/ship-colors';
	import BoardFX from '../graphics/BoardFX.svelte';
	import CenterHud from '../hud/CenterHud.svelte';
	import Tile from './Tile.svelte';

	/** Tile elements by space index and token elements by player id (FLIP source). */
	const tileEls = new Map<number, HTMLElement>();
	const tokenEls = new Map<number, HTMLElement>();
	let boardEl = $state<HTMLElement | null>(null);

	// Seeded from the live match so resuming a saved game does not replay the
	// last flight — the token already rests in its settled tile.
	let handledSeq = game.state?.lastMove?.seq ?? 0;
	let currentAnim: Animation | null = null;
	/** Pending step-blip timers (cleared when a flight is cancelled or settles). */
	let stepTimers: ReturnType<typeof setTimeout>[] = [];

	function clearStepTimers(): void {
		for (const timer of stepTimers) clearTimeout(timer);
		stepTimers = [];
	}

	/** Schedule one step blip per tile, synced to the FLIP hop cadence. */
	function scheduleStepBlips(steps: number): void {
		clearStepTimers();
		for (let i = 0; i < steps; i += 1) {
			stepTimers.push(setTimeout(() => sfx.play('step'), i * HOP_MS + 60));
		}
	}

	const occupantsBySpace = $derived.by(() => {
		const map = new Map<number, Player[]>();
		for (const space of BOARD) map.set(space.index, []);
		if (game.state) {
			for (const player of game.state.players) map.get(player.position)!.push(player);
		}
		return map;
	});

	/** Latest move that paid an Earth grant (pass, landing, or Beta warp). */
	const grantFlash = $derived.by(() => {
		const move = game.state?.lastMove;
		if (!move) return null;
		return move.passedEarth || move.warp?.from === WORMHOLE_BETA_INDEX ? move : null;
	});

	/** Latest move that paid rent (floats the debt over the landing tile). */
	const rentFlash = $derived.by(() => {
		const move = game.state?.lastMove;
		if (!move || move.landing.kind !== 'rent') return null;
		return { seq: move.seq, space: move.landing.space, amount: move.landing.amount ?? 0 };
	});

	function registerTile(index: number, el: HTMLElement | null): void {
		if (el) {
			tileEls.set(index, el);
		} else {
			// Drop the entry only if it is genuinely detached (a newer element
			// may already have replaced it during a tile-to-tile token move).
			const current = tileEls.get(index);
			if (current && !current.isConnected) tileEls.delete(index);
		}
	}

	function registerToken(playerId: number, el: HTMLElement | null): void {
		if (el) {
			tokenEls.set(playerId, el);
		} else {
			const current = tokenEls.get(playerId);
			if (current && !current.isConnected) tokenEls.delete(playerId);
		}
	}

	/** Visual center of a space tile, in board-relative px. */
	function tileCenter(index: number): { x: number; y: number } | null {
		const tile = tileEls.get(index);
		if (!tile || !boardEl) return null;
		const tileRect = tile.getBoundingClientRect();
		const boardRect = boardEl.getBoundingClientRect();
		return {
			x: tileRect.left - boardRect.left + tileRect.width / 2,
			y: tileRect.top - boardRect.top + tileRect.height / 2,
		};
	}

	/** 2×2 sub-grid quadrants within a tile, as fractions of tile size. */
	const QUADRANTS = [
		{ x: -0.25, y: -0.25 },
		{ x: 0.25, y: -0.25 },
		{ x: -0.25, y: 0.25 },
		{ x: 0.25, y: 0.25 },
	] as const;

	/** Visual center of a player's quadrant on a space, in board-relative px. */
	function pointFor(space: number, playerId: number): { x: number; y: number } | null {
		const tile = tileEls.get(space);
		if (!tile || !boardEl) return null;
		const tileRect = tile.getBoundingClientRect();
		const boardRect = boardEl.getBoundingClientRect();
		const q = QUADRANTS[playerId % 4]!;
		return {
			x: tileRect.left - boardRect.left + tileRect.width * (0.5 + q.x),
			y: tileRect.top - boardRect.top + tileRect.height * (0.5 + q.y),
		};
	}

	const HOP_MS = 85;
	const WARP_MS = 300;
	const ARC_LIFT = 9;
	const ARC_LIFT_ENHANCED = 13;
	const EASE = 'cubic-bezier(0.35, 0.1, 0.65, 1)';

	/**
	 * Animate a settled engine transition: the token already sits in its final
	 * tile (DOM follows the engine instantly); this replay is a pure visual
	 * FLIP — tile-by-tile hops with a slight arc, plus a collapse/jump/reform
	 * streak when a wormhole warp is involved. Enhanced Visuals layer on top:
	 * a deeper arc, a ship-colored canvas flight trail, and dedicated bursts
	 * for warp jumps, Black Hole captures and Earth grant flybys.
	 */
	function animateMove(move: MoveSummary): void {
		const token = tokenEls.get(move.playerIndex);
		if (!token || !boardEl || graphics.reducedMotion) return;

		// A newer roll cancels any in-flight flight; the token re-departs from
		// its engine-known origin rather than a half-played frame.
		currentAnim?.cancel();
		currentAnim = null;
		clearStepTimers();

		const enhanced = graphics.effective === 'enhanced';
		const arcLift = enhanced ? ARC_LIFT_ENHANCED : ARC_LIFT;
		const boardRect = boardEl.getBoundingClientRect();
		const tokenRect = token.getBoundingClientRect();
		const home = {
			x: tokenRect.left + tokenRect.width / 2 - boardRect.left,
			y: tokenRect.top + tokenRect.height / 2 - boardRect.top,
		};

		const fromPoint = pointFor(move.from, move.playerIndex);
		if (!fromPoint) return;

		const offsetOf = (p: { x: number; y: number }) => ({ x: p.x - home.x, y: p.y - home.y });
		const tr = (o: { x: number; y: number }, scale: number) =>
			`translate(${o.x.toFixed(2)}px, ${o.y.toFixed(2)}px) scale(${scale})`;

		const hopTotal = move.path.length * HOP_MS;
		const total = hopTotal + (move.warp ? WARP_MS : 0);
		const keyframes: Keyframe[] = [];

		const start = offsetOf(fromPoint);
		keyframes.push({ offset: 0, transform: tr(start, 1), easing: EASE });

		let prev = start;
		move.path.forEach((space, i) => {
			const point = pointFor(space, move.playerIndex);
			if (!point) return;
			const o = offsetOf(point);
			keyframes.push({
				offset: ((i + 0.5) * HOP_MS) / total,
				transform: tr({ x: (prev.x + o.x) / 2, y: (prev.y + o.y) / 2 - arcLift }, 1.06),
				easing: EASE,
			});
			keyframes.push({ offset: ((i + 1) * HOP_MS) / total, transform: tr(o, 1), easing: EASE });
			prev = o;
		});

		if (move.warp) {
			const destPoint = pointFor(move.warp.to, move.playerIndex);
			if (destPoint) {
				const dest = offsetOf(destPoint);
				const hopEnd = hopTotal / total;
				// Collapse into the wormhole mouth, cut across the board, reform.
				keyframes.push({
					offset: hopEnd + (0.35 * WARP_MS) / total,
					transform: `${tr(prev, 0.12)} rotate(260deg)`,
					opacity: 0.45,
					easing: 'ease-in',
				});
				keyframes.push({
					offset: hopEnd + (0.45 * WARP_MS) / total,
					transform: `${tr(dest, 0.12)} rotate(260deg)`,
					opacity: 0.45,
				});
				keyframes.push({ offset: 1, transform: tr(dest, 1), opacity: 1, easing: 'ease-out' });
			}
		}
		keyframes.push({ offset: 1, transform: tr({ x: 0, y: 0 }, 1), opacity: 1 });

		const anim = token.animate(keyframes, { duration: total, fill: 'none' });
		currentAnim = anim;
		game.setAnimating(true);
		scheduleStepBlips(move.path.length);

		// Enhanced Visuals: hand the flight to the canvas effects layer.
		if (enhanced) {
			const player = game.state?.players[move.playerIndex];
			const trailColor = player ? SHIP_COLORS[player.shipColor].css : '#e2e8f0';
			fx.beginFlight(() => {
				if (!token.isConnected || !boardEl) return null;
				const tokenRect = token.getBoundingClientRect();
				const rect = boardEl.getBoundingClientRect();
				return {
					x: tokenRect.left + tokenRect.width / 2 - rect.left,
					y: tokenRect.top + tokenRect.height / 2 - rect.top,
				};
			}, trailColor);

			const warp = move.warp;
			if (warp) {
				// Hyperspace streaks fire as the ship collapses into the mouth.
				stepTimers.push(
					setTimeout(() => {
						const mouth = tileCenter(warp.from);
						const exit = tileCenter(warp.to);
						if (mouth && exit) fx.warpBurst(mouth, exit);
					}, Math.max(hopTotal - 30, 0)),
				);
			}
			if (move.trapped) {
				// One-shot inward pull as the ship is captured at the Black Hole.
				stepTimers.push(
					setTimeout(() => {
						const center = tileCenter(BLACK_HOLE_INDEX);
						if (center) fx.blackHolePull(center);
					}, Math.max(total - 90, 0)),
				);
			}
			if (move.passedEarth) {
				// Earth flyby burst rides along with the DOM +200 CR badge.
				stepTimers.push(
					setTimeout(() => {
						const center = tileCenter(EARTH_INDEX);
						if (center) fx.earthBurst(center);
					}, Math.max(total - 90, 0)),
				);
			}
		}

		const pulseTiles = move.warp
			? [move.warp.from, move.warp.to]
					.map((index) => tileEls.get(index))
					.filter((el): el is HTMLElement => el != null)
			: [];
		for (const el of pulseTiles) el.classList.add('warp-pulse');

		const settle = () => {
			clearStepTimers();
			for (const el of pulseTiles) el.classList.remove('warp-pulse');
			if (currentAnim === anim) {
				currentAnim = null;
				fx.endFlight();
				game.setAnimating(false);
			}
		};
		anim.finished.then(settle, settle); // cancel() rejects → settle too
	}

	// Ambient event-horizon vortex while any ship is trapped (Enhanced only).
	// The engine settles instantly; this only switches the canvas layer on/off.
	$effect(() => {
		const trapped = game.state
			? game.state.players.filter((player) => player.inBlackHole).length
			: 0;
		if (graphics.effective !== 'enhanced' || trapped === 0) {
			fx.setVortex(null);
			return;
		}
		fx.setVortex(tileCenter(BLACK_HOLE_INDEX), trapped);
	});

	// The engine settles instantly; $effect runs after the DOM has moved the
	// token into its final tile, so the FLIP measures the true layout position.
	$effect(() => {
		const move = game.state?.lastMove ?? null;
		if (!move || move.seq <= handledSeq) return;
		handledSeq = move.seq;
		animateMove(move);
	});
</script>

<div class="board-frame" bind:this={boardEl} data-board data-animating={game.isAnimating ? 'true' : 'false'}>
	<div class="board-grid">
		{#each BOARD as space (space.index)}
			<Tile
				space={space}
				occupants={occupantsBySpace.get(space.index) ?? []}
				registerTile={registerTile}
				registerToken={registerToken}
				grantFlash={grantFlash}
				rentFlash={rentFlash}
			/>
		{/each}
		<div class="board-center" style="grid-row: 2 / 8; grid-column: 2 / 8;">
			<CenterHud />
		</div>
	</div>
	{#if graphics.effective === 'enhanced'}
		<BoardFX />
	{/if}
</div>

<style>
	.board-frame {
		position: relative;
		width: min(100%, calc(100dvh - 8.75rem));
		aspect-ratio: 1;
		padding: clamp(6px, 1.1vmin, 11px);
		border-radius: 18px;
		border: 1px solid var(--chassis-edge);
		background:
			radial-gradient(ellipse 120% 85% at 50% 0%, oklch(0.23 0.05 262 / 0.5), transparent 58%),
			linear-gradient(160deg, oklch(0.19 0.035 262), oklch(0.14 0.025 262));
		box-shadow:
			0 26px 70px -32px rgb(0 0 0 / 0.95),
			0 0 90px -34px var(--void-glow),
			inset 0 1px 0 oklch(0.45 0.05 262 / 0.22);
	}

	.board-grid {
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		grid-template-rows: repeat(8, 1fr);
		gap: clamp(2px, 0.42vmin, 4px);
		width: 100%;
		height: 100%;
	}

	.board-center {
		position: relative;
		display: grid;
		place-items: center;
		padding: clamp(5px, 1.2vmin, 12px);
		border-radius: 12px;
		background: radial-gradient(ellipse 95% 85% at 50% 42%, oklch(0.21 0.05 262 / 0.42), transparent 78%);
	}

	/* Ambient orbital rings behind the console panel. */
	.board-center::before,
	.board-center::after {
		content: "";
		position: absolute;
		pointer-events: none;
		border-radius: 50%;
	}

	.board-center::before {
		inset: 9%;
		border: 1px dashed oklch(0.62 0.09 250 / 0.14);
	}

	.board-center::after {
		inset: 24%;
		border: 1px solid oklch(0.62 0.09 250 / 0.1);
		background: radial-gradient(
			5px 5px at 50% 1%,
			oklch(0.85 0.12 200 / 0.5),
			transparent 70%
		);
	}

	.board-center > * {
		position: relative;
		z-index: 1;
	}

	@media (prefers-reduced-motion: no-preference) {
		.board-center::before {
			animation: orbit-spin 120s linear infinite;
		}

		.board-center::after {
			animation: orbit-spin 70s linear infinite reverse;
		}
	}

	@keyframes orbit-spin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
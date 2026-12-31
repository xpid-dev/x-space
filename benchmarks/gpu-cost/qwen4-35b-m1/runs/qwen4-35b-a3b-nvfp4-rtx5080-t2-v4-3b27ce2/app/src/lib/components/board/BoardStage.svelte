<script lang="ts">
	import { gameSession } from '$lib/stores/game.svelte';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import { spaceAt } from '$lib/engine/board';
	import type { Player, RollOutcome } from '$lib/engine/types';
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import { baySlot, computeGeometry, type BoardGeometry } from './geometry';
	import { planTurnTiming, turnKindFor } from './turn-timing';
	import type { TileFx } from './fx';
	import ShipToken from './ShipToken.svelte';
	import Tile from './Tile.svelte';

	interface TokenPose {
		x: number;
		y: number;
		space: number;
	}

	// ── Viewport observation ────────────────────────────────────────────
	let areaEl = $state<HTMLDivElement | undefined>(undefined);
	let areaW = $state(0);
	let areaH = $state(0);

	$effect(() => {
		const el = areaEl;
		if (!el) return;
		const ro = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (!entry) return;
			areaW = entry.contentRect.width;
			areaH = entry.contentRect.height;
		});
		ro.observe(el);
		return () => ro.disconnect();
	});

	const geo = $derived(areaW > 0 && areaH > 0 ? computeGeometry(areaW, areaH) : null);

	// ── Docked deck on narrow screens (stable: viewport-based, no feedback) ──
	let narrow = $state(false);
	$effect(() => {
		const mq = window.matchMedia('(max-width: 639px)');
		narrow = mq.matches;
		const onChange = (e: MediaQueryListEvent): void => {
			narrow = e.matches;
		};
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});

	// ── Reduced motion ──────────────────────────────────────────────────
	let reducedMotion = $state(false);
	$effect(() => {
		const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
		reducedMotion = mq.matches;
		const onChange = (e: MediaQueryListEvent): void => {
			reducedMotion = e.matches;
		};
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});

	// ── Choreography state ──────────────────────────────────────────────
	// Svelte collections are reactive on their own (no $state wrapper).
	let flightPos = new SvelteMap<number, TokenPose>();
	let flying = new SvelteSet<number>();
	let fxByTile = new SvelteMap<number, TileFx>();
	let fxSeq = 0;
	let transitionMs = $state(0);
	let streaking = $state(false);
	let spiraling = $state(false);

	const tokenEls = new SvelteMap<number, HTMLElement>();

	/** Element-ref action: tracks ship token nodes for WAAPI hop lifts. */
	function tokenRef(node: HTMLElement, playerId: number) {
		tokenEls.set(playerId, node);
		return {
			destroy(): void {
				tokenEls.delete(playerId);
			},
		};
	}

	/** Uniform token size: smallest docking slot anywhere on the board. */
	const tokenSize = $derived.by(() => {
		const g = geo;
		if (!g) return 20;
		let min = Number.POSITIVE_INFINITY;
		for (const tile of g.tiles) {
			for (let slot = 0; slot < 4; slot += 1) {
				const b = baySlot(tile, slot);
				min = Math.min(min, b.size);
			}
		}
		return Math.max(12, Math.min(30, min * 0.95));
	});

	const poses = $derived.by(() => {
		const g = geo;
		const game = gameSession.game;
		const next = new SvelteMap<number, TokenPose>();
		if (!g || !game) return next;
		for (const p of game.players) {
			const flight = flightPos.get(p.id);
			if (flight) next.set(p.id, flight);
			else next.set(p.id, dockedPose(g, p.id, p.pos));
		}
		return next;
	});

	function dockedPose(g: BoardGeometry, playerId: number, space: number): TokenPose {
		const tile = g.tiles[space];
		const slot = tile ? baySlot(tile, playerId % 4) : { cx: g.width / 2, cy: g.height / 2, size: 20 };
		const size = tokenSize;
		return { x: slot.cx - size / 2, y: slot.cy - size / 2, space };
	}

	// ── Interrupt-safe scheduler ────────────────────────────────────────
	let generation = 0;
	let playedSeq = 0;
	const activeTimers = new SvelteSet<ReturnType<typeof setTimeout>>();

	function wait(ms: number): Promise<void> {
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				activeTimers.delete(timer);
				resolve();
			}, ms);
			activeTimers.add(timer);
		});
	}

	function cancelChoreography(): void {
		generation += 1;
		for (const timer of activeTimers) clearTimeout(timer);
		activeTimers.clear();
		flying.clear();
		flightPos.clear();
		fxByTile.clear();
		transitionMs = 0;
		streaking = false;
		spiraling = false;
	}

	// Unmount / mode-switch cleanup: no orphaned timers or loops.
	$effect(() => () => cancelChoreography());

	// New Game / setup transition: cancel in-flight choreography.
	$effect(() => {
		if (gameSession.game === null) {
			cancelChoreography();
			playedSeq = 0;
		}
	});

	function setFx(tile: number, kind: TileFx['kind']): void {
		fxSeq += 1;
		fxByTile.set(tile, { kind, seq: fxSeq });
	}

	function targetPose(playerId: number, space: number, ms: number): void {
		const g = geo;
		if (!g) return;
		transitionMs = ms;
		flightPos.set(playerId, dockedPose(g, playerId, space));
	}

	function liftHop(playerId: number, durMs: number, dx: number, dy: number): void {
		if (durMs <= 0 || reducedMotion) return;
		const el = tokenEls.get(playerId)?.querySelector<HTMLElement>('.lift');
		if (!el) return;
		const bank = dx > 1 ? 9 : dx < -1 ? -9 : 0;
		const pitch = dy < -1 ? -7 : dy > 1 ? 4 : 0;
		el.animate(
			[
				{ transform: 'translateZ(0px) rotateZ(0deg) rotateX(0deg) scale(1)' },
				{ transform: `translateZ(14px) rotateZ(${String(bank)}deg) rotateX(${String(pitch)}deg) scale(1.14)`, offset: 0.5 },
				{ transform: 'translateZ(0px) rotateZ(0deg) rotateX(0deg) scale(1)' },
			],
			{ duration: durMs, easing: 'ease-in-out' },
		);
	}

	// ── Turn choreography director ──────────────────────────────────────
	$effect(() => {
		const seq = gameSession.rollSeq;
		if (seq === 0 || seq === playedSeq) return;
		playedSeq = seq;
		const outcome = gameSession.lastOutcome;
		const game = gameSession.game;
		if (!outcome || !game) return;
		const player = game.players.find((p) => p.id === outcome.playerId);
		if (!player) return;
		generation += 1;
		const gen = generation;
		void playTurn(gen, outcome, gameSession.lastFromPos, player);
	});

	async function playTurn(gen: number, outcome: RollOutcome, fromPos: number, player: Player): Promise<void> {
		const g = geo;
		if (!g) {
			gameSession.markSettled();
			return;
		}
		const reduced = reducedMotion;
		const kind = turnKindFor(outcome);
		const timing = planTurnTiming(outcome.path.length, kind);
		const hopMs = reduced ? 0 : timing.tileMs;

		flying.clear();
		flying.add(player.id);

		// Beat 1 — 3D dice tumble (DiceTray animates on seq; hold its beat).
		const diceMs = reduced ? 0 : timing.diceMs;
		if (diceMs > 0) await wait(diceMs);
		if (gen !== generation) return;

		// Beat 2 — tile-by-tile flight with Z-lift/banking.
		const steps = outcome.path;
		let earthFired = false;
		for (let i = 0; i < timing.steps; i += 1) {
			const space = steps[i];
			if (space === undefined) break;

			// Earth Flyby fires concurrently the moment the hop covers Space 0.
			if (!earthFired && outcome.earthGrant && steps.slice(i).includes(0)) {
				earthFired = true;
				setFx(0, 'grant');
			}
			// Terminal-beat FX open during the final hop (overlap = budget).
			if (i === timing.steps - 1) {
				if (kind === 'warp' && outcome.warpFrom !== null) setFx(outcome.warpFrom, 'portal');
				if (kind === 'capture') setFx(14, 'capture');
			}

			const target = dockedPose(g, player.id, space);
			const prev = poses.get(player.id);
			const dx = prev ? target.x - prev.x : 0;
			const dy = prev ? target.y - prev.y : 0;
			targetPose(player.id, space, hopMs);
			liftHop(player.id, hopMs, dx, dy);
			// Tile-entry highlight pulse (unless a special FX owns the tile).
			if (!fxByTile.has(space) && hopMs > 0) setFx(space, 'hop');

			if (hopMs > 0) await wait(hopMs);
			if (gen !== generation) return;
		}

		// Beat 3 — terminal set-piece.
		if (kind === 'warp' && outcome.warpTo !== null) {
			const dest = outcome.warpTo;
			streaking = true;
			targetPose(player.id, dest, reduced ? 0 : 300);
			if (!reduced) await wait(300);
			if (gen !== generation) return;
			streaking = false;
			setFx(dest, 'shock');
			if (!reduced) await wait(timing.terminalMs - 300);
			if (gen !== generation) return;
		} else if (kind === 'capture') {
			spiraling = true;
			targetPose(player.id, 14, reduced ? 0 : timing.terminalMs);
			if (!reduced) await wait(timing.terminalMs);
			if (gen !== generation) return;
			spiraling = false;
		} else if (steps.length > 0) {
			const last = steps[steps.length - 1];
			if (last !== undefined && !fxByTile.has(last)) setFx(last, 'hop');
			if (!reduced) await wait(timing.terminalMs);
			if (gen !== generation) return;
		} else if (outcome.trapped) {
			// Trapped-and-stayed: Event Horizon lock pulse over the dice beat.
			setFx(14, 'lock');
			if (!reduced) await wait(Math.min(400, timing.terminalMs));
			if (gen !== generation) return;
		}

		// Settle: dock every ship at its engine position.
		flying.clear();
		flightPos.clear();
		transitionMs = 0;
		gameSession.markSettled();
	}

	const settled = $derived(geo !== null && !gameSession.busy);
	const activePlayer = $derived(gameSession.active);
</script>

<div class="stage" data-board-settled={settled}>
	<div class="board-zone" class:board-zone--docked={narrow} bind:this={areaEl}>
		{#if geo}
			<div
				class="board-frame"
				style:width="{geo.width}px"
				style:height="{geo.height}px"
				style:--mode={geo.mode}
				data-board-mode={geo.mode}
			>
				<div class="orbital-grid" aria-hidden="true"></div>
				{#each geo.tiles as tile (tile.index)}
					<Tile space={spaceAt(tile.index)} rect={tile} fx={fxByTile.get(tile.index) ?? null} />
				{/each}

				<!-- Ship token layer (docked in each tile's 2×2 bay; flown by choreography) -->
				<div class="token-layer" aria-hidden="true">
					{#each gameSession.game?.players ?? [] as player (player.id)}
						{@const pose = poses.get(player.id)}
						{#if pose}
							<div
								class="token"
								class:token--flying={flying.has(player.id)}
								class:token--streak={streaking && flying.has(player.id)}
								class:token--spiral={spiraling && flying.has(player.id)}
								use:tokenRef={player.id}
								style:transform="translate({pose.x}px, {pose.y}px)"
								style:width="{tokenSize}px"
								style:height="{tokenSize}px"
								style:transition="transform {transitionMs}ms cubic-bezier(0.33, 0.1, 0.25, 1)"
								data-player={player.id}
								data-player-name={player.name}
								data-space={pose.space}
								data-settled={!flying.has(player.id)}
							>
								<div class="lift">
									<ShipToken
										ship={player.ship}
										color={player.color}
										size={tokenSize}
										flying={flying.has(player.id)}
										active={player.id === activePlayer?.id}
									/>
								</div>
							</div>
						{/if}
					{/each}
				</div>
			</div>

			{#if !narrow}
				<div
					class="deck-center"
					style:left="{geo.voidRect.x + 12}px"
					style:top="{geo.voidRect.y + 12}px"
					style:width="{geo.voidRect.w - 24}px"
					style:height="{geo.voidRect.h - 24}px"
				>
					<CommandDeck {reducedMotion} />
				</div>
			{/if}
		{/if}
	</div>

	{#if narrow}
		<div class="deck-dock">
			<CommandDeck compact {reducedMotion} />
		</div>
	{/if}
</div>

<style>
	.stage {
		position: relative;
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100dvh;
		overflow: hidden;
		background:
			radial-gradient(90% 70% at 50% 18%, rgb(143 123 255 / 0.05), transparent 60%),
			radial-gradient(70% 55% at 82% 78%, rgb(75 225 255 / 0.04), transparent 55%),
			var(--background);
	}

	.board-zone {
		position: relative;
		flex: 1;
		min-height: 0;
		overflow: hidden;
		display: grid;
		place-items: center;
	}

	.board-frame {
		position: relative;
		transform-style: preserve-3d;
	}

	/* Faint orbital reticle atmosphere behind the perimeter. */
	.orbital-grid {
		position: absolute;
		inset: -6%;
		border-radius: 999px;
		background:
			radial-gradient(circle at 50% 50%, transparent 58%, rgb(42 56 82 / 0.22) 59%, transparent 60.5%),
			radial-gradient(circle at 50% 50%, transparent 74%, rgb(42 56 82 / 0.16) 75%, transparent 76.5%);
		pointer-events: none;
	}

	.token-layer {
		position: absolute;
		inset: 0;
		perspective: 700px;
		pointer-events: none;
	}

	.token {
		position: absolute;
		left: 0;
		top: 0;
		will-change: transform;
	}

	.lift {
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
	}

	.token--streak .lift {
		animation: streak-compress 300ms ease-in forwards;
		filter: drop-shadow(0 0 10px var(--signal-violet)) drop-shadow(0 0 22px rgb(75 225 255 / 0.5));
	}

	.token--spiral .lift {
		animation: spiral-spin 750ms cubic-bezier(0.45, 0.05, 0.55, 0.95) forwards;
	}

	@keyframes streak-compress {
		0% {
			transform: scale(1) rotateZ(0deg);
			opacity: 1;
		}
		35% {
			transform: scale(0.45) rotateZ(160deg);
			opacity: 0.85;
		}
		100% {
			transform: scale(0.6) rotateZ(360deg);
			opacity: 1;
		}
	}

	@keyframes spiral-spin {
		0% {
			transform: rotateZ(0deg) scale(1.05);
		}
		100% {
			transform: rotateZ(540deg) scale(0.9);
		}
	}

	.deck-center {
		position: absolute;
		display: flex;
	}

	.deck-center :global(.command-deck) {
		width: 100%;
		height: 100%;
	}

	.deck-dock {
		flex-shrink: 0;
		padding: 8px 8px calc(8px + env(safe-area-inset-bottom));
		border-top: 1px solid var(--border);
		background: color-mix(in srgb, var(--card) 80%, black);
	}

	@media (prefers-reduced-motion: reduce) {
		.token--streak .lift,
		.token--spiral .lift {
			animation: none;
		}
	}
</style>
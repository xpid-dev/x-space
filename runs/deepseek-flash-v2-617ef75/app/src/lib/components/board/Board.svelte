<script lang="ts">
	import { untrack } from "svelte";
	import {
		BLACK_HOLE_INDEX,
		BOARD,
		EARTH_INDEX,
	} from "$lib/engine/board";
	import type {
		CardDraw,
		GameState,
		MoveSummary,
		PendingAction,
		PendingTakeover,
	} from "$lib/engine/types";
	import {
		playBlackHoleRumble,
		playCreditChime,
		playShipStep,
		playWormholeWarp,
	} from "$lib/audio/sfx";
	import { createBoardFxController, type BoardFxController } from "$lib/graphics/effects";
	import { computeMoveTiming } from "$lib/graphics/motion";
	import { playerColor } from "$lib/playerTheme";
	import type { EventTone, LogEntry } from "$lib/stores/gameStore.svelte";
	import { graphicsStore } from "$lib/stores/graphicsStore.svelte";
	import BuyDialog from "../hud/BuyDialog.svelte";
	import CardDialog from "../hud/CardDialog.svelte";
	import CenterHud from "../hud/CenterHud.svelte";
	import LiquidationDialog from "../hud/LiquidationDialog.svelte";
	import PropertyInspector from "../hud/PropertyInspector.svelte";
	import TakeoverDialog from "../hud/TakeoverDialog.svelte";
	import TurnHandoff from "../hud/TurnHandoff.svelte";
	import UpgradeDialog from "../hud/UpgradeDialog.svelte";
	import VictoryDialog from "../hud/VictoryDialog.svelte";
	import BoardTile from "./BoardTile.svelte";

	let {
		game,
		entries,
		headline,
		headlineTone,
		pendingSnapshot = null,
		cardSnapshot = null,
		onRoll,
		onEndTurn,
		onPayFuel,
		onUseThruster,
		onDismissCard,
		onBuy,
		onPass,
		onBuyTakeover,
		onPassTakeover,
		onBuild,
		onSkipUpgrade,
		onSellUpgrade,
		onMortgage,
		onPayDebt,
		onBankrupt,
		onNewGame,
		onRematch,
		onOpenHelp,
	}: {
		game: GameState;
		entries: readonly LogEntry[];
		headline: string;
		headlineTone: EventTone;
		pendingSnapshot?: PendingAction | null;
		cardSnapshot?: CardDraw | null;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onUseThruster: () => void;
		onDismissCard: () => void;
		onBuy: () => void;
		onPass: () => void;
		onBuyTakeover: () => void;
		onPassTakeover: () => void;
		onBuild: () => void;
		onSkipUpgrade: () => void;
		onSellUpgrade: (spaceIndex: number) => void;
		onMortgage: (spaceIndex: number) => void;
		onPayDebt: () => void;
		onBankrupt: () => void;
		onNewGame: () => void;
		onRematch: () => void;
		onOpenHelp: () => void;
	} = $props();

	const cardOpen = $derived(game.pendingCard !== null);
	const activeCard = $derived(game.pendingCard ?? cardSnapshot);
	const actionsBlocked = $derived(game.pendingCard !== null);
	const buyOpen = $derived(!actionsBlocked && game.pending?.kind === "buy");
	const buyPending = $derived(
		!actionsBlocked && game.pending?.kind === "buy"
			? game.pending
			: pendingSnapshot?.kind === "buy"
				? pendingSnapshot
				: null,
	);
	const upgradeOpen = $derived(!actionsBlocked && game.pending?.kind === "upgrade");
	const upgradePending = $derived(
		!actionsBlocked && game.pending?.kind === "upgrade"
			? game.pending
			: pendingSnapshot?.kind === "upgrade"
				? pendingSnapshot
				: null,
	);
	const takeoverOpen = $derived(!actionsBlocked && game.pending?.kind === "takeover");
	const takeoverPending = $derived<PendingTakeover | null>(
		!actionsBlocked && game.pending?.kind === "takeover"
			? game.pending
			: pendingSnapshot?.kind === "takeover"
				? pendingSnapshot
				: null,
	);
	const debtOpen = $derived(!actionsBlocked && game.pending?.kind === "debt");
	const debtPending = $derived(
		!actionsBlocked && game.pending?.kind === "debt"
			? game.pending
			: pendingSnapshot?.kind === "debt"
				? pendingSnapshot
				: null,
	);

	let boardEl = $state<HTMLDivElement | null>(null);
	let fxLayerEl = $state<HTMLDivElement | null>(null);
	let fx: BoardFxController | null = null;
	const enhanced = $derived(graphicsStore.isEnhanced && !graphicsStore.reducedMotion);
	let animatingPlayer = $state<number | null>(null);
	let settled = $state(true);
	let settledSerial = $state(untrack(() => game.moveCounter));
	let lastMotion = $state<"idle" | "animated" | "instant">("idle");
	let inspectedIndex = $state<number | null>(null);

	// Resumed games mount with all prior moves already applied; skip replaying any lastMove.
	let seenSerial = untrack(() => game.moveCounter);
	let ghostEl: HTMLDivElement | null = null;
	let activeAnim: Animation | null = null;
	let pulseAnims: Animation[] = [];
	let trailEls: HTMLDivElement[] = [];
	let trailAnims: Animation[] = [];
	let cueTimers: ReturnType<typeof setTimeout>[] = [];
	let generation = 0;
	let lastEnhanced = untrack(() => enhanced);

	function prefersReducedMotion(): boolean {
		return (
			typeof window !== "undefined" &&
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-reduced-motion: reduce)").matches
		);
	}

	function clearTrails(): void {
		for (const anim of trailAnims) {
			try {
				anim.cancel();
			} catch {
				// Animation already finished.
			}
		}
		trailAnims = [];
		for (const trail of trailEls) trail.remove();
		trailEls = [];
	}

	function cancelMotion(): void {
		generation += 1;
		for (const timer of cueTimers) clearTimeout(timer);
		cueTimers = [];
		if (activeAnim) {
			try {
				activeAnim.cancel();
			} catch {
				// Animation already finished.
			}
			activeAnim = null;
		}
		if (ghostEl) {
			ghostEl.remove();
			ghostEl = null;
		}
		for (const anim of pulseAnims) {
			try {
				anim.cancel();
			} catch {
				// Animation already finished.
			}
		}
		pulseAnims = [];
		clearTrails();
		fx?.clear();
		animatingPlayer = null;
		settled = true;
	}

	function playInstantCues(move: MoveSummary, enhancedNow = false): void {
		if (move.path.length > 0) playShipStep(Math.max(0, move.path.length - 1));
		if (move.stayedTrapped || move.enteredBlackHole) {
			playBlackHoleRumble();
			if (enhancedNow) fx?.blackHole(BLACK_HOLE_INDEX);
		} else if (move.warp) {
			playWormholeWarp();
		} else if (move.earthGrant > 0) {
			playCreditChime();
			if (enhancedNow) fx?.earthFlyby(EARTH_INDEX, move.earthGrant);
		}
	}

	function scheduleCue(delayMs: number, run: () => void): void {
		const timer = setTimeout(() => {
			cueTimers = cueTimers.filter((item) => item !== timer);
			run();
		}, Math.max(0, delayMs));
		cueTimers.push(timer);
	}

	function playMove(
		el: HTMLDivElement,
		move: MoveSummary,
		colorIndex: number,
		enhancedNow: boolean,
	): void {
		cancelMotion();

		if (prefersReducedMotion() || move.path.length === 0) {
			playInstantCues(move, enhancedNow);
			lastMotion = "instant";
			settled = true;
			settledSerial = move.serial;
			animatingPlayer = null;
			return;
		}

		const rect = el.getBoundingClientRect();
		const originX = rect.left + el.clientLeft;
		const originY = rect.top + el.clientTop;

		const centerOf = (spaceIndex: number): { x: number; y: number } | null => {
			const tile = el.querySelector<HTMLElement>(`[data-space="${spaceIndex}"]`);
			if (!tile) return null;
			const r = tile.getBoundingClientRect();
			return {
				x: r.left - originX + r.width / 2,
				y: r.top - originY + r.height / 2,
			};
		};

		const source = centerOf(move.from);
		const steps: { x: number; y: number; space: number }[] = [];
		for (const spaceIndex of move.path) {
			const center = centerOf(spaceIndex);
			if (center) steps.push({ ...center, space: spaceIndex });
		}

		if (!source || steps.length === 0 || typeof document === "undefined") {
			playInstantCues(move, enhancedNow);
			lastMotion = "instant";
			settled = true;
			settledSerial = move.serial;
			animatingPlayer = null;
			return;
		}

		const timing = computeMoveTiming(move, enhancedNow);
		const { weights, totalWeight, duration, warpFrom, warpTo } = timing;

		const waypoints: { x: number; y: number; offset: number; scale: number }[] = [
			{ x: source.x, y: source.y, offset: 0, scale: 1 },
		];
		let accumulated = 0;
		for (let i = 0; i < steps.length; i++) {
			accumulated += weights[i] ?? 1;
			const point = steps[i];
			if (!point) continue;
			const offset = accumulated / Math.max(1, totalWeight);
			const isWarpSource =
				warpFrom !== null && point.space === warpFrom && move.warp !== null && i < steps.length - 1;
			const isWarpTarget = warpTo !== null && point.space === warpTo && i === steps.length - 1;
			const scale = enhancedNow
				? isWarpSource
					? 1.5
					: isWarpTarget
						? 1.08
						: 1
				: isWarpSource
					? 1.45
					: isWarpTarget
						? 1.05
						: 1;
			waypoints.push({ x: point.x, y: point.y, offset, scale });
		}

		const framesFor = (scaleFactor = 1, stepCount = waypoints.length): Keyframe[] =>
			waypoints.slice(0, stepCount).map((waypoint) => ({
				offset: waypoint.offset,
				transform: `translate(${waypoint.x}px, ${waypoint.y}px) translate(-50%, -50%) scale(${waypoint.scale * scaleFactor})`,
			}));
		const frames = framesFor();

		const color = playerColor(colorIndex);
		const ghost = document.createElement("div");
		const ghostClasses = ["ship-ghost"];
		if (move.warp) ghostClasses.push("ship-ghost--warp");
		if (enhancedNow) ghostClasses.push("ship-ghost--enhanced");
		ghost.className = ghostClasses.join(" ");
		ghost.setAttribute("data-testid", "moving-token");
		ghost.setAttribute("aria-hidden", "true");
		ghost.style.setProperty("--ship-color", color.hex);
		ghost.style.setProperty("--ship-glow", color.glow);
		ghost.style.setProperty("--ship-ink", color.ink);
		ghost.textContent = String(move.playerIndex + 1);

		if (typeof ghost.animate !== "function") {
			playInstantCues(move, enhancedNow);
			lastMotion = "instant";
			settled = true;
			settledSerial = move.serial;
			animatingPlayer = null;
			return;
		}

		el.appendChild(ghost);
		ghostEl = ghost;
		animatingPlayer = move.playerIndex;
		settled = false;
		lastMotion = "animated";

		// Enhanced Visuals: staggered afterimage trail follows the same path behind the token.
		if (enhancedNow) {
			const trailHost = fxLayerEl ?? el;
			for (let t = 2; t >= 0; t--) {
				const trail = document.createElement("div");
				trail.className = "ship-trail";
				trail.setAttribute("aria-hidden", "true");
				trail.style.setProperty("--ship-color", color.hex);
				trail.style.setProperty("--ship-glow", color.glow);
				trail.style.setProperty("--trail-opacity", String(0.34 - t * 0.08));
				if (typeof trail.animate !== "function") continue;
				trailHost.appendChild(trail);
				trailEls.push(trail);
				const trailAnim = trail.animate(framesFor(0.78 - t * 0.14), {
					duration,
					delay: (t + 1) * 48,
					easing: "linear",
					fill: "both",
				});
				trailAnims.push(trailAnim);
				const cleanupTrail = () => {
					trail.remove();
					trailEls = trailEls.filter((item) => item !== trail);
					trailAnims = trailAnims.filter((item) => item !== trailAnim);
				};
				trailAnim.finished.then(cleanupTrail).catch(cleanupTrail);
			}
		}

		// Schedule ship-step blips and special cues along the WAAPI travel timeline.
		let cueWeight = 0;
		let earthCueMs: number | null = null;
		const denominator = Math.max(1, totalWeight);
		for (let i = 0; i < steps.length; i++) {
			const weight = weights[i] ?? 1;
			const point = steps[i];
			if (!point) continue;
			const fromSpace = i === 0 ? move.from : (steps[i - 1]?.space ?? move.from);
			const isWarpStep =
				warpFrom !== null && warpTo !== null && fromSpace === warpFrom && point.space === warpTo;
			const departureMs = (cueWeight / denominator) * duration;
			cueWeight += weight;
			const arrivalMs = (cueWeight / denominator) * duration;
			if (isWarpStep) {
				scheduleCue(departureMs, () => {
					playWormholeWarp();
					if (enhancedNow) fx?.warp(fromSpace, point.space, color);
				});
			} else {
				scheduleCue(arrivalMs, () => {
					playShipStep(i);
					if (enhancedNow) fx?.stepPulse(point.space, color.glow);
				});
				if (
					move.earthGrant > 0 &&
					point.space === EARTH_INDEX &&
					earthCueMs === null
				) {
					earthCueMs = arrivalMs;
				}
			}
		}
		if (move.earthGrant > 0) {
			const cueMs = earthCueMs ?? duration;
			scheduleCue(cueMs, () => {
				playCreditChime();
				if (enhancedNow) fx?.earthFlyby(EARTH_INDEX, move.earthGrant);
			});
		}
		if (move.stayedTrapped || move.enteredBlackHole) {
			scheduleCue(duration, () => {
				playBlackHoleRumble();
				if (enhancedNow) fx?.blackHole(BLACK_HOLE_INDEX);
			});
		}

		const generationAtStart = ++generation;
		const animation = ghost.animate(frames, {
			duration,
			easing: "linear",
			fill: "both",
		});
		activeAnim = animation;

		const pulseColor = move.warp
			? "rgba(192, 132, 252, 0.85)"
			: move.enteredBlackHole
				? "rgba(251, 113, 133, 0.9)"
				: move.earthGrant > 0
					? "rgba(52, 211, 153, 0.85)"
					: "rgba(34, 211, 238, 0.6)";
		const destinationTile = el.querySelector<HTMLElement>(`[data-space="${move.to}"]`);
		if (destinationTile && typeof destinationTile.animate === "function") {
			const pulse = destinationTile.animate(
				[
					{ boxShadow: `0 0 0 0 ${pulseColor}` },
					{ boxShadow: `0 0 26px 5px ${pulseColor}` },
					{ boxShadow: "0 0 0 0 transparent" },
				],
				{ duration: 650, easing: "ease-out" },
			);
			pulseAnims.push(pulse);
			pulse.finished
				.catch(() => {})
				.then(() => {
					pulseAnims = pulseAnims.filter((item) => item !== pulse);
				});
		}

		const settle = () => {
			if (generationAtStart !== generation) return;
			ghost.remove();
			if (ghostEl === ghost) ghostEl = null;
			if (activeAnim === animation) activeAnim = null;
			animatingPlayer = null;
			settled = true;
			settledSerial = move.serial;
		};

		animation.finished.then(settle).catch(settle);
	}

	$effect(() => {
		if (!boardEl || !fxLayerEl) return;
		const controller = createBoardFxController(boardEl, fxLayerEl);
		fx = controller;
		return () => {
			if (fx === controller) fx = null;
			controller.dispose();
		};
	});

	$effect(() => {
		const nowEnhanced = enhanced;
		if (nowEnhanced === lastEnhanced) return;
		lastEnhanced = nowEnhanced;
		untrack(() => {
			if (animatingPlayer !== null || !settled || activeAnim !== null) {
				cancelMotion();
				settledSerial = game.moveCounter;
				settled = true;
			} else {
				clearTrails();
				fx?.clear();
			}
		});
	});

	$effect(() => {
		const move = game.lastMove;
		const el = boardEl;
		if (!move || !el) return;
		if (move.serial === seenSerial) return;
		seenSerial = move.serial;
		const colorIndex = untrack(
			() => game.players[move.playerIndex]?.colorIndex ?? move.playerIndex,
		);
		const enhancedNow = untrack(() => enhanced);
		playMove(el, move, colorIndex, enhancedNow);
		return () => {
			cancelMotion();
		};
	});
</script>

<div class="board-shell">
	<div class="board-frame">
		<div
			class="board-grid"
			class:board-grid--enhanced={enhanced}
			bind:this={boardEl}
			data-testid="board"
			data-settled={settled ? "true" : "false"}
			data-settled-serial={settledSerial}
			data-animating={animatingPlayer !== null ? "true" : "false"}
			data-last-motion={lastMotion}
			data-player-count={game.players.length}
			data-graphics-mode={graphicsStore.effectiveMode}
			data-enhanced={enhanced ? "true" : "false"}
			role="grid"
			aria-label="Space Monopoly 28-sector board"
		>
			{#each BOARD as space (space.index)}
				<BoardTile
					{space}
					{game}
					hiddenPlayerId={animatingPlayer}
					inspected={inspectedIndex === space.index}
					enhanced={enhanced}
					onInspect={() => (inspectedIndex = space.index)}
				/>
			{/each}

			<div class="hud-shell">
				<CenterHud
					{game}
					{entries}
					{headline}
					{headlineTone}
					{onRoll}
					{onEndTurn}
					{onPayFuel}
					{onUseThruster}
					{onOpenHelp}
				/>
			</div>

			<div class="fx-layer" bind:this={fxLayerEl} aria-hidden="true"></div>
		</div>
	</div>
	<TurnHandoff {game} />

	<CardDialog open={cardOpen} card={activeCard} {game} onDismiss={onDismissCard} />
	<BuyDialog open={buyOpen} pending={buyPending} {game} {onBuy} {onPass} />
	<UpgradeDialog
		open={upgradeOpen}
		pending={upgradePending}
		{game}
		onBuild={onBuild}
		onSkip={onSkipUpgrade}
	/>
	<TakeoverDialog
		open={takeoverOpen}
		pending={takeoverPending}
		{game}
		onBuy={onBuyTakeover}
		onPass={onPassTakeover}
	/>
	<LiquidationDialog
		open={debtOpen}
		pending={debtPending}
		{game}
		onSell={onSellUpgrade}
		onMortgage={onMortgage}
		onPayDebt={onPayDebt}
		onBankrupt={onBankrupt}
	/>
	<VictoryDialog {game} winnerId={game.winnerId} {onNewGame} {onRematch} />
	<PropertyInspector
		spaceIndex={inspectedIndex}
		{game}
		onClose={() => (inspectedIndex = null)}
	/>
</div>

<style>
	.board-shell {
		position: relative;
		width: min(100%, calc(100dvh - 6.75rem), 53rem);
		margin-inline: auto;
		animation: rise-in 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.board-shell::before {
		content: "";
		position: absolute;
		inset: 4%;
		z-index: -1;
		border-radius: 2.5rem;
		background:
			radial-gradient(circle at 22% 18%, rgba(34, 211, 238, 0.2), transparent 48%),
			radial-gradient(circle at 80% 82%, rgba(167, 139, 250, 0.2), transparent 52%);
		filter: blur(38px);
		pointer-events: none;
	}

	.board-frame {
		position: relative;
		border-radius: clamp(12px, 1.9cqw, 20px);
	}

	.board-grid.board-grid--enhanced {
		border-color: rgba(148, 197, 255, 0.3);
		box-shadow:
			0 36px 90px -36px rgba(0, 0, 0, 0.95),
			0 0 0 1px rgba(255, 255, 255, 0.04),
			0 0 72px -18px rgba(34, 211, 238, 0.46),
			0 0 120px -46px rgba(167, 139, 250, 0.55),
			inset 0 1px 0 rgba(255, 255, 255, 0.1);
	}

	.fx-layer {
		position: absolute;
		inset: 0;
		z-index: 3;
		pointer-events: none;
		overflow: visible;
	}

	.board-grid {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: clamp(3px, 0.52cqw, 6px);
		width: 100%;
		aspect-ratio: 1;
		padding: clamp(4px, 0.85cqw, 9px);
		border-radius: clamp(14px, 2.2cqw, 24px);
		border: 1px solid rgba(125, 211, 252, 0.2);
		background:
			radial-gradient(circle at 50% 50%, rgba(23, 42, 74, 0.66), rgba(4, 8, 18, 0.96) 72%),
			linear-gradient(140deg, rgba(34, 211, 238, 0.08), transparent 40%);
		box-shadow:
			0 36px 90px -36px rgba(0, 0, 0, 0.95),
			0 0 0 1px rgba(255, 255, 255, 0.03),
			0 0 64px -20px rgba(34, 211, 238, 0.35),
			inset 0 1px 0 rgba(255, 255, 255, 0.08);
		container-type: inline-size;
	}

	.hud-shell {
		grid-row: 2 / 8;
		grid-column: 2 / 8;
		display: flex;
		z-index: 4;
		min-width: 0;
		min-height: 0;
		padding: clamp(4px, 1.05cqw, 10px);
	}

	:global(.ship-ghost) {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 60;
		display: grid;
		place-items: center;
		width: clamp(1rem, 2.4cqw, 1.35rem);
		height: clamp(1rem, 2.4cqw, 1.35rem);
		border-radius: 999px;
		background:
			radial-gradient(circle at 32% 26%, rgba(255, 255, 255, 0.95) 0%, transparent 34%),
			radial-gradient(
				circle at 50% 55%,
				var(--ship-color) 48%,
				color-mix(in oklab, var(--ship-color) 58%, #050816) 100%
			);
		border: 1.5px solid color-mix(in oklab, var(--ship-color) 55%, white);
		box-shadow:
			0 0 0 1px rgba(4, 8, 20, 0.85),
			0 0 14px var(--ship-glow),
			0 0 28px var(--ship-glow);
		color: var(--ship-ink);
		font-family: var(--font-mono);
		font-size: clamp(0.48rem, 1.1cqw, 0.68rem);
		font-weight: 800;
		line-height: 1;
		pointer-events: none;
		will-change: transform;
	}

	:global(.ship-ghost::after) {
		content: "";
		position: absolute;
		inset: -45%;
		z-index: -1;
		border-radius: 999px;
		background: radial-gradient(circle, var(--ship-glow), transparent 66%);
		opacity: 0.5;
	}

	:global(.ship-ghost--warp) {
		box-shadow:
			0 0 0 1px rgba(4, 8, 20, 0.85),
			0 0 18px #ffffff,
			0 0 36px var(--ship-glow),
			0 0 64px rgba(192, 132, 252, 0.85);
	}

	@media (prefers-reduced-motion: reduce) {
		.board-shell {
			animation: none;
		}
	}
</style>

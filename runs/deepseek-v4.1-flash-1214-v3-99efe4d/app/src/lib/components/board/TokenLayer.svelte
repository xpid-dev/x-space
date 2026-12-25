<script lang="ts">
	import { untrack } from "svelte";
	import type { MoveResult, Player } from "$lib/engine/types";
	import { playerColorOf } from "$lib/theme/colors";
	import { shipIconComponent } from "$lib/theme/shipIcons";
	import {
		buildMoveAnimationPlan,
		centerKey,
		SLOT_COUNT,
		tokenTransformFor,
		type TokenGeometry,
		type TokenSize,
	} from "./tokenMotion";
	import { TokenTrail } from "./tokenTrail";

	let {
		players,
		moveId,
		lastMove,
		activePlayerId,
		enhanced = false,
	}: {
		players: readonly Player[];
		moveId: number;
		lastMove: MoveResult | null;
		activePlayerId: number;
		enhanced?: boolean;
	} = $props();

	interface TokenRecord {
		animation: Animation;
		playerId: number;
		to: number;
	}

	let layerEl: HTMLDivElement | undefined;
	const tokenEls: Record<number, HTMLDivElement | undefined> = {};

	let slotCenters = $state.raw<Record<string, { x: number; y: number }>>({});
	let tokenSizes = $state.raw<Record<number, TokenSize>>({});
	let metricsReady = $state(false);
	let displaySpaces = $state<number[]>([]);
	let movingPlayerId = $state<number | null>(null);
	let reducedMotion = $state(false);
	let activeRecord: TokenRecord | null = null;
	let handledMoveId = 0;
	let observedEnhanced = false;
	const trail = new TokenTrail();

	const SPACE_COUNT = 28;

	function geometry(): TokenGeometry {
		return { centers: slotCenters, sizes: tokenSizes };
	}

	function transformFor(playerId: number, space: number): string | undefined {
		return tokenTransformFor(playerId, space, geometry()) ?? undefined;
	}

	function measureAll(): void {
		const layer = layerEl;
		const board = layer?.parentElement;
		if (!layer || !board) return;
		const base = layer.getBoundingClientRect();
		if (base.width === 0 || base.height === 0) return;
		const centers: Record<string, { x: number; y: number }> = {};
		for (let space = 0; space < SPACE_COUNT; space += 1) {
			const tile = board.querySelector<HTMLElement>(`[data-tile-index="${space}"]`);
			if (!tile) continue;
			for (let slot = 0; slot < SLOT_COUNT; slot += 1) {
				const slotEl = tile.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
				if (!slotEl) continue;
				const rect = slotEl.getBoundingClientRect();
				if (rect.width === 0 || rect.height === 0) continue;
				centers[centerKey(space, slot)] = {
					x: rect.left - base.left + rect.width / 2,
					y: rect.top - base.top + rect.height / 2,
				};
			}
		}
		const sizes: Record<number, TokenSize> = {};
		for (const player of players) {
			const el = tokenEls[player.id];
			const rect = el?.getBoundingClientRect();
			if (rect && rect.width > 0 && rect.height > 0) {
				sizes[player.id] = { width: rect.width, height: rect.height };
			}
		}
		slotCenters = centers;
		tokenSizes = sizes;
		metricsReady = Object.keys(centers).length > 0 && Object.keys(sizes).length > 0;
	}

	function settleRecord(record: TokenRecord): void {
		const el = tokenEls[record.playerId];
		const target = transformFor(record.playerId, record.to);
		if (el && target) {
			el.style.transform = target;
		}
		record.animation.onfinish = null;
		record.animation.cancel();
		trail.clear();
		if (activeRecord === record) {
			activeRecord = null;
		}
		displaySpaces = displaySpaces.map((space, id) => (id === record.playerId ? record.to : space));
		movingPlayerId = null;
	}

	function settleActive(): void {
		if (activeRecord) {
			settleRecord(activeRecord);
		} else {
			trail.clear();
		}
	}

	function snapTo(move: MoveResult): void {
		trail.clear();
		displaySpaces = displaySpaces.map((space, id) => (id === move.playerId ? move.to : space));
		movingPlayerId = null;
	}

	function startMove(move: MoveResult): void {
		if (activeRecord) {
			settleRecord(activeRecord);
		}
		const el = tokenEls[move.playerId];
		if (reducedMotion || !el || !metricsReady) {
			snapTo(move);
			return;
		}
		const plan = buildMoveAnimationPlan(move, geometry(), enhanced);
		if (!plan) {
			snapTo(move);
			return;
		}
		movingPlayerId = move.playerId;
		const animation = el.animate(plan.frames, {
			duration: plan.durationMs,
			fill: "both",
		});
		const record: TokenRecord = { animation, playerId: move.playerId, to: move.to };
		activeRecord = record;
		animation.onfinish = () => {
			if (activeRecord === record) {
				settleRecord(record);
			}
		};
		if (enhanced && plan.trail.length > 0) {
			const actor = players.find((player) => player.id === move.playerId);
			trail.spawn(
				layerEl,
				tokenSizes[move.playerId],
				move.playerId,
				playerColorOf(actor, move.playerId),
				plan.trail,
			);
		}
	}

	$effect(() => {
		const layer = layerEl;
		if (!layer) return;
		const board = layer.parentElement;
		if (!board) return;
		let frame: number | null = null;
		const scheduleMeasure = () => {
			if (frame !== null) return;
			frame = requestAnimationFrame(() => {
				frame = null;
				settleActive();
				untrack(() => measureAll());
			});
		};
		const media = window.matchMedia("(prefers-reduced-motion: reduce)");
		reducedMotion = media.matches;
		const onMediaChange = () => {
			reducedMotion = media.matches;
			if (reducedMotion) settleActive();
		};
		const observer = new ResizeObserver(scheduleMeasure);
		observer.observe(board);
		media.addEventListener("change", onMediaChange);
		untrack(() => {
			displaySpaces = players.map((player) => player.position);
			measureAll();
		});
		return () => {
			observer.disconnect();
			media.removeEventListener("change", onMediaChange);
			if (frame !== null) cancelAnimationFrame(frame);
			if (activeRecord) {
				activeRecord.animation.onfinish = null;
				activeRecord.animation.cancel();
				activeRecord = null;
			}
			trail.clear();
		};
	});

	$effect(() => {
		// Read `enhanced` so mode toggles settle an in-flight move cleanly.
		void enhanced;
		if (!observedEnhanced) {
			observedEnhanced = true;
			return;
		}
		untrack(() => settleActive());
	});

	$effect(() => {
		const id = moveId;
		const move = lastMove;
		if (id === handledMoveId) return;
		handledMoveId = id;
		if (!move) return;
		untrack(() => startMove(move));
	});
</script>

<div class="token-layer" bind:this={layerEl} data-ready={metricsReady ? "true" : "false"} aria-hidden="true">
	{#each players as player (player.id)}
		{@const ShipIcon = shipIconComponent(player.icon)}
		<div
			class="ship-token"
			class:is-active={activePlayerId === player.id}
			class:is-moving={movingPlayerId === player.id}
			bind:this={tokenEls[player.id]}
			data-player-id={player.id}
			data-space={displaySpaces[player.id] ?? player.position}
			data-moving={movingPlayerId === player.id ? "true" : "false"}
			data-ship-icon={player.icon ?? "rocket"}
			style:--player-color={playerColorOf(player, player.id)}
			style:transform={transformFor(player.id, displaySpaces[player.id] ?? player.position)}
		>
			<span class="ship-token-glow" aria-hidden="true"></span>
			<span class="ship-token-label" aria-hidden="true">
				<ShipIcon class="size-2.5" />
			</span>
		</div>
	{/each}
</div>

<style>
	.token-layer {
		position: absolute;
		inset: 0;
		z-index: 12;
		pointer-events: none;
	}

	.token-layer[data-ready="false"] .ship-token {
		opacity: 0;
	}

	.ship-token {
		position: absolute;
		top: 0;
		left: 0;
		display: grid;
		place-items: center;
		width: var(--token-size);
		height: var(--token-size);
		border-radius: 999px;
		border: 2px solid color-mix(in srgb, var(--player-color) 88%, white 12%);
		background:
			radial-gradient(circle at 35% 28%, color-mix(in srgb, var(--player-color) 55%, white 12%), transparent 58%),
			linear-gradient(160deg, #1e293b, #020617);
		box-shadow:
			0 0 0 1px rgba(2, 6, 23, 0.9),
			0 0 12px color-mix(in srgb, var(--player-color) 62%, transparent),
			0 3px 8px rgba(0, 0, 0, 0.5);
		transform-origin: center;
		will-change: transform;
		transition: box-shadow 180ms ease, border-color 180ms ease;
	}

	:global(.ship-trail) {
		position: absolute;
		top: 0;
		left: 0;
		border-radius: 999px;
		background: radial-gradient(
			circle,
			color-mix(in srgb, var(--player-color) 85%, white 12%),
			color-mix(in srgb, var(--player-color) 35%, transparent) 62%,
			transparent 72%
		);
		box-shadow: 0 0 16px color-mix(in srgb, var(--player-color) 75%, transparent);
		opacity: 0;
		pointer-events: none;
		will-change: opacity;
	}

	.ship-token-label {
		position: relative;
		z-index: 1;
		font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
		font-size: calc(var(--token-size) * 0.48);
		font-weight: 800;
		line-height: 1;
		color: #f8fafc;
		text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
	}

	.ship-token-glow {
		position: absolute;
		inset: -4px;
		border-radius: inherit;
		border: 1px solid color-mix(in srgb, var(--player-color) 55%, transparent);
		opacity: 0;
	}

	.ship-token.is-active .ship-token-glow {
		opacity: 1;
		animation: token-pulse 1.8s ease-in-out infinite;
	}

	.ship-token.is-active {
		border-color: #f8fafc;
	}

	.ship-token.is-moving {
		z-index: 20;
		box-shadow:
			0 0 0 1px rgba(2, 6, 23, 0.9),
			0 0 22px color-mix(in srgb, var(--player-color) 90%, transparent),
			0 6px 16px rgba(0, 0, 0, 0.55);
	}

	@keyframes token-pulse {
		0%,
		100% {
			transform: scale(1);
			opacity: 0.8;
		}
		50% {
			transform: scale(1.22);
			opacity: 0.2;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.ship-token.is-active .ship-token-glow {
			animation: none;
		}
	}
</style>

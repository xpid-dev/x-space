<script lang="ts">
	import { untrack } from "svelte";
	import ShipGlyph from "$lib/components/board/ShipGlyph.svelte";
	import { PLAYER_HEX } from "$lib/components/board/theme";
	import { BOARD } from "$lib/engine/board";
	import type { MotionEffect, MotionMovement, MotionPlan } from "$lib/graphics/motion";

	let {
		plan,
		onComplete
	}: {
		plan: MotionPlan;
		onComplete: () => void;
	} = $props();

	const WALK_BUDGET_MS = 420;
	const MIN_STEP_MS = 22;
	const MAX_STEP_MS = 65;
	const WARP_HOLD_MS = 380;
	const WARP_SETTLE_MS = 140;
	const FX_TAIL_MS = 720;

	interface TravelState {
		position: number;
		warping: boolean;
		arrived: boolean;
	}

	let ships = $state<Record<number, TravelState>>({});
	let warpingIds = $state<number[]>([]);
	let effects = $state<MotionEffect[]>([]);

	function anchorStyle(spaceIndex: number): string {
		const space = BOARD[spaceIndex] ?? BOARD[0];
		return `--row: ${space?.row ?? 0}; --col: ${space?.col ?? 0};`;
	}

	function stepDuration(movement: MotionMovement): number {
		const steps = Math.max(1, movement.path.length - 1);
		return Math.min(MAX_STEP_MS, Math.max(MIN_STEP_MS, Math.round(WALK_BUDGET_MS / steps)));
	}

	$effect(() => {
		const current = plan;
		const complete = untrack(() => onComplete);
		const timers: ReturnType<typeof setTimeout>[] = [];

		const initial: Record<number, TravelState> = {};
		for (const movement of current.movements) {
			initial[movement.playerId] = {
				position: movement.path[0] ?? 0,
				warping: false,
				arrived: false,
			};
		}
		ships = initial;
		warpingIds = [];
		effects = current.effects.filter((effect) => effect.kind === "earth-flyby");

		let end = 0;
		for (const movement of current.movements) {
			const stepMs = stepDuration(movement);
			for (let index = 1; index < movement.path.length; index += 1) {
				const position = movement.path[index];
				if (position === undefined) continue;
				timers.push(
					setTimeout(() => {
						const state = ships[movement.playerId];
						if (!state) return;
						ships = {
							...ships,
							[movement.playerId]: { ...state, position, warping: false },
						};
					}, index * stepMs),
				);
			}

			let movementEnd = Math.max(0, movement.path.length - 1) * stepMs;
			if (movement.warp) {
				const warp = movement.warp;
				timers.push(
					setTimeout(() => {
						const state = ships[movement.playerId];
						if (!state) return;
						ships = {
							...ships,
							[movement.playerId]: { ...state, warping: true },
						};
						warpingIds = [...new Set([...warpingIds, movement.playerId])];
						effects = [
							...effects.filter((effect) => effect.kind !== "warp"),
							{ kind: "warp", playerId: movement.playerId, spaceIndex: warp.to },
						];
					}, movementEnd + 30),
				);
				movementEnd += WARP_HOLD_MS;
				timers.push(
					setTimeout(() => {
						const state = ships[movement.playerId];
						if (!state) return;
						ships = {
							...ships,
							[movement.playerId]: {
								...state,
								position: warp.to,
								warping: false,
								arrived: true,
							},
						};
						warpingIds = warpingIds.filter((id) => id !== movement.playerId);
					}, movementEnd),
				);
				movementEnd += WARP_SETTLE_MS;
			} else if (movement.trapped) {
				timers.push(
					setTimeout(() => {
						effects = [
							...effects.filter((effect) => effect.kind !== "black-hole"),
							{
								kind: "black-hole",
								playerId: movement.playerId,
								spaceIndex: movement.path[movement.path.length - 1] ?? 14,
							},
						];
					}, movementEnd + 30),
				);
				movementEnd += 220;
			} else {
				movementEnd += 180;
			}

			end = Math.max(end, movementEnd);
		}

		const hasEffects = current.effects.length > 0;
		const total = end + (hasEffects ? FX_TAIL_MS : 90);
		timers.push(setTimeout(complete, total));

		return () => {
			for (const timer of timers) clearTimeout(timer);
		};
	});
</script>

<div class="travel-layer" aria-hidden="true">
	{#each plan.movements as movement (movement.playerId)}
		{@const state = ships[movement.playerId]}
		{#if state}
			<div
				class={[
					'travel-anchor',
					{
						'is-warping': state.warping,
						'is-arrived': state.arrived,
						'is-trapped': movement.trapped
					}
				]}
				style={anchorStyle(state.position)}
				data-testid={`travel-ship-${movement.playerId}`}
				data-position={state.position}
				data-warping={state.warping ? 'true' : undefined}
			>
				<span class="travel-ship" style:--ship={PLAYER_HEX[movement.color]}>
					<ShipGlyph icon={movement.icon} size={8} strokeWidth={2.4} />
				</span>
				<span class="travel-pulse" aria-hidden="true"></span>
			</div>
		{/if}
	{/each}

	{#each effects as effect (effect.kind + effect.playerId)}
		{#if effect.kind === 'warp'}
			<div class="fx-warp" data-testid="fx-warp" data-player-id={effect.playerId}>
				<span class="warp-flash"></span>
				<span class="warp-streak warp-streak-a"></span>
				<span class="warp-streak warp-streak-b"></span>
				<span class="warp-streak warp-streak-c"></span>
			</div>
		{:else if effect.kind === 'black-hole'}
			<div
				class="fx-anchor fx-black-hole"
				style={anchorStyle(effect.spaceIndex)}
				data-testid="fx-black-hole"
				data-space-index={effect.spaceIndex}
			>
				<span class="vortex-ring vortex-ring-a"></span>
				<span class="vortex-ring vortex-ring-b"></span>
				<span class="vortex-core"></span>
			</div>
		{:else}
			<div
				class="fx-anchor fx-earth"
				style={anchorStyle(effect.spaceIndex)}
				data-testid="fx-earth-flyby"
				data-amount={effect.amount ?? 200}
			>
				<span class="grant-badge">+{effect.amount ?? 200} CR</span>
			</div>
		{/if}
	{/each}
</div>

<style>
	.travel-layer {
		position: absolute;
		z-index: 7;
		inset: 0;
		overflow: hidden;
		border-radius: inherit;
		pointer-events: none;
	}

	.travel-anchor,
	.fx-anchor {
		position: absolute;
		top: calc((var(--row) + 0.5) * (100% / 8));
		left: calc((var(--col) + 0.5) * (100% / 8));
		display: grid;
		width: calc(100% / 8);
		aspect-ratio: 1;
		place-items: center;
		transform: translate(-50%, -50%);
		transition:
			top 70ms linear,
			left 70ms linear;
	}

	.travel-ship {
		position: relative;
		z-index: 2;
		display: grid;
		width: clamp(14px, 2.15vw, 30px);
		aspect-ratio: 1;
		place-items: center;
		border: 1px solid #020617;
		border-radius: 999px;
		background: var(--ship);
		box-shadow:
			0 0 0 1.5px color-mix(in srgb, var(--ship) 45%, transparent),
			0 2px 10px rgb(0 0 0 / 0.8),
			0 0 18px color-mix(in srgb, var(--ship) 55%, transparent);
		color: #020617;
		transition:
			transform 90ms ease,
			opacity 120ms ease;
	}

	.travel-ship :global(svg) {
		stroke-width: 2.4;
	}

	.travel-pulse {
		position: absolute;
		z-index: 1;
		width: 70%;
		aspect-ratio: 1;
		border: 1px solid color-mix(in srgb, var(--ship, #67e8f9) 40%, transparent);
		border-radius: 999px;
		animation: travel-pulse 700ms ease-out infinite;
	}

	.travel-anchor.is-warping .travel-ship {
		opacity: 0;
		transform: scale(0.4);
	}

	.travel-anchor.is-arrived .travel-ship {
		animation: ship-arrive 320ms cubic-bezier(0.16, 1, 0.3, 1);
	}

	.travel-anchor.is-trapped .travel-ship {
		border-color: #fb923c;
		box-shadow:
			0 0 0 1.5px rgb(251 146 60 / 0.55),
			0 2px 10px rgb(0 0 0 / 0.8),
			0 0 22px rgb(249 115 22 / 0.75);
	}

	@keyframes travel-pulse {
		from {
			opacity: 0.55;
			transform: scale(0.5);
		}
		to {
			opacity: 0;
			transform: scale(1.4);
		}
	}

	@keyframes ship-arrive {
		0% {
			transform: scale(1.45);
		}
		100% {
			transform: scale(1);
		}
	}

	.fx-warp {
		position: absolute;
		z-index: 3;
		inset: 0;
		overflow: hidden;
		border-radius: inherit;
	}

	.warp-flash {
		position: absolute;
		inset: 0;
		background:
			radial-gradient(ellipse at 50% 50%, rgb(224 242 254 / 0.85), transparent 46%),
			linear-gradient(105deg, transparent 34%, rgb(125 211 252 / 0.65) 48%, transparent 58%);
		mix-blend-mode: screen;
		animation: warp-flash 520ms cubic-bezier(0.16, 1, 0.3, 1) both;
	}

	.warp-streak {
		position: absolute;
		top: 50%;
		left: -12%;
		width: 36%;
		height: 1.5px;
		border-radius: 999px;
		background: linear-gradient(90deg, transparent, #e0f2fe, transparent);
		filter: drop-shadow(0 0 5px #38bdf8);
		animation: warp-streak 520ms cubic-bezier(0.16, 1, 0.3, 1) both;
	}

	.warp-streak-b {
		top: 34%;
		animation-delay: 40ms;
	}

	.warp-streak-c {
		top: 66%;
		animation-delay: 80ms;
	}

	@keyframes warp-flash {
		0% {
			opacity: 0;
			transform: scale(0.86);
		}
		26% {
			opacity: 1;
			transform: scale(1.02);
		}
		100% {
			opacity: 0;
			transform: scale(1.08);
		}
	}

	@keyframes warp-streak {
		0% {
			opacity: 0;
			transform: translateX(0) scaleX(0.3);
		}
		30% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: translateX(340%) scaleX(1.6);
		}
	}

	.vortex-ring {
		position: absolute;
		border-radius: 50%;
		border: 1px solid rgb(251 146 60 / 0.75);
		box-shadow:
			0 0 14px rgb(249 115 22 / 0.6),
			inset 0 0 14px rgb(249 115 22 / 0.35);
	}

	.vortex-ring-a {
		width: 94%;
		aspect-ratio: 1;
		border-top-color: transparent;
		border-left-color: rgb(253 186 116 / 0.4);
		animation: vortex-spin 1100ms linear infinite;
	}

	.vortex-ring-b {
		width: 62%;
		aspect-ratio: 1;
		border-right-color: transparent;
		border-bottom-color: rgb(254 215 170 / 0.35);
		animation: vortex-spin 760ms linear infinite reverse;
	}

	.vortex-core {
		width: 26%;
		aspect-ratio: 1;
		border-radius: 50%;
		background: radial-gradient(circle, #fdba74, rgb(249 115 22 / 0.2) 58%, transparent 72%);
		animation: vortex-core 900ms ease-in-out infinite;
	}

	@keyframes vortex-spin {
		to {
			transform: rotate(360deg);
		}
	}

	@keyframes vortex-core {
		0%,
		100% {
			opacity: 0.65;
			transform: scale(0.86);
		}
		50% {
			opacity: 1;
			transform: scale(1.15);
		}
	}

	.grant-badge {
		position: absolute;
		bottom: 55%;
		display: inline-flex;
		align-items: center;
		padding: 0.14rem 0.34rem;
		border: 1px solid rgb(251 191 36 / 0.7);
		border-radius: 999px;
		background: linear-gradient(160deg, rgb(69 44 7 / 0.95), rgb(30 20 4 / 0.98));
		color: #fde68a;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: clamp(0.42rem, 0.62vw, 0.62rem);
		font-weight: 700;
		white-space: nowrap;
		box-shadow:
			0 8px 20px -8px rgb(0 0 0 / 0.9),
			0 0 14px rgb(251 191 36 / 0.35);
		animation: grant-float 1250ms cubic-bezier(0.16, 1, 0.3, 1) both;
	}

	@keyframes grant-float {
		0% {
			opacity: 0;
			transform: translateY(6px) scale(0.9);
		}
		16% {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
		78% {
			opacity: 1;
			transform: translateY(-14px) scale(1);
		}
		100% {
			opacity: 0;
			transform: translateY(-22px) scale(0.96);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.travel-anchor,
		.travel-ship {
			transition: none;
		}

		.travel-pulse,
		.travel-anchor.is-arrived .travel-ship,
		.warp-flash,
		.warp-streak,
		.vortex-ring,
		.vortex-core,
		.grant-badge {
			animation: none;
		}
	}
</style>

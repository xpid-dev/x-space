<script lang="ts">
	import type { Coordinate } from "./layout";
	import type { MovementPlan } from "$lib/stores/motion";
	import {
		createMovementTimeline,
		type TimedMovementEffect,
	} from "$lib/stores/motion-timeline";

	let {
		plan,
		motionId,
		coordinates,
		columns,
		rows,
		active,
		reducedMotion,
	}: {
		plan: MovementPlan | null;
		motionId: number;
		coordinates: readonly Coordinate[];
		columns: number;
		rows: number;
		active: boolean;
		reducedMotion: boolean;
	} = $props();

	let shownId = $state<number | null>(null);
	let suppressedId = $state<number | null>(null);
	let visibleEffects = $state<readonly TimedMovementEffect[]>([]);
	let pendingIndexes: readonly number[] = [];

	$effect(() => {
		const id = motionId;
		const currentPlan = plan;
		if (!active || reducedMotion || !currentPlan || suppressedId === id) {
			if (id !== null) suppressedId = id;
			shownId = null;
			visibleEffects = [];
			pendingIndexes = [];
			return;
		}
		const timeline = createMovementTimeline(currentPlan, true);
		pendingIndexes = timeline.effects.map((effect) => effect.index);
		shownId = id;
		visibleEffects = timeline.effects.filter((effect) => effect.at === 0);
		const timers: ReturnType<typeof setTimeout>[] = [];
		for (const effect of timeline.effects) {
			if (effect.at === 0) continue;
			timers.push(
				setTimeout(() => {
					visibleEffects = [...visibleEffects, effect];
				}, effect.at),
			);
		}
		if (pendingIndexes.length === 0) {
			suppressedId = id;
			shownId = null;
		}
		return () => {
			for (const timer of timers) clearTimeout(timer);
			pendingIndexes = [];
		};
	});

	const visiblePlan = $derived(
		active && !reducedMotion && shownId === motionId ? plan : null,
	);

	function finishEffect(event: AnimationEvent, index: number): void {
		if (event.target !== event.currentTarget) return;
		const id = Number((event.currentTarget as HTMLElement).dataset.motionId);
		if (id !== motionId || suppressedId === id) return;
		pendingIndexes = pendingIndexes.filter((candidate) => candidate !== index);
		visibleEffects = visibleEffects.filter((effect) => effect.index !== index);
		if (pendingIndexes.length === 0) {
			suppressedId = id;
			shownId = null;
		}
	}

	function left(space: number): string {
		const coordinate = coordinates[space];
		return `${((coordinate.column - 0.5) / columns) * 100}%`;
	}

	function top(space: number): string {
		const coordinate = coordinates[space];
		return `${((coordinate.row - 0.5) / rows) * 100}%`;
	}
</script>

{#if visiblePlan}
	<div class="space-effects" aria-hidden="true">
		{#each visibleEffects as effect (motionId + ":" + effect.index)}
			{@const event = effect.event}
			{#if event.type === "wormhole"}
				<div
					class="warp-effect"
					data-testid="space-effect-wormhole"
					data-from={event.from}
					data-to={event.to}
					data-motion-id={motionId}
					style:left={left(event.from)}
					style:top={top(event.from)}
				>
					<span
						class="warp-ring"
						data-motion-id={motionId}
						onanimationend={(animationEvent) => finishEffect(animationEvent, effect.index)}
					></span>
					<span class="warp-streak"></span>
				</div>
			{:else if event.type === "black-hole"}
				<div
					class="black-hole-effect"
					data-testid="space-effect-black-hole"
					data-space={event.space}
					data-motion-id={motionId}
					style:left={left(event.space)}
					style:top={top(event.space)}
				>
					<span
						class="vortex-ring"
						data-motion-id={motionId}
						onanimationend={(animationEvent) => finishEffect(animationEvent, effect.index)}
					></span>
				</div>
			{:else if event.type === "earth"}
				<div
					class="earth-effect"
					data-testid="space-effect-earth"
					data-amount={event.amount}
					data-motion-id={motionId}
					style:left={left(event.space)}
					style:top={top(event.space)}
					onanimationend={(animationEvent) => finishEffect(animationEvent, effect.index)}
				>
					+{event.amount} CR
				</div>
			{/if}
		{/each}
	</div>
{/if}

<style>
	.space-effects {
		position: absolute;
		z-index: 5;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
	}

	.warp-effect,
	.black-hole-effect,
	.earth-effect {
		position: absolute;
	}

	.warp-effect,
	.black-hole-effect {
		width: 1px;
		height: 1px;
	}

	.warp-ring,
	.vortex-ring {
		position: absolute;
		display: block;
		width: 54px;
		height: 54px;
		margin: -27px;
		border: 2px solid var(--primary);
		border-radius: 50%;
		box-shadow: 0 4px 18px color-mix(in oklab, var(--primary) 45%, transparent);
		animation: warp-ring 700ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
	}

	.warp-streak {
		position: absolute;
		top: -1px;
		left: -90px;
		width: 180px;
		height: 2px;
		background: linear-gradient(90deg, transparent, var(--primary), transparent);
		animation: warp-streak 650ms ease-out forwards;
	}

	.black-hole-effect .vortex-ring {
		width: 72px;
		height: 72px;
		margin: -36px;
		border-color: oklch(0.72 0.2 25);
		animation-name: black-hole-pull;
	}

	.earth-effect {
		width: auto;
		height: auto;
		padding: 5px 9px;
		border: 1px solid oklch(0.85 0.15 85);
		border-radius: 999px;
		background: var(--card);
		color: oklch(0.9 0.13 85);
		font-size: 12px;
		font-weight: 800;
		white-space: nowrap;
		transform: translate(-50%, -50%);
		animation: earth-flyby 900ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
	}

	@keyframes warp-ring {
		from { opacity: 0; transform: scale(0.35) rotate(0deg); }
		to { opacity: 0; transform: scale(1.8) rotate(160deg); }
	}

	@keyframes warp-streak {
		from { opacity: 0; transform: scaleX(0.1) rotate(-18deg); }
		50% { opacity: 1; }
		to { opacity: 0; transform: scaleX(1.4) rotate(-18deg); }
	}

	@keyframes black-hole-pull {
		from { opacity: 0; transform: scale(1.5) rotate(0deg); }
		45% { opacity: 0.9; }
		to { opacity: 0; transform: scale(0.25) rotate(240deg); }
	}

	@keyframes earth-flyby {
		from { opacity: 0; transform: translate(-50%, -20%) scale(0.85); }
		25% { opacity: 1; }
		to { opacity: 0; transform: translate(-50%, -180%) scale(1); }
	}
</style>

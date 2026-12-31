<script lang="ts">
	import { gameStore } from "$lib/stores/game.svelte";
	import { PLAYER_LIVERIES } from "./art";
	import FleetToken from "./FleetToken.svelte";

	let layerEl = $state<HTMLElement | null>(null);
	let tokenPos = $state<{ x: number; y: number; size: number } | null>(null);
	let bankDeg = $state(0);
	let prevPoint: { x: number; y: number } | null = null;

	const flight = $derived(gameStore.flight);

	function measurePoint(
		spaceIndex: number | undefined,
		slot: number,
	): { x: number; y: number; size: number } | null {
		const layer = layerEl;
		const root = layer?.parentElement;
		if (!layer || !root || spaceIndex === undefined) return null;
		const tile = root.querySelector<HTMLElement>(`[data-space="${spaceIndex}"]`);
		const slotEl = tile?.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
		if (!slotEl) return null;
		const layerRect = layer.getBoundingClientRect();
		const slotRect = slotEl.getBoundingClientRect();
		return {
			x: slotRect.left - layerRect.left + slotRect.width / 2,
			y: slotRect.top - layerRect.top + slotRect.height / 2,
			size: Math.max(14, slotRect.width),
		};
	}

	// Re-measure the docking slot on every hop; the outer token transitions
	// between points while the inner wrapper replays the lift/bank beat.
	$effect(() => {
		const current = flight;
		if (!current) {
			tokenPos = null;
			prevPoint = null;
			return;
		}
		const step = current.step;
		const targetIndex = step >= 0 ? current.path[step] : current.startPos;
		const point = measurePoint(targetIndex, current.playerIndex);
		if (!point) return;
		if (prevPoint) {
			const dx = point.x - prevPoint.x;
			bankDeg = Math.max(-14, Math.min(14, dx * 0.12));
		} else {
			bankDeg = 0;
		}
		prevPoint = point;
		tokenPos = point;
	});
</script>

<div class="flight-layer pointer-events-none absolute inset-0" bind:this={layerEl} aria-hidden="true">
	{#if flight && tokenPos}
		{@const occupant = gameStore.game?.players[flight.playerIndex]}
		<div
			class="flight-token"
			style="transform: translate({tokenPos.x}px, {tokenPos.y}px); transition-duration: {flight.tileMs}ms;"
		>
			{#key flight.step}
				<div
					class="flight-token-hop"
					style="--bank: {bankDeg}deg; --hop-ms: {flight.tileMs}ms; width: {tokenPos.size}px; height: {tokenPos.size}px; margin-left: {-tokenPos.size / 2}px; margin-top: {-tokenPos.size / 2}px;"
				>
					{#if occupant}
						<FleetToken
							hullClass={occupant.hullClass}
							livery={PLAYER_LIVERIES[occupant.id] ?? "var(--signal-ion)"}
							label={`${occupant.name} in flight`}
						/>
					{/if}
				</div>
			{/key}
		</div>
	{/if}
</div>

<style>
	.flight-layer {
		z-index: 30;
	}

	.flight-token {
		position: absolute;
		top: 0;
		left: 0;
		width: 0;
		height: 0;
		transition-property: transform;
		transition-timing-function: cubic-bezier(0.45, 0.05, 0.55, 0.95);
		will-change: transform;
	}

	.flight-token-hop {
		position: absolute;
		/* Centered on the measured slot point via negative margins. */
		animation: hop-lift var(--hop-ms, 200ms) cubic-bezier(0.35, 0, 0.65, 1) both;
		filter: drop-shadow(0 6px 6px rgba(0, 0, 0, 0.55));
	}

	@media (prefers-reduced-motion: reduce) {
		.flight-token-hop {
			animation: none;
		}
		.flight-token {
			transition: none;
		}
	}
</style>
<script lang="ts">
	import type { Player, Space } from "$lib/engine/types";
	import ShipToken from "./ShipToken.svelte";

	interface Props {
		col: number;
		row: number;
		space: Space;
		occupants: Player[];
		activePlayerId: string | null;
		flyingPlayerId: string | null;
		warpFlash: boolean;
		captureFlash: boolean;
		arrival: boolean;
	}

	let { col, row, space, occupants, activePlayerId, flyingPlayerId, warpFlash, captureFlash, arrival }: Props = $props();

	const ribbon = $derived(
		space.kind === "property"
			? `var(--sector-${space.sectorId})`
			: space.kind === "galaxy"
				? "var(--space-galaxy)"
				: space.kind === "card"
					? space.deck === "anomaly"
						? "var(--space-anomaly)"
						: "var(--space-subspace)"
					: space.corner === "earth"
						? "var(--corner-earth)"
						: space.corner === "black-hole"
							? "var(--corner-blackhole)"
							: "var(--corner-wormhole)",
	);

	const readout = $derived(
		space.kind === "property" || space.kind === "galaxy" ? `${space.price} CR` : null,
	);
</script>

<div
	data-index={space.index}
	class="tile relative flex min-h-0 flex-col overflow-hidden border border-border bg-surface-elevated"
	class:tile--warp={warpFlash}
	class:tile--capture={captureFlash}
	class:tile--arrival={arrival}
	style="grid-column:{col};grid-row:{row}"
	aria-label="Sector {space.index}: {space.name}"
>
	<div class="flex shrink-0 items-center justify-between px-1 py-0.5" style="background:{ribbon}">
		<span class="font-mono text-[9px] font-semibold tabular-nums tracking-widest text-[#060a13] sm:text-[10px]">
			{String(space.index).padStart(2, "0")}
		</span>
		<svg viewBox="0 0 24 24" class="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true">
			{#if space.emblem === "earth"}
				<circle cx="12" cy="12" r="8" fill="none" stroke="#060a13" stroke-width="2" />
				<ellipse cx="12" cy="12" rx="12" ry="4" fill="none" stroke="#060a13" stroke-width="1.5" />
			{:else if space.emblem === "wormhole"}
				<ellipse cx="12" cy="12" rx="9" ry="4.5" fill="none" stroke="#060a13" stroke-width="2" />
				<ellipse cx="12" cy="12" rx="4.5" ry="2.2" fill="none" stroke="#060a13" stroke-width="1.5" />
			{:else if space.emblem === "blackhole"}
				<circle cx="12" cy="12" r="3.5" fill="#060a13" />
				<ellipse cx="12" cy="12" rx="10" ry="4" fill="none" stroke="#ffb84d" stroke-width="2" />
			{:else if space.emblem === "galaxy"}
				<path d="M12 3a9 9 0 1 0 9 9" fill="none" stroke="#060a13" stroke-width="2" stroke-linecap="round" />
				<path d="M12 8a4 4 0 1 1-4 4" fill="none" stroke="#060a13" stroke-width="1.5" stroke-linecap="round" />
				<circle cx="12" cy="12" r="1.8" fill="#060a13" />
			{:else if space.emblem === "dish"}
				<path d="M4 16a12 12 0 0 0 16 0" fill="none" stroke="#060a13" stroke-width="2" />
				<line x1="12" y1="16" x2="19" y2="6" stroke="#060a13" stroke-width="2" />
				<circle cx="19" cy="6" r="1.8" fill="#060a13" />
			{:else if space.emblem === "flare"}
				<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z" fill="#060a13" />
			{:else if space.emblem === "moon"}
				<path d="M20 15A8 8 0 1 1 9 4a6.5 6.5 0 0 0 11 11z" fill="#060a13" />
			{:else}
				<circle cx="12" cy="12" r="7" fill="none" stroke="#060a13" stroke-width="2" />
				<circle cx="9.5" cy="9.5" r="1.6" fill="#060a13" opacity="0.6" />
			{/if}
		</svg>
	</div>
	<p class="break-words px-0 pt-0.5 text-center font-display text-[10px] font-semibold leading-[1.15] sm:text-[11px]">
		{space.name}
	</p>
	{#if readout}
		<p class="px-1 text-center font-mono text-[9px] tabular-nums text-muted-foreground sm:text-[9px]">
			{readout}
		</p>
	{/if}
	<div class="dock grid min-h-0 flex-1 grid-cols-2 grid-rows-2 place-items-center gap-0.5 p-0.5">
		{#each occupants.slice(0, 4) as player (player.id)}
			<span class="token-slot {flyingPlayerId === player.id ? 'token-slot--flying' : ''}">
				<ShipToken
					hull={player.hull}
					livery={player.livery}
					label={`${player.callsign} at ${space.name}`}
					active={activePlayerId === player.id}
					size={occupants.length > 1 ? 22 : 26}
				/>
			</span>
		{/each}
	</div>
</div>

<style>
	.tile {
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
	}
	.dock {
		background:
			linear-gradient(90deg, transparent calc(50% - 0.75px), rgba(233, 238, 251, 0.32) 50%, transparent calc(50% + 0.75px)),
			linear-gradient(0deg, transparent calc(50% - 0.75px), rgba(233, 238, 251, 0.32) 50%, transparent calc(50% + 0.75px));
	}
	.tile--warp {
		animation: warp-flash 800ms ease-out;
	}
	.tile--capture {
		animation: capture-flash 800ms ease-out;
	}
	.tile--arrival {
		animation: arrival-pulse 200ms ease-out;
	}
	.token-slot--flying {
		animation: hop 190ms ease-in-out;
	}
	@keyframes hop {
		0% {
			transform: translateY(0) scale(1);
			filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.65));
		}
		50% {
			transform: translateY(-7px) scale(1.12);
			filter: drop-shadow(0 8px 6px rgba(0, 0, 0, 0.65));
		}
		100% {
			transform: translateY(0) scale(1);
			filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.65));
		}
	}
	@keyframes warp-flash {
		0% {
			box-shadow: 0 0 0 2px var(--signal-violet), 0 0 24px rgba(143, 123, 255, 0.9);
		}
		100% {
			box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
		}
	}
	@keyframes capture-flash {
		0% {
			box-shadow: 0 0 0 2px var(--signal-crimson), 0 0 24px rgba(255, 92, 119, 0.9);
		}
		100% {
			box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
		}
	}
	@keyframes arrival-pulse {
		0% {
			box-shadow: 0 0 0 2px var(--signal-ion), 0 0 16px rgba(75, 225, 255, 0.8);
		}
		100% {
			box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tile--warp,
		.tile--capture,
		.tile--arrival,
		.token-slot--flying {
			animation: none;
		}
	}
</style>

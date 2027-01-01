<script lang="ts">
	import type { FlightFx } from "$lib/choreography";
	import { BLACK_HOLE_INDEX, WORMHOLE_ALPHA_INDEX, WORMHOLE_BETA_INDEX } from "$lib/engine/board";
	import type { Player, Space } from "$lib/engine/types";
	import { displayName, tileReadout } from "$lib/tileDisplay";
	import ShipToken from "./ShipToken.svelte";

	interface Props {
		space: Space;
		ships: Player[];
		activePlayerId: number;
		placement: string;
		flightFx: FlightFx | null;
		compact?: boolean;
	}
	let { space, ships, activePlayerId, placement, flightFx, compact = false }: Props = $props();

	const ribbon = $derived.by(() => {
		if (space.kind === "property") return `var(--sector-${space.sector})`;
		if (space.kind === "galaxy") return "var(--space-galaxy)";
		if (space.kind === "card") return space.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
		switch (space.corner) {
			case "earth":
				return "var(--corner-earth)";
			case "black-hole":
				return "var(--corner-blackhole)";
			case "wormhole-alpha":
			case "wormhole-beta":
				return "var(--corner-wormhole)";
		}
	});

	const label = $derived(tileReadout(space, compact));
	const name = $derived(displayName(space, compact));

	const isCorner = $derived(space.kind === "corner");
	const isBlackHole = $derived(space.index === BLACK_HOLE_INDEX);
	/** FX currently playing on a ship docked on this tile. */
	const tileFx = $derived(flightFx && ships.some((s) => s.id === flightFx.playerId) ? flightFx : null);
</script>

<section
	data-testid="tile-{space.index}"
	data-kind={space.kind}
	class="relative flex min-w-0 flex-col overflow-hidden border border-[var(--border-strong)] bg-[var(--surface-elevated)] shadow-[inset_0_1px_0_rgba(233,238,251,.08),0_2px_8px_rgba(0,0,0,.55)] {isBlackHole
		? 'ring-1 ring-[var(--signal-crimson)]/60'
		: ''} {space.index === WORMHOLE_ALPHA_INDEX || space.index === WORMHOLE_BETA_INDEX
		? 'ring-1 ring-[var(--signal-violet)]/60'
		: ''}"
	style="grid-column: {placement.split('/')[0]} / {placement.split('/')[1]}; grid-row: {placement.split('/')[2]} / {placement.split('/')[3]};"
	aria-label="Sector {String(space.index).padStart(2, '0')} {space.name}"
>
	<div class="flex items-center gap-1 px-1.5 py-0.5" style="background: {ribbon};">
		<span class="font-mono text-[10px] font-bold leading-none text-[#060a13] tabular-nums sm:text-[11px]">
			{String(space.index).padStart(2, "0")}
		</span>
		<svg viewBox="0 0 16 16" class="h-3 w-3 shrink-0 text-[#060a13]" aria-hidden="true">
			{#if space.kind === "galaxy"}
				<circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6" />
				<path d="M3 8a5 5 0 0 1 10 0" fill="none" stroke="currentColor" stroke-width="1.6" />
			{:else if space.kind === "card"}
				<polygon points="8,2 14,13 2,13" fill="none" stroke="currentColor" stroke-width="1.6" />
			{:else if isBlackHole}
				<circle cx="8" cy="8" r="3" fill="currentColor" />
				<ellipse cx="8" cy="8" rx="7" ry="2.5" fill="none" stroke="currentColor" stroke-width="1.4" />
			{:else if space.index === WORMHOLE_ALPHA_INDEX || space.index === WORMHOLE_BETA_INDEX}
				<circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.6" />
				<path d="M2 8a6 6 0 0 1 12 0M8 2a6 6 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.4" />
			{:else}
				<circle cx="8" cy="8" r="4.5" fill="none" stroke="currentColor" stroke-width="1.6" />
				<ellipse cx="8" cy="8" rx="7" ry="2.2" fill="none" stroke="currentColor" stroke-width="1.2" />
			{/if}
		</svg>
	</div>
	{#if tileFx?.kind === "warp" || tileFx?.kind === "warp-arrive"}
		<div
			data-testid="warp-ring-{space.index}"
			class="pointer-events-none absolute inset-0 z-10 rounded-full border-2 border-[var(--corner-wormhole)] opacity-70 animate-[warpRing_{tileFx.ms}ms_ease-out]"
			aria-hidden="true"
		></div>
	{:else if tileFx?.kind === "capture"}
		<div
			data-testid="capture-ring-{space.index}"
			class="pointer-events-none absolute inset-0 z-10 rounded-full border-2 border-[var(--signal-crimson)] opacity-70 animate-[captureRing_{tileFx.ms}ms_ease-in]"
			aria-hidden="true"
		></div>
	{/if}
	<div class="flex min-h-0 flex-1 flex-col justify-between px-0 py-1">
		<div class="min-w-0">
			<p lang="en" class="text-balance font-display text-[clamp(9px,1.9vw,13px)] font-semibold leading-[1.15] {isCorner ? 'text-[var(--signal-ion)]' : ''}">
				{name}
			</p>
			<p class="font-mono text-[clamp(10px,1.8vw,11px)] font-semibold leading-tight text-[var(--foreground)]/85 tabular-nums">
				{label}
			</p>
		</div>
		{#if ships.length > 0}
			<div class="grid w-full grid-cols-2 grid-rows-2 place-items-center gap-1 px-1">
				{#each ships as ship (ship.id)}
					<ShipToken
						player={ship}
						position={space.index}
						active={ship.id === activePlayerId}
						slot={ship.id}
						fx={tileFx?.playerId === ship.id ? tileFx : null}
					/>
				{/each}
			</div>
		{/if}
	</div>
	<style>
		@keyframes warpRing {
			from {
				transform: scale(0.4);
				opacity: 0.9;
			}
			to {
				transform: scale(1.15);
				opacity: 0;
			}
		}
		@keyframes captureRing {
			from {
				transform: scale(1.2) rotate(0deg);
				opacity: 0.9;
			}
			to {
				transform: scale(0.55) rotate(-90deg);
				opacity: 0;
			}
		}
	</style>
</section>

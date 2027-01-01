<script lang="ts">
	import type { Player, Space } from "$lib/engine/types";
	import ShipToken from "./ShipToken.svelte";

	let {
		space,
		index,
		occupants,
		activePlayerId,
		fx = false,
	}: {
		space: Space;
		index: number;
		/** Players displayed here (animated position), keyed by fixed slot = player id. */
		occupants: Player[];
		activePlayerId: number;
		fx?: boolean;
	} = $props();

	const SECTOR_VARS: Record<string, string> = {
		"inner-rock": "var(--sector-inner-rock)",
		"red-frontier": "var(--sector-red-frontier)",
		"asteroid-belt": "var(--sector-asteroid-belt)",
		"jovian-system": "var(--sector-jovian-system)",
		"ringed-sector": "var(--sector-ringed-sector)",
		"ice-giants": "var(--sector-ice-giants)",
		"kuiper-edge": "var(--sector-kuiper-edge)",
		"home-orbit": "var(--sector-home-orbit)",
	};

	const ribbon = $derived(
		space.kind === "property"
			? (SECTOR_VARS[space.group] ?? "var(--signal-ion)")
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
		space.kind === "property"
			? `${space.price} CR`
			: space.kind === "galaxy"
				? "GALAXY"
				: space.kind === "card"
					? space.deck === "anomaly"
						? "DRAW"
						: "DRAW"
					: space.corner === "earth"
						? "+200 CR"
						: space.corner === "black-hole"
							? "TRAP"
							: "WARP +14",
	);
	// Short forms keep names legible on ~44px mobile tiles (no mid-word breaks).
	const SHORT_NAMES: Record<string, string> = {
		"Subspace Transmission": "Subspace",
		"Cosmic Anomaly": "Anomaly",
		"Wormhole Alpha": "Alpha",
		"Wormhole Beta": "Beta",
		"Orbital Gateway": "Gateway",
		"The Moon": "Moon",
	};
	const shortName = $derived(SHORT_NAMES[space.name] ?? space.name);
	const byId = $derived(new Map(occupants.map((p) => [p.id, p])));
	const pad2 = (n: number) => String(n).padStart(2, "0");
</script>

<div
	class="tile {fx ? 'tile--fx' : ''}"
	data-testid="tile-{index}"
	data-space={index}
	data-kind={space.kind}
	aria-label="Sector {pad2(index)} {space.name}"
	style="--ribbon: {ribbon}"
>
	<div class="tile__ribbon">
		<span class="tile__index">{pad2(index)}</span>
		{#if space.kind === "property"}
			<svg viewBox="0 0 20 20" aria-hidden="true" class="tile__emblem">
				<circle cx="10" cy="10" r="6" stroke="var(--ribbon)" stroke-width="1.6" fill="none" />
				{#if space.name === "The Moon"}
					<path d="M14 6 A6 6 0 1 0 14 14 A4.5 4.5 0 1 1 14 6 Z" fill="var(--ribbon)" opacity="0.8" />
				{:else if space.name === "Saturn"}
					<ellipse cx="10" cy="10" rx="9" ry="3" stroke="var(--ribbon)" stroke-width="1.4" fill="none" transform="rotate(-18 10 10)" />
				{:else}
					<circle cx="7.5" cy="8" r="1.2" fill="var(--ribbon)" />
					<circle cx="12.5" cy="12" r="1" fill="var(--ribbon)" />
				{/if}
			</svg>
		{:else if space.kind === "galaxy"}
			<svg viewBox="0 0 20 20" aria-hidden="true" class="tile__emblem">
				<circle cx="10" cy="10" r="8" stroke="var(--ribbon)" stroke-width="1.4" fill="none" stroke-dasharray="3 2.5" />
				<circle cx="10" cy="10" r="4.5" stroke="var(--ribbon)" stroke-width="1.4" fill="none" />
				<circle cx="10" cy="10" r="1.6" fill="var(--ribbon)" />
			</svg>
		{:else if space.kind === "card"}
			{#if space.deck === "anomaly"}
				<svg viewBox="0 0 20 20" aria-hidden="true" class="tile__emblem">
					<path d="M10 3 L16 15 L4 15 Z" stroke="var(--ribbon)" stroke-width="1.6" fill="none" stroke-linejoin="round" />
					<path d="M10 8 L10 12" stroke="var(--ribbon)" stroke-width="1.6" />
					<circle cx="10" cy="13.4" r="1.1" fill="var(--ribbon)" />
				</svg>
			{:else}
				<svg viewBox="0 0 20 20" aria-hidden="true" class="tile__emblem">
					<path d="M4 4 A9 9 0 0 0 16 16 L13 13 A6 6 0 0 1 7 7 Z" stroke="var(--ribbon)" stroke-width="1.6" fill="none" stroke-linejoin="round" />
					<circle cx="6" cy="6" r="1.6" fill="var(--ribbon)" />
				</svg>
			{/if}
		{:else if space.corner === "earth"}
			<svg viewBox="0 0 20 20" aria-hidden="true" class="tile__emblem">
				<circle cx="10" cy="10" r="5.5" stroke="var(--ribbon)" stroke-width="1.6" fill="none" />
				<ellipse cx="10" cy="10" rx="9" ry="3.2" stroke="var(--ribbon)" stroke-width="1.3" fill="none" transform="rotate(-20 10 10)" />
			</svg>
		{:else if space.corner === "black-hole"}
			<svg viewBox="0 0 20 20" aria-hidden="true" class="tile__emblem">
				<circle cx="10" cy="10" r="3.2" fill="var(--ribbon)" />
				<ellipse cx="10" cy="10" rx="9" ry="3.6" stroke="var(--ribbon)" stroke-width="1.4" fill="none" transform="rotate(-24 10 10)" />
			</svg>
		{:else}
			<svg viewBox="0 0 20 20" aria-hidden="true" class="tile__emblem">
				<circle cx="10" cy="10" r="7" stroke="var(--ribbon)" stroke-width="1.5" fill="none" stroke-dasharray="4 2.4" />
				<circle cx="10" cy="10" r="3.4" stroke="var(--ribbon)" stroke-width="1.5" fill="none" />
				<circle cx="10" cy="10" r="1.3" fill="var(--ribbon)" />
			</svg>
		{/if}
	</div>
	<div class="tile__body">
		<p class="tile__name tile__name--full">{space.name}</p>
		<p class="tile__name tile__name--short">{shortName}</p>
		<p class="tile__readout">{readout}</p>
	</div>
	<div class="tile__dock" aria-hidden={occupants.length === 0}>
		{#each [0, 1, 2, 3] as slot (slot)}
			<span class="tile__slot">
				{#if byId.get(slot)}
					{@const p = byId.get(slot)}
					{#if p}
						<ShipToken player={p} displayPosition={index} active={p.id === activePlayerId} />
					{/if}
				{/if}
			</span>
		{/each}
	</div>
</div>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		min-width: 0;
		overflow: hidden;
		background: var(--surface-elevated);
		border: 1px solid var(--border);
		border-radius: 6px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
	}
	.tile--fx {
		animation: fx-pulse 750ms ease-out;
		border-color: var(--ribbon);
	}
	@keyframes fx-pulse {
		0% {
			box-shadow: 0 0 0 0 color-mix(in srgb, var(--ribbon) 65%, transparent);
		}
		100% {
			box-shadow: 0 0 0 14px transparent;
		}
	}
	.tile__ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.25rem;
		padding: 0.2rem 0.35rem;
		background: color-mix(in srgb, var(--ribbon) 18%, transparent);
		border-bottom: 2px solid var(--ribbon);
	}
	.tile__index {
		font-family: var(--font-mono);
		font-size: 0.62rem;
		letter-spacing: 0.1em;
		color: var(--foreground);
		font-variant-numeric: tabular-nums;
	}
	.tile__emblem {
		width: 0.95rem;
		height: 0.95rem;
		flex: none;
	}
	.tile__body {
		padding: 0.25rem 0.35rem 0;
		text-align: center;
		min-height: 0;
	}
	.tile__name {
		font-size: clamp(0.5rem, 1.1vw + 0.3rem, 0.78rem);
		font-weight: 600;
		line-height: 1.15;
		overflow-wrap: break-word;
	}
	.tile__name--short {
		display: none;
	}
	@media (max-width: 520px) {
		.tile__name--full {
			display: none;
		}
		.tile__name--short {
			display: block;
			font-size: 7px;
			letter-spacing: -0.02em;
		}
		.tile__body {
			padding: 0.15rem 0.15rem 0;
		}
		.tile__readout {
			font-size: 0.55rem;
		}
	}
	.tile__readout {
		font-family: var(--font-mono);
		font-size: 0.6rem;
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.tile__dock {
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		gap: 2px;
		padding: 3px;
		margin-top: auto;
		flex: 1 1 auto;
		min-height: 0;
	}
	.tile__slot {
		display: block;
		min-width: 0;
		min-height: 0;
		border: 1px dashed color-mix(in srgb, var(--border-strong) 55%, transparent);
		border-radius: 3px;
	}
	@media (prefers-reduced-motion: reduce) {
		.tile--fx {
			animation: none;
		}
	}
</style>

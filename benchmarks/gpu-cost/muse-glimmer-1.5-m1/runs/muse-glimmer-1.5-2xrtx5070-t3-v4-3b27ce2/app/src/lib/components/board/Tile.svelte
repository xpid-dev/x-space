<script lang="ts">
	import type { Player, Space } from "$lib/engine/types";
	import ShipToken from "./ShipToken.svelte";

	let {
		space,
		ships,
		active = false,
		flyingPlayerId = -1,
		warpFx = false,
		captureFx = false,
		earthFx = false,
	}: {
		space: Space;
		ships: Player[];
		active?: boolean;
		flyingPlayerId?: number;
		warpFx?: boolean;
		captureFx?: boolean;
		earthFx?: boolean;
	} = $props();

	const idx = $derived(String(space.index).padStart(2, "0"));
	const readout = $derived(
		space.kind === "property" || space.kind === "galaxy"
			? `${space.price} CR`
			: space.kind === "corner"
				? space.mechanic === "earth"
					? "+200 CR"
					: space.mechanic === "black-hole"
						? "TRAP"
						: "WARP +14"
				: space.kind === "anomaly"
					? "EVENT"
					: "SIGNAL",
	);
	const emblem = $derived(
		space.kind === "corner"
			? space.mechanic
			: space.kind === "galaxy"
				? "galaxy"
				: space.kind,
	);
</script>

<section
	class="tile {active ? 'tile-active' : ''} {warpFx ? 'tile-warp' : ''} {captureFx ? 'tile-capture' : ''}"
	data-space={space.index}
	data-kind={space.kind}
	data-name={space.name}
	aria-label="Sector {idx}: {space.name}"
	style="--ribbon: {space.ribbon};"
>
	<header class="ribbon">
		<span class="index">{idx}</span>
		<svg viewBox="0 0 24 24" class="emblem" aria-hidden="true">
			{#if emblem === "earth"}
				<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" />
				<ellipse cx="12" cy="12" rx="11" ry="4" fill="none" stroke="currentColor" stroke-width="1.5" />
			{:else if emblem === "wormhole-alpha" || emblem === "wormhole-beta"}
				<circle cx="12" cy="12" r="4" fill="currentColor" />
				<path d="M12 2a10 10 0 1 1-10 10M12 2v4M2 12h4" fill="none" stroke="currentColor" stroke-width="2" />
			{:else if emblem === "black-hole"}
				<circle cx="12" cy="12" r="4" fill="currentColor" />
				<ellipse cx="12" cy="12" rx="10" ry="4.5" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-25 12 12)" />
			{:else if emblem === "galaxy"}
				<path d="M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 1-5 5" fill="none" stroke="currentColor" stroke-width="2" />
				<circle cx="12" cy="12" r="2" fill="currentColor" />
			{:else if emblem === "anomaly"}
				<path d="M12 3 L20 19 L4 19 Z" fill="none" stroke="currentColor" stroke-width="2" />
				<circle cx="12" cy="15" r="2" fill="currentColor" />
			{:else if emblem === "subspace"}
				<path d="M5 20 L12 5 L19 20 M9 14 L15 14" fill="none" stroke="currentColor" stroke-width="2" />
				<circle cx="12" cy="5" r="2" fill="currentColor" />
			{:else}
				<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2" />
				<circle cx="12" cy="12" r="3" fill="currentColor" />
			{/if}
		</svg>
	</header>
	<p class="name">{space.name}</p>
	<p class="readout">{readout}</p>
	<div class="dock">
		{#each ships as ship (ship.id)}
			<ShipToken
				playerId={ship.id}
				hull={ship.hull}
				color={ship.color}
				position={space.index}
				flying={ship.id === flyingPlayerId}
				trapped={ship.inBlackHole && space.index === 14}
			/>
		{/each}
	</div>
	{#if earthFx}
		<span class="flyby">+200 CR</span>
	{/if}
	{#if warpFx}
		<span class="portal" aria-hidden="true"></span>
	{/if}
</section>

<style>
	.tile {
		position: absolute;
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: 1px;
		padding: 3px;
		overflow: hidden;
		background: var(--surface-elevated);
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 6px 18px rgba(0, 0, 0, 0.55);
		color: var(--foreground);
	}
	.ribbon {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 2px 4px;
		background: var(--ribbon);
		border-radius: 3px;
		color: #060a13;
	}
	.ribbon .index {
		font-family: "Spline Sans Mono", monospace;
		font-size: 10px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.ribbon .emblem { width: 14px; height: 14px; flex: none; }
	.readout {
		font-family: "Spline Sans Mono", monospace;
		font-size: clamp(8px, 1vw, 11px);
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--signal-ion);
		margin: 0;
		font-variant-numeric: tabular-nums;
	}
	.name {
		font-family: "Chakra Petch", sans-serif;
		/* Tiles are 1/8 of the viewport width, so scale the name with
		 * vw: the longest word ("Transmission") must fit on its own line
		 * at every width. overflow-wrap: break-word is only a last resort;
		 * with this sizing it never needs to break a word. */
		font-size: clamp(6.5px, 1.7vw, 13px);
		font-weight: 600;
		line-height: 1.15;
		margin: 0;
		overflow-wrap: break-word;
	}

	.dock {
		margin-top: auto;
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-template-rows: repeat(2, 1fr);
		gap: 2px;
		min-height: 16px;
		align-content: end;
	}
	.tile-active {
		outline: 2px solid var(--signal-ion);
		outline-offset: -2px;
		z-index: 5;
	}
	.tile-warp, .tile-capture { animation: portal-flash 420ms ease-out; }
	@keyframes portal-flash {
		0% { box-shadow: 0 0 0 3px var(--signal-violet), 0 0 24px var(--signal-violet); }
		100% { box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08); }
	}
	.portal {
		position: absolute;
		inset: -30%;
		border: 3px solid var(--signal-violet);
		border-radius: 50%;
		pointer-events: none;
		animation: portal-ring 420ms ease-out forwards;
	}
	@keyframes portal-ring {
		from { transform: scale(0.3); opacity: 1; }
		to { transform: scale(1.1); opacity: 0; }
	}
	.flyby {
		position: absolute;
		top: 38%;
		left: 50%;
		transform: translateX(-50%);
		font-family: "Spline Sans Mono", monospace;
		font-weight: 700;
		color: var(--signal-mint);
		text-shadow: 0 2px 8px rgba(0, 0, 0, 0.8);
		animation: flyby-rise 650ms ease-out forwards;
		pointer-events: none;
		z-index: 6;
	}
	@keyframes flyby-rise {
		from { opacity: 1; transform: translate(-50%, 0); }
		to { opacity: 0; transform: translate(-50%, -26px); }
	}
	@media (prefers-reduced-motion: reduce) {
		.tile-warp, .tile-capture, .portal, .flyby { animation: none; }
	}
</style>

<script lang="ts">
	import type { GameState, Player, Space } from "$lib/engine/types";
	import { Popover, PopoverContent, PopoverTrigger } from "$lib/components/ui/popover";
	import SpaceEmblem from "./SpaceEmblem.svelte";
	import ShipToken from "./ShipToken.svelte";
import StructureEmblem from "./StructureEmblem.svelte";
import PropertyInspector from "./PropertyInspector.svelte";

	let {
		space,
		ships,
		game = null,
		flyingPlayerId = null,
		arrivingPlayerId = null,
		enhanced = false,
		effect = null,
		side = false,
	ownerId = null,
	ownerColor = null,
	upgradeLevel = 0,
	mortgaged = false,
	hasPair = false,
	}: {
		space: Space;
		ships: Player[];
		game?: GameState | null;
		flyingPlayerId?: string | null;
		arrivingPlayerId?: string | null;
		enhanced?: boolean;
		effect?: "warp" | "capture" | "earth" | null;
		side?: boolean;
	ownerId?: string | null;
	ownerColor?: string | null;
	upgradeLevel?: number;
	mortgaged?: boolean;
	hasPair?: boolean;
	} = $props();

	function ribbonColor(space: Space): string {
		if (space.kind === "corner") {
			if (space.corner === "earth") return "var(--corner-earth)";
			if (space.corner === "black-hole") return "var(--corner-blackhole)";
			return "var(--corner-wormhole)";
		}
		if (space.kind === "galaxy") return "var(--space-galaxy)";
		if (space.kind === "card") return space.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
		return `var(--sector-${space.group})`;
	}

	function readout(space: Space): string | null {
		if (space.kind === "property" || space.kind === "galaxy") return `${space.price} CR`;
		return null;
	}
</script>

<Popover>
	<PopoverTrigger
		type="button"
		class="tile {side ? 'is-side' : ''} {ownerId ? 'is-owned' : ''} {mortgaged ? 'is-mortgaged' : ''}"
		data-index={space.index}
		data-kind={space.kind}
		data-effect={effect ?? "none"}
		data-owner={ownerId ?? ""}
		data-upgrade-level={upgradeLevel}
		data-mortgaged={String(mortgaged)}
		style="--ribbon: {ribbonColor(space)}; {ownerColor ? `--owner-color: ${ownerColor}; border-color: ${ownerColor};` : ``}"
	>
		<span class="ribbon">
			<span class="index">{String(space.index).padStart(2, "0")}</span>
			<span class="emblem" style="color: var(--ribbon)"><SpaceEmblem {space} size={22} /></span>
		</span>
		<span class="label">
			<span class="name" title={space.name}>{space.name}</span>
			{#if readout(space)}
				<span class="price">{readout(space)}</span>
			{/if}
			{#if ownerId}
				<span class="owner-row">
					{#if upgradeLevel > 0}<StructureEmblem level={upgradeLevel} size={16} />{/if}
					{#if mortgaged}<span class="mort-badge">MORTGAGED</span>{:else if hasPair}<span class="pair-badge">PAIR 2×</span>{/if}
				</span>
			{/if}
		</span>
		<span class="dock">
			{#each [0, 1, 2, 3] as slot (slot)}
				{#if ships[slot]}
					<ShipToken player={ships[slot]} displayPosition={space.index} flying={flyingPlayerId === ships[slot].id} arriving={arrivingPlayerId === ships[slot].id} {enhanced} />
				{:else}
					<span class="dock-empty"></span>
				{/if}
			{/each}
		</span>
		{#if effect === "warp"}
			<span class="portal" class:is-enhanced={enhanced} aria-hidden="true"></span>
		{:else if effect === "capture"}
			<span class="accretion" class:is-enhanced={enhanced} aria-hidden="true"></span>
		{:else if effect === "earth"}
			<span class="earth-badge" aria-hidden="true">+200 CR</span>
		{/if}
	</PopoverTrigger>
	<PopoverContent side="top" class="w-[min(20rem,calc(100vw-16px))] z-40" data-testid="tile-popover">
		<PropertyInspector {game} {space} />
	</PopoverContent>
</Popover>

<style>
	:global(.tile) {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--border);
		background: var(--surface-elevated);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
		padding: 0;
		font: inherit;
		color: inherit;
		text-align: left;
		cursor: pointer;
		appearance: none;
	}
	:global(.tile:focus-visible) {
		outline: 2px solid var(--signal-ion);
		outline-offset: -2px;
		z-index: 2;
	}
	:global(.tile:hover) {
		border-color: var(--border-strong);
	}
	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2px;
		padding: 2px 5px;
		border-bottom: 1px solid var(--border);
		background: color-mix(in srgb, var(--ribbon) 16%, transparent);
	}
	.index {
		font-family: var(--font-mono);
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.1em;
		color: var(--ribbon);
		font-variant-numeric: tabular-nums;
		/* Solid chip: sector colors fail contrast on the translucent ribbon. */
		background: var(--card);
		padding: 0 3px;
		border-radius: 2px;
	}
	.emblem {
		display: grid;
		place-items: center;
		line-height: 0;
	}
	.name {
		display: block;
		padding: 3px 5px 0;
		font-family: var(--font-display);
		font-size: 11px;
		font-weight: 600;
		line-height: 1.15;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		overflow-wrap: anywhere;
	}
	.label {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.owner-row {
		display: flex;
		align-items: center;
		gap: 3px;
		padding: 2px 5px 0;
		min-height: 18px;
	}
	.mort-badge,
	.pair-badge {
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.08em;
		padding: 1px 4px;
		border-radius: 3px;
		border: 1px solid var(--signal-amber);
		color: var(--signal-amber);
	}
	.pair-badge {
		border-color: var(--signal-mint);
		color: var(--signal-mint);
	}
	:global(.is-mortgaged) {
		background-image: repeating-linear-gradient(45deg, transparent 0 8px, rgba(132, 147, 173, 0.12) 8px 16px);
	}
	.price {
		display: block;
		padding: 1px 5px 0;
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.dock {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		grid-template-rows: repeat(2, 1fr);
		gap: 2px;
		padding: 3px;
		margin-top: auto;
		min-height: 32px;
	}
	.dock-empty {
		min-width: 0;
		min-height: 0;
		border-radius: 4px;
		border: 1px dashed rgba(132, 147, 173, 0.25);
	}
	.portal,
	.accretion {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.portal {
		background: radial-gradient(circle at 50% 50%, rgba(143, 123, 255, 0.55), transparent 65%);
		animation: portal-spin 750ms ease-out;
	}
	.accretion {
		background: radial-gradient(circle at 50% 50%, rgba(255, 92, 119, 0.5), transparent 65%);
		animation: portal-spin 750ms ease-out;
	}
	.portal.is-enhanced {
		border: 2px dashed rgba(143, 123, 255, 0.85);
		border-radius: 50%;
		inset: 8%;
		background: radial-gradient(circle, rgba(75, 225, 255, 0.35), rgba(143, 123, 255, 0.5) 55%, transparent 70%);
		animation: portal-spin 850ms ease-out;
	}
	.accretion.is-enhanced {
		border: 2px solid rgba(255, 184, 77, 0.9);
		border-radius: 50%;
		inset: 10%;
		animation: portal-spin 800ms ease-in;
	}
	.earth-badge {
		position: absolute;
		top: 4px;
		left: 50%;
		transform: translateX(-50%);
		z-index: 4;
		padding: 2px 6px;
		border-radius: 4px;
		border: 1px solid var(--signal-mint);
		background: rgba(6, 10, 19, 0.92);
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.08em;
		pointer-events: none;
		animation: earth-rise 700ms ease-out;
	}
	@keyframes earth-rise {
		from { opacity: 0; transform: translate(-50%, 8px); }
		30% { opacity: 1; }
		to { opacity: 0; transform: translate(-50%, -10px); }
	}
	/* Enhanced tiles are translucent so the starfield/nebula canvas shows
	   faintly through the board instead of being fully occluded. */
	:global(.is-enhanced) :global(.tile) {
		background: color-mix(in srgb, var(--surface-elevated) 72%, transparent);
	}
	@media (min-width: 640px) {
		:global(.is-enhanced) :global(.tile:hover),
		:global(.is-enhanced) :global(.tile:focus-visible) {
			transform: translateZ(14px) translateY(-1px);
			transition: transform 160ms ease-out;
		}
	}
	@keyframes portal-spin {
		from {
			opacity: 0;
			transform: rotate(0deg) scale(0.6);
		}
		40% {
			opacity: 1;
		}
		to {
			opacity: 0.35;
			transform: rotate(140deg) scale(1.15);
		}
	}
	/* Side strips are wide but short: lay tiles out horizontally. */
	:global(.is-side) {
		flex-direction: row;
		align-items: stretch;
	}
	:global(.is-side) .ribbon {
		flex-direction: column;
		justify-content: center;
		gap: 4px;
		padding: 3px;
		border-bottom: none;
		border-right: 1px solid var(--border);
	}
	:global(.is-side) .index {
		writing-mode: vertical-rl;
		letter-spacing: 0.05em;
	}
	:global(.is-side) .label {
		flex: 1 1 auto;
		justify-content: center;
		min-width: 0;
		padding: 0 6px;
	}
	:global(.is-side) .name {
		padding: 0;
	}
	:global(.is-side) .price {
		padding: 0;
		font-size: 9px;
	}
	:global(.is-side) .dock {
		width: 52px;
		flex-shrink: 0;
		margin-top: 0;
		min-height: 0;
	}
	@media (max-width: 639px) {
		/* Narrow phone strips: stack again, compactly. */
		:global(.is-side) {
			flex-direction: column;
		}
		:global(.is-side) .ribbon {
			flex-direction: row;
			justify-content: space-between;
			border-bottom: 1px solid var(--border);
			border-right: none;
		}
		:global(.is-side) .index {
			writing-mode: normal;
		}
		:global(.is-side) .label {
			padding: 0;
		}
		:global(.is-side) .name {
			display: block;
			flex: none;
			padding: 1px 3px 0;
		}
		:global(.is-side) .price {
			font-size: 8px;
		}
		:global(.is-side) .dock {
			width: auto;
			min-height: 8px;
		}
		.name {
			font-size: 8px;
			padding: 2px 3px 0;
			overflow-wrap: normal;
		}
		.ribbon {
			padding: 0 3px;
		}
		.ribbon :global(svg) {
			max-height: 16px;
			max-width: 16px;
		}
		.index {
			font-size: 8px;
		}
		.price {
			font-size: 8px;
			padding: 0 3px 0;
		}
		.dock {
			/* Single row on phones: two rows of tokens ate ~36px of strip height. */
			grid-template-columns: repeat(4, 1fr);
			grid-template-rows: 1fr;
			padding: 1px;
			min-height: 8px;
		}
		.dock :global(svg) {
			max-height: 14px;
			max-width: 14px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.portal,
		.accretion {
			animation: none;
		}
	}
</style>

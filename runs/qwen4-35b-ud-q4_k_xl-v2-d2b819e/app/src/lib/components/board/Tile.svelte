<script lang="ts">
	import { Disc3, Earth, Galaxy, RadioTower, Satellite, Star, Tornado, Zap } from '@lucide/svelte';
	import type { Component } from 'svelte';
	import { PROPERTY_GROUPS, sideOf } from '$lib/engine/board';
	import { computeRent } from '$lib/engine/economy';
	import type { Player, Space } from '$lib/engine/types';
	import { game } from '$lib/stores/game.svelte';
	import { graphics } from '$lib/stores/graphics.svelte';
	import { inspector } from '$lib/stores/inspector.svelte';
	import { SHIP_COLORS } from '$lib/ship-colors';
	import ShipToken from './ShipToken.svelte';

	let {
		space,
		occupants,
		registerTile,
		registerToken,
		grantFlash,
		rentFlash,
	}: {
		space: Space;
		occupants: Player[];
		registerTile: (index: number, el: HTMLElement | null) => void;
		registerToken: (playerId: number, el: HTMLElement | null) => void;
		/** Latest move that paid an Earth grant (rendered as a float on Earth). */
		grantFlash: { seq: number } | null;
		/** Latest move that paid rent (rendered as a debt float on the tile). */
		rentFlash: { seq: number; space: number; amount: number } | null;
	} = $props();

	type Icon = Component<{ size?: number; style?: string; 'aria-hidden'?: boolean }>;

	const side = $derived(sideOf(space));
	const vortex = $derived(occupants.some((player) => player.inBlackHole));
	/** Enhanced Visuals upgrade the Earth grant float to a mission badge. */
	const enhanced = $derived(graphics.effective === 'enhanced');

	// Ownership state for purchasable tiles (planets/moons + Warp Gates).
	const ownership = $derived(game.state?.ownership ?? null);
	const purchasable = $derived(space.kind === 'property' || space.kind === 'galaxy');
	const ownerId = $derived(purchasable ? (ownership?.owner[space.index] ?? null) : null);
	const owner = $derived(ownerId !== null ? (game.state?.players[ownerId] ?? null) : null);
	const ownerShip = $derived(owner ? SHIP_COLORS[owner.shipColor] : null);
	const level = $derived(purchasable ? (ownership?.buildings[space.index] ?? 0) : 0);
	const mortgaged = $derived(purchasable ? (ownership?.mortgaged[space.index] ?? false) : false);
	const price = $derived(
		space.kind === 'property' || space.kind === 'galaxy' ? space.price : 0,
	);

	/** Full status line for the tile tooltip + screen readers. */
	const statusLine = $derived.by(() => {
		const parts = [space.name];
		if (space.kind === 'property') parts.push(PROPERTY_GROUPS[space.group].label);
		else if (space.kind === 'galaxy') parts.push('Warp Gate');
		if (!purchasable) return parts.join(' · ');
		parts.push(owner ? `Owner: ${owner.name}` : `Unclaimed · ${price} CR`);
		if (owner && space.kind === 'property') {
			const quote = game.state ? computeRent(game.state, space.index) : null;
			if (quote) parts.push(`Rent ${quote.amount} CR`);
		}
		if (level > 0) {
			parts.push(level === 4 ? 'Starbase' : `${level} Outpost${level > 1 ? 's' : ''}`);
		}
		if (mortgaged) parts.push('Mortgaged');
		return parts.join(' · ');
	});

	/** Mount/unmount hook: keeps Board's tile registry current. */
	function tileAction(node: HTMLElement) {
		registerTile(space.index, node);
		return { destroy: () => registerTile(space.index, null) };
	}

	/** Open the read-only Property Inspector — never touches the turn state. */
	function openInspector(): void {
		inspector.open(space.index);
	}

	/** Special spaces get an icon, accent color and (for corners) a sub-label. */
	const special = $derived.by((): { icon: Icon; accent: string; sub?: string } | null => {
		switch (space.kind) {
			case 'earth':
				return { icon: Earth as Icon, accent: 'var(--accent-earth)', sub: 'GO · +200 CR' };
			case 'wormhole':
				return { icon: Tornado as Icon, accent: 'var(--accent-wormhole)', sub: 'WARP +14' };
			case 'black-hole':
				return { icon: Disc3 as Icon, accent: 'var(--accent-blackhole)', sub: 'EVENT HORIZON' };
			case 'galaxy':
				return { icon: Galaxy as Icon, accent: 'var(--accent-galaxy)' };
			case 'card':
				return space.deck === 'cosmic-anomaly'
					? { icon: Zap as Icon, accent: 'var(--accent-anomaly)' }
					: { icon: RadioTower as Icon, accent: 'var(--accent-transmission)' };
			default:
				return null;
		}
	});

	const barColor = $derived(
		space.kind === 'property' ? PROPERTY_GROUPS[space.group].color : (special?.accent ?? 'transparent'),
	);
</script>

<button
	type="button"
	use:tileAction
	aria-label={statusLine}
	title={statusLine}
	onclick={openInspector}
	class="tile tile--{side}"
	class:tile--corner={side === 'corner'}
	class:tile--blackhole={space.kind === 'black-hole'}
	class:tile--wormhole={space.kind === 'wormhole'}
	class:tile--owned={owner !== null}
	class:tile--mortgaged={mortgaged}
	data-space={space.index}
	data-owner={ownerId}
	data-buildings={purchasable ? level : null}
	data-mortgaged={mortgaged ? 'true' : null}
	style:grid-row={space.row + 1}
	style:grid-column={space.col + 1}
	style:--tile-accent={special?.accent ?? 'transparent'}
	style:--owner={ownerShip?.css ?? 'transparent'}
>
	<span class="tile__bar" style:background={barColor} aria-hidden="true"></span>
	{#if vortex}
		<span class="vortex-ring" aria-hidden="true"></span>
	{/if}

	{#if owner && ownerShip}
		<span class="tile__owner" data-owner-badge={owner.id} aria-hidden="true">
			{owner.name.charAt(0)}
		</span>
	{/if}

	<div class="tile__body">
		{#if special}
			{@const Icon = special.icon}
			<Icon size={12} style="color: {special.accent}" aria-hidden={true} />
		{/if}
		<span class="tile__name">{space.name}</span>
		{#if special?.sub}
			<span class="tile__sub" style:color={special.accent}>{special.sub}</span>
		{/if}
		{#if level > 0}
			<span class="tile__builds" aria-hidden="true">
				{#if level === 4}
					<Star size={9} class="tile__star" />
				{:else}
					{#each Array.from({ length: level }, (_, i) => i) as i (i)}
						<Satellite size={8} style="color: {ownerShip?.css ?? 'oklch(0.8 0.05 250)'}" />
					{/each}
				{/if}
			</span>
		{/if}
	</div>

	<span class="tile__index" aria-hidden="true">{String(space.index).padStart(2, '0')}</span>

	{#if grantFlash && space.index === 0}
		{#key grantFlash.seq}
			{#if enhanced}
				<span class="grant-badge" aria-hidden="true">
					<Earth size={9} />
					+200 CR
					<span class="grant-badge__ring"></span>
				</span>
			{:else}
				<span class="credit-float" aria-hidden="true">+200 CR</span>
			{/if}
		{/key}
	{/if}

	{#if rentFlash && rentFlash.space === space.index}
		{#key rentFlash.seq}
			<span class="rent-float" aria-hidden="true">−{rentFlash.amount} CR</span>
		{/key}
	{/if}

	<div class="tile__tokens" data-tokens>
		{#each [0, 1, 2, 3] as quadrant (quadrant)}
			{@const occupant = occupants.find((player) => player.id % 4 === quadrant)}
			<div class="token-slot">
				{#if occupant}
					<ShipToken player={occupant} registerEl={(el) => registerToken(occupant.id, el)} />
				{/if}
			</div>
		{/each}
	</div>
</button>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		padding: 5px 5px 4px;
		overflow: hidden;
		border: 1px solid oklch(0.32 0.035 262 / 0.75);
		border-radius: 7px;
		font: inherit;
		color: inherit;
		text-align: inherit;
		cursor: pointer;
		background:
			radial-gradient(ellipse 130% 90% at 50% -10%, oklch(0.24 0.04 262 / 0.5), transparent 62%),
			linear-gradient(170deg, oklch(0.2 0.03 262), oklch(0.16 0.025 262));
		box-shadow: inset 0 1px 0 oklch(0.42 0.04 262 / 0.16);
		transition: border-color 0.15s ease, filter 0.15s ease;
	}

	.tile:hover {
		border-color: oklch(0.48 0.06 262);
		filter: brightness(1.12);
	}

	.tile:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 1px;
		z-index: 3;
	}

	/* Color bar faces the board interior, Monopoly-style. */
	.tile__bar {
		position: absolute;
		z-index: 1;
	}
	.tile--bottom .tile__bar {
		top: 0;
		right: 0;
		left: 0;
		height: 3px;
	}
	.tile--top .tile__bar {
		right: 0;
		bottom: 0;
		left: 0;
		height: 3px;
	}
	.tile--left .tile__bar {
		top: 0;
		bottom: 0;
		right: 0;
		width: 3px;
	}
	.tile--right .tile__bar {
		top: 0;
		bottom: 0;
		left: 0;
		width: 3px;
	}
	.tile--corner .tile__bar {
		top: 0;
		right: 0;
		left: 0;
		height: 3px;
	}

	.tile--corner {
		border-color: color-mix(in srgb, var(--tile-accent) 38%, oklch(0.32 0.035 262));
		background:
			radial-gradient(ellipse 120% 95% at 50% 0%, color-mix(in srgb, var(--tile-accent) 13%, transparent), transparent 64%),
			linear-gradient(170deg, oklch(0.21 0.035 262), oklch(0.16 0.025 262));
	}

	.tile--wormhole {
		background:
			radial-gradient(circle at 50% 42%, oklch(0.32 0.1 300 / 0.28), transparent 68%),
			linear-gradient(170deg, oklch(0.2 0.04 285), oklch(0.15 0.03 270));
	}

	.tile--blackhole {
		border-color: oklch(0.4 0.09 295 / 0.55);
		background:
			radial-gradient(circle at 50% 45%, oklch(0.07 0.02 295) 18%, oklch(0.13 0.05 285 / 0.9) 58%, oklch(0.15 0.035 270)),
			linear-gradient(170deg, oklch(0.17 0.03 280), oklch(0.12 0.02 280));
	}

	.tile--blackhole .tile__name {
		color: oklch(0.88 0.05 295);
	}

	/* Ownership: ship-colored border + halo, plus a callsign badge. */
	.tile--owned {
		border-color: color-mix(in srgb, var(--owner) 62%, oklch(0.32 0.035 262));
		box-shadow:
			0 0 13px -4px color-mix(in srgb, var(--owner) 60%, transparent),
			inset 0 1px 0 oklch(0.42 0.04 262 / 0.16);
	}

	.tile__owner {
		position: absolute;
		top: 3px;
		left: 4px;
		z-index: 2;
		display: grid;
		place-items: center;
		width: 12px;
		height: 12px;
		border-radius: 999px;
		background: var(--owner);
		border: 1px solid oklch(0.12 0.02 262 / 0.9);
		box-shadow: 0 0 7px -1px var(--owner);
		font-size: 7px;
		font-weight: 800;
		line-height: 1;
		color: oklch(0.14 0.02 262);
	}

	/* Outposts (satellites) and the Starbase tier, under the space name. */
	.tile__builds {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 2px;
		min-height: 10px;
	}

	.tile__star {
		color: oklch(0.85 0.16 85);
		filter: drop-shadow(0 0 4px oklch(0.85 0.16 85 / 0.8));
	}

	/* Mortgage lien: hazard striping + red edge (seized-asset marker). */
	.tile--mortgaged {
		border-color: oklch(0.55 0.16 25 / 0.75);
	}

	.tile--mortgaged .tile__body {
		opacity: 0.72;
	}

	.tile--mortgaged::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 2;
		pointer-events: none;
		border-radius: inherit;
		background: repeating-linear-gradient(
			135deg,
			transparent 0 5px,
			oklch(0.62 0.22 25 / 0.1) 5px 7px
		);
	}

	/* Spinning event-horizon ring while a ship is captured here. */
	.vortex-ring {
		position: absolute;
		inset: 14%;
		z-index: 2;
		border-radius: 50%;
		background: conic-gradient(
			from 0deg,
			transparent 0deg 250deg,
			oklch(0.65 0.18 295 / 0.55) 300deg,
			transparent 345deg
		);
		mask: radial-gradient(circle, transparent 58%, black 60%);
		pointer-events: none;
	}

	.tile__body {
		display: flex;
		flex: 1;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1px;
		min-height: 0;
		padding: 0 1px;
		text-align: center;
	}

	.tile__name {
		font-size: 10px;
		font-weight: 600;
		line-height: 1.14;
		letter-spacing: 0.01em;
		text-wrap: balance;
		color: oklch(0.93 0.01 240);
	}

	.tile__sub {
		font-size: 7.5px;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		opacity: 0.85;
	}

	.tile__index {
		position: absolute;
		top: 3px;
		right: 4px;
		z-index: 1;
		font-family: var(--font-mono);
		font-size: 7px;
		color: oklch(0.62 0.03 250 / 0.55);
	}

	/* 2×2 token sub-grid: four ships can share a space without overlap. */
	.tile__tokens {
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		height: 42%;
		min-height: 26px;
	}

	.token-slot {
		display: grid;
		place-items: center;
		min-width: 0;
		min-height: 0;
	}

	/* Earth grant float — invisible at rest; the global keyframes (app.css)
	   lift it only while a grant animation plays. */
	.credit-float {
		position: absolute;
		top: 26%;
		left: 50%;
		z-index: 3;
		font-family: var(--font-mono);
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.06em;
		white-space: nowrap;
		color: oklch(0.9 0.16 145);
		text-shadow: 0 0 8px oklch(0.8 0.18 145 / 0.8);
		opacity: 0;
		pointer-events: none;
	}

	/* Enhanced Visuals: the Earth flyby lands as a mission-control badge —
	   pill, Earth glyph and an expanding sonar ring (keyframes in app.css). */
	.grant-badge {
		position: absolute;
		top: 30%;
		left: 50%;
		z-index: 4;
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 2.5px 8px;
		border-radius: 999px;
		font-family: var(--font-mono);
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.06em;
		white-space: nowrap;
		color: oklch(0.95 0.06 145);
		background: oklch(0.2 0.07 150 / 0.94);
		border: 1px solid oklch(0.7 0.17 145 / 0.85);
		box-shadow: 0 0 18px -2px oklch(0.7 0.19 145 / 0.85);
		opacity: 0;
		pointer-events: none;
		animation: grant-badge-fly 1.5s cubic-bezier(0.2, 0.7, 0.3, 1) both;
	}

	.grant-badge__ring {
		position: absolute;
		inset: -7px;
		border-radius: 999px;
		border: 1.5px solid oklch(0.75 0.17 145 / 0.65);
		opacity: 0;
		animation: grant-badge-ring 1.5s ease-out both;
	}

	@media (prefers-reduced-motion: reduce) {
		.grant-badge,
		.grant-badge__ring {
			animation: none;
			opacity: 0;
		}
	}
</style>
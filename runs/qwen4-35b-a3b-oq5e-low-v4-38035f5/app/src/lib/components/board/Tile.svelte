<script lang="ts">
	/**
	 * One orbital sector plate: ribbon header (index + emblem), name/readout, and the
	 * 2×2 ship docking bay. Container-query typography keeps labels legible from wide
	 * desktop plates down to phone tiles. Bespoke SVG only — no emoji (DESIGN-BRIEF §4).
	 */
	import { EARTH_GRANT, WORMHOLE_ALPHA_INDEX, WORMHOLE_BETA_INDEX } from '$lib/engine/types';
	import type { Player, SpaceVariant } from '$lib/engine/types';
	import { game } from '$lib/stores/game.svelte';
	import { cn } from '$lib/utils';
	import Emblem from './Emblem.svelte';
	import ShipToken from './ShipToken.svelte';
	import Structures from './Structures.svelte';

	let {
		space,
		ships = [],
		flightShip = null,
		trail = false,
		portalPulse = false,
		captureFlare = false,
		grantPulse = false,
		enhanced = false,
		owner = null,
	}: {
		space: SpaceVariant;
		ships?: Player[];
		flightShip?: Player | null;
		trail?: boolean;
		portalPulse?: boolean;
		captureFlare?: boolean;
		grantPulse?: boolean;
		/** M5 Enhanced Visuals treatments (ion wake, vortex, accretion, rings). */
		enhanced?: boolean;
		/** Live ownership state for purchased tiles (null = unowned / not purchasable). */
		owner?: {
			player: Player;
			mortgaged: boolean;
			outposts: number;
			rent: number;
		} | null;
	} = $props();

	const isCorner = $derived(
		space.kind === 'earth' || space.kind === 'wormhole' || space.kind === 'blackhole',
	);
	const indexLabel = $derived(String(space.index).padStart(2, '0'));

	function readout(): string {
		switch (space.kind) {
			case 'property':
			case 'galaxy':
				if (owner) {
					return owner.mortgaged ? 'MORTGAGED' : `RNT ${owner.rent} CR`;
				}
				return `${space.price} CR`;
			case 'card':
				// Deck label only — the plate name already reads ANOMALY/SUBSPACE (QA-R1-2).
				return 'HIDDEN DECK';
			case 'earth':
				return `+${EARTH_GRANT} CR`;
			case 'wormhole':
				return space.index === WORMHOLE_ALPHA_INDEX
					? `WARP→${String(WORMHOLE_BETA_INDEX).padStart(2, '0')}`
					: `WARP→${String(WORMHOLE_ALPHA_INDEX).padStart(2, '0')}`;
			case 'blackhole':
				return 'HORIZON';
		}
	}

	function occupantFor(slot: number): Player | null {
		const docked = ships.find((player) => player.id === slot);
		if (docked) {
			return docked;
		}
		return flightShip?.id === slot ? flightShip : null;
	}
</script>

<div class="tile-wrap">
	<article
		class={cn(
			'tile',
			isCorner && 'tile-corner',
			trail && 'tile-trail',
			portalPulse && 'tile-portal',
			captureFlare && 'tile-capture',
			grantPulse && 'tile-grant',
			enhanced && 'tile-enhanced',
			owner && !owner.mortgaged && 'tile-owned',
			owner?.mortgaged && 'tile-mortgaged',
		)}
		style:--ribbon={space.ribbonVar}
		style:--owner={owner?.player.livery ?? null}
		data-testid={`tile-${space.index}`}
		data-index={space.index}
		data-owner={owner ? owner.player.id : undefined}
		title={owner ? `${space.name} — ${owner.player.name}` : space.name}
		aria-label={owner
			? `${space.name}, sector ${indexLabel}, claimed by ${owner.player.name}`
			: `${space.name}, sector ${indexLabel}`}
	>
		<header class="ribbon">
			<span class="idx font-mono">{indexLabel}</span>
			<span class="emblem-wrap"><Emblem emblem={space.emblem} /></span>
		</header>

		<div class="plate">
			{#if owner}
				<span class="owner-tab font-mono" aria-hidden="true">{owner.player.id + 1}</span>
			{/if}
			<span class="name name-short">{space.shortName}</span>
			<span class="name name-full">{space.name}</span>
			<span class="readout font-mono">{readout()}</span>
			{#if owner && owner.outposts > 0}
				<Structures outposts={owner.outposts} livery={owner.player.livery} />
			{/if}
		</div>

		{#if owner?.mortgaged}
			<span class="mortgage-stripes" aria-hidden="true"></span>
		{/if}

		<div class="bay" data-testid={`bay-${space.index}`}>
			{#each [0, 1, 2, 3] as slot (slot)}
				{@const occupant = occupantFor(slot)}
				<span class="slot">
					{#if occupant}
						<span class="ship-wrap">
							<ShipToken
								hull={occupant.hull}
								livery={occupant.livery}
								class={cn(
									occupant.inBlackHole && 'trapped',
									flightShip?.id === slot && 'flight',
								)}
							/>
						</span>
					{/if}
				</span>
			{/each}
		</div>

		{#if grantPulse}
			<span class="grant-badge font-mono" data-testid="earth-grant">+{EARTH_GRANT} CR</span>
		{/if}

		{#if enhanced && flightShip}
			<span class="arrival-ring" aria-hidden="true"></span>
		{/if}

		<!-- M4 Sector Tactical Dossier trigger: a transparent hit target covering the
		     plate (read-only, turn-safe). Sits above content, below the grant badge. -->
		<button
			type="button"
			class="tile-hit"
			aria-label={`Open sector dossier — ${space.name}, sector ${indexLabel}`}
			data-testid={`tile-hit-${space.index}`}
			onclick={() => game.inspect(space.index)}
		></button>
	</article>

	<!-- M5 REV-2: dedicated set-piece overlay. The tile root clips (overflow:hidden)
	     to keep ribbon/badge/stripe paint inside the plate, which would clip 100% of
	     the outward-painting Enhanced treatments (portal shockwave, orbital ring,
	     vortex/accretion halos). This sibling spans the tile bounds without clipping;
	     state classes select the active set-piece in tile-enhanced.css. Always
	     pointer-events:none, so tiles stay hit-testable. -->
	{#if enhanced}
		<span
			class="tile-fx"
			class:fx-portal={portalPulse}
			class:fx-capture={captureFlare}
			class:fx-grant={grantPulse}
			data-testid="tile-fx"
			aria-hidden="true"
		></span>
	{/if}
</div>

<style>
	@import './tile.css';
	@import './tile-enhanced.css';
</style>
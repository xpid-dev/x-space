<script lang="ts">
	import {
		DICE_FACES,
		GROUPS,
		WHIRLPOOL_INDEX,
		buildTierName,
		pairPartner,
		sectorAt,
		spaceAtWrapped,
		WORMHOLE_WARP_DISTANCE,
	} from '$lib/engine/board';
	import { buildCost, holdingAt, listPrice, quotedRent } from '$lib/engine/economy';
	import type { GameState, Space } from '$lib/engine/types';

	/**
	 * The Property Inspector: everything a shared-screen crew needs to weigh a
	 * space up, opened from the tile itself (see `space-tile.svelte`).
	 *
	 * It quotes, it never computes. Prices, rent ladders and build costs all
	 * come from the engine's own helpers, so the Inspector cannot drift away
	 * from the maths the turn actually bills — and reading it changes nothing
	 * about the turn in progress.
	 */
	let {
		space,
		state = undefined,
	}: { space: Space; state?: GameState | undefined } = $props();

	const deed = $derived(state === undefined ? undefined : holdingAt(state, space.index));

	/** What standing on this space costs a visitor right now (0 while open). */
	const rent = $derived(state === undefined ? 0 : quotedRent(state, space.index));

	/** The rent ladder in ladder order — the same figures `payRent()` bills. */
	const ladder = $derived.by(() => {
		if (space.kind === 'planet') {
			return (['bare', 'outpost', 'outpost2', 'outpost3', 'starbase'] as const).map(
				(tier, index) => ({
					label: buildTierName(tier),
					rent: space.rentTiers[index] ?? 0,
					tier: tier,
				}),
			);
		}
		if (space.kind === 'warpGate') {
			return space.rentByCount.map((rent, gates) => ({
				label: `Owner holds ${String(gates + 1)} gate${gates === 0 ? '' : 's'}`,
				rent,
				tier: 'bare',
			}));
		}
		return [];
	});

	/** The one ladder row the landlord is currently parked on. */
	const currentTier = $derived(deed?.tier ?? '');

	/** The planet's build ladder, as one line: costs quoted from the board data. */
	const upgradeLine = $derived(
		space.kind === 'planet'
			? `Upgrade on landing: Outpost ${String(buildCost(space, 'outpost'))} CR each (max 3), then Starbase ${String(buildCost(space, 'starbase'))} CR.`
			: '',
	);

	/** The colour-pair partner, if this planet has one (pair = rent ×2 rule). */
	const partners = $derived(
		pairPartner(space.index).map((index) => spaceAtWrapped(index).name).join(' and '),
	);

	/** Ships standing on this space right now (docked or flying in). */
	const parked = $derived(
		state === undefined
			? []
			: state.players.filter((ship) => !ship.bankrupt && ship.position === space.index),
	);

	const price = $derived(listPrice(space));

	const kindLabel = $derived.by(() => {
		if (space.kind === 'planet') return GROUPS[space.group].name;
		if (space.kind === 'warpGate') return 'Warp Gate';
		if (space.kind === 'corner') return 'Corner';
		return space.kind === 'anomaly' ? 'Cosmic Anomaly' : 'Subspace Transmission';
	});

	const fact = $derived.by(() => {
		if (space.kind === 'warpGate') {
			return `Landing here warps the ship ${String(WORMHOLE_WARP_DISTANCE)} spaces on to ${spaceAtWrapped(space.warpTo ?? space.index).name}.`;
		}
		if (space.kind === 'anomaly') return 'Draw a Cosmic Anomaly card. Rent is doubled here.';
		if (space.kind === 'transmission') {
			return space.index === WHIRLPOOL_INDEX
				? `Relay link: roll ${String(DICE_FACES - 2)}-${String(DICE_FACES)} to fall back by the same pips.`
				: `Draw a Subspace Transmission card. Relay links roll ${String(DICE_FACES - 2)}-${String(DICE_FACES)} to keep going.`;
		}
		if (space.kind === 'corner' && space.effect === 'blackHole') {
			return 'Trapped ships burn a turn in here. Roll doubles, burn 50 CR, or burn an Escape Thrusters card to fly on.';
		}
		return '';
	});
</script>

<div class="flex flex-col gap-1.5" data-testid="property-inspector" data-inspector={space.index}>
	<div class="flex items-baseline justify-between gap-2">
		<h3 class="text-[0.6875rem] font-semibold tracking-[0.06em]">{space.name}</h3>
		<span class="shrink-0 text-[0.5rem] uppercase tracking-[0.12em] text-muted-foreground">
			{sectorAt(space.index)} · {kindLabel}
		</span>
	</div>

	<p class="text-[0.5625rem] leading-snug text-muted-foreground">
		{space.description}{#if fact !== ''} {fact}{/if}
	</p>

	{#if state !== undefined}
		<p class="text-[0.5625rem] leading-snug" data-inspector-owner>
			{#if deed !== undefined && deed.ownerId !== ''}
				Held by <span class="font-semibold">{deed.ownerId}</span>
				{#if deed.mortgaged}
					· mortgaged — earns nothing until redeemed
				{:else}
					· rent now {rent} CR{#if space.kind === 'planet' && partners !== ''} (pair ×2){/if}
				{/if}
			{:else if price > 0}
				Open orbit — a landing crew may claim it for {price} CR.
			{:else}
				No deed here — nothing to buy or sell.
			{/if}
		</p>
	{/if}

	{#if ladder.length > 0}
		<dl class="flex flex-col gap-px text-[0.5625rem] leading-snug tabular-nums">
			<dt class="mt-0.5 text-[0.5rem] uppercase tracking-[0.12em] text-muted-foreground">
				Rent ladder {#if space.kind === 'warpGate'}(by gates held){/if}
			</dt>
			{#each ladder as row (row.label)}
				<div class="flex justify-between gap-2" data-ladder={row.tier} data-current={row.tier === currentTier || undefined}>
					<dt class="text-muted-foreground">{row.label}</dt>
					<dd>{row.rent} CR</dd>
				</div>
			{/each}
		</dl>
	{/if}

	{#if space.kind === 'planet'}
		<p class="text-[0.5625rem] leading-snug text-muted-foreground">
			{upgradeLine}{#if partners !== ''} Paired with {partners}: owning both doubles the ladder.{/if}
		</p>
	{/if}

	{#if parked.length > 0}
		<p class="text-[0.5625rem] leading-snug text-muted-foreground" data-inspector-parked>
			{parked.map((ship) => ship.id).join(', ')} {parked.length === 1 ? 'is' : 'are'} standing
			here.
		</p>
	{/if}
</div>

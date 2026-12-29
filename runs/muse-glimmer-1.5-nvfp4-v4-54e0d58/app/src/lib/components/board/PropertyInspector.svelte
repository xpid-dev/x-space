<script lang="ts">
	import { calculateRent, galaxyCount, nextUpgrade, ownsPair, rentMultiplier, upgradeCost } from '$lib/engine/economy';
	import type { GameState, Space } from '$lib/engine/types';

	interface Props {
		game: GameState;
		space: Space;
	}

	let { game, space }: Props = $props();

	let ownership = $derived(game.ownership[space.index]);
	let owner = $derived(ownership ? game.players.find((p) => p.id === ownership.ownerId) : undefined);
	let currentRent = $derived(calculateRent(game, space.index));
	let multiplier = $derived(rentMultiplier(game.round));
	let tierLabels = ['Base', '1 Outpost', '2 Outposts', '3 Outposts', 'Starbase'];
	let effectiveTiers = $derived(
		space.kind === 'property'
			? space.rentTiers.map((rent) => Math.round((ownsPair(game, space) ? rent * 2 : rent) * multiplier))
			: [],
	);
	let galaxyTiers = $derived(
		space.kind === 'galaxy' ? space.rentTiers.map((rent) => Math.round(rent * multiplier)) : [],
	);
	let ownerGalaxyCount = $derived(space.kind === 'galaxy' && owner ? galaxyCount(game, owner.id) : 0);
	let next = $derived(
		space.kind === 'property' && ownership ? nextUpgrade(game, space, ownership) : null,
	);
	let cost = $derived(space.kind === 'property' ? upgradeCost(space) : 0);
</script>

<div data-testid="inspector-{space.index}" class="flex w-64 flex-col gap-2 text-left sm:w-72">
	<div>
		<p class="text-base font-black text-white">{space.name}</p>
		<p class="text-[10px] font-semibold tracking-[0.2em] text-cyan-300 uppercase">
			{#if space.kind === 'property'}Planet · {space.colorGroup}
			{:else if space.kind === 'galaxy'}Galaxy · Warp Gate
			{:else if space.kind === 'corner'}Corner
			{:else if space.cardKind === 'cosmic-anomaly'}Cosmic Anomaly Deck
			{:else}Subspace Transmission Deck{/if}
		</p>
	</div>

	{#if owner}
		<p class="flex items-center gap-2 text-sm text-slate-200">
			<span class="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black text-slate-950" style="background-color: {owner.color}">{owner.id + 1}</span>
			Owned by <strong>{owner.name}</strong>
			{#if ownership?.mortgaged}<span class="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] font-black text-white line-through">MORTGAGED</span>{/if}
		</p>
		{#if ownership?.starbase}<p class="text-sm text-amber-300">★ Starbase built</p>
		{:else if ownership && ownership.outposts > 0}<p class="text-sm text-cyan-200">{ownership.outposts} Outpost{ownership.outposts === 1 ? '' : 's'} built</p>{/if}
	{:else}
		<p class="text-sm text-slate-400">Unowned — first captain to land may buy it.</p>
	{/if}

	{#if space.kind === 'property'}
		<p class="text-sm text-slate-200">Price <strong class="text-cyan-200">{space.price} CR</strong></p>
		<table class="w-full text-xs">
			<caption class="sr-only">Rent table for {space.name}</caption>
			<tbody>
				{#each effectiveTiers as rent, tier (tier)}
					{@const current = ownership && !ownership.mortgaged && (ownership.starbase ? 4 : ownership.outposts) === tier}
					<tr class="border-t border-slate-800 {current ? 'bg-cyan-400/15 font-bold text-cyan-100' : 'text-slate-300'}">
						<td class="py-1">{tierLabels[tier]}{current ? ' · current' : ''}</td>
						<td class="py-1 text-right">{rent} CR</td>
					</tr>
				{/each}
			</tbody>
		</table>
		{#if ownsPair(game, space)}<p class="text-xs text-amber-300">System Bonus: full {space.colorGroup} pair doubles rent.</p>{/if}
		{#if ownership && !ownership.mortgaged}
			{#if next}<p class="text-sm text-slate-200">Next upgrade: <strong class="text-cyan-200">{next === 'starbase' ? 'Starbase' : 'Outpost'} · {cost} CR</strong></p>
			{:else}<p class="text-sm text-slate-400">{ownership.starbase ? 'Fully built.' : 'Starbase locked: own the full pair.'}</p>{/if}
		{:else if ownership?.mortgaged}<p class="text-sm text-slate-400">Mortgaged: no rent, no upgrades.</p>
		{:else}<p class="text-sm text-slate-400">Upgrade cost: {cost} CR (half price, after buying).</p>{/if}
	{:else if space.kind === 'galaxy'}
		<p class="text-sm text-slate-200">Price <strong class="text-cyan-200">{space.price} CR</strong></p>
		<table class="w-full text-xs">
			<caption class="sr-only">Rent table for {space.name}</caption>
			<tbody>
				{#each galaxyTiers as rent, i (i)}
					{@const current = !!ownership && !ownership.mortgaged && ownerGalaxyCount === i + 1}
					<tr class="border-t border-slate-800 {current ? 'bg-cyan-400/15 font-bold text-cyan-100' : 'text-slate-300'}">
						<td class="py-1">{i + 1} Galax{i + 1 === 1 ? 'y' : 'ies'} owned{current ? ' · current' : ''}</td>
						<td class="py-1 text-right">{rent} CR</td>
					</tr>
				{/each}
			</tbody>
		</table>
		{#if ownership && !ownership.mortgaged}<p class="text-sm text-slate-200">Owner holds {ownerGalaxyCount} Galax{ownerGalaxyCount === 1 ? 'y' : 'ies'} · current rent {currentRent} CR</p>{/if}
	{:else if space.kind === 'corner'}
		<p class="text-sm leading-relaxed text-slate-300">{space.description}</p>
	{:else}
		<p class="text-sm leading-relaxed text-slate-300">
			Draw a {space.cardKind === 'cosmic-anomaly' ? 'Cosmic Anomaly' : 'Subspace Transmission'} card. The effect applies immediately; move cards then resolve the new landing normally (never a second draw).
		</p>
	{/if}

	{#if multiplier > 1}
		<p class="rounded-md border border-amber-300/30 bg-amber-950/40 px-2 py-1.5 text-xs text-amber-200">
			Round {game.round}: rent escalation ×{multiplier} in effect (×1.6 per round, capped at ×20 from round 8).
		</p>
	{/if}
</div>

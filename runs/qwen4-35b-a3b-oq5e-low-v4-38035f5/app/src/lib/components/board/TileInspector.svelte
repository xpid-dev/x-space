<script lang="ts">
	/**
	 * Sector Tactical Dossier (M4 Property Inspector, docs/5-milestone-polish.md §2,
	 * DESIGN-BRIEF §6.4). A read-only sheet anchored to the bottom of the tactical
	 * chart: sector header ribbon, full rent schedule with the live tier highlighted,
	 * System Bonus state, upgrade/mortgage values, and the owner's livery — opened by
	 * clicking any board tile. It never touches `phase`, the prompt, or the choreography,
	 * so the active turn is never disrupted. Escape / scrim / ✕ all close it.
	 *
	 * Every number is derived from the canonical engine exports (rentTiers, GALAXY_RENT,
	 * holdsPair, buildCost, liquidationValue, tariffMultiplier) — zero re-derived math.
	 */
	import { spaceAt } from '$lib/engine/board';
	import {
		buildCost,
		computeRent,
		countGalaxies,
		GALAXY_RENT,
		holdsPair,
		isPurchasable,
		liquidationValue,
		tariffMultiplier,
		TARIFF_START_ROUND,
		tierLabel,
	} from '$lib/engine/economy';
	import { EARTH_GRANT, FUEL_COST, BLACK_HOLE_AUTO_ESCAPE_TURNS } from '$lib/engine/types';
	import { game } from '$lib/stores/game.svelte';
	import Emblem from '$lib/components/board/Emblem.svelte';
	import { cn } from '$lib/utils';

	const open = $derived(game.inspectIndex !== null && game.state !== null);
	const index = $derived(game.inspectIndex);
	const space = $derived(index !== null ? spaceAt(index) : null);
	// NOTE: never name this derived `state` — svelte2tsx collides it with the $state rune.
	const match = $derived(game.state);

	const kindLabel = $derived.by(() => {
		if (!space) {
			return '';
		}
		switch (space.kind) {
			case 'property':
				return 'PLANETARY SECTOR';
			case 'galaxy':
				return 'WARP GATE';
			case 'card':
				return 'TRANSMISSION DECK';
			case 'earth':
				return 'EARTH DOCK';
			case 'wormhole':
				return 'WORMHOLE PORTAL';
			case 'blackhole':
				return 'EVENT HORIZON';
		}
	});

	const owned = $derived.by(() => {
		if (!match || !space || !isPurchasable(space)) {
			return null;
		}
		const record = match.ownership[space.index];
		if (!record) {
			return null;
		}
		const player = match.players[record.ownerId] ?? null;
		return { record, player };
	});

	const rentRows = $derived.by(() => {
		if (!space || space.kind !== 'property') {
			return [];
		}
		return space.rentTiers.map((rent, tier) => ({
			tier,
			label: tierLabel(tier),
			rent,
			active: owned?.record.outposts === tier,
		}));
	});

	const galaxyRows = $derived.by(() => {
		if (!space || space.kind !== 'galaxy' || !match) {
			return [];
		}
		const held = owned ? countGalaxies(match.ownership, owned.record.ownerId) : 0;
		return GALAXY_RENT.slice(1).map((rent, i) => ({
			label: `${i + 1} GATE${i === 0 ? '' : 'S'} HELD`,
			rent,
			active: held === i + 1,
		}));
	});

	const currentRent = $derived(
		match && space && isPurchasable(space) ? computeRent(match.ownership, space.index, match.round) : 0,
	);
	const pairHeld = $derived(
		match && space && space.kind === 'property' && owned
			? holdsPair(match.ownership, space, owned.record.ownerId)
			: false,
	);
	const tariffActive = $derived(match !== null && match.round > TARIFF_START_ROUND);
	const tariffLabel = $derived(
		tariffActive && match ? `×${tariffMultiplier(match.round).toFixed(2)}` : '',
	);
	const deckName = $derived(
		space?.kind === 'card'
			? space.deck === 'anomaly'
				? 'Cosmic Anomaly'
				: 'Subspace Transmission'
			: '',
	);

	function close(): void {
		game.closeInspect();
	}

	function onKeydown(event: KeyboardEvent): void {
		if (event.key === 'Escape') {
			close();
		}
	}
</script>

<svelte:window onkeydown={open ? onKeydown : undefined} />

{#if open && space && match}
	<button
		type="button"
		class="dossier-scrim"
		aria-label="Close sector dossier"
		data-testid="inspector-scrim"
		onclick={close}
	></button>
	<aside
		class="dossier"
		style:--ribbon={space.ribbonVar}
		data-testid="tile-inspector"
		aria-label={`Sector tactical dossier — ${space.name}`}
	>
		<header class="dossier-head">
			<span class="dossier-idx font-mono">{String(space.index).padStart(2, '0')}</span>
			<span class="dossier-emblem"><Emblem emblem={space.emblem} /></span>
			<div class="dossier-id">
				<span class="dossier-kind font-mono">{kindLabel}</span>
				<h2 class="dossier-name" data-testid="inspector-name">{space.name}</h2>
			</div>
			<button
				type="button"
				class="dossier-close"
				aria-label="Close sector dossier"
				data-testid="inspector-close"
				onclick={close}
			>
				<svg viewBox="0 0 16 16" aria-hidden="true">
					<path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
				</svg>
			</button>
		</header>
		<span class="dossier-accent" aria-hidden="true"></span>

		{#if space.kind === 'property'}
			<div class="dossier-section" data-testid="inspector-rent-table">
				<span class="dossier-section-title font-mono">RENT SCHEDULE{tariffActive ? ` · TARIFF ${tariffLabel}` : ''}</span>
				<ul class="rent-rows">
					{#each rentRows as row (row.tier)}
						<li class={cn('rent-row font-mono', row.active && 'rent-row-active')}>
							<span class="rent-label">{row.label.toUpperCase()}</span>
							<span class="rent-value">{row.rent} CR</span>
						</li>
					{/each}
				</ul>
			</div>
			<div class="dossier-facts font-mono">
				<span class={cn('fact', pairHeld && 'fact-bonus')} data-testid="inspector-pair">
					{pairHeld ? 'SYSTEM BONUS ×2 ACTIVE' : 'SYSTEM BONUS — PAIR INCOMPLETE'}
				</span>
				<span class="fact">OUTPOST/STARBASE · {buildCost(space)} CR</span>
				<span class="fact">MORTGAGE VALUE · {liquidationValue(space.price)} CR</span>
				{#if owned}
					<span class={cn('fact', currentRent > 0 ? 'fact-rent' : 'fact-rent-dim')} data-testid="inspector-current-rent">
						LIVE RENT · {currentRent} CR
					</span>
				{/if}
			</div>

		{:else if space.kind === 'galaxy'}
			<div class="dossier-section" data-testid="inspector-rent-table">
				<span class="dossier-section-title font-mono">GATE RENT SCHEDULE{tariffActive ? ` · TARIFF ${tariffLabel}` : ''}</span>
				<ul class="rent-rows">
					{#each galaxyRows as row (row.label)}
						<li class={cn('rent-row font-mono', row.active && 'rent-row-active')}>
							<span class="rent-label">{row.label}</span>
							<span class="rent-value">{row.rent} CR</span>
						</li>
					{/each}
				</ul>
			</div>
			<div class="dossier-facts font-mono">
				<span class="fact">MORTGAGE VALUE · {liquidationValue(space.price)} CR</span>
				{#if owned}
					<span class="fact fact-rent" data-testid="inspector-current-rent">LIVE RENT · {currentRent} CR</span>
				{/if}
			</div>

		{:else}
			<p class="dossier-copy">
				{#if space.kind === 'earth'}
					Earth Dock pays the +{EARTH_GRANT} CR Mission Grant every time a ship passes or lands here.
				{:else if space.kind === 'wormhole'}
					Twin portal pair — landing warps the ship 14 sectors forward to its twin gate. The Beta →
					Alpha crossing flies past Earth, so the Mission Grant still pays.
				{:else if space.kind === 'blackhole'}
					Event Horizon lock — landing traps the ship here. Freed by doubles, a kept Escape Thrusters
					card, {FUEL_COST} CR thruster fuel, or an auto-paid bank burn on trapped turn
					{BLACK_HOLE_AUTO_ESCAPE_TURNS}.
				{:else}
					Landing draws one card from the {deckName}
					deck. Card effects are terminal for the turn — no chained rent or claims.
				{/if}
			</p>
		{/if}

		{#if isPurchasable(space)}
			<footer class="dossier-owner font-mono" data-testid="inspector-owner">
				{#if owned?.player}
					<span class="owner-dot" style:--livery={owned.player.livery} aria-hidden="true"></span>
					<span class="owner-name">{owned.player.name}</span>
					<span class="owner-tier">
						{owned.record.mortgaged ? 'MORTGAGED' : tierLabel(owned.record.outposts).toUpperCase()}
					</span>
				{:else}
					<span class="owner-dot owner-dot-unclaimed" aria-hidden="true"></span>
					<span class="owner-name">UNCLAIMED</span>
					<span class="owner-tier">LIST {space.price} CR</span>
				{/if}
			</footer>
		{/if}
	</aside>
{/if}

<style>
	@import './tile-inspector.css';
</style>
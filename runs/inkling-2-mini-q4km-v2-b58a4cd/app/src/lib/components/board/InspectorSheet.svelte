<script lang="ts">
	import {
		Antenna,
		Building2,
		Coins,
		Eclipse,
		Globe,
		Orbit,
		Rocket,
		Sparkles,
		Star,
		TowerControl,
		Zap,
		X,
	} from '@lucide/svelte';
	import { MAX_OUTPOSTS, computeRent, ownsFullPair, purchasePrice, outpostCost, starbaseCost, rentEscalationLabel, rentScaleForRound } from '$lib/engine/economy';
	import { SPACES, WORMHOLE_BETA_INDEX } from '$lib/engine/board';
	import type { GameState, Space } from '$lib/engine/types';
	import { playerColor } from '$lib/utils';

	interface Props {
		space: Space;
		gameState: GameState | null;
		onClose: () => void;
	}

	let { space, gameState, onClose }: Props = $props();

	const round = $derived(gameState?.roundNumber ?? 1);
	const scale = $derived(rentScaleForRound(round));
	const escalationLabel = $derived(rentEscalationLabel(round));

	const isPurchasable = $derived(space.kind === 'property' || space.kind === 'galaxy');
	const record = $derived(gameState && isPurchasable ? gameState.properties[space.id] : null);
	const ownerId = $derived(record?.ownerId ?? null);
	const owner = $derived(gameState && ownerId !== null ? gameState.players[ownerId] : null);
	const ownerColorValue = $derived(owner ? playerColor(owner.id, owner.color) : null);
	const isFullPair = $derived(
		space.kind === 'property' &&
			gameState !== null &&
			ownerId !== null &&
			ownsFullPair(gameState, ownerId, space.group),
	);

	const currentRent = $derived(
		gameState && ownerId !== null
			? computeRent(gameState, space, ownerId)
			: null,
	);

	// Rent tiers for properties: [base, +1 outpost, +2/3 outposts, starbase]
	const rentRows = $derived.by(() => {
		if (space.kind !== 'property') return [];
		const tiers = ['Base', '1 Outpost', `2-${MAX_OUTPOSTS} Outposts`, 'Starbase'];
		const pairDoubled = isFullPair && owner !== null;
		return space.rent.map((base, i) => {
			const scaled = Math.round(base * (pairDoubled ? 2 : 1) * scale);
			return {
				label: tiers[i],
				base: base * (pairDoubled ? 2 : 1),
				scaled,
				inUse:
						i === 3
							? Boolean(record?.starbase)
							: record?.outposts === 1
								? i === 1
								: record && record.outposts >= 2
									? i === 2
									: i === 0,
			};
		});
	});

	const galaxyRows = $derived.by(() => {
		if (space.kind !== 'galaxy') return [];
		return space.rentByOwnership.map((base, i) => ({
			count: i + 1,
			base,
			scaled: Math.round(base * scale),
		}));
	});

	const galaxyCount = $derived.by(() => {
		if (space.kind !== 'galaxy' || ownerId === null || !gameState) return 0;
		let count = 0;
		for (const s of SPACES) {
			if (s.kind === 'galaxy' && gameState.properties[s.id]?.ownerId === ownerId) count += 1;
		}
		return count;
	});

	const outpostCostVal = $derived(space.kind === 'property' ? outpostCost(space) : 0);
	const starbaseCostVal = $derived(space.kind === 'property' ? starbaseCost(space) : 0);
	const price = $derived(purchasePrice(space));
</script>

{#if gameState}
<div class="inspector" data-testid="property-inspector" role="tooltip">
	{#if space.kind === 'property' || space.kind === 'galaxy'}
		<div class="inspector-head">
			<span class="inspector-accent" style="background: {space.accent}; box-shadow: 0 0 10px {space.accent}"></span>
			<div class="inspector-head-text">
				<span class="inspector-kind">{space.kind === 'galaxy' ? 'Warp Gate' : space.group}</span>
				<h3 class="inspector-title">{space.name}</h3>
			</div>
			<button type="button" class="inspector-close" onclick={onClose} aria-label="Close the inspector" title="Close">
				<X class="size-4" aria-hidden="true" />
			</button>
		</div>

		<div class="inspector-owner">
			{#if owner}
				<span class="inspector-owner-dot" style="background: {ownerColorValue}; box-shadow: 0 0 8px {ownerColorValue}"></span>
				<span class="inspector-owner-name">{owner.name}</span>
				<span class="inspector-owner-id">Player {owner.id + 1}</span>
			{:else}
				<span class="inspector-owner-dot inspector-owner-unowned"></span>
				<span class="inspector-owner-name">Unowned</span>
			{/if}
			{#if currentRent !== null && currentRent > 0}
				<span class="inspector-rent-chip"><Coins class="size-3" aria-hidden="true" /> Rent {currentRent.toLocaleString()} Cr</span>
			{/if}
		</div>

		<div class="inspector-price-row">
			<span class="inspector-price-label">{space.kind === 'galaxy' ? 'Warp Gate price' : 'Buy price'}</span>
			<span class="inspector-price-value">{price.toLocaleString()} Cr</span>
		{#if isFullPair}<span class="inspector-pair-badge">Full pair — rent doubles</span>{/if}
		</div>

		{#if space.kind === 'property'}
			<div class="inspector-table-wrap">
				<div class="inspector-table-title">Rent table <span>{escalationLabel}</span></div>
				<table class="inspector-table">
					<thead>
						<tr>
							<th>Tier</th>
							<th>Base</th>
							<th>Now</th>
						</tr>
					</thead>
					<tbody>
						{#each rentRows as row, i (i)}
							<tr class:inspector-row-active={row.inUse}>
								<td>{row.label}</td>
								<td>{row.base.toLocaleString()} Cr</td>
								<td class="inspector-scaled">{row.scaled.toLocaleString()} Cr</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			<div class="inspector-cost-grid">
				<div class="inspector-cost">
					<Antenna class="size-4" aria-hidden="true" />
					<span class="inspector-cost-label">Outpost</span>
					<span class="inspector-cost-value">+{outpostCostVal} Cr</span>
				</div>
				<div class="inspector-cost">
					<Star class="size-4" aria-hidden="true" />
					<span class="inspector-cost-label">Starbase</span>
					<span class="inspector-cost-value">{starbaseCostVal} Cr</span>
				</div>
			</div>

			{#if record && ownerId !== null}
				<div class="inspector-status">
					{#if record.starbase}
						<TowerControl class="size-3.5 text-amber-300" aria-hidden="true" />
						<span>Starbase built — highest tier</span>
					{:else if record.outposts > 0}
						<Antenna class="size-3.5 text-cyan-300" aria-hidden="true" />
						<span>{record.outposts}/{MAX_OUTPOSTS} Outposts built</span>
					{:else}
						<Building2 class="size-3.5 text-slate-400" aria-hidden="true" />
						<span>Bare planet — no upgrades</span>
					{/if}
				</div>
			{/if}
		{:else}
			<div class="inspector-table-wrap">
				<div class="inspector-table-title">Galaxy rent <span>{escalationLabel}</span></div>
				<table class="inspector-table">
					<thead>
						<tr><th>Galaxies held</th><th>Base</th><th>Now</th></tr>
					</thead>
					<tbody>
						{#each galaxyRows as row, i (row.count)}
							<tr class:inspector-row-active={row.count === galaxyCount}>
								<td>{row.count}</td>
								<td>{row.base.toLocaleString()} Cr</td>
								<td class="inspector-scaled">{row.scaled.toLocaleString()} Cr</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<p class="inspector-note">Rent rises with each Warp Gate the owner holds — hold more galaxies to charge more.</p>
		{/if}
	{:else if space.kind === 'go'}
		<div class="inspector-head">
			<span class="inspector-accent" style="background: {space.accent}; box-shadow: 0 0 10px {space.accent}"></span>
			<div class="inspector-head-text">
				<span class="inspector-kind">Home base</span>
				<h3 class="inspector-title">{space.name}</h3>
			</div>
			<button type="button" class="inspector-close" onclick={onClose} aria-label="Close the inspector" title="Close">
				<X class="size-4" aria-hidden="true" />
			</button>
		</div>
		<div class="inspector-fact-grid">
			<div class="inspector-fact">
				<Globe class="size-4 text-emerald-300" aria-hidden="true" />
				<span class="inspector-fact-label">Mission Grant</span>
				<span class="inspector-fact-value">+{space.grant} Cr</span>
			</div>
			<div class="inspector-fact">
				<Rocket class="size-4 text-emerald-300" aria-hidden="true" />
				<span class="inspector-fact-label">On passing / landing</span>
				<span class="inspector-fact-value">Once per roll</span>
			</div>
		</div>
		<p class="inspector-note">The loop opens and closes on Earth — every pass around the edge of the board pays the Mission Grant.</p>
	{:else if space.kind === 'wormhole'}
		<div class="inspector-head">
			<span class="inspector-accent" style="background: {space.accent}; box-shadow: 0 0 10px {space.accent}"></span>
			<div class="inspector-head-text">
				<span class="inspector-kind">Warp dock</span>
				<h3 class="inspector-title">{space.name}</h3>
			</div>
			<button type="button" class="inspector-close" onclick={onClose} aria-label="Close the inspector" title="Close">
				<X class="size-4" aria-hidden="true" />
			</button>
		</div>
		<div class="inspector-fact-grid">
			<div class="inspector-fact">
				<Orbit class="size-4 text-violet-300" aria-hidden="true" />
				<span class="inspector-fact-label">Warp distance</span>
				<span class="inspector-fact-value">14 spaces</span>
			</div>
			<div class="inspector-fact">
				<Sparkles class="size-4 text-violet-300" aria-hidden="true" />
				<span class="inspector-fact-label">Re-enters at</span>
				<span class="inspector-fact-value">{space.warpTarget === WORMHOLE_BETA_INDEX ? 'Wormhole Beta' : 'Wormhole Alpha'}</span>
			</div>
		</div>
		<p class="inspector-note">Landing here warps the ship straight to the far dock — the turn is then resolved there.</p>
	{:else if space.kind === 'blackhole'}
		<div class="inspector-head">
			<span class="inspector-accent" style="background: {space.accent}; box-shadow: 0 0 10px {space.accent}"></span>
			<div class="inspector-head-text">
				<span class="inspector-kind">Event Horizon</span>
				<h3 class="inspector-title">{space.name}</h3>
			</div>
			<button type="button" class="inspector-close" onclick={onClose} aria-label="Close the inspector" title="Close">
				<X class="size-4" aria-hidden="true" />
			</button>
		</div>
		<div class="inspector-fact-grid">
			<div class="inspector-fact">
				<Eclipse class="size-4 text-rose-300" aria-hidden="true" />
				<span class="inspector-fact-label">Trapped</span>
				<span class="inspector-fact-value">Landing traps the ship</span>
			</div>
			<div class="inspector-fact">
				<Zap class="size-4 text-rose-300" aria-hidden="true" />
				<span class="inspector-fact-label">Escape options</span>
				<span class="inspector-fact-value">Doubles · {space.fuelCost} Cr fuel · Thrusters</span>
			</div>
		</div>
		<p class="inspector-note">Doubles free you instantly — otherwise pay {space.fuelCost} Cr fuel, play an Escape Thrusters card, or stay trapped.</p>
	{:else if space.kind === 'card'}
		<div class="inspector-head">
			<span class="inspector-accent" style="background: {space.accent}; box-shadow: 0 0 10px {space.accent}"></span>
			<div class="inspector-head-text">
				<span class="inspector-kind">{space.deck === 'cosmic-anomaly' ? 'Cosmic Anomaly' : 'Subspace Transmission'}</span>
				<h3 class="inspector-title">{space.name}</h3>
			</div>
			<button type="button" class="inspector-close" onclick={onClose} aria-label="Close the inspector" title="Close">
				<X class="size-4" aria-hidden="true" />
			</button>
		</div>
		<div class="inspector-fact-grid">
			<div class="inspector-fact">
				<Sparkles class="size-4 text-amber-300" aria-hidden="true" />
				<span class="inspector-fact-label">Draws a card</span>
				<span class="inspector-fact-value">{space.deck === 'cosmic-anomaly' ? 'Anomaly deck' : 'Transmission deck'}</span>
			</div>
			<div class="inspector-fact">
				<Orbit class="size-4 text-amber-300" aria-hidden="true" />
				<span class="inspector-fact-label">Deck</span>
				<span class="inspector-fact-value">{space.deck === 'cosmic-anomaly' ? 'High-variance events' : 'Economy & utility'}</span>
			</div>
		</div>
		<p class="inspector-note">{space.flavor}</p>
	{/if}
</div>
{/if}

<style>
	.inspector {
		display: flex;
		flex-direction: column;
		gap: 10px;
		width: min(330px, calc(100vw - 28px));
		max-height: min(78dvh, 560px);
		overflow-y: auto;
		border-radius: 16px;
		border: 1px solid oklch(0.36 0.05 258);
		background: linear-gradient(168deg, oklch(0.2 0.032 258) 0%, oklch(0.13 0.025 262) 100%);
		box-shadow: 0 30px 70px -18px rgba(0, 0, 0, 0.9), 0 0 0 1px rgba(125, 211, 252, 0.1), inset 0 1px 0 rgba(190, 214, 245, 0.08);
		padding: 14px 14px 12px;
		color: #dbe4f2;
		font-family: inherit;
	}
	.inspector-head {
		display: flex;
		align-items: flex-start;
		gap: 9px;
	}
	.inspector-accent {
		width: 5px;
		align-self: stretch;
		min-height: 34px;
		border-radius: 999px;
		flex-shrink: 0;
	}
	.inspector-head-text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.inspector-kind {
		font-size: 9px;
		font-weight: 800;
		letter-spacing: 0.22em;
		text-transform: uppercase;
		color: #7ee7f9;
	}
	.inspector-title {
		margin: 0;
		font-size: 18px;
		font-weight: 900;
		letter-spacing: -0.01em;
		line-height: 1.15;
		color: #f2f7ff;
	}
	.inspector-close {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 999px;
		border: 1px solid oklch(0.34 0.05 258);
		background: rgba(10, 15, 28, 0.55);
		color: #9fb0cc;
		cursor: pointer;
		flex-shrink: 0;
		transition: color 150ms ease, border-color 150ms ease;
	}
	.inspector-close:hover {
		color: #e6efff;
		border-color: rgba(125, 211, 252, 0.55);
	}
	.inspector-owner {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 7px 10px;
		border-radius: 10px;
		border: 1px solid oklch(0.3 0.04 258);
		background: rgba(10, 15, 28, 0.5);
		flex-wrap: wrap;
	}
	.inspector-owner-dot {
		width: 12px;
		height: 12px;
		border-radius: 999px;
		flex-shrink: 0;
	}
	.inspector-owner-unowned {
		background: radial-gradient(circle, #64748b 0%, #334155 70%);
	}
	.inspector-owner-name {
		font-size: 13px;
		font-weight: 800;
		color: #f0f5ff;
	}
	.inspector-owner-id {
		font-size: 9.5px;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: #77839e;
	}
	.inspector-rent-chip {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: 11px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		color: #fde68a;
	}
	.inspector-price-row {
		display: flex;
		align-items: baseline;
		gap: 8px;
		flex-wrap: wrap;
	}
	.inspector-price-label {
		font-size: 9.5px;
		font-weight: 800;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		color: #77839e;
	}
	.inspector-price-value {
		font-size: 17px;
		font-weight: 900;
		font-variant-numeric: tabular-nums;
		color: #fde68a;
	}
	.inspector-pair-badge {
		font-size: 9px;
		font-weight: 800;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: #86efac;
		border: 1px solid rgba(134, 239, 172, 0.35);
		background: rgba(134, 239, 172, 0.1);
		padding: 2px 7px;
		border-radius: 999px;
	}
	.inspector-table-wrap {
		border: 1px solid oklch(0.3 0.04 258);
		border-radius: 11px;
		overflow: hidden;
	}
	.inspector-table-title {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 8px;
		padding: 7px 10px;
		background: rgba(148, 163, 184, 0.06);
		font-size: 9.5px;
		font-weight: 800;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: #8ea2c2;
	}
	.inspector-table-title span {
		color: #fde68a;
		letter-spacing: 0.08em;
	}
	.inspector-table {
		width: 100%;
		border-collapse: collapse;
		font-size: 12px;
	}
	.inspector-table th {
		text-align: left;
		padding: 4px 10px;
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: #67758e;
		border-bottom: 1px solid oklch(0.26 0.04 258);
	}
	.inspector-table td {
		padding: 5px 10px;
		font-variant-numeric: tabular-nums;
		color: #d5def0;
		border-bottom: 1px solid oklch(0.24 0.04 258);
	}
	.inspector-table tbody tr:last-child td {
		border-bottom: none;
	}
	.inspector-row-active td {
		color: #7ee7f9;
		font-weight: 800;
		background: rgba(126, 231, 249, 0.07);
	}
	.inspector-scaled {
		color: #fde68a;
		font-weight: 800;
	}
	.inspector-cost-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 7px;
	}
	.inspector-cost {
		display: flex;
		align-items: center;
		gap: 7px;
		padding: 8px 10px;
		border-radius: 10px;
		border: 1px solid oklch(0.3 0.04 258);
		background: rgba(10, 15, 28, 0.5);
		color: #7ee7f9;
	}
	.inspector-cost-label {
		font-size: 9px;
		font-weight: 800;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: #77839e;
	}
	.inspector-cost-value {
		margin-left: auto;
		font-size: 12px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		color: #f0f5ff;
		white-space: nowrap;
	}
	.inspector-status {
		display: flex;
		align-items: center;
		gap: 7px;
		font-size: 12px;
		font-weight: 700;
		color: #c6d2e6;
		padding: 0 2px;
	}
	.inspector-note {
		margin: 0;
		font-size: 11px;
		line-height: 1.45;
		color: #8494ac;
		font-style: italic;
	}
	.inspector-fact-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}
	.inspector-fact {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
		padding: 10px;
		border-radius: 10px;
		border: 1px solid oklch(0.3 0.04 258);
		background: rgba(10, 15, 28, 0.5);
	}
	.inspector-fact-label {
		font-size: 9px;
		font-weight: 800;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: #77839e;
	}
	.inspector-fact-value {
		font-size: 12px;
		font-weight: 700;
		color: #e8effc;
		line-height: 1.3;
	}
</style>

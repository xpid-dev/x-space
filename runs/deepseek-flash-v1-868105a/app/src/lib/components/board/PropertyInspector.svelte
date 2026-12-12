<script lang="ts">
	import {
		Aperture,
		Building2,
		Coins,
		Globe,
		Orbit,
		Radio,
		Sparkles,
		Waypoints,
		X
	} from '@lucide/svelte';
	import { untrack } from 'svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { getGroupLabel, getSpace } from '$lib/engine/board';
	import {
		countOwnedGalaxies,
		getGalaxyRent,
		getMortgageValue,
		getRentSurgeLabel,
		getRentSurgeMultiplier,
		STARBASE_TIER,
		SYSTEM_BONUS_MULTIPLIER,
		ownsFullGroup
	} from '$lib/engine/economy';
	import type { GameState, Space } from '$lib/engine/types';
	import { BLACK_HOLE_COLOR, PLAYER_HEX, spaceColor } from './theme';

	let {
		gameState,
		spaceIndex,
		onClose
	}: {
		gameState: GameState;
		spaceIndex: number;
		onClose: () => void;
	} = $props();

	let panel: HTMLDivElement | undefined = $state();
	let previousFocus: HTMLElement | null = null;
	let space = $derived<Space>(getSpace(spaceIndex));
	let ownership = $derived(gameState.ownership[spaceIndex]);
	let owner = $derived(
		ownership ? (gameState.players.find((player) => player.id === ownership.ownerId) ?? null) : null
	);
	let accent = $derived(
		space.kind === 'corner' && space.corner === 'black-hole'
			? BLACK_HOLE_COLOR
			: spaceColor(space.kind === 'property' ? space.group : null, space.kind)
	);
	let kindLabel = $derived.by(() => {
		if (space.kind === 'property') return getGroupLabel(space.group);
		if (space.kind === 'galaxy') return 'Warp Gate';
		if (space.kind === 'card') {
			return space.deck === 'cosmic-anomaly' ? 'Cosmic Anomaly' : 'Subspace Transmission';
		}
		return 'Corner';
	});
	let property = $derived(space.kind === 'property' ? space : null);
	let galaxy = $derived(space.kind === 'galaxy' ? space : null);
	let hasSystemBonus = $derived(
		property && owner ? ownsFullGroup(gameState, owner.id, property.group) : false
	);
	let currentTier = $derived(Math.min(ownership?.upgrades ?? 0, STARBASE_TIER));
	let galaxyCount = $derived(owner ? countOwnedGalaxies(gameState, owner.id) : 0);
	let surgeMultiplier = $derived(getRentSurgeMultiplier(gameState.round));
	let surgeLabel = $derived(getRentSurgeLabel(gameState.round));
	let ownerWorth = $derived(owner ? owner.credits : 0);

	const TIER_LABELS = ['Base', '1 Outpost', '2 Outposts', '3 Outposts', 'Starbase'] as const;

	let rentRows = $derived.by(() => {
		if (property) {
			return property.rentTiers.map((base, tier) => ({
				label: TIER_LABELS[tier] ?? `Tier ${tier}`,
				value: base * (hasSystemBonus ? SYSTEM_BONUS_MULTIPLIER : 1) * surgeMultiplier,
				active: owner !== null && tier === currentTier
			}));
		}
		if (galaxy) {
			return galaxy.rentTiers.map((value, index) => ({
				label: `${index + 1} Warp Gate${index === 0 ? '' : 's'}`,
				value: value * surgeMultiplier,
				active: owner !== null && index + 1 === Math.min(galaxyCount, 4)
			}));
		}
		return [];
	});

	let mechanicNote = $derived.by(() => {
		if (space.kind === 'card') {
			return space.deck === 'cosmic-anomaly'
				? 'Landing here draws a high-variance Cosmic Anomaly card. The turn resolves before the next pilot rolls.'
				: 'Landing here draws a Subspace Transmission card: dividends, grants, repair bills, and keepable cargo.';
		}
		if (space.kind === 'corner') {
			if (space.corner === 'earth') {
				return 'Collect the 200 CR Mission Grant whenever you pass or land on Earth.';
			}
			if (space.corner === 'black-hole') {
				return 'The Event Horizon traps your ship. Roll doubles or burn 50 CR fuel to escape.';
			}
			return 'Entering this wormhole warps your ship 14 sectors forward. Wormhole Beta also passes Earth for a Mission Grant.';
		}
		return '';
	});

	// Track the invoking tile when the dossier swaps to a different sector.
	$effect(() => {
		void spaceIndex;
		untrack(() => {
			const active = document.activeElement;
			if (active instanceof HTMLElement && active.classList.contains('tile')) {
				previousFocus = active;
			}
		});
	});

	function focusPanel(node: HTMLDivElement): void {
		if (document.activeElement instanceof HTMLElement && document.activeElement !== node) {
			previousFocus = document.activeElement;
		}
		node.focus({ preventScroll: true });
	}

	$effect(() => {
		const handlePointer = (event: PointerEvent) => {
			if (!panel) return;
			if (event.target instanceof Node && panel.contains(event.target)) return;
			onClose();
		};
		const handleKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') onClose();
		};

		document.addEventListener('pointerdown', handlePointer, true);
		document.addEventListener('keydown', handleKey);
		return () => {
			document.removeEventListener('pointerdown', handlePointer, true);
			document.removeEventListener('keydown', handleKey);
			if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
		};
	});
</script>

<aside
	class="inspector"
	style:--accent={accent}
	data-testid="property-inspector"
	data-space-index={space.index}
	aria-label={`${space.name} property inspector`}
>
	<div
		class="inspector-panel"
		bind:this={panel}
		role="dialog"
		aria-modal="false"
		aria-labelledby="inspector-title"
		tabindex="-1"
		use:focusPanel
	>
		<header class="inspector-head">
			<div class="head-mark" aria-hidden="true">
				{#if space.kind === 'property'}
					<Building2 size={17} strokeWidth={1.8} />
				{:else if space.kind === 'galaxy'}
					<Orbit size={17} strokeWidth={1.8} />
				{:else if space.kind === 'card'}
					{#if space.deck === 'cosmic-anomaly'}
						<Sparkles size={17} strokeWidth={1.8} />
					{:else}
						<Radio size={17} strokeWidth={1.8} />
					{/if}
				{:else if space.corner === 'earth'}
					<Globe size={17} strokeWidth={1.8} />
				{:else if space.corner === 'black-hole'}
					<Aperture size={17} strokeWidth={1.8} />
				{:else}
					<Waypoints size={17} strokeWidth={1.8} />
				{/if}
			</div>
			<div class="head-copy">
				<span class="head-index">
					Sector {String(space.index).padStart(2, '0')} · {kindLabel}
				</span>
				<h2 id="inspector-title" data-testid="inspector-title">{space.name}</h2>
			</div>
			<Button
				variant="ghost"
				size="icon"
				class="inspector-close"
				onclick={onClose}
				aria-label="Close property inspector"
				data-testid="inspector-close"
			>
				<X size={16} strokeWidth={2.2} aria-hidden="true" />
			</Button>
		</header>

		<p class="inspector-description">{space.description}</p>

		{#if owner}
			<div class="owner-row" style:--owner={PLAYER_HEX[owner.color]} data-testid="inspector-owner">
				<span class="owner-dot" aria-hidden="true"></span>
				<span class="owner-name">{owner.name}</span>
				<span class="owner-tag">Owns this sector</span>
				<span class="owner-credits">{ownerWorth} CR</span>
			</div>
		{:else if space.kind === 'property' || space.kind === 'galaxy'}
			<div class="owner-row owner-unclaimed" data-testid="inspector-owner">
				<span class="owner-dot" aria-hidden="true"></span>
				<span class="owner-name">Unclaimed</span>
				<span class="owner-tag">Available on landing</span>
			</div>
		{/if}

		{#if property}
			<div class="stat-grid">
				<div class="stat">
					<span class="stat-label">Claim price</span>
					<span class="stat-value">{property.price} CR</span>
				</div>
				<div class="stat">
					<span class="stat-label">Upgrade cost</span>
					<span class="stat-value" data-testid="inspector-upgrade-cost">
						{property.upgradeCost} CR
					</span>
				</div>
				<div class="stat">
					<span class="stat-label">Mortgage value</span>
					<span class="stat-value">{getMortgageValue(property)} CR</span>
				</div>
				<div class="stat">
					<span class="stat-label">Current tier</span>
					<span class="stat-value">
						{ownership ? (TIER_LABELS[currentTier] ?? 'Base') : '—'}
					</span>
				</div>
			</div>

			{#if hasSystemBonus}
				<p class="bonus-chip" data-testid="inspector-system-bonus">
					<Sparkles size={12} strokeWidth={2.2} aria-hidden="true" />
					System Bonus active — all rent doubled
				</p>
			{/if}

			{#if surgeLabel}
				<p class="surge-chip" data-testid="inspector-rent-surge">
					<Sparkles size={12} strokeWidth={2.2} aria-hidden="true" />
					Market Surge {surgeLabel} — orbital rents escalate every 10 rounds
				</p>
			{/if}

			<div class="rent-block">
				<div class="rent-head">
					<span>Rent schedule</span>
					<span class="rent-note">{surgeLabel ? `includes ${surgeLabel} surge` : 'CR per landing'}</span>
				</div>
				<table class="rent-table" data-testid="inspector-rent-table">
					<thead>
						<tr>
							<th scope="col">Tier</th>
							<th scope="col" class="num">Rent</th>
						</tr>
					</thead>
					<tbody>
						{#each rentRows as row (row.label)}
							<tr class={{ 'is-active': row.active }} data-tier={row.label}>
								<td>{row.label}</td>
								<td class="num">{row.value} CR</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			<p class="inspector-hint">
				<Coins size={12} strokeWidth={2} aria-hidden="true" />
				{ownership
					? 'Outposts build only when the owner lands here. Owning both sectors in the pair doubles rent.'
					: 'Claim this sector when you land here. Owning both sectors in the pair doubles rent.'}
			</p>
		{:else if galaxy}
			<div class="stat-grid">
				<div class="stat">
					<span class="stat-label">Claim price</span>
					<span class="stat-value">{galaxy.price} CR</span>
				</div>
				<div class="stat">
					<span class="stat-label">Owner gates</span>
					<span class="stat-value">{owner ? galaxyCount : '—'}</span>
				</div>
			</div>

			{#if surgeLabel}
				<p class="surge-chip" data-testid="inspector-rent-surge">
					<Sparkles size={12} strokeWidth={2.2} aria-hidden="true" />
					Market Surge {surgeLabel} — orbital rents escalate every 10 rounds
				</p>
			{/if}

			<div class="rent-block">
				<div class="rent-head">
					<span>Rent by gates owned</span>
					<span class="rent-note">{surgeLabel ? `includes ${surgeLabel} surge` : 'CR per landing'}</span>
				</div>
				<table class="rent-table" data-testid="inspector-rent-table">
					<thead>
						<tr>
							<th scope="col">Warp Gates</th>
							<th scope="col" class="num">Rent</th>
						</tr>
					</thead>
					<tbody>
						{#each rentRows as row (row.label)}
							<tr class={{ 'is-active': row.active }} data-tier={row.label}>
								<td>{row.label}</td>
								<td class="num">{row.value} CR</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			<p class="inspector-hint">
				<Coins size={12} strokeWidth={2} aria-hidden="true" />
				{ownership
					? `Current toll: ${getGalaxyRent(gameState, galaxy)} CR. Every additional Warp Gate raises the toll.`
					: 'Warp Gates cannot be upgraded. Rent scales with the number of gates the owner controls.'}
			</p>
		{:else}
			<div class="mechanic-block">
				<span class="mechanic-label">Mechanic</span>
				<p class="mechanic-copy">{mechanicNote}</p>
				{#if space.kind === 'corner' && space.reward}
					<Badge variant="outline" class="mechanic-badge">+{space.reward} CR grant</Badge>
				{/if}
				{#if space.kind === 'corner' && space.warpTo !== undefined}
					<Badge variant="outline" class="mechanic-badge">
						Warps to sector {String(space.warpTo).padStart(2, '0')}
					</Badge>
				{/if}
			</div>
		{/if}

		<footer class="inspector-foot">
			<span class="foot-note">Inspection is a read-only scan. The active turn is unaffected.</span>
			<span class="foot-accent" aria-hidden="true"></span>
		</footer>
	</div>
</aside>

<style>
	.inspector {
		position: fixed;
		top: 0;
		right: 0;
		z-index: 45;
		display: flex;
		width: min(23rem, 92vw);
		height: 100dvh;
		align-items: flex-start;
		padding: clamp(0.6rem, 1.2vw, 1rem);
		pointer-events: none;
	}

	.inspector-panel {
		display: flex;
		width: 100%;
		max-height: 100%;
		min-height: 0;
		flex-direction: column;
		gap: 0.7rem;
		overflow-y: auto;
		padding: 1rem;
		border: 1px solid color-mix(in srgb, var(--accent) 34%, rgb(148 163 184 / 0.18));
		border-radius: 1rem;
		background:
			radial-gradient(ellipse at 82% -6%, color-mix(in srgb, var(--accent) 20%, transparent), transparent 46%),
			linear-gradient(160deg, rgb(14 24 45 / 0.98), rgb(5 9 19 / 0.99) 72%);
		box-shadow:
			-18px 24px 70px -30px rgb(0 0 0 / 0.9),
			inset 0 1px 0 rgb(255 255 255 / 0.05);
		pointer-events: auto;
		animation: inspector-in 220ms cubic-bezier(0.16, 1, 0.3, 1) both;
		outline: none;
	}

	@keyframes inspector-in {
		from {
			opacity: 0;
			transform: translateX(14px);
		}
	}

	.inspector-head {
		display: flex;
		align-items: flex-start;
		gap: 0.6rem;
	}

	.head-mark {
		display: grid;
		width: 2.2rem;
		aspect-ratio: 1;
		flex: none;
		place-items: center;
		border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
		border-radius: 0.6rem;
		background: color-mix(in srgb, var(--accent) 12%, rgb(6 11 23 / 0.9));
		color: color-mix(in srgb, var(--accent) 82%, #ffffff);
	}

	.head-copy {
		min-width: 0;
		flex: 1;
	}

	.head-index {
		display: block;
		color: color-mix(in srgb, var(--accent) 55%, #94a3b8);
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.6rem;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	h2 {
		margin-top: 0.15rem;
		color: #f8fafc;
		font-size: 1.35rem;
		font-weight: 720;
		line-height: 1.05;
		letter-spacing: -0.03em;
		text-wrap: balance;
	}

	:global(.inspector-close) {
		flex: none;
		width: 1.8rem;
		height: 1.8rem;
		color: #94a3b8;
	}

	:global(.inspector-close:hover) {
		color: #f8fafc;
	}

	.inspector-description {
		color: #94a3b8;
		font-size: 0.76rem;
		line-height: 1.45;
	}

	.owner-row {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.45rem 0.6rem;
		border: 1px solid color-mix(in srgb, var(--owner, #64748b) 34%, transparent);
		border-radius: 0.6rem;
		background: color-mix(in srgb, var(--owner, #64748b) 9%, rgb(8 15 30 / 0.7));
		font-size: 0.72rem;
	}

	.owner-dot {
		width: 0.45rem;
		aspect-ratio: 1;
		flex: none;
		border-radius: 999px;
		background: var(--owner, #64748b);
	}

	.owner-name {
		color: #f1f5f9;
		font-weight: 650;
	}

	.owner-tag {
		color: #93a4ba;
	}

	.owner-credits {
		margin-left: auto;
		color: #fde68a;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.68rem;
	}

	.owner-unclaimed {
		--owner: #64748b;
		border-style: dashed;
	}

	.owner-unclaimed .owner-name {
		color: #cbd5e1;
	}

	.stat-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.4rem;
	}

	.stat {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		padding: 0.5rem 0.55rem;
		border: 1px solid rgb(148 163 184 / 0.14);
		border-radius: 0.55rem;
		background: rgb(8 15 30 / 0.55);
	}

	.stat-label {
		color: #93a4ba;
		font-size: 0.56rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.stat-value {
		color: #e2e8f0;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.82rem;
		font-weight: 600;
	}

	.surge-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.3rem 0.5rem;
		border: 1px solid rgb(192 132 252 / 0.34);
		border-radius: 0.45rem;
		background: rgb(59 7 100 / 0.24);
		color: #d8b4fe;
		font-size: 0.63rem;
		font-weight: 600;
		line-height: 1.35;
	}

	.bonus-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.28rem 0.5rem;
		border: 1px solid rgb(251 191 36 / 0.34);
		border-radius: 999px;
		background: rgb(120 53 15 / 0.22);
		color: #fcd34d;
		font-size: 0.64rem;
		font-weight: 600;
	}

	.rent-block {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}

	.rent-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		color: #cbd5e1;
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.rent-note {
		color: #8b9bb0;
		font-size: 0.55rem;
		font-weight: 600;
		letter-spacing: 0.03em;
		text-transform: none;
	}

	.rent-table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.72rem;
	}

	.rent-table th {
		padding: 0.22rem 0.4rem;
		border-bottom: 1px solid rgb(148 163 184 / 0.16);
		color: #93a4ba;
		font-size: 0.55rem;
		font-weight: 700;
		letter-spacing: 0.07em;
		text-align: left;
		text-transform: uppercase;
	}

	.rent-table td {
		padding: 0.3rem 0.4rem;
		border-bottom: 1px solid rgb(148 163 184 / 0.08);
		color: #cbd5e1;
	}

	.rent-table .num {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		text-align: right;
	}

	.rent-table tr.is-active td {
		color: #f8fafc;
		font-weight: 650;
		background: color-mix(in srgb, var(--accent) 16%, transparent);
	}

	.rent-table tr.is-active td:first-child {
		border-radius: 0.25rem 0 0 0.25rem;
	}

	.inspector-hint {
		display: flex;
		align-items: flex-start;
		gap: 0.35rem;
		color: #a3b2c6;
		font-size: 0.66rem;
		line-height: 1.4;
	}

	.inspector-hint :global(svg) {
		flex: none;
		margin-top: 0.1rem;
		color: #fbbf24;
	}

	.mechanic-block {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.35rem;
		padding: 0.65rem;
		border: 1px solid rgb(148 163 184 / 0.14);
		border-radius: 0.65rem;
		background: rgb(8 15 30 / 0.55);
	}

	.mechanic-label {
		color: #93a4ba;
		font-size: 0.56rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.mechanic-copy {
		color: #cbd5e1;
		font-size: 0.74rem;
		line-height: 1.45;
	}

	:global(.mechanic-badge) {
		border-color: color-mix(in srgb, var(--accent) 34%, transparent);
		color: color-mix(in srgb, var(--accent) 74%, #ffffff);
		font-size: 0.6rem;
	}

	.inspector-foot {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.15rem;
		padding-top: 0.55rem;
		border-top: 1px solid rgb(148 163 184 / 0.1);
	}

	.foot-note {
		color: #8b9bb0;
		font-size: 0.58rem;
		line-height: 1.35;
	}

	.foot-accent {
		width: 0.32rem;
		aspect-ratio: 1;
		flex: none;
		margin-left: auto;
		border-radius: 999px;
		background: color-mix(in srgb, var(--accent) 70%, transparent);
		box-shadow: 0 0 8px color-mix(in srgb, var(--accent) 45%, transparent);
	}

	@media (max-width: 1023px) {
		.inspector {
			top: auto;
			bottom: 0;
			width: 100vw;
			height: auto;
			max-height: 68dvh;
			padding: 0.4rem;
		}

		.inspector-panel {
			max-height: calc(68dvh - 0.8rem);
			border-radius: 0.9rem;
			animation-name: inspector-up;
		}

		@keyframes inspector-up {
			from {
				opacity: 0;
				transform: translateY(18px);
			}
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.inspector-panel {
			animation: none;
		}
	}
</style>

<script lang="ts">
	import { Check, Coins, Hammer, ShieldAlert, Star } from '@lucide/svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import {
		Content as DialogContent,
		Description as DialogDescription,
		Footer as DialogFooter,
		Header as DialogHeader,
		Root as DialogRoot,
		Title as DialogTitle
	} from '$lib/components/ui/dialog';
	import { getGroupLabel, getSpace } from '$lib/engine/board';
	import {
		getPropertyRentAtTier,
		getUpgradeAvailability,
		MAX_OUTPOSTS,
		ownsFullGroup,
		STARBASE_TIER
	} from '$lib/engine/economy';
	import type { GameState } from '$lib/engine/types';

	let {
		state,
		onBuild,
		onFinish
	}: {
		state: GameState;
		onBuild: () => void;
		onFinish: () => void;
	} = $props();

	let active = $derived(state.players[state.currentPlayerIndex]);
	let space = $derived(getSpace(active?.position ?? 0));
	let property = $derived(space.kind === 'property' ? space : null);
	let ownership = $derived(property ? state.ownership[property.index] : undefined);
	let availability = $derived(
		property && active ? getUpgradeAvailability(state, active.id, property) : null
	);
	let pairOwned = $derived(
		property && active ? ownsFullGroup(state, active.id, property.group) : false
	);
	let upgrades = $derived(ownership?.upgrades ?? 0);
	let nextTier = $derived(Math.min(upgrades + 1, STARBASE_TIER));
	let buildingStarbase = $derived(upgrades >= MAX_OUTPOSTS && pairOwned);
	let currentRent = $derived(
		property ? getPropertyRentAtTier(state, property, upgrades) : 0
	);
	let nextRent = $derived(property ? getPropertyRentAtTier(state, property, nextTier) : 0);
	let buildLabel = $derived(
		buildingStarbase ? 'Build Starbase' : `Build Outpost ${upgrades + 1}`
	);
</script>

<DialogRoot open={true}>
	<DialogContent
		class="sector-dialog upgrade-dialog"
		showClose={false}
		data-testid="upgrade-dialog"
		onEscapeKeydown={(event) => event.preventDefault()}
		onInteractOutside={(event) => event.preventDefault()}
	>
		{#if property && active && ownership && availability}
			<DialogHeader class="sector-dialog-header">
				<div class="dialog-kicker">
					<span class="kicker-dot kicker-dot-gold" aria-hidden="true"></span>
					Your sector
					<Badge variant="outline" class="dialog-badge">{getGroupLabel(property.group)}</Badge>
				</div>
				<DialogTitle class="dialog-title">{property.name}</DialogTitle>
				<DialogDescription class="dialog-description">
					{pairOwned
						? 'Color pair secured — the Starbase tier is unlocked.'
						: 'Build up to three Outposts on landing. Own the pair to unlock the Starbase.'}
				</DialogDescription>
			</DialogHeader>

			<div class="upgrade-track" aria-label={`Upgrade tier ${upgrades} of ${STARBASE_TIER}`}>
				{#each [1, 2, 3, 4] as tier (tier)}
					<span
						class={[
							'upgrade-step',
							{
								'is-filled': tier <= upgrades,
								'is-starbase': tier === STARBASE_TIER,
								'is-next': tier === upgrades + 1
							}
						]}
					>
						{#if tier === STARBASE_TIER}
							<Star size={12} strokeWidth={2.4} aria-hidden="true" />
						{:else}
							<span class="step-number">{tier}</span>
						{/if}
					</span>
				{/each}
			</div>

			<div class="sector-stats">
				<div class="stat">
					<span class="stat-label">Build cost</span>
					<span class="stat-value stat-value-gold">{property.upgradeCost} CR</span>
				</div>
				<div class="stat">
					<span class="stat-label">Rent now</span>
					<span class="stat-value">{currentRent} CR</span>
				</div>
				<div class="stat">
					<span class="stat-label">After build</span>
					<span class="stat-value stat-value-up">{nextRent} CR</span>
				</div>
			</div>

			{#if availability.allowed}
				<p class="sector-hint">
					{#if buildingStarbase}
						<Star size={14} strokeWidth={2} aria-hidden="true" />
						Starbase online: tier 4 rent with the System Bonus applied.
					{:else}
						<Hammer size={14} strokeWidth={2} aria-hidden="true" />
						{buildLabel} for {property.upgradeCost} CR. Bankroll {active.credits} CR.
					{/if}
				</p>
			{:else}
				<p class="sector-hint sector-hint-locked">
					<ShieldAlert size={14} strokeWidth={2} aria-hidden="true" />
					{availability.reason}
				</p>
			{/if}

			<DialogFooter class="sector-actions">
				<Button
					variant="ghost"
					class="pass-button"
					onclick={onFinish}
					data-testid="finish-upgrade-button"
				>
					<Check size={15} strokeWidth={2} aria-hidden="true" />
					Done
				</Button>
				<Button
					class="buy-button"
					onclick={onBuild}
					disabled={!availability.allowed}
					data-testid="build-upgrade-button"
				>
					{#if buildingStarbase}
						<Star size={15} strokeWidth={2} aria-hidden="true" />
					{:else}
						<Hammer size={15} strokeWidth={2} aria-hidden="true" />
					{/if}
					{buildLabel}
					<Coins size={14} strokeWidth={2} aria-hidden="true" />
				</Button>
			</DialogFooter>
		{/if}
	</DialogContent>
</DialogRoot>

<style>
	:global(.sector-dialog) {
		display: flex;
		width: min(92vw, 27rem);
		max-height: min(88dvh, 40rem);
		flex-direction: column;
		gap: 0.85rem;
		overflow: auto;
		border: 1px solid rgb(56 189 248 / 0.26);
		border-radius: 1.1rem;
		background:
			radial-gradient(ellipse at 15% 0%, rgb(34 211 238 / 0.14), transparent 46%),
			linear-gradient(160deg, #0b1628, #060b16 72%);
		padding: 1.15rem 1.25rem 1.1rem;
		color: #e2e8f0;
		box-shadow:
			0 34px 90px -22px rgb(0 0 0 / 0.92),
			inset 0 1px 0 rgb(255 255 255 / 0.07);
	}

	:global(.upgrade-dialog) {
		border-color: rgb(251 191 36 / 0.28);
		background:
			radial-gradient(ellipse at 15% 0%, rgb(251 191 36 / 0.12), transparent 46%),
			linear-gradient(160deg, #141225, #060b16 72%);
	}

	:global(.sector-dialog-header) {
		gap: 0.35rem;
		text-align: left;
	}

	.dialog-kicker {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		color: #67e8f9;
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.13em;
		text-transform: uppercase;
	}

	.kicker-dot {
		width: 0.4rem;
		aspect-ratio: 1;
		border-radius: 999px;
		background: #22d3ee;
		box-shadow: 0 0 0 3px rgb(34 211 238 / 0.16);
	}

	.kicker-dot-gold {
		background: #fbbf24;
		box-shadow: 0 0 0 3px rgb(251 191 36 / 0.16);
	}

	:global(.dialog-badge) {
		margin-left: auto;
		border-color: rgb(148 163 184 / 0.24);
		color: #cbd5e1;
		font-size: 0.55rem;
		letter-spacing: 0.06em;
	}

	:global(.dialog-title) {
		color: #f8fafc;
		font-size: clamp(1.5rem, 3.4vw, 2rem);
		font-weight: 750;
		line-height: 1;
		letter-spacing: -0.035em;
	}

	:global(.dialog-description) {
		color: #94a3b8;
		font-size: 0.76rem;
		line-height: 1.4;
	}

	.upgrade-track {
		display: flex;
		gap: 0.35rem;
	}

	.upgrade-step {
		display: grid;
		flex: 1;
		height: 2rem;
		place-items: center;
		border: 1px solid rgb(148 163 184 / 0.2);
		border-radius: 0.45rem;
		background: rgb(2 6 23 / 0.55);
		color: #64748b;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.68rem;
		font-weight: 700;
	}

	.upgrade-step.is-filled {
		border-color: rgb(251 191 36 / 0.55);
		background: rgb(120 53 15 / 0.32);
		color: #fde68a;
	}

	.upgrade-step.is-starbase.is-filled {
		border-color: #fde68a;
		background: rgb(251 191 36 / 0.24);
		color: #fffbeb;
		box-shadow: 0 0 16px -4px rgb(251 191 36 / 0.7);
	}

	.upgrade-step.is-next:not(.is-filled) {
		border-color: rgb(56 189 248 / 0.55);
		border-style: dashed;
		color: #7dd3fc;
		animation: next-pulse 1.8s ease-in-out infinite;
	}

	@keyframes next-pulse {
		50% {
			background: rgb(8 47 73 / 0.55);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.upgrade-step.is-next:not(.is-filled) {
			animation: none;
		}
	}

	.sector-stats {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.4rem;
	}

	.stat {
		display: flex;
		min-width: 0;
		flex-direction: column;
		gap: 0.18rem;
		padding: 0.5rem 0.55rem;
		border: 1px solid rgb(148 163 184 / 0.14);
		border-radius: 0.55rem;
		background: rgb(2 6 23 / 0.5);
	}

	.stat-label {
		color: #64748b;
		font-size: 0.5rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.stat-value {
		overflow: hidden;
		color: #e2e8f0;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.86rem;
		font-weight: 700;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.stat-value-gold {
		color: #fde68a;
	}

	.stat-value-up {
		color: #86efac;
	}

	.sector-hint {
		display: flex;
		align-items: flex-start;
		gap: 0.4rem;
		margin: 0;
		padding: 0.55rem 0.65rem;
		border: 1px solid rgb(56 189 248 / 0.16);
		border-radius: 0.55rem;
		background: rgb(8 47 73 / 0.28);
		color: #a5f3fc;
		font-size: 0.65rem;
		line-height: 1.35;
	}

	.sector-hint-locked {
		border-color: rgb(248 113 113 / 0.24);
		background: rgb(69 10 10 / 0.28);
		color: #fca5a5;
	}

	.sector-hint :global(svg) {
		flex: none;
		margin-top: 0.08rem;
	}

	:global(.sector-actions) {
		flex-direction: row;
		justify-content: flex-end;
		gap: 0.45rem;
	}

	:global(.pass-button) {
		color: #94a3b8;
	}

	:global(.buy-button) {
		background: linear-gradient(135deg, #fbbf24, #f59e0b);
		color: #1c1205;
		font-weight: 700;
		box-shadow: 0 8px 22px -10px rgb(251 191 36 / 0.8);
	}

	:global(.buy-button:hover) {
		background: linear-gradient(135deg, #fcd34d, #fbbf24);
	}
</style>

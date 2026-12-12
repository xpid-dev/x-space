<script lang="ts">
	import { CircleDollarSign, HandCoins, Rocket, X } from '@lucide/svelte';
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
	import { isPurchasable } from '$lib/engine/economy';
	import type { GameState } from '$lib/engine/types';

	let {
		state,
		onBuy,
		onPass
	}: {
		state: GameState;
		onBuy: () => void;
		onPass: () => void;
	} = $props();

	let active = $derived(state.players[state.currentPlayerIndex]);
	let space = $derived(getSpace(active?.position ?? 0));
	let purchasable = $derived(isPurchasable(space) ? space : null);
	let baseRent = $derived(purchasable?.rentTiers[0] ?? 0);
	let groupLabel = $derived(purchasable?.kind === 'property' ? getGroupLabel(purchasable.group) : 'Warp Gate');
	let pairHint = $derived(
		purchasable?.kind === 'property'
			? 'System Bonus: own both sectors in this pair to double rent and unlock the Starbase.'
			: 'Galaxy rent scales with every Warp Gate you control.'
	);
</script>

<DialogRoot open={true}>
	<DialogContent
		class="sector-dialog"
		showClose={false}
		data-testid="purchase-dialog"
		onEscapeKeydown={(event) => event.preventDefault()}
		onInteractOutside={(event) => event.preventDefault()}
	>
		{#if purchasable && active}
			<DialogHeader class="sector-dialog-header">
				<div class="dialog-kicker">
					<span class="kicker-dot" aria-hidden="true"></span>
					Unclaimed sector
					<Badge variant="outline" class="dialog-badge">{groupLabel}</Badge>
				</div>
				<DialogTitle class="dialog-title">{purchasable.name}</DialogTitle>
				<DialogDescription class="dialog-description">
					{purchasable.description}
				</DialogDescription>
			</DialogHeader>

			<div class="sector-stats">
				<div class="stat">
					<span class="stat-label">Claim price</span>
					<span class="stat-value stat-value-gold">{purchasable.price} CR</span>
				</div>
				<div class="stat">
					<span class="stat-label">Base rent</span>
					<span class="stat-value">{baseRent} CR</span>
				</div>
				<div class="stat">
					<span class="stat-label">Your bankroll</span>
					<span class="stat-value" data-testid="purchase-credits">{active.credits} CR</span>
				</div>
			</div>

			<p class="sector-hint">
				<HandCoins size={14} strokeWidth={2} aria-hidden="true" />
				{pairHint}
			</p>

			<DialogFooter class="sector-actions">
				<Button
					variant="ghost"
					class="pass-button"
					onclick={onPass}
					data-testid="pass-property-button"
				>
					<X size={15} strokeWidth={2} aria-hidden="true" />
					Pass
				</Button>
				<Button class="buy-button" onclick={onBuy} data-testid="buy-property-button">
					<Rocket size={15} strokeWidth={2} aria-hidden="true" />
					Claim for {purchasable.price} CR
					<CircleDollarSign size={14} strokeWidth={2} aria-hidden="true" />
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
		background: linear-gradient(135deg, #22d3ee, #0ea5e9);
		color: #03121d;
		font-weight: 700;
		box-shadow: 0 8px 22px -10px rgb(34 211 238 / 0.8);
	}

	:global(.buy-button:hover) {
		background: linear-gradient(135deg, #67e8f9, #38bdf8);
	}
</style>

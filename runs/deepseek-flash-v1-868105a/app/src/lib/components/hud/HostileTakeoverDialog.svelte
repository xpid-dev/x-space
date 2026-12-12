<script lang="ts">
	import { HandCoins, ShieldAlert, Swords, X } from '@lucide/svelte';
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
	import { getHostileTakeoverPrice, getSpaceRent } from '$lib/engine/economy';
	import type { GameState } from '$lib/engine/types';

	let {
		state,
		onBuy,
		onDecline
	}: {
		state: GameState;
		onBuy: () => void;
		onDecline: () => void;
	} = $props();

	let active = $derived(state.players[state.currentPlayerIndex]);
	let space = $derived(getSpace(active?.position ?? 0));
	let property = $derived(space.kind === 'property' ? space : null);
	let ownership = $derived(property ? state.ownership[property.index] : undefined);
	let owner = $derived(
		ownership ? (state.players.find((player) => player.id === ownership?.ownerId) ?? null) : null
	);
	let price = $derived(property ? getHostileTakeoverPrice(property) : 0);
	let rent = $derived(property ? getSpaceRent(state, property.index) : 0);
</script>

<DialogRoot open={true}>
	<DialogContent
		class="sector-dialog takeover-dialog"
		showClose={false}
		data-testid="takeover-dialog"
		onEscapeKeydown={(event) => event.preventDefault()}
		onInteractOutside={(event) => event.preventDefault()}
	>
		{#if property && active && owner}
			<DialogHeader class="sector-dialog-header">
				<div class="dialog-kicker kicker-hostile">
					<Swords size={14} strokeWidth={2.2} aria-hidden="true" />
					Hostile takeover
					<Badge variant="outline" class="dialog-badge">{getGroupLabel(property.group)}</Badge>
				</div>
				<DialogTitle class="dialog-title">{property.name}</DialogTitle>
				<DialogDescription class="dialog-description">
					{owner.name} holds this un-upgraded planet. Seize it now for twice the base price, or
					pay normal rent like any other visitor.
				</DialogDescription>
			</DialogHeader>

			<div class="sector-stats">
				<div class="stat">
					<span class="stat-label">Takeover price</span>
					<span class="stat-value stat-value-danger">{price} CR</span>
				</div>
				<div class="stat">
					<span class="stat-label">Rent if declined</span>
					<span class="stat-value">{rent} CR</span>
				</div>
				<div class="stat">
					<span class="stat-label">Your bankroll</span>
					<span class="stat-value" data-testid="takeover-credits">{active.credits} CR</span>
				</div>
			</div>

			<p class="sector-hint sector-hint-hostile">
				<ShieldAlert size={14} strokeWidth={2} aria-hidden="true" />
				{price} CR transfers to {owner.name}. Upgraded planets and Starbases cannot be seized.
			</p>

			<DialogFooter class="sector-actions">
				<Button
					variant="ghost"
					class="pass-button"
					onclick={onDecline}
					data-testid="decline-takeover-button"
				>
					<X size={15} strokeWidth={2} aria-hidden="true" />
					Pay rent
				</Button>
				<Button class="buy-button takeover-button" onclick={onBuy} data-testid="buy-takeover-button">
					<HandCoins size={15} strokeWidth={2} aria-hidden="true" />
					Seize for {price} CR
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

	:global(.takeover-dialog) {
		border-color: rgb(251 146 60 / 0.36);
		background:
			radial-gradient(ellipse at 15% 0%, rgb(249 115 22 / 0.16), transparent 46%),
			linear-gradient(160deg, #1b1220, #060b16 72%);
	}

	:global(.sector-dialog-header) {
		gap: 0.35rem;
		text-align: left;
	}

	.dialog-kicker {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		color: #fdba74;
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.13em;
		text-transform: uppercase;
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

	.stat-value-danger {
		color: #fdba74;
	}

	.sector-hint {
		display: flex;
		align-items: flex-start;
		gap: 0.4rem;
		margin: 0;
		padding: 0.55rem 0.65rem;
		border: 1px solid rgb(251 146 60 / 0.2);
		border-radius: 0.55rem;
		background: rgb(124 45 18 / 0.24);
		color: #fed7aa;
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
		background: linear-gradient(135deg, #fb923c, #f97316);
		color: #1c0a02;
		font-weight: 700;
		box-shadow: 0 8px 22px -10px rgb(249 115 22 / 0.8);
	}

	:global(.takeover-button:hover) {
		background: linear-gradient(135deg, #fdba74, #fb923c);
	}
</style>

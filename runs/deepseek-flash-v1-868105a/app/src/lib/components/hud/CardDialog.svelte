<script lang="ts">
	import {
		Aperture,
		ArrowRight,
		Coins,
		PackageCheck,
		Radio,
		Receipt,
		ShieldCheck,
		Sparkles,
		TrendingDown,
		TrendingUp
	} from '@lucide/svelte';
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
	import { getCard } from '$lib/engine/cards';
	import type { GameState } from '$lib/engine/types';

	let {
		state,
		onDismiss
	}: {
		state: GameState;
		onDismiss: () => void;
	} = $props();

	let draw = $derived(state.activeCardDraw);
	let card = $derived(draw ? getCard(draw.cardId) : null);
	let player = $derived(
		draw ? (state.players.find((candidate) => candidate.id === draw.playerId) ?? null) : null
	);
	let isCosmic = $derived(draw?.deck === 'cosmic-anomaly');
	let deckLabel = $derived(isCosmic ? 'Cosmic Anomaly' : 'Subspace Transmission');
	let effect = $derived(card?.effect ?? null);
</script>

<DialogRoot open={Boolean(draw)}>
	<DialogContent
		class={['card-dialog', { 'card-dialog-cosmic': isCosmic, 'card-dialog-subspace': !isCosmic }]}
		showClose={false}
		data-testid="card-dialog"
		data-deck={draw?.deck}
		onEscapeKeydown={(event) => event.preventDefault()}
		onInteractOutside={(event) => event.preventDefault()}
	>
		{#if draw && card && player}
			<DialogHeader class="card-header">
				<div class="card-kicker">
					{#if isCosmic}
						<Sparkles size={14} strokeWidth={2.2} aria-hidden="true" />
					{:else}
						<Radio size={14} strokeWidth={2.2} aria-hidden="true" />
					{/if}
					<span data-testid="card-deck">{deckLabel}</span>
					<Badge variant="outline" class="card-badge">
						{draw.kept ? 'Cargo' : 'Resolved'}
					</Badge>
				</div>
				<div class="card-glyph" aria-hidden="true">
					{#if effect?.kind === 'trap'}
						<Aperture size={30} strokeWidth={1.4} />
					{:else if effect?.kind === 'keep-escape'}
						<ShieldCheck size={30} strokeWidth={1.4} />
					{:else if effect?.kind === 'move-to' || effect?.kind === 'move-steps'}
						<ArrowRight size={30} strokeWidth={1.4} />
					{:else if effect?.kind === 'credit' || effect?.kind === 'credit-per-galaxy'}
						{#if effect.amount >= 0}
							<Coins size={30} strokeWidth={1.4} />
						{:else}
							<Receipt size={30} strokeWidth={1.4} />
						{/if}
					{:else if effect?.kind === 'credit-per-upgrade' || effect?.kind === 'credit-per-property'}
						{#if effect.amount >= 0}
							<TrendingUp size={30} strokeWidth={1.4} />
						{:else}
							<TrendingDown size={30} strokeWidth={1.4} />
						{/if}
					{:else}
						<PackageCheck size={30} strokeWidth={1.4} />
					{/if}
				</div>
				<DialogTitle class="card-title" data-testid="card-title">{card.title}</DialogTitle>
				<DialogDescription class="card-description">{card.description}</DialogDescription>
			</DialogHeader>

			<div class="card-outcome">
				<span class="outcome-label">{player.name} · resolved effect</span>
				<span class="outcome-value" data-testid="card-outcome">{draw.summary}</span>
			</div>

			{#if draw.kept}
				<p class="card-cargo">
					<ShieldCheck size={14} strokeWidth={2} aria-hidden="true" />
					Escape Thrusters stored in cargo. Fire them from Mission Control to leave the Black Hole
					for free.
				</p>
			{/if}

			<DialogFooter class="card-actions">
				<Button class="card-continue" onclick={onDismiss} data-testid="dismiss-card-button">
					Continue
					<ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
				</Button>
			</DialogFooter>
		{/if}
	</DialogContent>
</DialogRoot>

<style>
	:global(.card-dialog) {
		display: flex;
		width: min(92vw, 26rem);
		max-height: min(88dvh, 38rem);
		flex-direction: column;
		gap: 0.85rem;
		overflow: auto;
		border-radius: 1.1rem;
		padding: 1.2rem 1.3rem 1.1rem;
		color: #e2e8f0;
		box-shadow:
			0 34px 90px -22px rgb(0 0 0 / 0.94),
			inset 0 1px 0 rgb(255 255 255 / 0.08);
	}

	:global(.card-dialog-cosmic) {
		border: 1px solid rgb(192 132 252 / 0.36);
		background:
			radial-gradient(ellipse at 18% 0%, rgb(168 85 247 / 0.2), transparent 48%),
			radial-gradient(ellipse at 90% 100%, rgb(34 211 238 / 0.1), transparent 50%),
			linear-gradient(160deg, #171126, #060b16 72%);
	}

	:global(.card-dialog-subspace) {
		border: 1px solid rgb(34 211 238 / 0.34);
		background:
			radial-gradient(ellipse at 18% 0%, rgb(34 211 238 / 0.16), transparent 48%),
			radial-gradient(ellipse at 90% 100%, rgb(74 222 128 / 0.1), transparent 50%),
			linear-gradient(160deg, #0a1a24, #060b16 72%);
	}

	:global(.card-header) {
		gap: 0.4rem;
		text-align: left;
	}

	.card-kicker {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		color: #c4b5fd;
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.13em;
		text-transform: uppercase;
	}

	:global(.card-dialog-subspace) .card-kicker {
		color: #67e8f9;
	}

	:global(.card-badge) {
		margin-left: auto;
		border-color: rgb(148 163 184 / 0.24);
		color: #cbd5e1;
		font-size: 0.55rem;
		letter-spacing: 0.06em;
	}

	.card-glyph {
		display: grid;
		width: 3.3rem;
		aspect-ratio: 1;
		margin: 0.15rem 0 0.1rem;
		place-items: center;
		border: 1px solid rgb(192 132 252 / 0.36);
		border-radius: 0.9rem;
		background: rgb(2 6 23 / 0.5);
		color: #e9d5ff;
		box-shadow: 0 0 28px -10px rgb(168 85 247 / 0.55);
	}

	:global(.card-dialog-subspace) .card-glyph {
		border-color: rgb(34 211 238 / 0.36);
		color: #a5f3fc;
		box-shadow: 0 0 28px -10px rgb(34 211 238 / 0.55);
	}

	:global(.card-title) {
		color: #f8fafc;
		font-size: clamp(1.55rem, 3.5vw, 2.05rem);
		font-weight: 750;
		line-height: 1;
		letter-spacing: -0.035em;
	}

	:global(.card-description) {
		color: #94a3b8;
		font-size: 0.76rem;
		line-height: 1.45;
	}

	.card-outcome {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		padding: 0.6rem 0.7rem;
		border: 1px solid rgb(148 163 184 / 0.16);
		border-radius: 0.6rem;
		background: rgb(2 6 23 / 0.55);
	}

	.outcome-label {
		color: #64748b;
		font-size: 0.5rem;
		font-weight: 700;
		letter-spacing: 0.09em;
		text-transform: uppercase;
	}

	.outcome-value {
		color: #fde68a;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.88rem;
		font-weight: 700;
		line-height: 1.3;
	}

	.card-cargo {
		display: flex;
		align-items: flex-start;
		gap: 0.4rem;
		margin: 0;
		padding: 0.55rem 0.65rem;
		border: 1px solid rgb(74 222 128 / 0.22);
		border-radius: 0.55rem;
		background: rgb(20 83 45 / 0.24);
		color: #bbf7d0;
		font-size: 0.65rem;
		line-height: 1.35;
	}

	.card-cargo :global(svg) {
		flex: none;
		margin-top: 0.06rem;
	}

	:global(.card-actions) {
		flex-direction: row;
		justify-content: flex-end;
	}

	:global(.card-continue) {
		background: linear-gradient(135deg, #a855f7, #22d3ee);
		color: #050a14;
		font-weight: 750;
		box-shadow: 0 8px 22px -10px rgb(168 85 247 / 0.8);
	}

	:global(.card-continue:hover) {
		background: linear-gradient(135deg, #c084fc, #67e8f9);
	}
</style>

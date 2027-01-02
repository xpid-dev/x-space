<script lang="ts">
	import type { GameStore } from "$lib/stores/game.svelte";
	import { cardById, effectSummary } from "$lib/engine/cards";
	import { Button } from "$lib/components/ui/button";
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from "$lib/components/ui/dialog";

	let { store }: { store: GameStore } = $props();
	// Decision dialogs are forced-open: Escape must not dismiss them.
	let open = $state(true);
	const game = $derived(store.game);
	const draw = $derived(game?.lastCardDraw ?? null);
	const card = $derived(draw ? cardById(draw.cardId) : null);
	const player = $derived(game?.players.find((p) => p.id === draw?.playerId));
	const isAnomaly = $derived(card?.deck === "anomaly");
	const debt = $derived(game?.pendingAction?.kind === "liquidation" ? game.pendingAction : null);
</script>

{#if card && draw}
	<Dialog bind:open onOpenChange={() => { open = true; }}>
		<DialogContent class="depth-dialog max-w-md" showClose={false}>
			<div class="depth-inner flex flex-col gap-4">
				<DialogHeader>
					<DialogTitle class="font-display tracking-widest" style="color: {isAnomaly ? 'var(--space-anomaly)' : 'var(--space-subspace)'}">
						{isAnomaly ? "COSMIC ANOMALY" : "SUBSPACE TRANSMISSION"}
					</DialogTitle>
					<DialogDescription>
						{player?.name} · Sector {String(player?.position ?? 0).padStart(2, "0")} · {player?.credits.toLocaleString() ?? 0} CR available
					</DialogDescription>
				</DialogHeader>
				{#key card.id}
					<div class="card-scene" data-testid="card-flip">
						<div class="card-flip-inner">
							<div class="card-face card-front">
								<p class="micro-label" style="color: {isAnomaly ? 'var(--space-anomaly)' : 'var(--space-subspace)'}">
									{isAnomaly ? "ANOMALY DISPATCH" : "TRANSMISSION"}
								</p>
								<h3 class="font-display text-2xl font-bold tracking-wide">{card.title.toUpperCase()}</h3>
								<p class="font-mono text-xs leading-5 text-muted-foreground">{card.dispatch}</p>
								<p class="effect-line font-mono text-sm font-bold tabular-nums">{effectSummary(card.effect)}</p>
								{#if card.effect.type === "keepEscapeThrusters"}
									<p class="font-mono text-[11px] text-signal-mint">KEPT IN HAND — cancels the next Black Hole trap.</p>
								{/if}
							</div>
							<div class="card-face card-back" aria-hidden="true">
								<svg width="72" height="72" viewBox="0 0 48 48" fill="none">
									{#if isAnomaly}
										<circle cx="24" cy="24" r="13" stroke="var(--space-anomaly)" stroke-width="2" />
										<path d="M24 4 L29 19 L44 24 L29 29 L24 44 L19 29 L4 24 L19 19 Z" stroke="var(--space-anomaly)" stroke-width="1.5" />
										<circle cx="24" cy="24" r="4" fill="var(--space-anomaly)" />
									{:else}
										<path d="M24 6 L36 24 L24 42 L12 24 Z" stroke="var(--space-subspace)" stroke-width="2" />
										<circle cx="24" cy="24" r="6" stroke="var(--space-subspace)" stroke-width="1.5" />
										<path d="M24 12 V18 M24 30 V36 M12 24 H18 M30 24 H36" stroke="var(--space-subspace)" stroke-width="1.5" />
									{/if}
								</svg>
								<p class="micro-label">{isAnomaly ? "ANOMALY" : "SUBSPACE"}</p>
							</div>
						</div>
					</div>
				{/key}
				{#if debt}
					<p class="font-mono text-xs text-destructive" role="alert">
						Insufficient credits — {debt.amount} CR debt queued for liquidation.
					</p>
				{/if}
				<DialogFooter>
					<Button class="min-h-11 flex-1 font-display font-bold tracking-widest" data-testid="acknowledge-card" onclick={() => store.acknowledgeCard()}>
						{debt ? "FACE LIQUIDATION" : "ACKNOWLEDGE"}
					</Button>
				</DialogFooter>
			</div>
		</DialogContent>
	</Dialog>
{/if}

<style>
	.micro-label {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.16em;
		text-transform: uppercase;
	}
	.card-scene {
		perspective: 1200px;
	}
	.card-flip-inner {
		position: relative;
		min-height: 168px;
		transform-style: preserve-3d;
		animation: card-flip 620ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
	}
	@keyframes card-flip {
		from {
			transform: rotateY(180deg);
		}
		to {
			transform: rotateY(0deg);
		}
	}
	.card-face {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 8px;
		padding: 16px;
		text-align: center;
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		background: var(--surface-elevated);
		backface-visibility: hidden;
		overflow: hidden;
	}
	.card-front {
		transform: rotateY(0deg);
	}
	.card-front::after {
		content: "";
		position: absolute;
		inset: -40%;
		background: linear-gradient(115deg, transparent 42%, rgba(233, 238, 251, 0.14) 50%, transparent 58%);
		animation: sheen 620ms ease-out both;
		pointer-events: none;
	}
	@keyframes sheen {
		from {
			transform: translateX(-60%);
		}
		to {
			transform: translateX(60%);
		}
	}
	.card-back {
		transform: rotateY(180deg);
		background: repeating-linear-gradient(45deg, var(--surface-elevated) 0 10px, var(--card) 10px 20px);
	}
	.effect-line {
		color: var(--signal-ion);
	}
	@media (prefers-reduced-motion: reduce) {
		.card-flip-inner,
		.card-front::after {
			animation: none;
		}
	}
</style>

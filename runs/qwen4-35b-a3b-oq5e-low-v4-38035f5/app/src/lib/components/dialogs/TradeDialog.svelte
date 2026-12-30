<script lang="ts">
	/**
	 * Trade verdict dialog (docs/8 §2) — the human recipient's review surface for a
	 * pending offer filed from the Trade Composer. AI recipients never see this: the
	 * engine evaluates their proposals synchronously (accept/decline fires SFX + log
	 * through the store). Mandatory decision: Escape / outside-click never dismiss.
	 */
	import { Button } from '$lib/components/ui/button';
	import { Dialog, DialogContent } from '$lib/components/ui/dialog';
	import { spaceAt } from '$lib/engine/board';
	import { game } from '$lib/stores/game.svelte';
	import { countThrusters } from '$lib/engine/trading';
	import type { TradeOffer } from '$lib/engine/types';

	let open = $state(false);

	// Open for a pending offer whose recipient is a human commander (AI recipients are
	// resolved the instant the offer is filed — a pending AI session can't linger).
	$effect(() => {
		const state = game.state;
		const trade = state?.trade ?? null;
		open =
			state !== null &&
			state.winnerId === null &&
			trade !== null &&
			!game.ai.aiActive &&
			game.aiSeatConfigs[trade.offer.toId]?.controller !== 'ai';
	});

	// NOTE: never name this derived `state` — svelte2tsx collides it with the $state rune.
	const match = $derived(game.state);
	const offer = $derived(match?.trade?.offer ?? null);
	const proposer = $derived(offer ? (match?.players[offer.fromId] ?? null) : null);
	const recipient = $derived(offer ? (match?.players[offer.toId] ?? null) : null);

	function legLabels(leg: TradeOffer['from']): string[] {
		return leg.spaceIndices.map((index) => spaceAt(index).name);
	}

	const gives = $derived(offer ? legLabels(offer.from) : []);
	const gets = $derived(offer ? legLabels(offer.to) : []);

	function preventDismiss(event: Event): void {
		event.preventDefault();
	}
</script>

<Dialog bind:open>
	{#if match && offer && proposer && recipient}
		<DialogContent
			class="od-dialog w-[min(92vw,460px)] gap-3 p-[clamp(14px,3vw,22px)]"
			showClose={false}
			onEscapeKeydown={preventDismiss}
			onInteractOutside={preventDismiss}
			data-testid="trade-dialog"
		>
			<header class="dlg-head">
				<span class="dlg-kind">TRADE OFFER</span>
				<h2 class="dlg-title" data-testid="trade-proposer">
					{proposer.name} → {recipient.name}
				</h2>
				<span class="dlg-accent" style:--accent="var(--signal-mint)"></span>
			</header>
			<p class="dlg-copy">
				{proposer.name} proposes a direct asset exchange. Review the legs, then accept or decline —
				declining costs nothing.
			</p>

			<div class="legs">
				<section class="leg" data-testid="trade-leg-gives">
					<h3 class="leg-title">GIVES</h3>
					<ul class="leg-list">
						{#if offer.from.credits > 0}
							<li class="leg-item" data-testid="trade-gives-credits">
								{offer.from.credits} CR
							</li>
						{/if}
						{#each gives as name (name)}
							<li class="leg-item">{name}</li>
						{/each}
						{#if offer.from.thrusters > 0}
							<li class="leg-item" data-testid="trade-gives-thrusters">
								{offer.from.thrusters}× Escape Thrusters
							</li>
						{/if}
						{#if offer.from.credits === 0 && gives.length === 0 && offer.from.thrusters === 0}
							<li class="leg-item leg-empty">nothing</li>
						{/if}
					</ul>
				</section>
				<section class="leg" data-testid="trade-leg-gets">
					<h3 class="leg-title">RECEIVES</h3>
					<ul class="leg-list">
						{#if offer.to.credits > 0}
							<li class="leg-item" data-testid="trade-gets-credits">
								{offer.to.credits} CR
							</li>
						{/if}
						{#each gets as name (name)}
							<li class="leg-item">{name}</li>
						{/each}
						{#if offer.to.thrusters > 0}
							<li class="leg-item" data-testid="trade-gets-thrusters">
								{offer.to.thrusters}× Escape Thrusters
							</li>
						{/if}
						{#if offer.to.credits === 0 && gets.length === 0 && offer.to.thrusters === 0}
							<li class="leg-item leg-empty">nothing</li>
						{/if}
					</ul>
				</section>
			</div>

			<div class="dlg-stats font-mono">
				<span class="stat">
					<span class="stat-label">PROPOSER</span>{proposer.credits} CR
				</span>
				<span class="stat">
					<span class="stat-label">YOUR CREDITS</span>{recipient.credits} CR
				</span>
				<span class="stat">
					<span class="stat-label">THRUSTERS HELD</span>{countThrusters(recipient)}
				</span>
			</div>

			<footer class="dlg-actions">
				<Button
					variant="outline"
					class="min-h-11 flex-1 tracking-[0.12em]"
					data-testid="trade-decline"
					onclick={() => game.m7.declineTrade()}
				>
					DECLINE
				</Button>
				<Button
					class="min-h-11 flex-1 font-bold tracking-[0.12em] shadow-[0_0_16px_rgba(94,232,168,0.3)]"
					data-testid="trade-accept"
					onclick={() => game.m7.acceptTrade()}
				>
					ACCEPT EXCHANGE
				</Button>
			</footer>
		</DialogContent>
	{/if}
</Dialog>

<style>
	.dlg-head {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-right: 18px;
	}

	.dlg-kind {
		font-family: var(--font-mono);
		font-size: clamp(9px, 2.2vw, 11px);
		letter-spacing: 0.3em;
		color: var(--signal-mint);
	}

	.dlg-title {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(17px, 4.4vw, 24px);
		letter-spacing: 0.05em;
		color: var(--foreground);
		line-height: 1.1;
	}

	.dlg-accent {
		display: block;
		height: 2px;
		margin-top: 6px;
		background: linear-gradient(90deg, var(--accent, var(--signal-ion)), transparent 85%);
	}

	.dlg-copy {
		margin: 0;
		font-size: clamp(11px, 2.8vw, 13px);
		line-height: 1.45;
		color: var(--muted-foreground);
	}

	.legs {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}

	@media (max-width: 420px) {
		.legs {
			grid-template-columns: 1fr;
		}
	}

	.leg {
		padding: 8px;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
		background: rgba(16, 25, 43, 0.55);
	}

	.leg-title {
		margin: 0 0 4px;
		font-family: var(--font-mono);
		font-size: clamp(9px, 2.2vw, 11px);
		letter-spacing: 0.2em;
		color: var(--micro-foreground);
	}

	.leg-list {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.leg-item {
		font-size: clamp(11px, 2.6vw, 13px);
		color: var(--foreground);
		overflow-wrap: anywhere;
	}

	.leg-empty {
		color: var(--micro-foreground);
		font-style: italic;
	}

	.dlg-stats {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}

	.stat {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 4px 8px;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
		background: rgba(16, 25, 43, 0.7);
		font-size: clamp(10px, 2.5vw, 12px);
		font-weight: 600;
		color: var(--foreground);
	}

	.stat-label {
		font-size: 0.82em;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}

	.dlg-actions {
		display: flex;
		gap: 8px;
		margin-top: 2px;
	}
</style>
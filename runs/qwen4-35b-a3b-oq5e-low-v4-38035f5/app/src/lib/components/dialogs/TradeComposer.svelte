<script lang="ts">
	/**
	 * Trade Composer (docs/8 §2) — the proposer's drafting surface, opened from the
	 * Command Deck before rolling (human bridge only). Draft state is view-only; the
	 * filed offer lives in the engine (`state.trade`) so it survives reloads. Drafts
	 * validate through the engine's own helper, so Submit is never a dead end.
	 */
	import { Button } from '$lib/components/ui/button';
	import { Dialog, DialogContent } from '$lib/components/ui/dialog';
	import { spaceAt } from '$lib/engine/board';
	import { countThrusters, describeTradeRejection } from '$lib/engine/trading';
	import { game } from '$lib/stores/game.svelte';
	import { tradeDraft } from '$lib/stores/trade-draft.svelte';
	import { cn } from '$lib/utils';
	import type { TradeOffer } from '$lib/engine/types';

	// Controlled by the store: outside-click/Escape are prevented, so the composer's
	// open state lives entirely in m7Commands (one-way prop — no bind needed).
	const open = $derived(game.m7.tradeComposerOpen);

	// NOTE: never name this derived `state` — svelte2tsx collides it with the $state rune.
	const match = $derived(game.state);
	const proposer = $derived(match?.players[match.currentPlayerIndex] ?? null);

	const counterparties = $derived.by(() => {
		const state = game.state;
		if (!state || !proposer) {
			return [];
		}
		return state.players.filter((player) => !player.bankrupt && player.id !== proposer.id);
	});

	// ——— Draft (view-only; reset whenever the composer opens) ———
	// The mutable draft fields live in ./trade-draft (M8 decomposition); this
	// component keeps the reactive derivations and the engine validation verdict.
	const toId = $derived(tradeDraft.toId);

	/** Selected counterparty (null until chosen / when their seat vanishes). */
	const counterparty = $derived.by(() => {
		const state = game.state;
		return toId === null || !state ? null : (state.players[toId] ?? null);
	});

	$effect(() => {
		if (game.m7.tradeComposerOpen) {
			tradeDraft.reset(counterparties[0]?.id ?? null);
		}
	});

	function chooseCounterparty(id: number): void {
		tradeDraft.chooseCounterparty(game.state, id);
	}

	function tradableIndices(playerId: number): number[] {
		return tradeDraft.tradableIndices(game.state, playerId);
	}

	function toggleSector(leg: 'from' | 'to', index: number): void {
		tradeDraft.toggleSector(leg, index);
	}

	const draftOffer = $derived.by((): TradeOffer | null => {
		const state = game.state;
		if (!state || !proposer || toId === null) {
			return null;
		}
		return tradeDraft.buildOffer(proposer.id);
	});

	const hasContent = $derived(tradeDraft.hasContent(draftOffer));

	// The engine's own validator — UI disabled states never drift from engine rules.
	const rejection = $derived.by(() => {
		const state = game.state;
		const offer = draftOffer;
		if (!state || !offer || !hasContent) {
			return hasContent ? 'Draft an exchange first' : null;
		}
		return describeTradeRejection(state, offer);
	});
	const canSubmit = $derived(rejection === null && draftOffer !== null);

	function preventDismiss(event: Event): void {
		event.preventDefault();
	}

	function submit(): void {
		if (canSubmit && draftOffer !== null) {
			game.m7.submitTrade(draftOffer);
		}
	}
</script>

<Dialog {open}>
	{#if match && proposer}
		<DialogContent
			class="od-dialog w-[min(94vw,520px)] gap-3 p-[clamp(14px,3vw,22px)]"
			showClose={false}
			onEscapeKeydown={preventDismiss}
			onInteractOutside={preventDismiss}
			data-testid="trade-composer"
		>
			<header class="dlg-head">
				<span class="dlg-kind">TRADE COMMISSION</span>
				<h2 class="dlg-title">Direct Asset Exchange</h2>
				<span class="dlg-accent" style:--accent="var(--signal-mint)"></span>
			</header>
			<p class="dlg-copy">
				Propose credits, un-upgraded sectors, or Escape Thrusters. The counterparty reviews
				your draft before rolling resumes.
			</p>

			<div class="counterparties" role="group" aria-label="Choose counterparty">
				{#each counterparties as player (player.id)}
					<Button
						variant="outline"
						size="sm"
						class={cn(
							'min-h-11 flex-1 px-2 tracking-[0.08em]',
							toId === player.id && 'counterparty-selected',
						)}
						aria-pressed={toId === player.id}
						data-testid={`trade-counterparty-${player.id}`}
						onclick={() => chooseCounterparty(player.id)}
					>
						{player.name}
					</Button>
				{/each}
			</div>

			{#if toId !== null}
				<div class="legs">
					<section class="leg">
						<h3 class="leg-title">YOU GIVE</h3>
						<label class="field">
							<span class="field-label font-mono">CREDITS</span>
							<input
								class="field-input font-mono"
								type="number"
								inputmode="numeric"
								min="0"
								max={proposer.credits}
								bind:value={tradeDraft.fromCredits}
								data-testid="composer-from-credits"
							/>
						</label>
						{#if countThrusters(proposer) > 0}
							<label class="field">
								<span class="field-label font-mono">THRUSTERS (0–{countThrusters(proposer)})</span>
								<input
									class="field-input font-mono"
									type="number"
									inputmode="numeric"
									min="0"
									max={countThrusters(proposer)}
									bind:value={tradeDraft.fromThrusters}
									data-testid="composer-from-thrusters"
								/>
							</label>
						{/if}
						{#if tradableIndices(proposer.id).length > 0}
							<span class="field-label font-mono">SECTORS</span>
							<div class="sector-grid">
								{#each tradableIndices(proposer.id) as index (index)}
									{@const space = spaceAt(index)}
									<Button
										variant="outline"
										size="sm"
										class={cn(
											'min-h-9 px-2 text-[10px] tracking-[0.06em]',
											tradeDraft.fromSectors.includes(index) && 'sector-selected',
										)}
										aria-pressed={tradeDraft.fromSectors.includes(index)}
										data-testid={`composer-from-sector-${index}`}
										onclick={() => toggleSector('from', index)}
									>
										{space.shortName}
									</Button>
								{/each}
							</div>
						{:else}
							<p class="leg-empty">No tradable sectors — upgraded or mortgaged holdings don't move.</p>
						{/if}
					</section>

					<section class="leg">
						{#if counterparty}
							<h3 class="leg-title">{counterparty.name} GIVES</h3>
							<label class="field">
								<span class="field-label font-mono">CREDITS</span>
								<input
									class="field-input font-mono"
									type="number"
									inputmode="numeric"
									min="0"
									max={counterparty.credits}
									bind:value={tradeDraft.toCredits}
									data-testid="composer-to-credits"
								/>
							</label>
							{#if countThrusters(counterparty) > 0}
								<label class="field">
									<span class="field-label font-mono">THRUSTERS (0–{countThrusters(counterparty)})</span>
									<input
										class="field-input font-mono"
										type="number"
										inputmode="numeric"
										min="0"
										max={countThrusters(counterparty)}
										bind:value={tradeDraft.toThrusters}
										data-testid="composer-to-thrusters"
									/>
								</label>
							{/if}
							{#if tradableIndices(toId).length > 0}
								<span class="field-label font-mono">SECTORS</span>
								<div class="sector-grid">
									{#each tradableIndices(toId) as index (index)}
										{@const space = spaceAt(index)}
										<Button
											variant="outline"
											size="sm"
											class={cn(
												'min-h-9 px-2 text-[10px] tracking-[0.06em]',
												tradeDraft.toSectors.includes(index) && 'sector-selected',
											)}
											aria-pressed={tradeDraft.toSectors.includes(index)}
											data-testid={`composer-to-sector-${index}`}
											onclick={() => toggleSector('to', index)}
										>
											{space.shortName}
										</Button>
									{/each}
								</div>
							{:else}
								<p class="leg-empty">They hold no tradable sectors.</p>
							{/if}
						{/if}
					</section>
				</div>
			{/if}

			{#if rejection !== null}
				<p class="dlg-copy dlg-warn" data-testid="composer-rejection">{rejection}</p>
			{/if}

			<footer class="dlg-actions">
				<Button
					variant="outline"
					class="min-h-11 flex-1 tracking-[0.12em]"
					data-testid="composer-cancel"
					onclick={() => game.m7.closeTradeComposer()}
				>
					CANCEL
				</Button>
				<Button
					class="min-h-11 flex-1 font-bold tracking-[0.12em] shadow-[0_0_16px_rgba(94,232,168,0.3)]"
					disabled={!canSubmit}
					data-testid="composer-submit"
					onclick={submit}
				>
					FILE OFFER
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

	.dlg-warn {
		color: var(--signal-amber);
	}

	.counterparties {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.legs {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}

	@media (max-width: 460px) {
		.legs {
			grid-template-columns: 1fr;
		}
	}

	.leg {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 8px;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
		background: rgba(16, 25, 43, 0.55);
	}

	.leg-title {
		margin: 0;
		font-family: var(--font-mono);
		font-size: clamp(9px, 2.2vw, 11px);
		letter-spacing: 0.16em;
		color: var(--micro-foreground);
	}

	.leg-empty {
		margin: 0;
		font-size: clamp(10px, 2.4vw, 11px);
		color: var(--micro-foreground);
		font-style: italic;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.field-label {
		font-size: clamp(9px, 2.2vw, 10px);
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}

	.field-input {
		min-height: 44px;
		padding: 4px 8px;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
		background: rgba(16, 25, 43, 0.7);
		color: var(--foreground);
		font-size: clamp(12px, 2.8vw, 14px);
	}

	.field-input:focus-visible {
		outline: 2px solid var(--signal-ion);
		outline-offset: 1px;
	}

	.sector-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}

	.dlg-actions {
		display: flex;
		gap: 8px;
		margin-top: 2px;
	}
</style>
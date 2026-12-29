<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { spaceAt } from "$lib/engine/game";
	import type { GalaxySpace, Ownership, PropertySpace, TradeOffer } from "$lib/engine/types";
	import { game } from "$lib/stores/game.svelte";
	import { trade, thrustersHeldBy, type TradeEvaluation } from "$lib/stores/trade.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	const nameOf = (id: string): string =>
		game.state?.players.find((p) => p.id === id)?.name ?? id;

	/** One side of an offer, rendered as plain lines. */
	interface OfferView {
		readonly fromName: string;
		readonly toName: string;
		readonly giveFrom: readonly string[];
		readonly giveTo: readonly string[];
	}

	function offerView(offer: TradeOffer): OfferView {
		const lines = (ids: readonly number[]): string[] =>
			ids.map((index) => {
				const space = spaceAt(index);
				return `${space.name} (${space.kind === "galaxy" ? "warp gate" : "planet"})`;
			});
		const giveFrom: string[] = [];
		const giveTo: string[] = [];
		if (offer.creditsFrom > 0) giveFrom.push(`${offer.creditsFrom} cr`);
		if (offer.creditsTo > 0) giveTo.push(`${offer.creditsTo} cr`);
		giveFrom.push(...lines(offer.spacesFrom));
		giveTo.push(...lines(offer.spacesTo));
		if (offer.thrustersFrom > 0) giveFrom.push(`${offer.thrustersFrom} × Escape Thrusters`);
		if (offer.thrustersTo > 0) giveTo.push(`${offer.thrustersTo} × Escape Thrusters`);
		return {
			fromName: nameOf(offer.fromId),
			toName: nameOf(offer.toId),
			giveFrom,
			giveTo,
		};
	}

	// Snapshot payloads keep the panels populated through their exit transitions.
	let offerShown = $state<OfferView | null>(null);
	let evalShown = $state<TradeEvaluation | null>(null);
	let composerVisible = $state(false);

	$effect.pre(() => {
		const offer = game.trade;
		if (offer) offerShown = offerView(offer);
		if (trade.evaluation) evalShown = trade.evaluation;
		if (trade.proposing) composerVisible = true;
	});

	const gameState = $derived(game.state);
	const me = $derived(game.active);
	const recipient = $derived(
		gameState && trade.recipientId
			? (gameState.players.find((p) => p.id === trade.recipientId) ?? null)
			: null,
	);

	/** Tradeable estate rows for one player: upgraded worlds render locked. */
	interface EstateRow {
		readonly index: number;
		readonly own: Ownership;
		readonly space: PropertySpace | GalaxySpace;
		readonly tradable: boolean;
	}

	function estatesOf(playerId: string | undefined): readonly EstateRow[] {
		if (!game.state || !playerId) return [];
		const rows: EstateRow[] = [];
		for (const [key, own] of Object.entries(game.state.ownership)) {
			if (own.ownerId !== playerId) continue;
			const space = spaceAt(Number(key));
			if (space.kind !== "property" && space.kind !== "galaxy") continue;
			rows.push({
				index: Number(key),
				own,
				space,
				tradable: own.outposts === 0 && !own.starbase,
			});
		}
		return rows.sort((a, b) => a.index - b.index);
	}

	const myEstates = $derived(estatesOf(me?.id));
	const theirEstates = $derived(estatesOf(recipient?.id));
	const myThrusters = $derived(thrustersHeldBy(me?.id ?? ""));
	const theirThrusters = $derived(thrustersHeldBy(recipient?.id ?? ""));
</script>

<!-- Verdict dialog: AI evaluation result or a declined offer. -->
{#if evalShown}
	<ActionDialog
		open={trade.evaluation !== null}
		title={evalShown.accepted ? "Trade Accepted" : "Trade Declined"}
		testId="trade-result-dialog"
		onDismiss={() => trade.closeEvaluation()}
		dismissible
	>
		<div class="dialog-body">
			<p class="trade-eval-text" data-testid="trade-result-text">{evalShown.text}</p>
			<div class="dialog-actions-row">
				<Button
					class="dialog-btn dialog-btn--grow"
					data-testid="trade-result-close"
					onclick={() => trade.closeEvaluation()}
				>
					Continue
				</Button>
			</div>
		</div>
	</ActionDialog>
{/if}

<!-- Review dialog: the recipient accepts, declines, or the proposer withdraws. -->
{#if offerShown}
	<ActionDialog
		open={game.trade !== null}
		title="Trade Offer"
		description={`${offerShown.fromName} proposes a trade to ${offerShown.toName}.`}
		testId="trade-dialog"
	>
		<div class="dialog-body">
			<div class="trade-review">
				<div class="trade-review-col">
					<h4 class="trade-review-title">{offerShown.fromName} gives</h4>
					<ul class="trade-review-list">
						{#each offerShown.giveFrom as line (line)}
							<li>{line}</li>
						{/each}
					</ul>
				</div>
				<div class="trade-review-col">
					<h4 class="trade-review-title">{offerShown.toName} gives</h4>
					<ul class="trade-review-list">
						{#each offerShown.giveTo as line (line)}
							<li>{line}</li>
						{/each}
					</ul>
				</div>
			</div>
			<div class="dialog-actions-row">
				<Button
					class="dialog-btn dialog-btn--grow"
					data-testid="trade-accept"
					onclick={() => trade.respond(true)}
				>
					Accept
				</Button>
				<Button
					class="dialog-btn dialog-btn--grow"
					variant="outline"
					data-testid="trade-decline"
					onclick={() => trade.respond(false)}
				>
					Decline
				</Button>
			</div>
			<Button
				variant="ghost"
				class="trade-withdraw"
				data-testid="trade-withdraw"
				onclick={() => trade.withdraw()}
			>
				Withdraw offer
			</Button>
		</div>
	</ActionDialog>
{/if}

<!-- Composer: the active human pilot builds the offer. -->
{#if composerVisible}
	<ActionDialog
		open={trade.proposing}
		title="Propose a Trade"
		description="Credits, un-upgraded worlds, and Escape Thrusters — any combination. Upgraded planets need their structures sold first."
		testId="trade-compose-dialog"
		onDismiss={() => trade.closeProposal()}
		dismissible
	>
		<div class="dialog-body trade-compose">
			{#if gameState && me && recipient}
				<div class="trade-recipient-row" role="group" aria-label="Trade with">
					{#each gameState.players.filter((p) => !p.bankrupt && p.id !== me.id) as other (other.id)}
						<Button
							variant={trade.recipientId === other.id ? "default" : "outline"}
							class="trade-recipient"
							data-testid={`trade-recipient-${other.id}`}
							onclick={() => trade.setRecipient(other.id)}
						>
							{other.name}
						</Button>
					{/each}
				</div>

				<div class="trade-columns">
					<fieldset class="trade-side">
						<legend class="trade-side-title">You give</legend>
						<label class="trade-field-label" for="trade-credits-from">Credits</label>
						<input
							id="trade-credits-from"
							class="trade-amount"
							type="number"
							data-testid="trade-credits-from"
							min="0"
							max={me.credits}
							step="1"
							value={trade.creditsFrom}
							oninput={(e) => trade.setCreditsFrom(Number(e.currentTarget.value))}
						/>
						<span class="trade-field-label">Estates</span>
						<ul class="trade-estates">
							{#each myEstates as row (row.index)}
								<li class="trade-estate" class:trade-estate--locked={!row.tradable}>
									<label>
										<input
											type="checkbox"
											data-testid={`trade-space-from-${row.index}`}
											disabled={!row.tradable}
											checked={trade.spacesFrom.includes(row.index)}
											onchange={() => trade.toggleSpaceFrom(row.index)}
										/>
										<span class="trade-estate-name">{row.space.name}</span>
										<span class="trade-estate-note">
											{!row.tradable
												? "upgraded — not tradable"
												: row.own.mortgaged
													? "mortgaged"
													: `${row.space.price} cr`}
										</span>
									</label>
								</li>
							{/each}
							{#if myEstates.length === 0}
								<li class="trade-estate-empty">No un-upgraded estates.</li>
							{/if}
						</ul>
						<label class="trade-field-label" for="trade-thrusters-from">Escape Thrusters</label>
						<div class="trade-stepper">
							<Button
								variant="outline"
								class="trade-step"
								aria-label="Fewer thrusters"
								onclick={() => trade.setThrustersFrom(trade.thrustersFrom - 1)}
							>
								−
							</Button>
							<span class="trade-step-value tabular-nums" data-testid="trade-thrusters-from">
								{trade.thrustersFrom} / {myThrusters}
							</span>
							<Button
								variant="outline"
								class="trade-step"
								aria-label="More thrusters"
								disabled={trade.thrustersFrom >= myThrusters}
								onclick={() => trade.setThrustersFrom(trade.thrustersFrom + 1)}
							>
								+
							</Button>
						</div>
					</fieldset>

					<fieldset class="trade-side">
						<legend class="trade-side-title">{recipient.name} gives</legend>
						<label class="trade-field-label" for="trade-credits-to">Credits</label>
						<input
							id="trade-credits-to"
							class="trade-amount"
							type="number"
							data-testid="trade-credits-to"
							min="0"
							max={recipient.credits}
							step="1"
							value={trade.creditsTo}
							oninput={(e) => trade.setCreditsTo(Number(e.currentTarget.value))}
						/>
						<span class="trade-field-label">Estates</span>
						<ul class="trade-estates">
							{#each theirEstates as row (row.index)}
								<li class="trade-estate" class:trade-estate--locked={!row.tradable}>
									<label>
										<input
											type="checkbox"
											data-testid={`trade-space-to-${row.index}`}
											disabled={!row.tradable}
											checked={trade.spacesTo.includes(row.index)}
											onchange={() => trade.toggleSpaceTo(row.index)}
										/>
										<span class="trade-estate-name">{row.space.name}</span>
										<span class="trade-estate-note">
											{!row.tradable
												? "upgraded — not tradable"
												: row.own.mortgaged
													? "mortgaged"
													: `${row.space.price} cr`}
										</span>
									</label>
								</li>
							{/each}
							{#if theirEstates.length === 0}
								<li class="trade-estate-empty">No un-upgraded estates.</li>
							{/if}
						</ul>
						<label class="trade-field-label" for="trade-thrusters-to">Escape Thrusters</label>
						<div class="trade-stepper">
							<Button
								variant="outline"
								class="trade-step"
								aria-label="Fewer thrusters"
								onclick={() => trade.setThrustersTo(trade.thrustersTo - 1)}
							>
								−
							</Button>
							<span class="trade-step-value tabular-nums" data-testid="trade-thrusters-to">
								{trade.thrustersTo} / {theirThrusters}
							</span>
							<Button
								variant="outline"
								class="trade-step"
								aria-label="More thrusters"
								disabled={trade.thrustersTo >= theirThrusters}
								onclick={() => trade.setThrustersTo(trade.thrustersTo + 1)}
							>
								+
							</Button>
						</div>
					</fieldset>
				</div>

				{#if trade.composerError}
					<p class="dialog-hint trade-error" data-testid="trade-error">{trade.composerError}</p>
				{/if}
				<div class="dialog-actions-row">
					<Button
						class="dialog-btn dialog-btn--grow"
						data-testid="trade-submit"
						disabled={trade.draftIsEmpty}
						onclick={() => trade.submit()}
					>
						Send Offer
					</Button>
					<Button
						class="dialog-btn dialog-btn--grow"
						variant="outline"
						onclick={() => trade.closeProposal()}
					>
						Cancel
					</Button>
				</div>
			{/if}
		</div>
	</ActionDialog>
{/if}
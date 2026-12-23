<script lang="ts">
	import { BOARD } from "$lib/engine/board";
	import { describeOffer, tradeableHoldings } from "$lib/engine/trade";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "$lib/components/ui/button";
	import { Badge } from "$lib/components/ui/badge";
	import { shipIcon } from "$lib/components/board/visuals";
	import ActionDialog from "./ActionDialog.svelte";

	const game = $derived(gameStore.game);
	const mode = $derived(gameStore.tradeDialog);
	const pending = $derived(gameStore.pendingTrade);
	// Review is only "open" while an offer actually awaits an answer.
	const open = $derived(mode === "compose" || (mode === "review" && pending !== null));

	const active = $derived(game ? game.players[game.currentPlayerIndex] : null);
	const rivals = $derived(
		game && active ? game.players.filter((p) => p.id !== active.id && !p.isEliminated) : [],
	);

	// ---------- compose draft ----------
	// The composer mutates a local draft; TradeAssets itself is readonly, so the
	// offer is copied out (with fresh arrays) only when it is submitted.
	interface DraftAssets {
		credits: number;
		planetIndexes: number[];
		galaxyIndexes: number[];
		thrusters: number;
	}
	function emptyDraft(): DraftAssets {
		return { credits: 0, planetIndexes: [], galaxyIndexes: [], thrusters: 0 };
	}

	let targetId = $state<number | null>(null);
	let draft = $state<{ from: DraftAssets; to: DraftAssets }>({
		from: emptyDraft(),
		to: emptyDraft(),
	});
	// Reset the draft each time the composer opens (a fresh blank offer).
	let lastMode: string | null = null;
	$effect(() => {
		if (mode === "compose" && lastMode !== "compose") {
			targetId = rivals[0]?.id ?? null;
			draft = { from: emptyDraft(), to: emptyDraft() };
		}
		lastMode = mode;
	});

	const target = $derived(rivals.find((r) => r.id === targetId) ?? null);
	const activeHoldings = $derived(
		game && active ? tradeableHoldings(game, active.id) : { planets: [], galaxies: [] },
	);
	const targetHoldings = $derived(
		game && target ? tradeableHoldings(game, target.id) : { planets: [], galaxies: [] },
	);

	function creditsOf(playerId: number | null | undefined): number {
		return game?.players.find((p) => p.id === playerId)?.credits ?? 0;
	}
	function thrustersOf(playerId: number | null | undefined): number {
		return game?.players.find((p) => p.id === playerId)?.heldCards.length ?? 0;
	}
	function setCredits(assets: DraftAssets, raw: string, max: number): void {
		const value = Number.parseInt(raw, 10);
		assets.credits = Number.isFinite(value) ? Math.max(0, Math.min(value, max)) : 0;
	}
	function setThrusters(assets: DraftAssets, raw: string, max: number): void {
		const value = Number.parseInt(raw, 10);
		assets.thrusters = Number.isFinite(value) ? Math.max(0, Math.min(value, max)) : 0;
	}
	function toggle(assets: DraftAssets, key: "planetIndexes" | "galaxyIndexes", index: number): void {
		const current = assets[key];
		const next = current.includes(index)
			? current.filter((i) => i !== index)
			: [...current, index];
		// Assign through an explicit branch — a union-keyed write reads as read-only.
		if (key === "planetIndexes") {
			assets.planetIndexes = next;
		} else {
			assets.galaxyIndexes = next;
		}
	}

	const offerIsEmpty = $derived(
		draft.from.credits === 0 &&
			draft.from.thrusters === 0 &&
			draft.from.planetIndexes.length === 0 &&
			draft.from.galaxyIndexes.length === 0 &&
			draft.to.credits === 0 &&
			draft.to.thrusters === 0 &&
			draft.to.planetIndexes.length === 0 &&
			draft.to.galaxyIndexes.length === 0,
	);
	const canSubmit = $derived(target !== null && !offerIsEmpty);

	function submit(): void {
		if (!canSubmit || !game || !active || targetId === null) return;
		gameStore.proposeTrade({
			fromId: active.id,
			toId: targetId,
			from: { ...draft.from, planetIndexes: [...draft.from.planetIndexes], galaxyIndexes: [...draft.from.galaxyIndexes] },
			to: { ...draft.to, planetIndexes: [...draft.to.planetIndexes], galaxyIndexes: [...draft.to.galaxyIndexes] },
			proposedTurn: game.turnCount,
		});
		gameStore.closeTradeDialog();
	}

	// ---------- review ----------
	const offerFrom = $derived(pending ? game?.players.find((p) => p.id === pending.fromId) : null);
	const offerTo = $derived(pending ? game?.players.find((p) => p.id === pending.toId) : null);

	function respond(accept: boolean): void {
		gameStore.respondToTrade(accept);
		gameStore.closeTradeDialog();
	}
</script>

<ActionDialog
	{open}
	dismissible
	ondismiss={gameStore.closeTradeDialog}
	testId="trade-dialog"
	kicker={mode === "review" ? "Trade Review" : "Propose a Trade"}
	title={mode === "review" && pending ? describeOffer(pending) : "Direct Asset Trading"}
	description={
		mode === "review"
			? "Answer the offer — accepting re-checks it against the live board."
			: "Offer credits, un-upgraded holdings, and Escape Thrusters. The rival answers from their inbox."
	}
>
	{#if mode === "compose" && game && active && target}
		<div class="m7-trade">
			<div class="m7-trade-targets" role="group" aria-label="Trade with">
				{#each rivals as rival (rival.id)}
					{@const Ship = shipIcon(rival.icon)}
					<Button
						size="sm"
						variant={rival.id === targetId ? "default" : "outline"}
						class="m7-trade-target sm-action"
						onclick={() => {
							targetId = rival.id;
						}}
						data-testid={`trade-target-${rival.id}`}
					>
						<Ship class="size-4" aria-hidden="true" />
						{rival.name}
					</Button>
				{/each}
			</div>

			<div class="m7-trade-grid">
				{#snippet side(
					label: string,
					testid: string,
					ownerId: number,
					assets: DraftAssets,
					holdings: { planets: readonly number[]; galaxies: readonly number[] },
				)}
					<div class="m7-trade-side" data-testid={testid}>
						<h4 class="m7-trade-side-label">{label}</h4>
						<label class="m7-trade-field">
							<span>Credits</span>
							<input
								type="number"
								min="0"
								max={creditsOf(ownerId)}
								step="10"
								value={assets.credits || ""}
								placeholder="0"
								oninput={(e) => setCredits(assets, e.currentTarget.value, creditsOf(ownerId))}
								data-testid={`${testid}-credits`}
							/>
						</label>
						{#if holdings.planets.length > 0 || holdings.galaxies.length > 0}
							<div class="m7-trade-holdings">
								{#each [...holdings.planets, ...holdings.galaxies] as idx (idx)}
									{@const key = BOARD[idx].kind === "galaxy" ? "galaxyIndexes" : "planetIndexes"}
									<label class="m7-trade-chip">
										<input
											type="checkbox"
											checked={assets[key].includes(idx)}
											onchange={() => toggle(assets, key, idx)}
											data-testid={`${testid}-hold-${idx}`}
										/>
										<span>{BOARD[idx].name}</span>
									</label>
								{/each}
							</div>
						{:else}
							<p class="m7-trade-empty">No tradeable holdings</p>
						{/if}
						<label class="m7-trade-field">
							<span>Thrusters</span>
							<input
								type="number"
								min="0"
								max={thrustersOf(ownerId)}
								value={assets.thrusters || ""}
								placeholder="0"
								oninput={(e) => setThrusters(assets, e.currentTarget.value, thrustersOf(ownerId))}
								data-testid={`${testid}-thrusters`}
							/>
						</label>
					</div>
				{/snippet}

				<div class="m7-trade-columns">
					<div class="m7-trade-col">
						{@render side("You give", "m7-trade-give", active.id, draft.from, activeHoldings)}
					</div>
					<div class="m7-trade-arrow" aria-hidden="true">⇄</div>
					<div class="m7-trade-col">
						{@render side("They give", "m7-trade-get", target.id, draft.to, targetHoldings)}
					</div>
				</div>
			</div>
		</div>
	{:else if mode === "review" && pending && offerFrom && offerTo}
		<div class="m7-trade-review" data-testid="trade-review">
			<div class="m7-trade-review-parties">
				<Badge variant="secondary">{offerFrom.name}</Badge>
				<span aria-hidden="true">→</span>
				<Badge variant="secondary">{offerTo.name}</Badge>
			</div>
			<p class="m7-trade-review-summary" data-testid="trade-review-summary">
				{describeOffer(pending)}
			</p>
			<p class="m7-trade-review-note">
				{offerFrom.name} hands over their side; {offerTo.name} hands over theirs. Accepting
				re-validates against the live board.
			</p>
		</div>
	{/if}

	{#snippet footer()}
		{#if mode === "compose"}
			<Button class="sm-action" disabled={!canSubmit} onclick={submit} data-testid="trade-submit">
				Submit offer
			</Button>
			<Button variant="outline" class="sm-action" onclick={gameStore.closeTradeDialog}>
				Cancel
			</Button>
		{:else if mode === "review" && pending}
			<Button class="sm-action" onclick={() => respond(true)} data-testid="trade-accept">
				Accept
			</Button>
			<Button
				variant="destructive"
				class="sm-action"
				onclick={() => respond(false)}
				data-testid="trade-decline"
			>
				Decline
			</Button>
		{/if}
	{/snippet}
</ActionDialog>
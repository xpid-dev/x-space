<script lang="ts">
	/**
	 * Milestone 2 action dialogs — Buy/Pass, Upgrade, Liquidation, Victory.
	 *
	 * All dialogs share one motion language (overlay fade + panel rise, instant
	 * under prefers-reduced-motion via the global CSS guard) and one visual
	 * language. They are driven entirely by the settled engine state; the engine
	 * stays pure and synchronous.
	 */
	import { Dialog as DialogPrimitive } from "bits-ui";
	import {
		Antenna,
		Building2,
		Coins,
		Crown,
		LockKeyhole,
		Rocket,
		Skull,
		Sparkles,
		Star,
		TrendingDown,
		Trophy,
		Wallet,
		HandCoins,
		Shield,
		Swords,
		Zap,
	} from "@lucide/svelte";
	import { SPACES } from "$lib/engine/board";
	import {
		GALAXY_PRICE,
		MAX_OUTPOSTS,
		canBuildOutpost,
		canBuildStarbase,
		mortgageValue,
		outpostCost,
		outpostValue,
		purchasePrice,
		starbaseCost,
		starbaseValue,
		playerNetWorth,
	} from "$lib/engine/economy";
	import type { GameState, PropertySpace } from "$lib/engine/types";
	import { game } from "$lib/stores/game-store.svelte";
	import { CARD_BY_ID } from "$lib/engine/cards";
	import { cardIcon } from "$lib/card-icons";
	import { playerColor } from "$lib/utils";
	import { cardFlip, victoryFanfare, playRollEvents } from "$lib/audio/sfx";

	interface Props {
		onNewMatch: () => void;
	}

	let { onNewMatch }: Props = $props();

	const state = $derived(game.state);
	const active = $derived(state ? state.players[state.currentPlayerIndex] : null);

	// ── Buy / Pass ──────────────────────────────────────────────────────────
	const pendingPurchase = $derived(state?.pendingCard ? null : (state?.pendingPurchase ?? null));
	const pendingSpace = $derived(pendingPurchase ? SPACES.find((s) => s.id === pendingPurchase.spaceId) ?? null : null);
	const pendingPrice = $derived(pendingPurchase?.price ?? 0);
	const canAffordPurchase = $derived(active && pendingPrice > 0 && active.credits >= pendingPrice);

	function buy() {
		const result = game.buySpace();
		if (result) playRollEvents(result.events);
	}
	function pass() {
		game.passSpace();
	}

	// ── Upgrade ──────────────────────────────────────────────────────────────
	const pendingUpgrade = $derived(state?.pendingCard ? null : (state?.pendingUpgrade ?? null));
	const upgradeSpace = $derived(pendingUpgrade ? SPACES.find((s) => s.id === pendingUpgrade.spaceId) : null);
	const upgradeRec = $derived(
		pendingUpgrade && state ? state.properties[pendingUpgrade.spaceId] : null,
	);
	const upgradeKind = $derived(
		upgradeSpace && upgradeRec ? (upgradeRec.starbase ? "starbase" : upgradeRec.outposts > 0 ? "outposts" : "none") : "none",
	);
	const outpostCostVal = $derived(
		upgradeSpace?.kind === "property" ? outpostCost(upgradeSpace) : 0,
	);
	const starbaseCostVal = $derived(
		upgradeSpace?.kind === "property" ? starbaseCost(upgradeSpace) : 0,
	);
	const canOutpost = $derived(
		upgradeSpace?.kind === "property" && upgradeRec && active
			? canBuildOutpost(upgradeRec) && active.credits >= outpostCostVal
			: false,
	);
	const starbaseLocked = $derived(
		upgradeSpace?.kind === "property" && upgradeRec && state
			? !canBuildStarbase(state, upgradeSpace, upgradeRec)
			: true,
	);
	const canStarbase = $derived(
		upgradeSpace?.kind === "property" && upgradeRec && state && active
			? canBuildStarbase(state, upgradeSpace, upgradeRec) && active.credits >= starbaseCostVal
			: false,
	);

	function build(kind: "outpost" | "starbase") {
		const result = game.buildUpgrade(kind);
		if (result) playRollEvents(result.events);
	}
	function continueUpgrade() {
		game.dismissUpgrade();
	}

	// ── Liquidation ──────────────────────────────────────────────────────────
	const pendingLiquidation = $derived(state?.pendingCard ? null : (state?.pendingLiquidation ?? null));
	const liquidationSpace = $derived(pendingLiquidation ? SPACES.find((s) => s.id === pendingLiquidation.spaceId) : null);
	const creditor = $derived(pendingLiquidation ? state?.players[pendingLiquidation.creditorId] : null);
	const ownedProperties = $derived(
		state && active
			? SPACES.filter((s): s is PropertySpace => s.kind === "property" && state.properties[s.id]?.ownerId === active.id)
			: [],
	);
	const ownedGalaxies = $derived(
		state && active
			? SPACES.filter((s) => s.kind === "galaxy" && state.properties[s.id]?.ownerId === active.id)
			: [],
	);

	function sell(spaceId: number, kind: "outpost" | "starbase") {
		const result = game.sellUpgrade(spaceId, kind);
		if (result) playRollEvents(result.events);
	}
	function mortgage(spaceId: number) {
		const result = game.mortgageSpace(spaceId);
		if (result) playRollEvents(result.events);
	}
	function declareBankruptcy() {
		const result = game.declareBankruptcy();
		if (result) playRollEvents(result.events);
	}

	// ── Cards ────────────────────────────────────────────────────────────────
	const pendingCard = $derived(state?.pendingCard ?? null);
	const pendingCardDef = $derived(pendingCard ? CARD_BY_ID[pendingCard.cardId] ?? null : null);

	function dismissCard() {
		game.dismissCard();
	}

	// ── Hostile Takeover ───────────────────────────────────────────────────────
	const pendingTakeover = $derived(state?.pendingCard ? null : (state?.pendingTakeover ?? null));
	const takeoverSpace = $derived(pendingTakeover ? SPACES.find((s) => s.id === pendingTakeover.spaceId) ?? null : null);
	const takeoverOwner = $derived(pendingTakeover ? state?.players[pendingTakeover.ownerId] : null);
	const canTakeover = $derived(active && pendingTakeover ? active.credits >= pendingTakeover.price : false);

	function buyTakeover() {
		const result = game.buyTakeover();
		if (result) playRollEvents(result.events);
	}
	function passTakeover() {
		game.passTakeover();
	}

	// ── Victory ──────────────────────────────────────────────────────────────
	const victory = $derived(state?.victory ?? null);

	// Dialog-mounted stingers (dialogs appear as the state settles).
	let lastCardId: string | null = null;
	$effect(() => {
		if (pendingCard?.cardId && pendingCard.cardId !== lastCardId) {
			lastCardId = pendingCard.cardId;
			cardFlip();
		}
		if (!pendingCard) lastCardId = null;
	});
	let victoryPlayed = false;
	$effect(() => {
		if (victory && !victoryPlayed) {
			victoryPlayed = true;
			victoryFanfare();
		}
		if (!victory) victoryPlayed = false;
	});
	const winner = $derived(victory ? state?.players[victory.winnerId] : null);
	const winnerNetWorth = $derived(winner && state ? playerNetWorth(state, winner.id) : null);
	const victoryCopy = $derived(
		victory?.reason === "turn-limit"
			? "The 20-round limit has expired — highest net worth takes the crown."
			: "Last ship standing — the fleet held the galaxy.",
	);

</script>

{#if pendingPurchase && pendingSpace}
	<DialogPrimitive.Root open={true} onOpenChange={() => {}}>
		<DialogPrimitive.Portal>
			<DialogPrimitive.Overlay class="action-dialog-overlay" aria-hidden="true" />
			<DialogPrimitive.Content
				class="action-dialog-content action-dialog-purchase"
				escapeKeydownBehavior="ignore"
				interactOutsideBehavior="ignore"
				preventScroll
			>
				<div class="dialog-badge" style="--badge-accent: {pendingSpace.accent};">
					{#if pendingSpace.kind === "galaxy"}
						<Sparkles class="size-4" aria-hidden="true" />
					{:else}
						<Building2 class="size-4" aria-hidden="true" />
					{/if}
					<span>{#if pendingSpace.kind === "galaxy"}Warp Gate{:else}Planet{/if}</span>
				</div>
				<h2 class="dialog-title">
					Acquire <span style="color: {pendingSpace.accent}">{pendingSpace.name}</span>?
				</h2>
				<p class="dialog-copy">
					{#if pendingSpace.kind === "galaxy"}
						A warp gate that scales rent with your fleet of galaxies — each additional galactic empire doubles the toll on rival ships.
					{:else}
						{pendingSpace.shortName} is open for business. Full color pairs automatically double base rent.
					{/if}
				</p>
				<div class="purchase-stats">
					<div class="stat">
						<Coins class="size-4 text-amber-300" aria-hidden="true" />
						<span class="stat-value">{pendingPrice}</span>
						<span class="stat-label">Credits</span>
					</div>
					<div class="stat">
						<Wallet class="size-4 text-cyan-300" aria-hidden="true" />
						<span class="stat-value">{active?.credits.toLocaleString() ?? "0"}</span>
						<span class="stat-label">Your holdings</span>
					</div>
				</div>
				<div class="dialog-actions">
					<button type="button" class="action-button action-button-ghost" onclick={pass}>Pass</button>
					<button
						type="button"
						class="action-button action-button-primary"
						disabled={!canAffordPurchase}
						onclick={buy}
					>
						{#if canAffordPurchase}
							<Rocket class="size-4" aria-hidden="true" />
							Buy for {pendingPrice} Cr
						{:else}
							<LockKeyhole class="size-4" aria-hidden="true" />
							Insufficient Funds
						{/if}
					</button>
				</div>
				{#if !canAffordPurchase}
					<p class="dialog-note">You need {(pendingPrice - (active?.credits ?? 0)).toLocaleString()} more Cr to acquire {pendingSpace.name}.</p>
				{/if}
			</DialogPrimitive.Content>
		</DialogPrimitive.Portal>
	</DialogPrimitive.Root>
{/if}

{#if pendingUpgrade && upgradeSpace && upgradeRec}
	<DialogPrimitive.Root open={true} onOpenChange={() => {}}>
		<DialogPrimitive.Portal>
			<DialogPrimitive.Overlay class="action-dialog-overlay" aria-hidden="true" />
			<DialogPrimitive.Content
				class="action-dialog-content action-dialog-upgrade"
				escapeKeydownBehavior="ignore"
				interactOutsideBehavior="ignore"
			>
				<div class="dialog-badge" style="--badge-accent: {upgradeSpace.accent};">
					<Antenna class="size-4" aria-hidden="true" />
					<span>{upgradeRec.starbase ? "Starbase" : "Upgrade"}</span>
				</div>
				<h2 class="dialog-title">
					{upgradeSpace.name} <span class="text-slate-400">· {upgradeKind === "starbase" ? "Starbase" : `${upgradeRec.outposts}/${MAX_OUTPOSTS} Outposts`}</span>
				</h2>
				<p class="dialog-copy">
					Upgrades raise rent tiers. Full color pairs automatically double base rent.
				</p>
				<div class="upgrade-options">
					{#if !upgradeRec.starbase && upgradeRec.outposts < MAX_OUTPOSTS}
						<button
							type="button"
							class="upgrade-option"
							class:upgrade-option-disabled={!canOutpost}
							disabled={!canOutpost}
							onclick={() => build("outpost")}
						>
							<span class="upgrade-option-icon"><Antenna class="size-5" aria-hidden="true" /></span>
							<span class="upgrade-option-text">
								<span class="upgrade-option-title">Build Outpost {upgradeRec.outposts + 1}</span>
								<span class="upgrade-option-sub">{upgradeRec.outposts + 1}/{MAX_OUTPOSTS} Outposts</span>
							</span>
							<span class="upgrade-option-cost">+{outpostCostVal} Cr</span>
						</button>
					{:else if !upgradeRec.starbase}
						<div class="upgrade-option upgrade-option-disabled" aria-hidden="true">
							<span class="upgrade-option-icon"><Antenna class="size-5" aria-hidden="true" /></span>
							<span class="upgrade-option-text">
								<span class="upgrade-option-title">Outposts maxed</span>
								<span class="upgrade-option-sub">3/{MAX_OUTPOSTS} built — unlock a Starbase next</span>
							</span>
						</div>
					{/if}

					{#if !upgradeRec.starbase}
						<button
							type="button"
							class="upgrade-option upgrade-option-starbase"
							class:upgrade-option-disabled={starbaseLocked || !canStarbase}
							disabled={starbaseLocked || !canStarbase}
							onclick={() => build("starbase")}
						>
							<span class="upgrade-option-icon"><Star class="size-5" aria-hidden="true" /></span>
							<span class="upgrade-option-text">
								<span class="upgrade-option-title">Build Starbase</span>
								<span class="upgrade-option-sub">
									{#if starbaseLocked}
										Needs 3 Outposts + full color pair
									{:else}
										Tier 4 · {starbaseCostVal} Cr
									{/if}
								</span>
							</span>
							<span class="upgrade-option-cost">{starbaseCostVal} Cr</span>
						</button>
					{:else}
						<div class="upgrade-option upgrade-option-starbase upgrade-option-disabled" aria-hidden="true">
							<span class="upgrade-option-icon"><Star class="size-5" aria-hidden="true" /></span>
							<span class="upgrade-option-text">
								<span class="upgrade-option-title">Starbase built</span>
								<span class="upgrade-option-sub">Tier 4 — the pinnacle of the system</span>
							</span>
						</div>
					{/if}
				</div>
				<div class="dialog-actions">
					<button type="button" class="action-button action-button-ghost" onclick={continueUpgrade}>Continue</button>
				</div>
			</DialogPrimitive.Content>
		</DialogPrimitive.Portal>
	</DialogPrimitive.Root>
{/if}

{#if pendingLiquidation && creditor}
	<DialogPrimitive.Root open={true} onOpenChange={() => {}}>
		<DialogPrimitive.Portal>
			<DialogPrimitive.Overlay class="action-dialog-overlay" aria-hidden="true" />
			<DialogPrimitive.Content
				class="action-dialog-content action-dialog-liquidation"
				escapeKeydownBehavior="ignore"
				interactOutsideBehavior="ignore"
				preventScroll
			>
				<div class="dialog-badge" style="--badge-accent: #fb7185;">
					<TrendingDown class="size-4" aria-hidden="true" />
					<span>Liquidate</span>
				</div>
				<h2 class="dialog-title">Short on credits</h2>
				<p class="dialog-copy">
					{active?.name} owes <strong style="color: {playerColor(creditor.id, creditor.color)}">{creditor.name}</strong>
					{pendingLiquidation.rentOwed.toLocaleString()} Cr
					for <strong>{liquidationSpace?.name}</strong>
					but only has {active?.credits.toLocaleString()} Cr. Sell upgrades or mortgage properties — or declare bankruptcy.
				</p>
				<div class="liquidation-status">
					<span class="liquidation-owed">{pendingLiquidation.rentOwed.toLocaleString()} Cr owed</span>
					<span class="liquidation-have">{active?.credits.toLocaleString()} Cr in hand</span>
				</div>

				{#if ownedGalaxies.length > 0}
					<div class="liquidation-row">
						<Sparkles class="size-4 text-cyan-300" aria-hidden="true" />
						<span class="liquidation-row-name">{ownedGalaxies.length} Warp Gate{ownedGalaxies.length > 1 ? "s" : ""} owned</span>
						<span class="liquidation-row-hint">Galaxies cannot be mortgaged</span>
					</div>
				{/if}

				{#each ownedProperties as space (space.id)}
					{@const rec = state?.properties[space.id]}
					{@const mp = mortgageValue(space)}
					<div class="liquidation-row" data-testid="mortgage-row-{space.id}">
						<span class="liquidation-row-name" style="color: {space.accent}">{space.shortName}</span>
						<span class="liquidation-row-sub">
							{#if rec?.starbase}
								<Star class="size-3 inline text-amber-300" aria-hidden="true" /> Starbase
							{:else if rec}
								{rec.outposts} Outpost{rec.outposts === 1 ? "" : "s"}
							{:else}
								unowned
							{/if}
						</span>
						<span class="liquidation-row-actions">
							{#if rec?.outposts && rec.outposts > 0}
								<button
									type="button"
									class="liquidation-sell"
									onclick={() => sell(space.id, "outpost")}
								>
									Sell (+{outpostValue(space)})
								</button>
							{/if}
							{#if rec?.starbase}
								<button
									type="button"
									class="liquidation-sell"
									onclick={() => sell(space.id, "starbase")}
								>
									Sell SB (+{starbaseValue(space)})
								</button>
							{/if}
							<button type="button" class="liquidation-sell liquidation-mortgage" onclick={() => mortgage(space.id)}>
								Mortgage (+{mp})
							</button>
						</span>
					</div>
				{/each}

				{#if ownedProperties.length === 0}
					<p class="liquidation-empty">No assets to sell.</p>
				{/if}

				<div class="dialog-actions dialog-actions-column">
					<p class="dialog-note liquidation-gap">
						{#if active && active.credits >= pendingLiquidation.rentOwed}
							Paid — the rent has been settled.
						{:else}
							Still short {(pendingLiquidation.rentOwed - (active?.credits ?? 0)).toLocaleString()} Cr
						{/if}
					</p>
					<button
						type="button"
						class="action-button action-button-danger"
						onclick={declareBankruptcy}
					>
						<Skull class="size-4" aria-hidden="true" />
						Declare Bankruptcy
					</button>
				</div>
			</DialogPrimitive.Content>
		</DialogPrimitive.Portal>
	</DialogPrimitive.Root>
{/if}

{#if pendingCard && pendingCardDef}
	{@const CardIcon = cardIcon(pendingCardDef.icon)}
	<DialogPrimitive.Root open={true} onOpenChange={() => {}}>
		<DialogPrimitive.Portal>
			<DialogPrimitive.Overlay class="action-dialog-overlay" aria-hidden="true" />
			<DialogPrimitive.Content
				class="action-dialog-content action-dialog-card"
				escapeKeydownBehavior="ignore"
				interactOutsideBehavior="ignore"
				preventScroll
			>
				<div class="dialog-badge" style="--badge-accent: {pendingCardDef.deck === "cosmic-anomaly" ? "#a78bfa" : "#4fd8e8"};">
					<CardIcon class="size-4" aria-hidden="true" />
					<span>{pendingCardDef.deck === "cosmic-anomaly" ? "Cosmic Anomaly" : "Subspace Transmission"}</span>
				</div>
				<h2 class="dialog-title">{pendingCardDef.title}</h2>
				<p class="dialog-copy">{pendingCardDef.summary}</p>
				{#if pendingCardDef.effect.type === "keep"}
					<div class="card-keep-note">
						<Zap class="size-4" aria-hidden="true" />
						<span>Kept in your hold — playable as a Black Hole escape.</span>
					</div>
				{/if}
				<div class="dialog-actions">
					<button type="button" class="action-button action-button-primary" onclick={dismissCard}>
						<HandCoins class="size-4" aria-hidden="true" />
						Continue
					</button>
				</div>
			</DialogPrimitive.Content>
		</DialogPrimitive.Portal>
	</DialogPrimitive.Root>
{/if}

{#if pendingTakeover && takeoverSpace}
	<DialogPrimitive.Root open={true} onOpenChange={() => {}}>
		<DialogPrimitive.Portal>
			<DialogPrimitive.Overlay class="action-dialog-overlay" aria-hidden="true" />
			<DialogPrimitive.Content
				class="action-dialog-content action-dialog-takeover"
				escapeKeydownBehavior="ignore"
				interactOutsideBehavior="ignore"
				preventScroll
			>
				<div class="dialog-badge" style="--badge-accent: #fb7185;">
					<Swords class="size-4" aria-hidden="true" />
					<span>Hostile Takeover</span>
				</div>
				<h2 class="dialog-title">
					Seize <span style="color: {takeoverSpace.accent}">{takeoverSpace.name}</span>?
				</h2>
				<p class="dialog-copy">
					{takeoverOwner?.name ?? "A rival"} holds this un-upgraded Planet. Takeover costs 2× base price and
					resets the system to a bare Planet — no outposts or starbase remain.
				</p>
				<div class="purchase-stats">
					<div class="stat">
						<Coins class="size-4 text-amber-300" aria-hidden="true" />
						<span class="stat-value">{pendingTakeover?.price.toLocaleString() ?? "0"}</span>
						<span class="stat-label">Takeover Price</span>
					</div>
					<div class="stat">
						<Wallet class="size-4 text-cyan-300" aria-hidden="true" />
						<span class="stat-value">{active?.credits.toLocaleString() ?? "0"}</span>
						<span class="stat-label">Your holdings</span>
					</div>
				</div>
				<div class="dialog-actions">
					<button type="button" class="action-button action-button-ghost" onclick={passTakeover}>
						Decline &amp; Pay Rent
					</button>
					<button
						type="button"
						class="action-button action-button-primary"
						disabled={!canTakeover}
						onclick={buyTakeover}
					>
						{#if canTakeover}
							<Swords class="size-4" aria-hidden="true" />
							Seize for {pendingTakeover?.price.toLocaleString() ?? "0"} Cr
						{:else}
							<LockKeyhole class="size-4" aria-hidden="true" />
							Insufficient Funds
						{/if}
					</button>
				</div>
				{#if !canTakeover}
					<p class="dialog-note">
						You need {((pendingTakeover?.price ?? 0) - (active?.credits ?? 0)).toLocaleString()} more Cr to takeover {takeoverSpace.shortName}.
					</p>
				{/if}
			</DialogPrimitive.Content>
		</DialogPrimitive.Portal>
	</DialogPrimitive.Root>
{/if}

{#if victory && winner}
	<DialogPrimitive.Root open={true} onOpenChange={() => {}}>
		<DialogPrimitive.Portal>
			<DialogPrimitive.Overlay class="action-dialog-overlay" aria-hidden="true" />
			<DialogPrimitive.Content
				class="action-dialog-content action-dialog-victory"
				escapeKeydownBehavior="ignore"
				interactOutsideBehavior="ignore"
			>
				<div class="victory-crown" aria-hidden="true">
					<Trophy class="size-10" />
				</div>
				<h2 class="victory-title"><span style="color: {playerColor(winner.id, winner.color)}">{winner.name}</span> wins!</h2>
				<p class="victory-copy">{victoryCopy}</p>
				<div class="victory-stats">
					{#if victory.reason === "turn-limit"}
						<div class="stat">
							<span class="stat-value">{(winnerNetWorth ?? 0).toLocaleString()}</span>
							<span class="stat-label">Net Worth</span>
						</div>
					{:else}
						<div class="stat">
							<span class="stat-value">{state?.turnNumber ?? 0}</span>
							<span class="stat-label">Turns</span>
						</div>
					{/if}
					<div class="stat">
						<span class="stat-value">{winner.credits.toLocaleString()}</span>
						<span class="stat-label">Credits</span>
					</div>
					<div class="stat">
						<span class="stat-value">{state?.players.filter((p) => !p.bankrupt).length ?? 0}</span>
						<span class="stat-label">Ships</span>
					</div>
				</div>
				<div class="dialog-actions">
					<button type="button" class="action-button action-button-primary" onclick={onNewMatch}>
						<Crown class="size-4" aria-hidden="true" />
						New Match
					</button>
				</div>
			</DialogPrimitive.Content>
		</DialogPrimitive.Portal>
	</DialogPrimitive.Root>
{/if}

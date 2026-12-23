<script lang="ts">
	import Board from "$lib/components/board/Board.svelte";
	import SetupScreen from "$lib/components/setup/SetupScreen.svelte";
	import HelpDialog from "$lib/components/hud/dialogs/HelpDialog.svelte";
	import { aiController, type AiTurnActions } from "$lib/stores/ai-controller.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { installTestSeam } from "$lib/stores/test-seam";

	// Deterministic E2E seam (view layer; the engine never sees the window).
	$effect(() => {
		installTestSeam();
	});

	// Centralized autosave trigger (M4): persistNow() reads every persisted
	// store field, so this effect re-runs after each transition — one hook,
	// every path, no per-action duplication. Client-only (ssr = false).
	$effect(() => {
		if (gameStore.game !== null) gameStore.persistNow();
	});

	// AI turn driver (M6): the store's public actions adapted 1:1 onto the
	// engine's AiAction union. The controller never imports the store (no
	// cycle); this effect feeds it settled facts on every transition, so the
	// AI paces itself through the exact same actions a human would take.
	const aiActions: AiTurnActions = {
		roll: () => gameStore.roll(),
		dismissCard: () => gameStore.dismissCard(),
		buy: () => gameStore.buy(),
		pass: () => gameStore.pass(),
		build: (tier) => gameStore.build(tier),
		declineUpgrade: () => gameStore.declineUpgrade(),
		acceptTakeover: () => gameStore.acceptTakeover(),
		declineTakeover: () => gameStore.declineTakeover(),
		payFuel: () => gameStore.payFuel(),
		endTurn: () => gameStore.finishTurn(),
		sellUpgradeAt: (index) => gameStore.sellUpgradeAt(index),
		mortgageAt: (index) => gameStore.mortgageAt(index),
		declareBankruptcy: () => gameStore.declareBankruptcy(),
		// M7 negotiation beats (the store dispatch is controller-agnostic).
		auctionBid: (amount) => gameStore.bidInAuction(amount),
		auctionDrop: () => gameStore.dropFromAuction(),
		proposeTrade: (offer) => gameStore.proposeTrade(offer),
		respondTrade: (accept) => gameStore.respondToTrade(accept),
	};

	// Re-runs on every settled store transition; the controller schedules (or
	// cancels) the single owned AI beat from the snapshot below.
	$effect(() => {
		aiController.sync(
			{
				game: gameStore.game,
				phase: gameStore.phase,
				screen: gameStore.screen,
				pendingDecision: gameStore.decision,
				pendingCard: gameStore.pendingCard,
				pendingTrade: gameStore.pendingTrade,
				proposedTo: gameStore.proposedTo,
			},
			aiActions,
		);
	});
</script>

{#key gameStore.screen}
	<div class="screen">
		{#if gameStore.screen === "setup"}
			<SetupScreen />
		{:else}
			<Board />
		{/if}
	</div>
{/key}

<!--
	The Help overlay lives outside the screen switch so it opens identically
	from the Setup screen and the board HUD (and never disrupts a turn).
-->
<HelpDialog />
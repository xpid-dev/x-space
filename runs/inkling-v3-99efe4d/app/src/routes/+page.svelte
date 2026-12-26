<script lang="ts">
	import { onMount } from "svelte";
	import { Rocket, RefreshCcw, CircleHelp } from "@lucide/svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "$lib/components/ui/button";
	import Board from "$lib/components/board/board.svelte";
	import SetupScreen from "$lib/components/setup-screen.svelte";
	import HelpScreen from "$lib/components/help-screen.svelte";
	import TurnBanner from "$lib/components/turn-banner.svelte";
	import MuteToggle from "$lib/components/mute-toggle.svelte";
	import GraphicsToggle from "$lib/components/graphics-toggle.svelte";
	import AISpeedToggle from "$lib/components/ai-speed-toggle.svelte";
	import ResumeDialog from "$lib/components/dialogs/resume-dialog.svelte";
	import { SHIP_COLORS, SHIP_ICONS } from "$lib/components/player-meta";
	import { aiController } from "$lib/stores/ai-controller.svelte";

	onMount(() => {
		gameStore.setSeedFromUrl(window.location);
		gameStore.restorePersistedSave();
	});

	// Drive AI Pilot turns whenever the match is playing. The controller
	// owns the loop; the board never opens dialogs for AI seats.
	$effect(() => {
		const phase = gameStore.phase;
		const seatKind = gameStore.activeSeatKind;
		if (phase === "playing" && seatKind === "ai") {
			aiController.start();
			return () => aiController.stop();
		}
		aiController.stop();
	});

	let helpOpen = $state(false);

	const seed = $derived(gameStore.seed);
	const phase = $derived(gameStore.phase);
	const gameState = $derived(gameStore.state);
	const activePlayer = $derived(gameState ? gameState.players[gameState.currentPlayerIndex] : null);
	const activeColor = $derived(
		activePlayer
			? (gameStore.playerColors[activePlayer.id] ?? SHIP_COLORS[activePlayer.id % SHIP_COLORS.length] ?? "#22d3ee")
			: "#22d3ee",
	);
	const activeIcon = $derived(
		activePlayer
			? (gameStore.playerIcons[activePlayer.id] ?? SHIP_ICONS[activePlayer.id % SHIP_ICONS.length])
			: "Rocket",
	);
	const bannerRound = $derived(gameState?.round ?? 1);
	// The banner re-arms every time the active player changes (and on mount).
	const bannerKey = $derived(
		gameState ? `${gameState.currentPlayerIndex}-${gameState.round}` : "none",
	);
</script>

{#if phase === "setup"}
	<SetupScreen onHelp={() => (helpOpen = true)} />
{:else}
	<div class="board-shell screen" data-testid="board-screen">
		<header class="hud-header">
			<div class="brand">
				<span class="brand-mark" aria-hidden="true"><Rocket size={16} strokeWidth={2.2} /></span>
				<div class="brand-text">
					<h1 class="brand-name">Space Monopoly</h1>
					<p class="brand-sub">Mission Control</p>
				</div>
			</div>
			<div class="header-actions">
				{#if seed !== null}
					<span class="seed-badge" data-testid="seed-badge">seed {seed}</span>
				{/if}
				<MuteToggle compact />
				<GraphicsToggle compact />
				<AISpeedToggle />
				<Button variant="secondary" size="sm" class="hud-header-btn" data-testid="help-button" onclick={() => (helpOpen = true)}>
					<CircleHelp size={13} strokeWidth={2.4} aria-hidden="true" />
					<span>Help</span>
				</Button>
				<Button variant="secondary" size="sm" class="hud-header-btn" data-testid="new-game-button" onclick={() => gameStore.reset()}>
					<RefreshCcw size={13} strokeWidth={2.4} aria-hidden="true" />
					<span>New game</span>
				</Button>
			</div>
		</header>

		{#if activePlayer}
			{#key bannerKey}
				<TurnBanner
					id={activePlayer.id}
					name={activePlayer.name}
					color={activeColor}
					icon={activeIcon}
					round={bannerRound}
				/>
			{/key}
		{/if}

		<Board />
	</div>
{/if}

<HelpScreen open={helpOpen} onClose={() => (helpOpen = false)} />
<ResumeDialog />

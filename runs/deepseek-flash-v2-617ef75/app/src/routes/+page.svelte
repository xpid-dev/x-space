<script lang="ts">
	import { flushSync } from "svelte";
	import { onMount } from "svelte";
	import { Orbit } from "@lucide/svelte";
	import { installAudioUnlock } from "$lib/audio/sfx";
	import Board from "$lib/components/board/Board.svelte";
	import SpaceBackdrop from "$lib/components/graphics/SpaceBackdrop.svelte";
	import HelpScreen from "$lib/components/help/HelpScreen.svelte";
	import AudioToggle from "$lib/components/hud/AudioToggle.svelte";
	import GraphicsToggle from "$lib/components/hud/GraphicsToggle.svelte";
	import ResumeScreen from "$lib/components/setup/ResumeScreen.svelte";
	import SetupScreen from "$lib/components/setup/SetupScreen.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { gameStore, installTestHook } from "$lib/stores/gameStore.svelte";
	import { graphicsStore } from "$lib/stores/graphicsStore.svelte";

	onMount(() => {
		const cleanupHook = installTestHook();
		const cleanupAudio = installAudioUnlock();
		const cleanupGraphics = graphicsStore.init();
		return () => {
			cleanupHook();
			cleanupAudio();
			cleanupGraphics();
		};
	});

	const game = $derived(gameStore.state);
	const saved = $derived(gameStore.savedGame);
	let helpOpen = $state(false);

	function prefersReducedMotion(): boolean {
		return (
			typeof window !== "undefined" &&
			typeof window.matchMedia === "function" &&
			window.matchMedia("(prefers-reduced-motion: reduce)").matches
		);
	}

	function transition(update: () => void): void {
		if (
			typeof document !== "undefined" &&
			typeof document.startViewTransition === "function" &&
			!prefersReducedMotion()
		) {
			document.startViewTransition(() => {
				flushSync(update);
			});
			return;
		}
		update();
	}
</script>

<svelte:head>
	<title>Space Monopoly — Sol Relay Command</title>
	<meta
		name="description"
		content="A fast-paced 2–4 player hotseat space Monopoly across a 28-sector orbital board."
	/>
</svelte:head>

<div
	class="app-shell"
	data-graphics-mode={graphicsStore.effectiveMode}
	data-reduced-motion={graphicsStore.reducedMotion ? "true" : "false"}
>
	{#if graphicsStore.isEnhanced}
		<SpaceBackdrop />
	{/if}
	<header class="app-header">
		<div class="brand">
			<span class="brand-mark" aria-hidden="true">
				<Orbit size={19} />
			</span>
			<div class="brand-copy">
				<span class="brand-title">SPACE MONOPOLY</span>
				<span class="brand-sub">SOL RELAY COMMAND</span>
			</div>
		</div>
		<div class="header-meta">
			<GraphicsToggle />
			<AudioToggle />
			<Badge variant="outline" class="header-badge">28 SECTORS</Badge>
			{#if game}
				<Badge variant="outline" class="header-badge header-badge--live">
					<span class="live-dot"></span>
					{game.winnerId !== null ? "MISSION COMPLETE" : "MISSION LIVE"}
				</Badge>
			{:else if saved}
				<Badge variant="outline" class="header-badge header-badge--saved">
					<span class="saved-dot"></span>
					AUTO-SAVE FOUND
				</Badge>
			{:else}
				<Badge variant="outline" class="header-badge">PRE-FLIGHT</Badge>
			{/if}
		</div>
	</header>

	<main class="app-main" class:app-main--setup={!game}>
		{#if game}
			<Board
				{game}
				entries={gameStore.entries}
				headline={gameStore.headline}
				headlineTone={gameStore.headlineTone}
				pendingSnapshot={gameStore.dialogPending}
				cardSnapshot={gameStore.cardSnapshot}
				onRoll={() => gameStore.roll()}
				onEndTurn={() => gameStore.endTurn()}
				onPayFuel={() => gameStore.payFuel()}
				onUseThruster={() => gameStore.useThruster()}
				onDismissCard={() => gameStore.dismissCard()}
				onBuy={() => gameStore.buy()}
				onPass={() => gameStore.pass()}
				onBuyTakeover={() => gameStore.buyTakeover()}
				onPassTakeover={() => gameStore.passTakeover()}
				onBuild={() => gameStore.buildUpgrade()}
				onSkipUpgrade={() => gameStore.skipUpgrade()}
				onSellUpgrade={(spaceIndex) => gameStore.sellUpgrade(spaceIndex)}
				onMortgage={(spaceIndex) => gameStore.mortgage(spaceIndex)}
				onPayDebt={() => gameStore.payDebt()}
				onBankrupt={() => gameStore.declareBankruptcy()}
				onNewGame={() => transition(() => gameStore.newGame())}
				onRematch={() => transition(() => gameStore.rematch())}
				onOpenHelp={() => (helpOpen = true)}
			/>
		{:else if saved}
			<ResumeScreen
				{saved}
				onResume={() => transition(() => gameStore.resumeSavedGame())}
				onStartNew={() => transition(() => gameStore.discardSavedGame())}
			/>
		{:else}
			<SetupScreen
				onStart={(config) => transition(() => gameStore.startGame(config))}
				onOpenHelp={() => (helpOpen = true)}
			/>
		{/if}
	</main>

	<HelpScreen open={helpOpen} onOpenChange={(next) => (helpOpen = next)} />
</div>

<style>
	.app-shell {
		/* Own stacking context above the CSS backdrop while keeping the fixed
		   starfield canvas (z-index: -1) behind every in-flow UI element. */
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
	}

	.app-header {
		position: relative;
		z-index: 10;
		display: flex;
		flex: none;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		height: 3.25rem;
		padding: 0 clamp(0.75rem, 2.4vw, 2rem);
		border-bottom: 1px solid rgba(148, 163, 184, 0.12);
		background: linear-gradient(180deg, rgba(7, 13, 28, 0.84), rgba(5, 10, 22, 0.52));
		backdrop-filter: blur(12px);
	}

	.app-header::after {
		content: "";
		position: absolute;
		inset: auto 0 -1px 0;
		height: 1px;
		pointer-events: none;
		background: linear-gradient(
			90deg,
			transparent,
			rgba(34, 211, 238, 0.4) 22%,
			rgba(167, 139, 250, 0.34) 62%,
			transparent
		);
		opacity: 0.65;
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		min-width: 0;
	}

	.brand-mark {
		display: grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border-radius: 0.6rem;
		border: 1px solid rgba(34, 211, 238, 0.35);
		background: linear-gradient(150deg, rgba(34, 211, 238, 0.22), rgba(9, 16, 32, 0.85));
		color: var(--primary);
		box-shadow: 0 0 18px -4px rgba(34, 211, 238, 0.65);
		flex: none;
	}

	.brand-copy {
		display: flex;
		flex-direction: column;
		line-height: 1;
		min-width: 0;
	}

	.brand-title {
		font-family: var(--font-mono);
		font-size: 0.78rem;
		font-weight: 800;
		letter-spacing: 0.14em;
		color: var(--foreground);
		white-space: nowrap;
	}

	.brand-sub {
		margin-top: 0.2rem;
		font-family: var(--font-mono);
		font-size: 0.48rem;
		font-weight: 600;
		letter-spacing: 0.2em;
		color: var(--muted-foreground);
		white-space: nowrap;
	}

	.header-meta {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		flex: none;
	}

	:global(.header-badge) {
		gap: 0.32rem;
		border-color: rgba(148, 163, 184, 0.22);
		background: rgba(8, 15, 30, 0.55);
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 0.55rem;
		letter-spacing: 0.12em;
		padding: 0.24rem 0.48rem;
	}

	:global(.header-badge--live) {
		border-color: rgba(52, 211, 153, 0.35);
		color: #6ee7b7;
	}

	:global(.header-badge--saved) {
		border-color: rgba(34, 211, 238, 0.38);
		color: #a5f3fc;
	}

	.live-dot {
		width: 0.32rem;
		height: 0.32rem;
		border-radius: 999px;
		background: #34d399;
		box-shadow: 0 0 7px rgba(52, 211, 153, 0.9);
		animation: pulse-ring 2.4s ease-in-out infinite;
	}

	.saved-dot {
		width: 0.32rem;
		height: 0.32rem;
		border-radius: 999px;
		background: #22d3ee;
		box-shadow: 0 0 7px rgba(34, 211, 238, 0.9);
	}

	.app-main {
		display: flex;
		flex: 1;
		min-height: 0;
		align-items: center;
		justify-content: center;
		padding: clamp(0.45rem, 1.1vw, 0.85rem);
	}

	.app-main--setup {
		align-items: center;
		padding: clamp(0.75rem, 2.4vw, 2rem);
	}

	@media (max-width: 480px) {
		.brand-sub {
			display: none;
		}
		:global(.header-badge:not(.header-badge--live)) {
			display: none;
		}
	}
</style>

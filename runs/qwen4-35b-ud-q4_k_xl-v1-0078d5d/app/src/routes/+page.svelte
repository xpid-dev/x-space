<script lang="ts">
	import Settings from '@lucide/svelte/icons/settings';
	import { primeAudioFromGesture } from '$lib/audio/mute.svelte';
	import GameBoard from '$lib/components/board/GameBoard.svelte';
	import SpaceBackdrop from '$lib/components/graphics/SpaceBackdrop.svelte';
	import CardDialog from '$lib/components/hud/CardDialog.svelte';
	import GameHud from '$lib/components/hud/GameHud.svelte';
	import GraphicsToggle from '$lib/components/hud/GraphicsToggle.svelte';
	import LandingDialog from '$lib/components/hud/LandingDialog.svelte';
	import LiquidationDialog from '$lib/components/hud/LiquidationDialog.svelte';
	import MuteToggle from '$lib/components/hud/MuteToggle.svelte';
	import NewGameSetup from '$lib/components/hud/NewGameSetup.svelte';
	import PropertyInspector from '$lib/components/hud/PropertyInspector.svelte';
	import ResumeDialog from '$lib/components/hud/ResumeDialog.svelte';
	import TurnHandoff from '$lib/components/hud/TurnHandoff.svelte';
	import VictoryDialog from '$lib/components/hud/VictoryDialog.svelte';
	import type { PlayerCount } from '$lib/engine/types';
	import { gameState, newGame, openSetup } from '$lib/stores/game.svelte';

	const state = $derived(gameState());
	const activeModifiers = $derived(
		Object.entries(state.speed)
			.filter(([, on]) => on)
			.map(([key]) => key)
	);

	const MODIFIER_LABELS: Record<string, string> = {
		quickStart: 'Quick Start',
		turnLimit: 'Turn Limit',
		hostileTakeover: 'Hostile Takeover',
	};

	// Browsers only allow audio after a user gesture: prime the AudioContext
	// on the first interaction anywhere in the app.
	$effect(() => {
		const prime = () => primeAudioFromGesture();
		window.addEventListener('pointerdown', prime, { once: true });
		window.addEventListener('keydown', prime, { once: true });
		return () => {
			window.removeEventListener('pointerdown', prime);
			window.removeEventListener('keydown', prime);
		};
	});

	function selectCount(count: PlayerCount) {
		newGame(count);
	}
</script>

<svelte:head>
	<title>Space Monopoly</title>
</svelte:head>

<SpaceBackdrop />

<main class="relative flex min-h-screen flex-col items-center gap-4 px-3 py-4 sm:px-6">
	<header
		class="flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/60 px-3 py-2.5 shadow-lg shadow-black/30 backdrop-blur sm:px-4"
	>
		<h1 class="title-glow text-lg font-bold tracking-widest uppercase sm:text-xl">
			Space <span class="text-primary">Monopoly</span>
		</h1>
		<div class="flex items-center gap-1.5">
			<GraphicsToggle />
			<MuteToggle />
			<div class="flex items-center gap-1.5" role="group" aria-label="New game — player count">
				<span class="text-xs text-muted-foreground">New game:</span>
				{#each [2, 3, 4] as count (count)}
					<button
						type="button"
						class="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none {state.playerCount ===
						count
							? 'border-ring/70 bg-accent text-foreground'
							: 'border-border bg-background/60 text-muted-foreground'}"
						onclick={() => selectCount(count as PlayerCount)}
						data-testid="new-game-{count}"
						aria-pressed={state.playerCount === count}
					>
						{count}P
					</button>
				{/each}
			</div>
			<button
				type="button"
				class="flex items-center gap-1 rounded-md border border-ring/50 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-primary/20 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
				onclick={openSetup}
				data-testid="open-setup-button"
			>
				<Settings class="size-3.5" />
				Setup
			</button>
		</div>
	</header>

	{#if activeModifiers.length > 0}
		<div class="flex w-full max-w-3xl flex-wrap items-center gap-1.5" data-testid="speed-modifier-badges">
			<span class="text-[10px] font-semibold tracking-widest text-muted-foreground uppercase">
				Fast-Pace:
			</span>
			{#each activeModifiers as key (key)}
				<span
					class="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary"
					data-modifier={key}
				>
					{MODIFIER_LABELS[key]}
				</span>
			{/each}
		</div>
	{/if}

	<div class="w-full max-w-3xl">
		<GameBoard>
			<GameHud />
		</GameBoard>
	</div>

	<LandingDialog />
	<CardDialog />
	<LiquidationDialog />
	<VictoryDialog />
	<NewGameSetup />
	<TurnHandoff />
	<ResumeDialog />
	<PropertyInspector />
</main>
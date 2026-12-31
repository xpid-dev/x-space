<script lang="ts">
	import { onMount } from 'svelte';
	import Board from '$lib/components/board/Board.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { game } from '$lib/stores/game.svelte';

	onMount(() => {
		const query = window.matchMedia('(prefers-reduced-motion: reduce)');
		const update = () => game.setReducedMotion(query.matches);
		update();
		query.addEventListener('change', update);
		return () => {
			query.removeEventListener('change', update);
			game.destroy();
		};
	});
</script>

<svelte:head>
	<title>Space Monopoly · Orbital Flight Deck</title>
	<meta name="theme-color" content="#060a13" />
</svelte:head>

{#if game.screen === 'setup'}
	<SetupScreen />
{:else}
	<main class="game-screen">
		<header class="mission-bar">
			<div class="mission-brand">
				<span class="brand-glyph" aria-hidden="true"></span>
				<div><strong>SPACE MONOPOLY</strong><span>TACTICAL STAR CHART / LIVE</span></div>
			</div>
			<div class="mission-bar-right">
				<Badge variant="outline" class="badge">28 SECTORS</Badge>
				<Button variant="outline" onclick={() => game.reset()} class="h-11 min-w-11" data-testid="new-mission">
					NEW MISSION
				</Button>
			</div>
		</header>
		<Board />
	</main>
{/if}

<style>
	.game-screen {
		min-height: 100dvh;
		background:
			radial-gradient(circle at 80% 10%, rgb(143 123 255 / 9%), transparent 30%),
			radial-gradient(circle at 10% 85%, rgb(75 225 255 / 6%), transparent 32%),
			var(--background);
	}

	.mission-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 58px;
		padding: 0 14px;
		background: var(--card);
		border-bottom: 1px solid var(--border-strong);
	}

	.mission-brand,
	.mission-bar-right {
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.brand-glyph {
		width: 22px;
		height: 22px;
		border: 1px solid var(--signal-ion);
		transform: rotate(45deg);
	}

	.mission-brand div { display: flex; flex-direction: column; }
	.mission-brand strong { font-size: 13px; letter-spacing: 0.06em; }
	.mission-brand div span { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 7px; letter-spacing: 0.1em; }

	@media (max-width: 700px) {
		.mission-bar { height: 54px; padding: 0 8px; }
		.mission-brand div span, .mission-bar-right :global(.badge) { display: none; }
		.mission-brand strong { font-size: 12px; }
		.mission-bar-right { gap: 5px; }
		.mission-bar-right :global(button) { padding: 0 9px; font-size: 12px; }
	}
</style>

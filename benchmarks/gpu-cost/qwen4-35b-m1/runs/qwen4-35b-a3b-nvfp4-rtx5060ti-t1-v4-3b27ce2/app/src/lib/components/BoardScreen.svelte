<script lang="ts">
	import Board from './board/Board.svelte';
	import CommandDeck from './hud/CommandDeck.svelte';
	import { Choreographer, provideChoreographer } from './hud/choreography';
	import { game } from '$lib/stores/game.svelte';

	const choreo = new Choreographer();
	provideChoreographer(choreo);

	let docked = $state(false);

	$effect(() => {
		game.setViewAdapter(choreo);
		return () => {
			game.setViewAdapter(null);
			choreo.cancel();
		};
	});

	$effect(() => {
		const query = window.matchMedia('(max-width: 767px)');
		const sync = (): void => {
			docked = query.matches;
		};
		sync();
		query.addEventListener('change', sync);
		return () => query.removeEventListener('change', sync);
	});
</script>

<div class="board-screen" class:is-docked={docked}>
	{#if docked}
		<header class="deck-topbar">
			<span class="topbar-title">SPACE MONOPOLY</span>
			{#if game.activePlayer}
				<span class="topbar-active" data-active-callsign={game.activePlayer.callsign}>
					{game.activePlayer.callsign} · SEC {game.activePlayer.pos.toString().padStart(2, '0')}
				</span>
			{/if}
		</header>
		<div class="board-area"><Board /></div>
		<footer class="deck-dock"><CommandDeck /></footer>
	{:else}
		{#snippet commandDeck()}
			<CommandDeck />
		{/snippet}
		<div class="board-area board-area-centered"><Board center={commandDeck} /></div>
	{/if}
</div>

<style>
	.board-screen {
		width: 100vw;
		height: 100vh;
		height: 100dvh;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		background: var(--background);
	}

	.board-area {
		flex: 1;
		min-height: 0;
		padding: 10px;
	}

	.board-area-centered {
		padding: 14px;
	}

	.deck-topbar {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 7px 12px;
		border-bottom: 1px solid var(--border);
		background: color-mix(in srgb, var(--card) 88%, transparent);
	}

	.topbar-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 12px;
		letter-spacing: 0.2em;
		color: var(--foreground);
	}

	.topbar-active {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 10px;
		letter-spacing: 0.08em;
		color: var(--signal-ion);
	}

	.deck-dock {
		flex: none;
		height: clamp(252px, 32dvh, 300px);
		padding: 6px 8px 8px;
	}
</style>

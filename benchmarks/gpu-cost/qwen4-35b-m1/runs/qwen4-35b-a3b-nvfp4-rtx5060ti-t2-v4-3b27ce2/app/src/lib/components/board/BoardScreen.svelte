<script lang="ts">
	import CommandDeck from '$lib/components/hud/CommandDeck.svelte';
	import { LIVERY_VARS } from '$lib/components/board/palette';
	import { gameStore } from '$lib/stores/game.svelte';
	import Board from './Board.svelte';
	import { computeGeometry, type BoardGeometry } from './geometry';

	let regionEl = $state<HTMLDivElement | null>(null);
	let geometry = $state.raw<BoardGeometry | null>(null);
	let isDesktop = $state(true);
	let tileWidth = $state(0);
	let tileHeight = $state(0);

	// Board geometry tracks the available region, not the viewport: on phones
	// the Command Deck docks below, on desktop it sits in the reserved void.
	$effect(() => {
		const mq = window.matchMedia('(min-width: 768px)');
		const sync = () => {
			isDesktop = mq.matches;
		};
		sync();
		mq.addEventListener('change', sync);
		return () => mq.removeEventListener('change', sync);
	});

	$effect(() => {
		const el = regionEl;
		if (!el) return;
		const ro = new ResizeObserver(() => {
			const width = el.clientWidth;
			const height = el.clientHeight;
			if (width > 0 && height > 0) {
				const next = computeGeometry(width, height);
				geometry = next;
				tileWidth = width / next.cols;
				tileHeight = height / next.rows;
			}
		});
		ro.observe(el);
		return () => ro.disconnect();
	});

	const compact = $derived(tileWidth > 0 && tileWidth < 64);
</script>

{#snippet deckSnippet()}
	<CommandDeck />
{/snippet}

{#snippet voidStatusSnippet()}
	{@const game = gameStore.game}
	{@const active = game?.players[game.currentPlayerIndex]}
	{#if game !== null && active !== undefined}
		<div class="void-status" aria-hidden="true">
			<p class="micro void-kicker">TACTICAL STAR CHART</p>
			<p class="void-turn mono">TURN {String(game.turn).padStart(2, '0')}</p>
			<p class="void-commander" style:--livery={LIVERY_VARS[active.hull]}>
				{active.name}
			</p>
			<p class="micro void-at-command">
				AT COMMAND · {active.credits.toLocaleString('en-US')} CR
			</p>
		</div>
	{/if}
{/snippet}

<div class="screen-board" data-testid="board-screen">
	<div bind:this={regionEl} class="board-region">
		{#if geometry}
			<Board
				{geometry}
				{compact}
				tileWidth={tileWidth}
				tileHeight={tileHeight}
				deck={isDesktop ? deckSnippet : voidStatusSnippet}
			/>
		{/if}
	</div>
	{#if !isDesktop}
		<div class="deck-dock">
			<CommandDeck />
		</div>
	{/if}
</div>
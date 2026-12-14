<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import type { GameSession } from '$lib/stores/session.svelte';
	import type { GameState } from '$lib/engine/types';
	import { netWorth, turnLimitReached, winnerId } from '$lib/engine/economy';

	let { session, game }: { session: GameSession; game: GameState } = $props();

	const winner = $derived.by(() => {
		const id = winnerId(game);
		return id === null ? undefined : game.players.find((p) => p.id === id);
	});

	const standings = $derived.by(() => [...game.players].sort((a, b) => netWorth(game, b.id) - netWorth(game, a.id)));

	const decidedByClock = $derived(turnLimitReached(game));

	const block = (e: Event): void => e.preventDefault();
</script>

<Dialog.Root open={winner !== undefined}>
	<Dialog.Overlay class="dlg-veil" />
	<Dialog.Content
		class="dlg-panel z-[60] w-[min(92vw,24rem)] gap-3"
		showClose={false}
		onEscapeKeydown={block}
		onInteractOutside={block}
		data-testid="victory-dialog"
	>
		{#if winner}
			<Dialog.Header>
				<Dialog.Title>Victory — {winner.name}</Dialog.Title>
				<Dialog.Description>
					{#if decidedByClock}
						The 20-round limit burned out — {winner.name} ends the match richest, and the
						Field Manual calls that net worth (credits + property value) the crown.
					{:else}
						Last crew still flying. Every rival fleet went bankrupt chasing the prize pool —
						the rim belongs to {winner.name}.
					{/if}
				</Dialog.Description>
			</Dialog.Header>
			<ol class="standings" data-testid="victory-standings">
				{#each standings as crew (crew.id)}
					<li class:is-out={crew.bankrupt} class:is-winner={crew.id === winner.id}>
						<i class="pip" style={`--ship: ${crew.color}`}></i>
						<span class="name">{crew.name}</span>
						<span class="credits">
							{crew.bankrupt ? 'ELIMINATED' : `${netWorth(game, crew.id).toLocaleString('en-US')} ₡ net`}
						</span>
					</li>
				{/each}
			</ol>
			<Dialog.Footer>
				<Button size="sm" data-testid="new-game" onclick={() => session.reset()}>
					New Match
				</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>

<style>
	.standings {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		font-family: var(--font-data);
		font-size: 0.72rem;
	}
	.standings li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.3rem 0.5rem;
		border-radius: 0.4rem;
		background: color-mix(in oklab, var(--muted) 45%, transparent);
	}
	.standings li.is-winner {
		background: color-mix(in oklab, var(--primary) 18%, transparent);
		box-shadow: inset 0 0 10px color-mix(in oklab, var(--primary) 12%, transparent);
	}
	.standings li.is-out {
		opacity: 0.55;
	}
	.pip {
		width: 8px;
		height: 8px;
		border-radius: 9999px;
		flex-shrink: 0;
		background: var(--ship);
		box-shadow: 0 0 7px color-mix(in oklab, var(--ship) 70%, transparent);
	}
	.name {
		font-weight: 700;
		letter-spacing: 0.1em;
	}
	.credits {
		margin-inline-start: auto;
		color: var(--muted-foreground);
	}
</style>

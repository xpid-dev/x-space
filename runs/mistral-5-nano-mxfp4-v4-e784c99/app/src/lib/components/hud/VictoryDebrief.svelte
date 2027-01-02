<script lang="ts">
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { Button } from '$lib/components/ui/button';
	import { getSpace } from '$lib/engine/board';
	import { netWorth } from '$lib/engine/economy';
	import { PURCHASABLE_INDICES } from '$lib/engine/types';
	import type { GameState, VictoryReason } from '$lib/engine/types';
	import { victoryCrestLabel } from './dialog-state';

	let { game, winnerId, reason, onReset }: { game: GameState; winnerId: number; reason: VictoryReason; onReset: () => void } = $props();
	let winner = $derived(game.players.find((player) => player.id === winnerId));
	let holdings = $derived(PURCHASABLE_INDICES.filter((index) => {
		const holding = game.holdings[index];
		return holding.status === 'owned' && holding.ownerId === winnerId;
	}));
	let structures = $derived(holdings.reduce((total, index) => {
		const holding = game.holdings[index];
		return total + (holding.status === 'owned' && holding.kind === 'property' ? holding.tier : 0);
	}, 0));
</script>

<div class="victory-debrief" style={`--livery: ${winner?.livery ?? 'var(--signal-ion)'};`} data-victory-debrief>
	<div class="winner-crest">
		{#if winner}<div class="winner-ship"><ShipToken player={winner} space={winner.position} active context="hud" /></div>{/if}
		<span>{victoryCrestLabel(reason)}</span>
		<h3>{winner?.name ?? 'UNKNOWN COMMANDER'}</h3>
		<div class="worth"><b>{netWorth(game, winnerId).toLocaleString()} CR</b><span>FINAL NET WORTH</span></div>
		<p>{holdings.length} sector{holdings.length === 1 ? '' : 's'} · {structures} structure{structures === 1 ? '' : 's'} · {winner?.credits.toLocaleString() ?? '0'} CR reserve</p>
	</div>
	<div class="holdings-breakdown" aria-label="Winning sector holdings">
		{#each holdings as index (index)}
			<span><i style={`--sector: ${getSpace(index).accent};`}></i>{getSpace(index).name}<b>{game.holdings[index].status === 'owned' && game.holdings[index].kind === 'property' ? `T${game.holdings[index].tier}` : 'GATE'}</b></span>
		{:else}
			<p>No sectors held · reserve victory</p>
		{/each}
	</div>
	<div class="match-stats"><span>ROUND <b>{game.round}</b></span><span>PILOTS <b>{game.players.length}</b></span><span>MODE <b>{game.modifiers.turnLimit ? 'TURN LIMIT' : 'STANDARD'}</b></span></div>
	<Button onclick={onReset}>LAUNCH NEW MISSION</Button>
</div>

<style>
	.victory-debrief { display: flex; flex-direction: column; gap: 12px; }
	.winner-crest { padding: 16px; border: 1px solid color-mix(in srgb, var(--livery) 65%, var(--border)); background: radial-gradient(circle at 50% 0, color-mix(in srgb, var(--livery) 14%, transparent), transparent 70%); text-align: center; }
	.winner-ship { width: 64px; height: 64px; margin: 0 auto 8px; }
	.winner-crest > span { color: var(--livery); font-family: var(--font-mono); font-size: 9px; letter-spacing: .14em; }
	.winner-crest h3 { margin: 8px 0; font-size: 27px; }
	.worth { display: flex; flex-direction: column; gap: 3px; }
	.worth b { color: var(--signal-mint); font-family: var(--font-mono); font-size: 24px; }
	.worth span, .winner-crest p { color: var(--muted-foreground); font-family: var(--font-mono); font-size: 9px; }
	.holdings-breakdown { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; max-height: 130px; overflow-y: auto; }
	.holdings-breakdown > span { display: flex; align-items: center; gap: 5px; min-width: 0; padding: 6px; border: 1px solid var(--border); color: var(--muted-foreground); font-size: 10px; }
	.holdings-breakdown i { flex: 0 0 6px; width: 6px; height: 6px; background: var(--sector); }
	.holdings-breakdown b { margin-left: auto; color: var(--foreground); font-family: var(--font-mono); font-size: 8px; }
	.holdings-breakdown p { grid-column: 1 / -1; color: var(--muted-foreground); font-size: 11px; }
	.match-stats { display: flex; justify-content: space-between; gap: 6px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; }
	.match-stats b { color: var(--foreground); }
	.victory-debrief :global(button) { min-height: 44px; }
	@media (max-width: 639px) { .holdings-breakdown { grid-template-columns: 1fr; } .match-stats { flex-wrap: wrap; } }
</style>

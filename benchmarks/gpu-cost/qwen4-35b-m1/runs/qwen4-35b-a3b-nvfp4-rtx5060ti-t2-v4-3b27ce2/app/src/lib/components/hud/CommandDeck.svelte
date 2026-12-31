<script lang="ts">
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { LIVERY_VARS } from '$lib/components/board/palette';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { choreography } from '$lib/stores/choreography.svelte';
	import {
		gameStore,
		newGame,
		performEndTurn,
		performFuelEscape,
		performRoll,
		phaseHint,
	} from '$lib/stores/game.svelte';
	import DiceTray from './DiceTray.svelte';

	const game = $derived(gameStore.game);
	const animating = $derived(choreography.animating);
	const log = $derived(gameStore.log);
	const active = $derived(
		game !== null ? game.players[game.currentPlayerIndex] : undefined,
	);
	const visibleLog = $derived(log.slice(-8));
</script>

{#if game !== null && active !== undefined}
	<Card
		class="command-deck hud-brackets"
		data-testid="command-deck"
		data-phase={game.phase}
		aria-label="Command deck"
	>
		<header class="deck-header">
			<span class="micro deck-title">COMMAND DECK</span>
			<span class="mono deck-turn">TURN {String(game.turn).padStart(2, '0')}</span>
			<Button variant="ghost" size="sm" class="deck-new" onclick={newGame}>NEW GAME</Button>
		</header>

		<p class="phase-hint micro" data-testid="phase-hint" aria-live="polite">
			{phaseHint(game)}
		</p>

		<section class="deck-commander" aria-label="Active commander">
			<span class="commander-hull" style:--livery={LIVERY_VARS[active.hull]}>
				<ShipToken hull={active.hull} class="hull-svg" />
			</span>
			<span class="commander-name">{active.name}</span>
			<span class="commander-credits mono" data-testid="active-credits">
				{active.credits.toLocaleString('en-US')} CR
			</span>
		</section>

		<section class="fleet-strip" aria-label="Fleet standings">
			{#each game.players as player (player.id)}
				<div
					class="fleet-chip"
					class:chip-active={player.id === game.currentPlayerIndex}
					data-player-id={player.id}
					data-credits={player.credits}
					data-pos={player.pos}
					style:--livery={LIVERY_VARS[player.hull]}
				>
					<ShipToken hull={player.hull} class="chip-hull" />
					<span class="chip-name micro">{player.name}</span>
					<span class="chip-credits mono">
						{player.credits.toLocaleString('en-US')}
					</span>
					{#if player.inBlackHole}
						<Badge variant="destructive" class="chip-bh">EH LOCK</Badge>
					{/if}
				</div>
			{/each}
		</section>

		<DiceTray />

		<section class="deck-actions" aria-label="Primary action">
			{#if game.phase === 'await-roll'}
				<Button
					size="lg"
					class="cta-main"
					disabled={animating}
					onclick={() => void performRoll()}
				>
					ROLL DICE
				</Button>
			{:else if game.phase === 'blackhole-choice'}
				<div class="hazard-panel">
					<Button
						size="lg"
						class="cta-fuel"
						disabled={animating}
						onclick={() => void performFuelEscape()}
					>
						BURN 50 CR FUEL
					</Button>
					<Button
						variant="ghost"
						size="lg"
						class="cta-hold"
						disabled={animating}
						onclick={() => void performEndTurn()}
					>
						HOLD ORBIT
					</Button>
				</div>
			{:else}
				<Button
					size="lg"
					variant="secondary"
					class="cta-main"
					disabled={animating}
					onclick={() => void performEndTurn()}
				>
					END TURN
				</Button>
			{/if}
		</section>

		<section class="dispatch-log" aria-label="Mission dispatch log">
			<p class="micro log-title">MISSION DISPATCH</p>
			<ul class="log-list">
				{#each visibleLog as line, index (index)}
					<li class="log-line mono">{line}</li>
				{/each}
			</ul>
		</section>
	</Card>
{/if}
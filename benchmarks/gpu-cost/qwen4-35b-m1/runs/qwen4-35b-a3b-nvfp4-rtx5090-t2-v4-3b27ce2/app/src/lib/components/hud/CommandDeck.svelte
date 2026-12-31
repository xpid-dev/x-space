<script lang="ts">
	import type { Player, TurnResult } from '../../engine/types';
	import { game } from '../../stores/game.svelte';
	import { planTurn } from '../../choreography/director';
	import { FLEET } from '../board/geometry';
	import { Button } from '../ui/button';
	import { Card } from '../ui/card';
	import HullIcon from '../board/HullIcon.svelte';
	import DiceTray from './DiceTray.svelte';

	const active = $derived(game.activePlayer);
	const plan = $derived(game.lastResult ? planTurn(game.lastResult) : null);

	function callsign(player: Player): string {
		const slot = game.state ? game.state.players.indexOf(player) : 0;
		return `${FLEET[player.hull].label}-${slot + 1}`;
	}

	function dispatchLines(result: TurnResult | null): string[] {
		if (!result || !game.state) return ['MISSION CLOCK STANDBY — AWAITING FIRST ROLL'];
		const player = game.state.players.find((p) => p.id === result.playerId);
		const who = player ? callsign(player) : 'UNKNOWN-HULL';
		const lines = [`${who} // ${result.dice.dice[0]}+${result.dice.dice[1]} = ${result.dice.total}`];
		for (const event of result.events) {
			switch (event.type) {
				case 'earth-grant':
					lines.push(`Earth flyby: +${event.amount} CR mission grant credited`);
					break;
				case 'wormhole-warp':
					lines.push(`Warp transit: Sector ${String(event.from).padStart(2, '0')} → ${String(event.to).padStart(2, '0')}`);
					break;
				case 'blackhole-capture':
					lines.push('Event horizon lock — roll doubles or burn 50 CR thruster fuel');
					break;
				case 'blackhole-escape':
					lines.push(
						event.method === 'doubles'
							? 'Doubles! Escape thrusters fired — event horizon released'
							: 'Thruster fuel burned: −50 CR — event horizon released'
					);
					break;
				case 'blackhole-stuck':
					lines.push('Gravity well holds — insufficient fuel for thruster burn');
					break;
			}
		}
		return lines.slice(-3);
	}

	const logLines = $derived(dispatchLines(game.lastResult));
</script>

<Card class="command-deck-surface" data-testid="command-deck">
	<header class="deck-header">
		<span class="turn-tag">TURN {String(game.state?.turnNumber ?? 1).padStart(2, '0')}</span>
		{#if active}
			<span class="commander">
				<span class="hull-chip" style:color={FLEET[active.hull].color} style:border-color={FLEET[active.hull].color}>
					<HullIcon hull={active.hull} class="h-full w-full" />
				</span>
				<span class="callsign">{callsign(active)}</span>
				<span class="credits" data-testid="active-credits">{active.credits.toLocaleString('en-US')} CR</span>
			</span>
		{/if}
	</header>

	<ul class="standings" aria-label="Fleet standings">
		{#each game.state?.players ?? [] as player (player.id)}
			<li
				class="standing"
				class:active-player={game.state?.players[game.state.currentPlayerIndex]?.id === player.id}
				style:border-color={game.state?.players[game.state.currentPlayerIndex]?.id === player.id
					? FLEET[player.hull].color
					: undefined}
			>
				<span class="standing-hull" style:color={FLEET[player.hull].color}>
					<HullIcon hull={player.hull} class="h-full w-full" />
				</span>
				<span class="standing-credits">{player.credits.toLocaleString('en-US')}</span>
				{#if player.inBlackHole}
					<span class="badge trapped" data-testid={`trapped-${player.id}`}>
						TRAPPED{player.blackHoleTurns > 0 ? ` ×${player.blackHoleTurns + 1}` : ''}
					</span>
				{/if}
			</li>
		{/each}
	</ul>

	<div class="controls">
		<DiceTray dice={game.dice} rolling={game.diceRolling} tumbleMs={plan ? plan.diceMs + plan.settleMs : 700} rollSeq={game.rollCount} />
		<Button
			class="deck-cta"
			size="lg"
			data-testid={game.state?.phase === 'awaiting-end' ? 'end-turn' : 'roll-dice'}
			data-action={game.canEndTurn ? 'end-turn' : 'roll'}
			disabled={!game.canRoll && !game.canEndTurn}
			onclick={() => {
				if (game.canRoll) void game.roll();
				else game.endTurn();
			}}
		>
			{game.state?.phase === 'awaiting-end' ? 'END TURN' : 'ROLL DICE'}
		</Button>
	</div>

	{#if logLines.length > 0}
		<ul class="log" aria-label="Mission dispatch log" data-testid="dispatch-log">
			{#each logLines as line, i (i)}
				<li class="log-line" class:latest={i === logLines.length - 1}>{line}</li>
			{/each}
		</ul>
	{/if}

	<footer class="deck-footer">
		<Button variant="outline" size="sm" class="min-h-11" data-testid="new-game" onclick={() => game.reset()}>
			NEW GAME
		</Button>
	</footer>
</Card>

<style>
	/* Card/Button roots receive our classes but not this component's scope
	   hash, so surface styling targets them via :global selectors. */
	:global(.command-deck-surface) {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
		border-color: var(--border-strong);
		background:
			radial-gradient(120% 80% at 50% -20%, rgba(75, 225, 255, 0.08), transparent 55%),
			linear-gradient(180deg, rgba(233, 238, 251, 0.04), transparent 18%),
			var(--card);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.09),
			0 14px 34px rgba(0, 0, 0, 0.6);
		overflow: hidden;
		min-height: 0;
		height: 100%;
	}

	.deck-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 6px 8px;
	}

	.turn-tag {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
		border: 1px solid var(--border);
		border-radius: 4px;
		padding: 2px 6px;
		white-space: nowrap;
		flex: none;
	}

	.commander {
		display: flex;
		align-items: center;
		gap: 7px;
		min-width: 0;
	}

	.hull-chip {
		width: 22px;
		height: 22px;
		flex: none;
		padding: 3px;
		border: 1px solid;
		border-radius: 6px;
		background: rgba(6, 10, 19, 0.6);
	}

	.callsign {
		font-weight: 700;
		font-size: 13px;
		letter-spacing: 0.08em;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.credits {
		font-family: var(--font-mono);
		font-size: 12px;
		font-weight: 600;
		color: var(--signal-mint);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.standings {
		display: flex;
		gap: 6px;
		list-style: none;
		margin: 0;
		padding: 0;
		overflow-x: auto;
		scrollbar-width: thin;
	}

	.standing {
		display: flex;
		align-items: center;
		gap: 5px;
		padding: 3px 7px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: rgba(6, 10, 19, 0.5);
		flex: none;
	}

	.standing.active-player {
		box-shadow: 0 0 8px rgba(75, 225, 255, 0.25);
	}

	.standing-hull {
		width: 14px;
		height: 14px;
		flex: none;
	}

	.standing-credits {
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}

	.badge.trapped {
		font-family: var(--font-mono);
		font-size: 8.5px;
		letter-spacing: 0.1em;
		color: var(--signal-crimson);
		border: 1px solid rgba(255, 92, 119, 0.5);
		border-radius: 4px;
		padding: 1px 4px;
		white-space: nowrap;
	}

	.controls {
		display: flex;
		align-items: stretch;
		gap: 10px;
	}

	:global(.deck-cta) {
		flex: 1;
		min-height: 48px;
		font-weight: 700;
		letter-spacing: 0.12em;
		box-shadow:
			0 0 18px rgba(75, 225, 255, 0.35),
			inset 0 1px 0 rgba(255, 255, 255, 0.35);
	}

	.log {
		list-style: none;
		margin: 0;
		padding: 6px 8px;
		display: flex;
		flex-direction: column;
		gap: 3px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: rgba(6, 10, 19, 0.55);
		min-height: 0;
		flex: 1;
		overflow-y: auto;
		overflow: hidden;
	}

	.log-line {
		font-family: var(--font-mono);
		font-size: 9.5px;
		letter-spacing: 0.04em;
		line-height: 1.35;
		color: var(--micro-foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.log-line.latest {
		color: var(--signal-ion);
	}

	.deck-footer {
		display: flex;
		justify-content: flex-end;
		margin-top: auto;
	}

	/* Compact flight-deck variant for phone-sized board voids. */
	@media (max-width: 640px) {
		:global(.command-deck-surface) {
			gap: 6px;
			padding: 8px;
		}
		.log {
			display: none;
		}
		.standings {
			overflow: hidden;
			flex-wrap: wrap;
		}
		.controls {
			flex-direction: column;
		}
		.callsign {
			font-size: 10px;
		}
	}

	@media (max-height: 480px) {
		.log {
			display: none;
		}
	}
</style>

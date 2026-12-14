<script lang="ts">
	import { ArrowRight, Dices, Fuel, Rocket, Sun } from '@lucide/svelte';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { BLACK_HOLE_FUEL_COST } from '$lib/engine/board';
	import { ESCAPE_THRUSTERS_KEY } from '$lib/engine/cards';
	import { rentEscalation } from '$lib/engine/economy';
	import { game } from '$lib/stores/game.svelte';
	import { SHIP_COLORS } from '$lib/ship-colors';
	import { SHIP_ICONS } from '$lib/ship-icons';
	import ActivityLog from './ActivityLog.svelte';
	import Dice from './Dice.svelte';
	import PlayerPanel from './PlayerPanel.svelte';

	const state = $derived(game.state);
	const active = $derived(state ? state.players[state.currentPlayerIndex] : null);
	const activeShip = $derived(active ? SHIP_COLORS[active.shipColor] : null);
	const activeGlyph = $derived(active ? SHIP_ICONS[active.shipIcon] : null);
	const canRoll = $derived(state?.phase === 'roll' && !game.isAnimating);
	const canEnd = $derived(
		state?.phase === 'end-turn' && state.pending === null && !game.isAnimating,
	);
	const canPayFuel = $derived(
		active?.inBlackHole === true &&
			state?.phase === 'roll' &&
			active.credits >= BLACK_HOLE_FUEL_COST &&
			!game.isAnimating,
	);
	const hasThrusters = $derived(active?.keptCards.includes(ESCAPE_THRUSTERS_KEY) === true);
	const canPlayThrusters = $derived(
		active?.inBlackHole === true && hasThrusters && state?.phase === 'roll' && !game.isAnimating,
	);
	/** The latest mission-log line doubles as the status hint. */
	const hint = $derived(state?.log.at(-1)?.message ?? 'Awaiting launch orders.');
	/** Solar Contraction (Milestone 4): late-round rent escalation, shown live. */
	const escalation = $derived(state ? rentEscalation(state) : 1);
</script>

<Card
	class="flex w-full max-h-full flex-col gap-2 border-border/70 bg-card/75 p-2.5 backdrop-blur-sm sm:gap-2.5 sm:p-3"
	data-hud
>
	{#if state && active && activeShip}
		<div class="hud__banner">
			<span class="hud__turn">Turn {state.turn}</span>
			{#if escalation > 1}
				<span
					class="hud__escalation"
					data-escalation
					title="Solar Contraction — the dying star intensifies every toll (+25% per round past round 12, capped at 5×)"
				>
					<Sun size={10} aria-hidden="true" />
					×{escalation.toFixed(2).replace(/0$/, '')}
				</span>
			{/if}
			<span class="hud__who" style="--ship: {activeShip.css}">
				<span class="hud__dot" aria-hidden="true"></span>
				{#if activeGlyph}
					{@const Glyph = activeGlyph.Icon}
					<Glyph size={12} aria-hidden="true" />
				{/if}
				{active.name}
			</span>
			<span class="hud__hint" title={hint}>{hint}</span>
		</div>

		<div class="hud__controls">
			<div class="hud__row">
				<Dice roll={state.lastRoll} stampKey={state.logSeq} />
				<Button
					size="lg"
					class="hud__btn"
					data-action="roll"
					disabled={!canRoll}
					onclick={() => game.roll()}
				>
					<Dices size={15} aria-hidden="true" />
					Roll dice
				</Button>
				<Button
					variant="secondary"
					size="lg"
					class="hud__btn"
					data-action="end-turn"
					disabled={!canEnd}
					onclick={() => game.endTurn()}
				>
					End turn
					<ArrowRight size={15} aria-hidden="true" />
				</Button>
			</div>
			{#if active.inBlackHole && state.phase === 'roll'}
				{#if hasThrusters}
					<Button
						variant="outline"
						size="sm"
						class="hud__btn hud__btn--thrusters"
						data-action="play-thrusters"
						disabled={!canPlayThrusters}
						onclick={() => game.playThrusters()}
					>
						<Rocket size={12} aria-hidden="true" />
						Play Escape Thrusters
					</Button>
				{/if}
				<Button
					variant="outline"
					size="sm"
					class="hud__btn hud__btn--fuel"
					data-action="pay-fuel"
					disabled={!canPayFuel}
					onclick={() => game.payFuel()}
				>
					<Fuel size={12} aria-hidden="true" />
					Burn fuel −{BLACK_HOLE_FUEL_COST} CR
				</Button>
			{/if}
		</div>

		<div class="hud__players">
			{#each state.players as player (player.id)}
				<PlayerPanel player={player} isActive={player.id === state.currentPlayerIndex} />
			{/each}
		</div>

		<ActivityLog entries={state.log} />
	{/if}
</Card>

<style>
	.hud__banner {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.hud__turn {
		padding: 2px 7px;
		border: 1px solid oklch(0.38 0.04 260);
		border-radius: 999px;
		font-size: 9.5px;
		font-weight: 700;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		white-space: nowrap;
		color: oklch(0.75 0.03 250);
	}

	.hud__escalation {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 2px 7px;
		border: 1px solid oklch(0.7 0.16 85 / 0.5);
		border-radius: 999px;
		font-family: var(--font-mono);
		font-size: 9.5px;
		font-weight: 700;
		white-space: nowrap;
		color: oklch(0.88 0.14 90);
		background: oklch(0.24 0.06 85 / 0.16);
		box-shadow: 0 0 10px -4px oklch(0.8 0.16 85 / 0.7);
	}

	.hud__who {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.07em;
		text-transform: uppercase;
		white-space: nowrap;
		color: var(--ship);
	}

	.hud__dot {
		width: 8px;
		height: 8px;
		border-radius: 999px;
		background: var(--ship);
		box-shadow: 0 0 8px var(--ship);
	}

	.hud__hint {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		font-size: 10.5px;
		text-align: right;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: oklch(0.7 0.02 250);
	}

	.hud__controls {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.hud__row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.hud__players {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
	}
</style>
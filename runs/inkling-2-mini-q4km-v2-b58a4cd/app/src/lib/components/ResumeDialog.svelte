<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import { CirclePlay, History, MoonStar, RefreshCcw } from '@lucide/svelte';
	import type { GameState } from '$lib/engine/types';
	import { playerColor } from '$lib/utils';

	interface Props {
		state: GameState;
		onResume: () => void;
		onStartNew: () => void;
	}

	let { state, onResume, onStartNew }: Props = $props();

	const activePlayer = $derived(state.currentPlayerIndex < state.players.length ? state.players[state.currentPlayerIndex] : null);
</script>

<DialogPrimitive.Root open={true} onOpenChange={() => {}}>
	<DialogPrimitive.Portal>
		<DialogPrimitive.Overlay class="action-dialog-overlay" aria-hidden="true" />
		<DialogPrimitive.Content
			class="action-dialog-content action-dialog-resume"
			escapeKeydownBehavior="ignore"
			interactOutsideBehavior="ignore"
			preventScroll
			data-testid="resume-dialog"
			aria-label="Resume or start a new game"
		>
			<div class="dialog-badge" style="--badge-accent: #7ee7f9;">
				<History class="size-4" aria-hidden="true" />
				<span>Saved Match</span>
			</div>

			<h2 class="dialog-title">
				Resume <span style="color: #7ee7f9">{state.playerCount} ships</span> in orbit?
			</h2>
			<p class="dialog-copy">
				Your last match is held in memory — Turn {state.turnNumber}, Round {state.roundNumber}
				{#if activePlayer}
					with <strong style="color: {playerColor(activePlayer.id, activePlayer.color)}">{activePlayer.name}</strong> up next.
				{/if}
			</p>

			<div class="resume-fleet" aria-label="Fleet status">
				{#each state.players as player (player.id)}
					<span class="resume-fleet-chip" class:resume-fleet-bankrupt={player.bankrupt}>
						<span class="resume-fleet-dot" style="background: {playerColor(player.id, player.color)}; box-shadow: 0 0 8px {playerColor(player.id, player.color)};"></span>
						<span class="resume-fleet-name">{player.name}</span>
						<span class="resume-fleet-credits">{player.bankrupt ? 'Eliminated' : `${player.credits.toLocaleString()} Cr`}</span>
					</span>
				{/each}
			</div>

			<div class="dialog-actions">
				<button
					type="button"
					class="action-button action-button-ghost"
					onclick={onStartNew}
					data-testid="start-new-game-button"
				>
					<RefreshCcw class="size-4" aria-hidden="true" />
					Start New Game
				</button>
				<button
					type="button"
					class="action-button action-button-primary"
					onclick={onResume}
					data-testid="resume-game-button"
				>
					<CirclePlay class="size-4" aria-hidden="true" />
					Resume Match
				</button>
			</div>
			<p class="dialog-note">
				<MoonStar class="size-3 inline-block" aria-hidden="true" />
				Pick resume to continue where you left off — starting new discards the saved match.
			</p>
		</DialogPrimitive.Content>
	</DialogPrimitive.Portal>
</DialogPrimitive.Root>

<style>
	.resume-fleet {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.resume-fleet-chip {
		display: flex;
		align-items: center;
		gap: 9px;
		padding: 8px 12px;
		border-radius: 11px;
		border: 1px solid oklch(0.3 0.04 258);
		background: rgba(10, 15, 28, 0.5);
	}
	.resume-fleet-bankrupt {
		opacity: 0.55;
		text-decoration: line-through;
	}
	.resume-fleet-dot {
		width: 11px;
		height: 11px;
		border-radius: 999px;
		flex-shrink: 0;
	}
	.resume-fleet-name {
		flex: 1;
		font-size: 13px;
		font-weight: 800;
		color: #eef2fb;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.resume-fleet-credits {
		font-size: 11px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: #9fb0cc;
		white-space: nowrap;
	}
</style>

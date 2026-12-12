<script lang="ts">
	import { Crown, Orbit, RotateCcw, Sparkles, Trophy } from '@lucide/svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import {
		Content as DialogContent,
		Description as DialogDescription,
		Footer as DialogFooter,
		Header as DialogHeader,
		Root as DialogRoot,
		Title as DialogTitle
	} from '$lib/components/ui/dialog';
	import { PLAYER_HEX } from '$lib/components/board/theme';
	import type { PlayerCount } from '$lib/engine/game';
	import { getNetWorth } from '$lib/engine/economy';
	import type { GameState } from '$lib/engine/types';

	let {
		state,
		onNewGame
	}: {
		state: GameState;
		onNewGame: (count: PlayerCount) => void;
	} = $props();

	const PLAYER_COUNTS: readonly PlayerCount[] = [2, 3, 4];

	let winner = $derived(
		state.winnerId === null ? null : (state.players.find((p) => p.id === state.winnerId) ?? null)
	);
	let standings = $derived(
		[...state.players].sort((a, b) => {
			if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
			return getNetWorth(state, b.id) - getNetWorth(state, a.id);
		})
	);
</script>

<DialogRoot open={state.status === 'finished'}>
	<DialogContent
		class="sector-dialog victory-dialog"
		showClose={false}
		data-testid="victory-dialog"
		onEscapeKeydown={(event) => event.preventDefault()}
		onInteractOutside={(event) => event.preventDefault()}
	>
		<div class="victory-aura" aria-hidden="true">
			<span class="aura-ring aura-ring-one"></span>
			<span class="aura-ring aura-ring-two"></span>
			<Trophy size={48} strokeWidth={1.1} />
		</div>

		<DialogHeader class="sector-dialog-header victory-header">
			<div class="dialog-kicker kicker-gold">
				<Sparkles size={13} strokeWidth={2.2} aria-hidden="true" />
				Mission complete
			</div>
			<DialogTitle class="dialog-title victory-title" data-testid="victory-winner">
				{winner?.name ?? 'Mission Control'} wins
			</DialogTitle>
			<DialogDescription class="dialog-description">
				{state.modifiers.turnLimit
					? `Net-worth victory after ${state.round} rounds · ${state.turn} turns flown.`
					: `Last ship standing after ${state.round} ${state.round === 1 ? 'round' : 'rounds'} · ${state.turn} turns flown.`}
			</DialogDescription>
		</DialogHeader>

		<ol class="standings">
			{#each standings as player, rank (player.id)}
				<li
					class={['standing', { 'standing-winner': player.id === winner?.id, 'standing-out': player.bankrupt }]}
					style:--ship={PLAYER_HEX[player.color]}
					data-testid={`standing-p${player.id}`}
				>
					<span class="rank">{rank + 1}</span>
					<span class="standing-dot" aria-hidden="true"></span>
					<span class="standing-name">
						{player.name}
						{#if player.id === winner?.id}
							<Crown size={12} strokeWidth={2.4} aria-label="Winner" />
						{/if}
					</span>
					<span class="standing-status">
						{#if player.bankrupt}
							<Badge variant="outline" class="status-badge status-out">Eliminated</Badge>
						{:else}
							<Badge variant="outline" class="status-badge status-net">
								{getNetWorth(state, player.id)} CR
							</Badge>
						{/if}
					</span>
				</li>
			{/each}
		</ol>

		<DialogFooter class="sector-actions victory-actions">
			{#each PLAYER_COUNTS as count (count)}
				<Button
					variant={count === state.players.length ? 'secondary' : 'outline'}
					class="rematch-button"
					onclick={() => onNewGame(count)}
					data-testid={`victory-new-game-${count}`}
				>
					<RotateCcw size={14} strokeWidth={2} aria-hidden="true" />
					{count}P
				</Button>
			{/each}
		</DialogFooter>

		<p class="victory-foot">
			<Orbit size={12} strokeWidth={2} aria-hidden="true" />
			Ready for another circuit?
		</p>
	</DialogContent>
</DialogRoot>

<style>
	:global(.sector-dialog) {
		display: flex;
		width: min(92vw, 27rem);
		max-height: min(88dvh, 40rem);
		flex-direction: column;
		gap: 0.85rem;
		overflow: auto;
		border: 1px solid rgb(56 189 248 / 0.26);
		border-radius: 1.1rem;
		background:
			radial-gradient(ellipse at 15% 0%, rgb(34 211 238 / 0.14), transparent 46%),
			linear-gradient(160deg, #0b1628, #060b16 72%);
		padding: 1.15rem 1.25rem 1.1rem;
		color: #e2e8f0;
		box-shadow:
			0 34px 90px -22px rgb(0 0 0 / 0.92),
			inset 0 1px 0 rgb(255 255 255 / 0.07);
	}

	:global(.victory-dialog) {
		align-items: center;
		border-color: rgb(251 191 36 / 0.34);
		background:
			radial-gradient(ellipse at 50% -10%, rgb(251 191 36 / 0.18), transparent 52%),
			linear-gradient(160deg, #171225, #060b16 74%);
		text-align: center;
	}

	.victory-aura {
		position: relative;
		display: grid;
		width: 5.4rem;
		aspect-ratio: 1;
		place-items: center;
		color: #fde68a;
	}

	.victory-aura :global(svg) {
		position: relative;
		z-index: 2;
		filter: drop-shadow(0 0 18px rgb(251 191 36 / 0.65));
	}

	.aura-ring {
		position: absolute;
		border: 1px solid rgb(251 191 36 / 0.3);
		border-radius: 50%;
	}

	.aura-ring-one {
		inset: 0;
		border-style: dashed;
		animation: aura-spin 22s linear infinite;
	}

	.aura-ring-two {
		inset: 0.8rem;
		border-color: rgb(251 191 36 / 0.45);
		animation: aura-spin 14s linear infinite reverse;
	}

	@keyframes aura-spin {
		to {
			transform: rotate(360deg);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.aura-ring {
			animation: none;
		}
	}

	:global(.sector-dialog-header) {
		gap: 0.35rem;
		text-align: left;
	}

	:global(.victory-header) {
		align-items: center;
		text-align: center;
	}

	.dialog-kicker {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		color: #67e8f9;
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.13em;
		text-transform: uppercase;
	}

	.kicker-gold {
		color: #fcd34d;
	}

	:global(.dialog-title) {
		color: #f8fafc;
		font-size: clamp(1.5rem, 3.4vw, 2rem);
		font-weight: 750;
		line-height: 1;
		letter-spacing: -0.035em;
	}

	:global(.victory-title) {
		background: linear-gradient(100deg, #fffbeb, #fcd34d 55%, #fbbf24);
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
		font-size: clamp(1.6rem, 4vw, 2.15rem);
	}

	:global(.dialog-description) {
		color: #94a3b8;
		font-size: 0.76rem;
		line-height: 1.4;
	}

	.standings {
		display: flex;
		width: 100%;
		flex-direction: column;
		gap: 0.3rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.standing {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.42rem 0.55rem;
		border: 1px solid rgb(148 163 184 / 0.14);
		border-radius: 0.55rem;
		background: rgb(2 6 23 / 0.45);
		color: #cbd5e1;
		font-size: 0.72rem;
	}

	.standing-winner {
		border-color: rgb(251 191 36 / 0.4);
		background:
			linear-gradient(100deg, rgb(251 191 36 / 0.12), transparent 70%),
			rgb(2 6 23 / 0.5);
		color: #f8fafc;
	}

	.standing-out {
		opacity: 0.55;
	}

	.rank {
		width: 1rem;
		flex: none;
		color: #64748b;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.62rem;
	}

	.standing-dot {
		width: 0.45rem;
		aspect-ratio: 1;
		flex: none;
		border-radius: 999px;
		background: var(--ship);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--ship) 14%, transparent);
	}

	.standing-name {
		display: flex;
		min-width: 0;
		flex: 1;
		align-items: center;
		gap: 0.3rem;
		overflow: hidden;
		font-weight: 650;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.standing-name :global(svg) {
		color: #fcd34d;
	}

	.standing-status {
		flex: none;
	}

	:global(.status-badge) {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.56rem;
		letter-spacing: 0.02em;
	}

	:global(.status-net) {
		border-color: rgb(251 191 36 / 0.28);
		color: #fde68a;
	}

	:global(.status-out) {
		border-color: rgb(248 113 113 / 0.3);
		color: #fca5a5;
	}

	:global(.sector-actions) {
		flex-direction: row;
		justify-content: flex-end;
		gap: 0.45rem;
	}

	:global(.victory-actions) {
		width: 100%;
		justify-content: center;
	}

	:global(.rematch-button) {
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.68rem;
	}

	.victory-foot {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		margin: 0;
		color: #64748b;
		font-size: 0.58rem;
		letter-spacing: 0.03em;
	}
</style>

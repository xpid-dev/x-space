<script lang="ts">
	import { Crown, RotateCcw, Rocket, Sparkles, Trophy } from "@lucide/svelte";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { Button } from "$lib/components/ui/button";
	import { playerNetWorth } from "$lib/engine/economy";
	import type { GameState, Player } from "$lib/engine/types";
	import ActionDialog from "./ActionDialog.svelte";

	let {
		game,
		winnerId,
		onRematch,
		onNewGame,
	}: {
		game: GameState;
		winnerId: number | null;
		onRematch: () => void;
		onNewGame: () => void;
	} = $props();

	const winner = $derived(winnerId !== null ? (game.players[winnerId] ?? null) : null);
	const open = $derived(winnerId !== null && winner !== null);
	const isTurnLimit = $derived(game.victoryReason === "turn-limit");
	const title = $derived(winner ? `${winner.name} wins the relay!` : "Mission Complete");
	const description = $derived.by(() => {
		if (!winner) return "The Sol relay has a new commander.";
		if (isTurnLimit) {
			return `Turn Limit reached after ${game.round} rounds — ${winner.name} finished with the highest net worth at ${playerNetWorth(game, winner.id).toLocaleString("en-US")} CR.`;
		}
		return `Last pilot standing after ${game.round} round${game.round === 1 ? "" : "s"}. Every rival command has been eliminated from the Sol relay.`;
	});
	const standings = $derived.by(() => {
		const sorted = [...game.players].sort((a, b) => {
			if (a.id === winnerId) return -1;
			if (b.id === winnerId) return 1;
			if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
			if (isTurnLimit) {
				const worthDiff = playerNetWorth(game, b.id) - playerNetWorth(game, a.id);
				if (worthDiff !== 0) return worthDiff;
			}
			return b.credits - a.credits;
		});
		return sorted;
	});

	function holdingsCount(playerId: number): number {
		return game.holdings.filter((holding) => holding.ownerId === playerId).length;
	}

	function statusFor(player: Player): string {
		if (player.id === winnerId) return "VICTORY";
		if (player.bankrupt) return "ELIMINATED";
		return "ACTIVE";
	}
</script>

{#snippet icon()}
	<Trophy />
{/snippet}

{#snippet footer()}
	<Button
		type="button"
		class="dialog-btn dialog-btn--primary"
		data-testid="rematch-button"
		onclick={onRematch}
	>
		<RotateCcw size={14} />
		Rematch — Same Pilots
	</Button>
	<Button
		type="button"
		variant="outline"
		class="dialog-btn dialog-btn--outline"
		data-testid="new-game-button"
		onclick={onNewGame}
	>
		<Rocket size={14} />
		New Mission
	</Button>
{/snippet}

<ActionDialog
	{open}
	eyebrow={isTurnLimit ? "TURN LIMIT REACHED · MISSION COMPLETE" : "MISSION COMPLETE"}
	{title}
	{description}
	tone="emerald"
	testId="victory-dialog"
	dismissible={false}
	icon={icon}
	footer={footer}
>
	{#if winner}
		<div class="victory-hero">
			<div class="victory-glow" aria-hidden="true"></div>
			<span class="victory-token">
				<ShipToken
					playerId={winner.id}
					colorIndex={winner.colorIndex}
					shipIcon={winner.shipIcon}
				/>
			</span>
			<div class="victory-copy">
				<span class="victory-kicker">
					<Crown size={12} />
					MISSION COMMANDER
				</span>
				<strong class="victory-name" data-testid="victory-winner">{winner.name}</strong>
				<span class="victory-sub">
					{isTurnLimit ? "Highest net worth" : "Last pilot standing"}
				</span>
			</div>
			<div class="victory-stats">
				<span class="victory-stat">
					<span class="victory-stat-label">CREDITS</span>
					<span class="victory-stat-value" data-testid="victory-credits">
						{winner.credits.toLocaleString("en-US")} CR
					</span>
				</span>
				<span class="victory-stat">
					<span class="victory-stat-label">{isTurnLimit ? "NET WORTH" : "HOLDINGS"}</span>
					<span class="victory-stat-value">
						{isTurnLimit
							? `${playerNetWorth(game, winner.id).toLocaleString("en-US")} CR`
							: holdingsCount(winner.id)}
					</span>
				</span>
			</div>
		</div>

		<div class="standings">
			<div class="standings-head">
				<span>FLEET STANDINGS</span>
				<span>{game.round} ROUND{game.round === 1 ? "" : "S"}</span>
			</div>
			<ul class="standings-list">
				{#each standings as player (player.id)}
					<li
						class="standing-row"
						class:standing-row--winner={player.id === winnerId}
						class:standing-row--out={player.bankrupt}
					>
						<span class="standing-token">
							<ShipToken
								playerId={player.id}
								colorIndex={player.colorIndex}
								shipIcon={player.shipIcon}
							/>
						</span>
						<span class="standing-name">{player.name}</span>
						<span class="standing-meta">{holdingsCount(player.id)} HOLDINGS</span>
						<span class="standing-credits">
							{player.credits.toLocaleString("en-US")} CR
						</span>
						<span
							class="standing-status"
							class:standing-status--win={player.id === winnerId}
							class:standing-status--out={player.bankrupt}
						>
							{#if player.id === winnerId}
								<Sparkles size={10} />
							{/if}
							{statusFor(player)}
						</span>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</ActionDialog>

<style>
	.victory-hero {
		position: relative;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.7rem;
		overflow: hidden;
		padding: 0.85rem;
		border-radius: 0.85rem;
		border: 1px solid rgba(52, 211, 153, 0.32);
		background:
			radial-gradient(circle at 12% 50%, rgba(52, 211, 153, 0.18), transparent 56%),
			linear-gradient(135deg, rgba(9, 42, 36, 0.7), rgba(4, 10, 22, 0.72));
	}

	.victory-glow {
		position: absolute;
		inset: -40% -10% auto auto;
		width: 12rem;
		height: 12rem;
		border-radius: 999px;
		background: radial-gradient(circle, rgba(251, 191, 36, 0.16), transparent 65%);
		pointer-events: none;
	}

	.victory-token {
		display: block;
		position: relative;
		flex: none;
		width: 2.7rem;
		height: 2.7rem;
		font-size: 1rem;
	}

	.victory-copy {
		display: flex;
		flex-direction: column;
		gap: 0.08rem;
		min-width: 0;
	}

	.victory-kicker {
		display: inline-flex;
		align-items: center;
		gap: 0.28rem;
		font-family: var(--font-mono);
		font-size: 0.48rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: #fde68a;
	}

	.victory-name {
		font-size: clamp(1.05rem, 2.4vw, 1.3rem);
		font-weight: 800;
		letter-spacing: -0.025em;
		line-height: 1.1;
		color: var(--foreground);
	}

	.victory-sub {
		font-family: var(--font-mono);
		font-size: 0.54rem;
		letter-spacing: 0.06em;
		color: #6ee7b7;
		text-transform: uppercase;
	}

	.victory-stats {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.25rem;
		flex: none;
	}

	.victory-stat {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		line-height: 1.15;
	}

	.victory-stat-label {
		font-family: var(--font-mono);
		font-size: 0.42rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}

	.victory-stat-value {
		font-family: var(--font-mono);
		font-size: 0.7rem;
		font-weight: 800;
		color: #6ee7b7;
	}

	.standings {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.standings-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		font-family: var(--font-mono);
		font-size: 0.5rem;
		font-weight: 700;
		letter-spacing: 0.13em;
		color: var(--muted-foreground);
	}

	.standings-list {
		display: flex;
		flex-direction: column;
		gap: 0.32rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.standing-row {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		grid-template-areas:
			"token name credits"
			"token meta status";
		align-items: center;
		column-gap: 0.5rem;
		row-gap: 0.05rem;
		padding: 0.42rem 0.55rem;
		border-radius: 0.6rem;
		border: 1px solid rgba(148, 163, 184, 0.12);
		background: rgba(4, 9, 20, 0.5);
	}

	.standing-row--winner {
		border-color: rgba(52, 211, 153, 0.34);
		background: linear-gradient(120deg, rgba(52, 211, 153, 0.1), rgba(4, 9, 20, 0.5));
	}

	.standing-row--out {
		opacity: 0.72;
	}

	.standing-token {
		grid-area: token;
		display: block;
		width: 1.4rem;
		height: 1.4rem;
		font-size: 0.62rem;
	}

	.standing-name {
		grid-area: name;
		font-size: 0.74rem;
		font-weight: 700;
		color: var(--foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.standing-meta {
		grid-area: meta;
		font-family: var(--font-mono);
		font-size: 0.45rem;
		letter-spacing: 0.06em;
		color: var(--muted-foreground);
	}

	.standing-credits {
		grid-area: credits;
		justify-self: end;
		font-family: var(--font-mono);
		font-size: 0.64rem;
		font-weight: 800;
		color: #6ee7b7;
	}

	.standing-status {
		grid-area: status;
		justify-self: end;
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		font-family: var(--font-mono);
		font-size: 0.46rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
	}

	.standing-status--win {
		color: #fde68a;
	}

	.standing-status--out {
		color: #fda4af;
	}

	@media (max-width: 460px) {
		.victory-hero {
			grid-template-columns: auto minmax(0, 1fr);
		}
		.victory-stats {
			grid-column: 1 / -1;
			flex-direction: row;
			justify-content: space-between;
			align-items: center;
			padding-top: 0.45rem;
			border-top: 1px solid rgba(148, 163, 184, 0.12);
		}
		.victory-stat {
			align-items: flex-start;
		}
	}
</style>

<script lang="ts">
	import { gameStore } from "$lib/stores/game.svelte";
	import { netWorth } from "$lib/engine/modifiers";
	import { Button } from "../ui/button";
	import HullMark from "../board/HullMark.svelte";
	import DialogFrame from "./DialogFrame.svelte";

	const game = $derived(gameStore.game);
	const open = $derived(game?.phase === "gameOver");
	const isTurnLimit = $derived(game?.victoryReason === "turnLimit");
	const winner = $derived.by(() => {
		const g = game;
		return g && g.winnerId !== null ? g.players.find((p) => p.id === g.winnerId) : undefined;
	});
	const holdings = $derived.by(() => {
		const g = game;
		if (!g || !winner) return 0;
		return Object.values(g.ownership).filter((h) => h.ownerId === winner.id).length;
	});
	const worth = $derived.by(() => {
		const g = game;
		return g && winner ? netWorth(g, winner.id) : 0;
	});
</script>

{#if winner !== undefined}
	<DialogFrame
		{open}
		kicker={isTurnLimit
			? "MISSION DEBRIEF · TURN LIMIT REACHED"
			: "MISSION DEBRIEF · LAST COMMANDER STANDING"}
		title={isTurnLimit ? "NET WORTH DECISION" : "VICTORY CONFIRMED"}
		accent="var(--signal-mint)"
	>
		<div class="victory-crest" data-dialog="victory" data-winner={winner.id} data-reason={game?.victoryReason ?? ""}>
			<HullMark hull={winner.hull} livery={winner.livery} size={64} />
			<div class="crest-info">
				<span class="crest-name" style="--livery: {winner.livery}">{winner.name}</span>
				<span class="crest-sub">
					{isTurnLimit ? "FLEET CONTROL BY NET WORTH" : "FLEET CONTROL ESTABLISHED"}
				</span>
			</div>
		</div>
		<dl class="victory-stats" aria-label="Final standings">
			<div class="victory-stat">
				<dt>{isTurnLimit ? "NET WORTH" : "CREDITS"}</dt>
				<dd data-victory-credits={winner.credits} data-victory-worth={worth}>
					{isTurnLimit ? worth : winner.credits} CR
				</dd>
			</div>
			<div class="victory-stat"><dt>SECTORS HELD</dt><dd data-victory-holdings={holdings}>{holdings}</dd></div>
			<div class="victory-stat"><dt>ROUNDS</dt><dd>{game?.round ?? 1}</dd></div>
		</dl>
		<Button class="victory-launch" data-action="launch-new-mission" onclick={() => gameStore.newGame()}>
			LAUNCH NEW MISSION
		</Button>
	</DialogFrame>
{/if}

<style>
	.victory-crest {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 12px;
		border-radius: 10px;
		background:
			radial-gradient(120% 140% at 20% 0%, rgba(79, 227, 165, 0.12), transparent 60%),
			var(--muted);
		border: 1px solid var(--border-strong);
	}

	.crest-info {
		display: grid;
		gap: 3px;
		min-width: 0;
	}

	.crest-name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 20px;
		letter-spacing: 0.12em;
		color: var(--livery);
	}

	.crest-sub {
		font-family: var(--font-mono);
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.2em;
		color: var(--signal-mint);
	}

	.victory-stats {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 6px;
		margin: 0;
	}

	.victory-stat {
		display: grid;
		gap: 2px;
		padding: 7px 9px;
		border-radius: 8px;
		background: var(--muted);
		border: 1px solid var(--border);
	}

	.victory-stat dt {
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.16em;
		color: var(--micro-foreground);
	}

	.victory-stat dd {
		margin: 0;
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 700;
		color: var(--foreground);
		font-variant-numeric: tabular-nums;
	}

	:global(.victory-launch) {
		width: 100%;
		background: var(--signal-mint);
		color: #04140c;
		letter-spacing: 0.16em;
		box-shadow:
			0 0 16px rgba(79, 227, 165, 0.35),
			inset 0 1px 0 rgba(255, 255, 255, 0.4);
	}
</style>
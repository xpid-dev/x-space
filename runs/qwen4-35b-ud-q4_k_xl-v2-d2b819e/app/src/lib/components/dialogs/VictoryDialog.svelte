<script lang="ts">
	import { Crown, RotateCcw, Rocket } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { game } from "$lib/stores/game.svelte";
	import { SHIP_COLORS } from "$lib/ship-colors";
	import ActionDialog from "./ActionDialog.svelte";

	/**
	 * Victory modal: the last ship flying takes the solar system. Offer a
	 * rematch (same crew, fresh board) or a full reset to Setup.
	 */
	let { open }: { open: boolean } = $props();

	const state = $derived(game.state);
	const winner = $derived(state?.winner !== null && state ? state.players[state.winner] : null);
	const ship = $derived(winner ? SHIP_COLORS[winner.shipColor] : null);
	/** Turn-Limit matches settle on net worth — the copy must say so. */
	const byNetWorth = $derived(state?.victoryBy === "net-worth");
	const holdings = $derived(
		state && winner
			? state.ownership.owner.filter((owner) => owner === winner.id).length
			: 0,
	);
	const eliminated = $derived(state ? state.players.filter((player) => player.bankrupt).length : 0);
</script>

<ActionDialog
	open={open}
	dialog="victory"
	tone="victory"
	title={winner
		? `${winner.name} rules the solar system`
		: byNetWorth
			? "The void calls it a draw"
			: "The void claims everyone"}
	description={winner
		? byNetWorth
			? `Round limit reached — the highest net worth takes the crown after ${state?.turn ?? 0} rounds.`
			: `Last ship flying after ${state?.turn ?? 0} ${state?.turn === 1 ? "turn" : "turns"} — the Moon is theirs.`
		: byNetWorth
			? "Net worths tied at the round limit — no captain takes the crown."
			: "Every ship went dark. Nobody takes the crown."}
>
	{#if winner && ship}
		<div class="crown" style="--ship: {ship.css}; --ship-glow: {ship.glow};" aria-hidden="true">
			<Crown size={30} />
		</div>
	{/if}

	<div class="stats" role="group" aria-label="Final standings">
		<div class="stats__cell">
			<span class="stats__label">Turns</span>
			<span class="stats__value">{state?.turn ?? 0}</span>
		</div>
		<div class="stats__cell">
			<span class="stats__label">War chest</span>
			<span class="stats__value">{winner ? winner.credits.toLocaleString("en-US") : "0"} CR</span>
		</div>
		<div class="stats__cell">
			<span class="stats__label">Holdings</span>
			<span class="stats__value">{holdings}</span>
		</div>
		<div class="stats__cell">
			<span class="stats__label">Ships lost</span>
			<span class="stats__value">{eliminated}</span>
		</div>
	</div>

	{#snippet footer()}
		<Button variant="outline" data-action="victory-new" onclick={() => game.reset()}>
			<RotateCcw size={14} aria-hidden="true" />
			New game
		</Button>
		{#if winner}
			<Button data-action="victory-rematch" onclick={() => game.rematch()}>
				<Rocket size={14} aria-hidden="true" />
				Rematch — same crew
			</Button>
		{/if}
	{/snippet}
</ActionDialog>

<style>
	.crown {
		display: grid;
		place-items: center;
		width: 64px;
		height: 64px;
		margin: 2px auto 0;
		border-radius: 999px;
		color: var(--ship);
		background:
			radial-gradient(circle at 50% 30%, color-mix(in srgb, var(--ship) 26%, transparent), transparent 70%),
			oklch(0.16 0.03 262);
		border: 1px solid color-mix(in srgb, var(--ship) 55%, transparent);
		box-shadow:
			0 0 26px -6px var(--ship-glow),
			inset 0 0 14px -6px var(--ship-glow);
	}

	.stats {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 6px;
	}

	.stats__cell {
		display: flex;
		flex-direction: column;
		gap: 1px;
		padding: 8px 12px;
		border: 1px solid oklch(0.32 0.04 262 / 0.8);
		border-radius: 10px;
		background: oklch(0.14 0.025 262 / 0.7);
	}

	.stats__label {
		font-size: 9.5px;
		font-weight: 600;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: oklch(0.62 0.03 250);
	}

	.stats__value {
		font-family: var(--font-mono);
		font-size: 16px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: oklch(0.92 0.02 240);
	}
</style>
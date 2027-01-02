<script lang="ts">
	/**
	 * M7 trade side composer (docs/8-milestone-trading-auctions.md §2): one
	 * leg of a proposal — credits, un-upgraded sectors, and kept Escape
	 * Thrusters for a single seat. Upgraded/mortgaged sectors render as
	 * disabled chips with an explanatory note (the spec's "clear,
	 * disabled/explanatory UI"). Mutates the bound draft side directly.
	 */
	import { getSpace } from "$lib/engine/board";
	import { isTileTradable } from "$lib/engine/trade";
	import type { GameState, Player } from "$lib/engine/types";
	import { Button } from "../ui/button";
	import HullMark from "../board/HullMark.svelte";

	/** Mutable UI draft leg (the engine's TradeSide stays immutable).
	 *  Structurally compatible across components — no shared import needed. */
	interface TradeDraft {
		credits: number;
		tiles: number[];
		thrusters: number;
	}

	let {
		title,
		game,
		player,
		side = $bindable(),
	}: {
		title: string;
		game: GameState;
		player: Player;
		side: TradeDraft;
	} = $props();

	/** Owned sectors, sorted by ring index; tradability drives the chips. */
	const ownedTiles = $derived.by(() => {
		return Object.keys(game.ownership)
			.map(Number)
			.filter((tile) => game.ownership[tile]?.ownerId === player.id)
			.sort((a, b) => a - b)
			.map((tile) => {
				const holding = game.ownership[tile];
				const tradable = holding !== undefined && isTileTradable(game, tile, player.id);
				const reason =
					holding?.mortgaged === true
						? "Mortgaged sectors cannot change hands."
						: "Upgraded sectors cannot change hands.";
				return { tile, name: getSpace(tile).name, tradable, reason };
			});
	});

	const hasBlockedTiles = $derived(ownedTiles.some((entry) => !entry.tradable));

	function toggleTile(tile: number): void {
		side.tiles = side.tiles.includes(tile)
			? side.tiles.filter((id) => id !== tile)
			: [...side.tiles, tile];
	}

	function nudgeCredits(delta: number): void {
		side.credits = Math.min(player.credits, Math.max(0, side.credits + delta));
	}

	function setCredits(value: number): void {
		const safe = Number.isFinite(value) ? Math.round(value) : 0;
		side.credits = Math.min(player.credits, Math.max(0, safe));
	}

	function nudgeThrusters(delta: number): void {
		side.thrusters = Math.min(player.escapeThrusters, Math.max(0, side.thrusters + delta));
	}
</script>

<section class="side" aria-label={title}>
	<header class="side-header">
		<HullMark hull={player.hull} livery={player.livery} size={18} />
		<span class="side-title" style="--livery: {player.livery}">{title}</span>
		<span class="side-seat">{player.name}</span>
	</header>

	<div class="credit-row">
		<label class="side-label" for={`credits-${player.id}`}>CREDITS</label>
		<div class="credit-controls">
			<Button
				class="step"
				variant="secondary"
				aria-label={`Lower ${title.toLowerCase()} credits`}
				onclick={() => nudgeCredits(-50)}
			>
				−
			</Button>
			<input
				id={`credits-${player.id}`}
				type="number"
				class="credit-input"
				min="0"
				max={player.credits}
				value={side.credits}
				oninput={(event) => setCredits(Number(event.currentTarget.value))}
			/>
			<Button
				class="step"
				variant="secondary"
				aria-label={`Raise ${title.toLowerCase()} credits`}
				onclick={() => nudgeCredits(50)}
			>
				+
			</Button>
			<Button class="max" variant="secondary" onclick={() => setCredits(player.credits)}>
				MAX
			</Button>
		</div>
	</div>

	{#if ownedTiles.length > 0}
		<div class="tile-block">
			<span class="side-label">SECTORS</span>
			<div class="tile-chips" role="group" aria-label={`${title.toLowerCase()} sectors`}>
				{#each ownedTiles as entry (entry.tile)}
					{#if entry.tradable}
						<Button
							class="chip"
							variant="secondary"
							aria-pressed={side.tiles.includes(entry.tile)}
							data-trade-tile={entry.tile}
							onclick={() => toggleTile(entry.tile)}
						>
							{getSpace(entry.tile).name}
						</Button>
					{:else}
						<Button class="chip chip-locked" variant="secondary" disabled title={entry.reason}>
							{entry.name} · LOCKED
						</Button>
					{/if}
				{/each}
			</div>
			{#if hasBlockedTiles}
				<p class="side-note" data-trade-note="locked">
					Upgraded or mortgaged sectors cannot change hands — sell structures or
					release the mortgage first.
				</p>
			{/if}
		</div>
	{/if}

	<div class="thruster-row">
		<span class="side-label">ESCAPE THRUSTERS · HELD {player.escapeThrusters}</span>
		<div class="thruster-controls">
			<Button
				class="step"
				variant="secondary"
				aria-label={`Lower ${title.toLowerCase()} thrusters`}
				disabled={side.thrusters <= 0}
				onclick={() => nudgeThrusters(-1)}
			>
				−
			</Button>
			<span class="thruster-count" data-trade-thrusters={side.thrusters}>{side.thrusters}</span>
			<Button
				class="step"
				variant="secondary"
				aria-label={`Raise ${title.toLowerCase()} thrusters`}
				disabled={side.thrusters >= player.escapeThrusters}
				onclick={() => nudgeThrusters(1)}
			>
				+
			</Button>
		</div>
	</div>
</section>

<style>
	.side {
		display: grid;
		gap: 8px;
		padding: 10px;
		border-radius: 10px;
		background: var(--muted);
		border: 1px solid var(--border);
	}

	.side-header {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.side-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 11px;
		letter-spacing: 0.18em;
		color: var(--livery);
	}

	.side-seat {
		margin-left: auto;
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.1em;
		color: var(--muted-foreground);
	}

	.side-label {
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
	}

	.credit-row,
	.tile-block,
	.thruster-row {
		display: grid;
		gap: 5px;
	}

	.credit-controls,
	.thruster-controls {
		display: flex;
		gap: 6px;
		align-items: stretch;
	}

	/* Classes passed to the Button child land on its root at runtime —
	   :global() keeps the scoped-style analyzer happy (CommandDeck pattern). */
	:global(.step) {
		flex: 0 0 44px;
		font-size: 16px;
	}

	:global(.max) {
		flex: 0 0 56px;
		font-size: 10px;
		letter-spacing: 0.1em;
		border-color: var(--signal-mint);
		color: var(--signal-mint);
	}

	.credit-input {
		flex: 1 1 auto;
		min-width: 0;
		min-height: 44px;
		padding: 0 10px;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--surface-elevated);
		color: var(--foreground);
		font-family: var(--font-mono);
		font-size: 13px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.credit-input:focus-visible {
		outline: 2px solid var(--signal-mint);
		outline-offset: 1px;
	}

	.tile-chips {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}

	:global(.chip) {
		flex: 0 1 auto;
		font-size: 10px;
		letter-spacing: 0.08em;
		min-height: 44px;
	}

	:global(.chip[aria-pressed="true"]) {
		border-color: var(--signal-mint);
		color: var(--signal-mint);
		background: var(--surface-elevated);
	}

	:global(.chip-locked) {
		opacity: 0.45;
		text-decoration: line-through;
	}

	.side-note {
		margin: 0;
		font-family: var(--font-sans);
		font-size: 10px;
		line-height: 1.45;
		color: var(--micro-foreground);
	}

	.thruster-count {
		min-width: 32px;
		text-align: center;
		align-self: center;
		font-family: var(--font-mono);
		font-size: 14px;
		font-weight: 700;
		color: var(--signal-mint);
	}
</style>

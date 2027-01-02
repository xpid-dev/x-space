<script lang="ts">
	import type { GameState } from "$lib/engine/types";
	import HullMark from "../board/HullMark.svelte";

	/**
	 * Fleet standings strip (Command Deck): hull icon, callsign, mono CR
	 * balance, and kept Escape Thrusters badges. Compact mode is the
	 * docked-phone density — tighter chrome so balances never wrap (QA-3).
	 */
	let {
		game,
		activeId,
		compact = false,
	}: {
		game: GameState;
		activeId: number;
		/** Docked-phone density (stack mode). */
		compact?: boolean;
	} = $props();

	function formatCredits(value: number): string {
		return value.toLocaleString("en-US");
	}
</script>

<div class="standings" class:standings-compact={compact} aria-label="Fleet standings">
	{#each game.players as player (player.id)}
		<div
			class="standing"
			class:standing-active={player.id === activeId}
			class:standing-out={player.bankrupt}
			data-standing={player.id}
			data-controller={player.controller}
			data-credits={player.credits}
			data-bankrupt={player.bankrupt ? "1" : "0"}
		>
			<HullMark hull={player.hull} livery={player.livery} size={14} />
			<span class="standing-name"
				>{player.name}{player.controller === "ai" ? " · AI" : ""}{player.bankrupt ? " · ELIM" : ""}</span
			>
			{#if player.escapeThrusters > 0 && !player.bankrupt}
				<span class="standing-thrusters" data-thrusters={player.escapeThrusters} title="Escape Thrusters held">
					ET×{player.escapeThrusters}
				</span>
			{/if}
			<span class="standing-credits">{player.bankrupt ? "—" : formatCredits(player.credits)}</span>
		</div>
	{/each}
</div>

<style>
	.standings {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		gap: 6px;
	}

	.standing {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 5px 8px;
		border-radius: 6px;
		background: var(--muted);
		border: 1px solid var(--border);
		min-width: 0;
	}

	.standing-active {
		border-color: var(--signal-ion);
		box-shadow: 0 0 0 1px rgba(75, 225, 255, 0.35);
	}

	/* Eliminated commanders dim out with a struck callsign (M2). */
	.standing-out {
		opacity: 0.55;
	}

	.standing-out .standing-name {
		text-decoration: line-through;
	}

	.standing-name {
		font-family: var(--font-display);
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.06em;
		color: var(--foreground);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.standing-thrusters {
		font-family: var(--font-mono);
		font-size: 8.5px;
		letter-spacing: 0.06em;
		color: var(--signal-mint);
		white-space: nowrap;
	}

	.standing-credits {
		margin-left: auto;
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	/* QA-3: docked-phone chips stack deterministically — row 1 carries the
	   hull icon, ET badge, and balance; row 2 the centered callsign. Explicit
	   grid areas keep the balance from auto-flowing under the name. */
	.standings-compact {
		grid-template-columns: repeat(auto-fit, minmax(84px, 1fr));
		gap: 4px;
	}

	.standings-compact .standing {
		display: grid;
		grid-template-columns: auto 1fr auto;
		grid-template-rows: auto auto;
		align-items: center;
		gap: 1px 4px;
		padding: 3px 5px;
	}

	.standings-compact .standing-name {
		grid-area: 2 / 1 / 3 / 4;
		display: block;
		text-align: center;
		font-size: 8px;
		line-height: 1.2;
	}

	.standings-compact .standing-thrusters {
		grid-area: 1 / 2 / 2 / 3;
		font-size: 8px;
		justify-self: start;
	}

	.standings-compact .standing-credits {
		grid-area: 1 / 3 / 2 / 4;
		margin-left: 0;
		justify-self: end;
		text-align: right;
	}

	@media (min-width: 560px) {
		.standings-compact {
			grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		}
		.standings-compact .standing {
			display: flex;
			align-items: center;
			gap: 6px;
			padding: 5px 8px;
		}
		.standings-compact .standing-name {
			grid-column: auto;
			text-align: left;
			font-size: 10px;
		}
	}
</style>
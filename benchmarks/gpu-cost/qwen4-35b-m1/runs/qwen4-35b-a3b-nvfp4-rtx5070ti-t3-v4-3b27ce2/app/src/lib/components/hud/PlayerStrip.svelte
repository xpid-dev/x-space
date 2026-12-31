<script lang="ts">
	import { AUTO_PAY_TURN } from "$lib/engine/game";
	import { gameStore } from "$lib/stores/game.svelte";
	import HullGlyph from "../icons/HullGlyph.svelte";
</script>

<ul class="player-strip" data-player-strip>
	{#each gameStore.players as player (player.id)}
		{@const active = gameStore.activePlayer?.id === player.id}
		<li
			class="player-row"
			class:active
			class:trapped={player.inBlackHole}
			style="--livery: {player.livery}"
			data-player={player.id}
			data-credits={player.credits}
			data-trapped={player.inBlackHole ? "true" : "false"}
			data-active={active ? "true" : "false"}
		>
			<span class="player-hull">
				<HullGlyph hull={player.hull} livery={player.livery} size={22} />
			</span>
			<span class="player-id">
				<span class="player-name">{player.name}</span>
				<span class="player-status">
					{#if player.inBlackHole}
						EVENT HORIZON · TURN {Math.min(player.blackHoleTurns + 1, AUTO_PAY_TURN)}/{AUTO_PAY_TURN}
					{:else}
						SECTOR {String(player.pos).padStart(2, "0")}
					{/if}
				</span>
			</span>
			<span class="player-credits">{player.credits.toLocaleString("en-US")} CR</span>
		</li>
	{/each}
</ul>

<style>
	.player-strip {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.player-row {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: 8px;
		padding: 5px 8px;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: linear-gradient(180deg, rgba(233, 238, 251, 0.025), transparent), var(--muted);
		min-height: 38px;
	}

	.player-row.active {
		border-color: color-mix(in srgb, var(--signal-ion) 55%, transparent);
		background:
			linear-gradient(180deg, color-mix(in srgb, var(--signal-ion) 9%, transparent), transparent),
			var(--surface-elevated);
		box-shadow: 0 0 10px color-mix(in srgb, var(--signal-ion) 14%, transparent);
	}

	.player-row.trapped {
		border-color: color-mix(in srgb, var(--signal-crimson) 45%, transparent);
	}

	.player-hull {
		display: inline-flex;
		filter: drop-shadow(0 0 3px color-mix(in srgb, var(--livery) 40%, transparent));
	}

	.player-id {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.player-name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 12px;
		letter-spacing: 0.06em;
		color: var(--foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.player-status {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 9px;
		letter-spacing: 0.12em;
		color: var(--micro-foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.player-row.trapped .player-status {
		color: var(--signal-crimson);
	}

	.player-credits {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 12px;
		letter-spacing: 0.06em;
		color: var(--signal-mint);
		white-space: nowrap;
	}
</style>
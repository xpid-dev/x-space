<script lang="ts">
	import type { GameState, Player } from "$lib/engine/types";
	import ShipEmblem from "$lib/components/board/ShipEmblem.svelte";

	let {
		game,
		active,
		hide,
	}: { game: GameState; active: Player | undefined; hide: boolean } = $props();
</script>

<!-- Standings hidden while the turn handoff banner reserves its own
     height above the deck: the shortened deck cannot fit them plus
     NEW GAME, whose layout rect would spill into the bottom strip.
     They return on dismiss; the dispatch log (min-h-0) absorbs the
     reflow instead of pushing the buttons out of the deck. -->
{#if !hide}
	<ul class="standings hidden lg:flex" aria-label="Fleet standings">
		{#each game.players as player (player.id)}
			<li
				class="standing-row"
				class:is-active={player.id === active?.id}
				data-standings-player={player.id}
			>
				<!-- Emblem hidden below lg: the name is already color-coded, and
				     dropping 18px lets the name fit beside the shrink-0 credits in
				     the ~173px tablet row without truncation. -->
				<span class="hidden shrink-0 lg:block">
					<ShipEmblem hull={player.hull} color={player.color} size={18} />
				</span>
				<!-- min-w-0 + truncate as a backstop for long custom names: the
				     name yields so the credits (shrink-0) stay fully visible in
				     the narrow tablet center cell instead of clipping the "R". -->
				<span class="min-w-0 truncate font-mono text-[10px] font-semibold lg:text-[11px]" style="color: {player.color}">{player.name}</span>
				<span class="ml-auto shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
					{String(player.position).padStart(2, "0")} · {player.credits.toLocaleString()} CR
				</span>
				{#if player.controller === "ai"}
					<span class="badge-ai">AI</span>
				{:else if player.bankrupt}
					<span class="badge-trap">ELIMINATED</span>
				{:else if player.inBlackHole}
					<span class="badge-trap">BH</span>
				{:else if player.hasEscapeThrusters}
					<span class="badge-thrusters">ESC</span>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

<style>
	.standings {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	@media (max-width: 639px) {
		.standings {
			display: none;
		}
	}
	.standing-row {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 0 6px;
		border-radius: 4px;
		border: 1px solid transparent;
		white-space: nowrap;
		overflow: hidden;
	}
	.standing-row.is-active {
		border-color: var(--border-strong);
		background: rgba(75, 225, 255, 0.06);
		box-shadow: inset 2px 0 0 var(--signal-ion);
	}
	.badge-thrusters {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.08em;
		padding: 2px 5px;
		border-radius: 4px;
		border: 1px solid var(--signal-mint);
		color: var(--signal-mint);
		white-space: nowrap;
	}
	.badge-ai {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.08em;
		padding: 2px 5px;
		border-radius: 4px;
		border: 1px solid var(--signal-ion);
		color: var(--signal-ion);
		white-space: nowrap;
	}
	.badge-trap {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.08em;
		padding: 2px 5px;
		border-radius: 4px;
		border: 1px solid var(--signal-crimson);
		color: var(--signal-crimson);
		white-space: nowrap;
	}
</style>

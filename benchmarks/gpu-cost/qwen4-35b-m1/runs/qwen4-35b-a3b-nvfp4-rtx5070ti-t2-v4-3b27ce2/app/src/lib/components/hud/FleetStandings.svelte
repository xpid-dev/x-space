<script lang="ts">
	import HullSvg from "$lib/components/board/HullSvg.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { cn } from "$lib/utils";

	/**
	 * Compact fleet standings strip: hull icon, callsign, mono credit
	 * reserve, sector readout, and Event Horizon badges.
	 */
	let { compact }: { compact: boolean } = $props();

	const game = $derived(gameStore.game);
</script>

{#if game}
	<ul class={cn("grid gap-1", compact ? "grid-cols-2" : "grid-cols-2")}>
		{#each game.players as player, playerIndex (player.id)}
			{@const isActive = game.currentPlayerIndex === playerIndex}
			{@const tile = gameStore.display[playerIndex] ?? 0}
			<li
				class={cn(
					"flex items-center gap-1.5 rounded-md border px-1.5 py-1",
					isActive
						? "border-signal-ion/60 bg-signal-ion/8 shadow-[0_0_10px_rgba(75,225,255,0.15)]"
						: "border-border bg-surface-elevated/60",
				)}
				style="--livery: {player.livery}"
				data-player-stand={player.id}
			>
				<span class={cn("shrink-0", compact ? "size-5" : "size-6")}>
					<HullSvg shipId={player.shipId} livery={player.livery} />
				</span>
				<span class="flex min-w-0 flex-1 flex-col">
					<span
						class={cn(
							"truncate font-display font-semibold uppercase leading-tight",
							compact ? "text-[8px]" : "text-[9px]",
						)}
						style="letter-spacing: 0.08em; color: {player.livery}"
					>
						{player.name}
					</span>
					<span
						class={cn("font-mono leading-tight text-foreground", compact ? "text-[9px]" : "text-[10px]")}
						style="font-variant-numeric: tabular-nums; letter-spacing: 0.06em"
						data-credits={player.credits}
					>
						{player.credits.toLocaleString("en-US")} CR
					</span>
				</span>
				<span class="flex shrink-0 flex-col items-end gap-0.5">
					<span class="font-mono text-[8px] text-micro-foreground" style="letter-spacing: 0.1em">
						SEC {String(tile).padStart(2, "0")}
					</span>
					{#if player.inBlackHole}
						<span
							class="rounded-sm border border-signal-crimson/60 bg-signal-crimson/12 px-1 font-mono text-[7px] text-signal-crimson"
							style="letter-spacing: 0.08em"
							data-blackhole-turns={player.blackHoleTurns}
						>
							EH {player.blackHoleTurns}/3
						</span>
					{/if}
				</span>
			</li>
		{/each}
	</ul>
{/if}
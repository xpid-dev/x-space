<script lang="ts">
	import type { GameStore } from "$lib/stores/game.svelte";
	import ShipEmblem from "$lib/components/board/ShipEmblem.svelte";
	import { X } from "@lucide/svelte";

	let { store }: { store: GameStore } = $props();
	const handoff = $derived(store.handoff);
</script>

{#if handoff}
	<div class="handoff" data-testid="turn-handoff" role="status" aria-live="polite">
		<span class="handoff-bar" style="background: {handoff.color}"></span>
		<span class="handoff-emblem"><ShipEmblem hull={handoff.hull} color={handoff.color} size={28} /></span>
		<div class="min-w-0 flex-1">
			<p class="turn-title flex min-w-0 items-baseline gap-1 font-display text-base font-bold tracking-widest" style="color: {handoff.color}">
				<span class="min-w-0 truncate">{handoff.name}</span><span class="handoff-turn shrink-0 whitespace-nowrap"> — YOUR TURN</span>
			</p>
			<p class="turn-sub font-mono text-[11px] tracking-[0.14em] text-muted-foreground">
				ROUND {handoff.round} · PASS THE CONSOLE<span class="lg:hidden"> · YOUR TURN</span>
			</p>
		</div>
		<button
			type="button"
			class="handoff-dismiss"
			data-testid="handoff-dismiss"
			aria-label="Dismiss turn banner"
			onclick={() => store.dismissHandoff()}
		>
			<X size={16} />
		</button>
	</div>
{/if}

<style>
	/* In-flow: reserves its own height so it never overlaps the deck label. */
	.handoff {
		position: relative;
		flex-shrink: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 4px 8px 4px 0;
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		background: rgba(14, 22, 40, 0.94);
		box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
		animation: handoff-in 320ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
	}
	.handoff div p {
		min-width: 0;
	}
	.handoff-bar {
		align-self: stretch;
		width: 5px;
		border-radius: 10px 0 0 10px;
	}
	.handoff-dismiss {
		margin-left: auto;
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		min-width: 48px;
		min-height: 48px;
		border-radius: 6px;
		color: var(--muted-foreground);
	}
	@keyframes handoff-in {
		from {
			opacity: 0;
			transform: translateY(-8px) scale(0.99);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}
	@media (max-width: 1023px) {
		.handoff-emblem { display: none; }
		/* The 210px tablet banner cannot fit name + suffix: the suffix moves
		   to the subtitle line so the ship name stays fully legible. */
		.handoff-turn { display: none; }
		.turn-title { font-size: 13px; letter-spacing: 0.06em; }
		.turn-sub { font-size: 10px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.handoff {
			animation: none;
		}
	}
</style>

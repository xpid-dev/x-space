<script lang="ts">
	import type { DiceRoll } from "$lib/engine/types";

	let { dice = null }: { dice?: DiceRoll | null } = $props();

	const CELLS = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;

	const PIPS: Record<number, readonly number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};
</script>

<div
	class="dice-display"
	data-dice={dice ? `${dice[0]}-${dice[1]}` : "none"}
	aria-label={dice ? `Dice rolled ${dice[0]} and ${dice[1]}` : "No dice rolled"}
>
	{#if dice}
		{#each dice as value, index (index)}
			<div class="die" role="img" aria-label={`Die ${index + 1}: ${value}`}>
				{#each CELLS as cell (cell)}
					<span class="die-pip" class:is-on={PIPS[value]?.includes(cell)}></span>
				{/each}
			</div>
		{/each}
	{:else}
		<div class="die die-idle" aria-hidden="true"><span>?</span></div>
		<div class="die die-idle" aria-hidden="true"><span>?</span></div>
	{/if}
</div>

<style>
	.dice-display {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
	}

	.die {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		width: clamp(2.15rem, 5vw, 2.85rem);
		height: clamp(2.15rem, 5vw, 2.85rem);
		padding: clamp(0.25rem, 0.6vw, 0.38rem);
		border-radius: 0.7rem;
		border: 1px solid color-mix(in srgb, var(--primary) 45%, white 10%);
		background:
			linear-gradient(145deg, rgba(148, 233, 255, 0.16), rgba(15, 23, 42, 0.82)),
			rgba(9, 14, 30, 0.9);
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.16),
			0 0 18px rgba(56, 189, 248, 0.18);
		animation: die-settle 320ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.die:nth-child(2) {
		animation-delay: 60ms;
	}

	.die-idle {
		border-style: dashed;
		border-color: rgba(148, 163, 184, 0.35);
		background: rgba(15, 23, 42, 0.45);
		box-shadow: none;
		color: rgba(148, 163, 184, 0.55);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 0.8rem;
		place-items: center;
		animation: none;
	}

	.die-idle span {
		grid-column: 1 / -1;
		grid-row: 1 / -1;
		display: grid;
		place-items: center;
	}

	.die-pip {
		align-self: center;
		justify-self: center;
		width: clamp(0.25rem, 0.7vw, 0.34rem);
		height: clamp(0.25rem, 0.7vw, 0.34rem);
		border-radius: 999px;
		background: transparent;
	}

	.die-pip.is-on {
		background: #e0f2fe;
		box-shadow: 0 0 7px rgba(125, 211, 252, 0.85);
	}

	@keyframes die-settle {
		from {
			opacity: 0;
			transform: translateY(-5px) rotate(-8deg) scale(0.86);
		}
		to {
			opacity: 1;
			transform: translateY(0) rotate(0) scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.die {
			animation: none;
		}
	}
</style>

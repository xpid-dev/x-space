<script lang="ts">
	import type { DiceResult } from '$lib/engine/types';

	let { roll, stampKey }: { roll: DiceResult | null; stampKey: number } = $props();

	/** Lit pip cells per face value on a 3×3 grid (row-major indices). */
	const PIPS: Record<number, readonly number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};

	const faces = $derived<readonly number[]>(roll ? [roll.a, roll.b] : [0, 0]);
</script>

<div class="dice" class:dice--idle={!roll} aria-label={roll ? `Dice: ${roll.a} and ${roll.b}` : 'Dice: none yet'}>
	<div class="dice__faces">
		{#each faces as value, i (`${stampKey}-${value}-${i}`)}
			<div class="die">
				{#each Array.from({ length: 9 }, (_, cell) => cell) as cell (cell)}
					<span class="pip" class:pip--on={(PIPS[value] ?? []).includes(cell)}></span>
				{/each}
			</div>
		{/each}
	</div>
	<span class="dice__total">
		{roll ? (roll.doubles ? 'Doubles!' : `Total ${roll.total}`) : 'Standby'}
	</span>
</div>

<style>
	.dice {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 3px;
	}

	.dice__faces {
		display: flex;
		gap: 5px;
	}

	.die {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		gap: 2px;
		width: 34px;
		height: 34px;
		padding: 5px;
		border-radius: 8px;
		border: 1px solid oklch(0.45 0.06 250 / 0.65);
		background:
			radial-gradient(circle at 30% 25%, oklch(0.32 0.05 255 / 0.9), transparent 65%),
			linear-gradient(155deg, oklch(0.24 0.04 258), oklch(0.17 0.03 260));
		box-shadow:
			inset 0 1px 0 oklch(0.55 0.06 250 / 0.25),
			0 2px 8px -2px rgb(0 0 0 / 0.6);
	}

	/* Re-keyed per roll → the stamp animation replays on every throw. */
	@media (prefers-reduced-motion: no-preference) {
		.dice:not(.dice--idle) .die {
			animation: dice-stamp 0.38s cubic-bezier(0.2, 0.7, 0.3, 1) both;
		}
	}

	.dice--idle .die {
		opacity: 0.45;
	}

	.pip {
		border-radius: 999px;
		background: transparent;
	}

	.pip--on {
		background: oklch(0.85 0.12 210);
		box-shadow: 0 0 5px oklch(0.75 0.15 210 / 0.9);
	}

	.dice__total {
		font-family: var(--font-mono);
		font-size: 8.5px;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		white-space: nowrap;
		color: oklch(0.68 0.03 250);
	}
</style>
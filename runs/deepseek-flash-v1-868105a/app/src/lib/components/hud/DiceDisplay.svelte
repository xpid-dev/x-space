<script lang="ts">
	import type { DiceRoll } from '$lib/engine/types';

	let { roll }: { roll: DiceRoll | null } = $props();

	const PIPS: Record<number, readonly number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8]
	};

	let values = $derived<readonly [number | null, number | null]>([roll?.[0] ?? null, roll?.[1] ?? null]);
	let label = $derived(roll ? `Rolled ${roll[0]} and ${roll[1]}, total ${roll[0] + roll[1]}` : 'Dice awaiting roll');
</script>

<div class="dice-pair" data-testid="dice-pair" aria-label={label}>
	{#each values as value, index (index)}
		<div
			class={['die', { 'die-empty': value === null }]}
			data-testid={`die-${index}`}
			data-value={value ?? ''}
			aria-hidden="true"
		>
			{#if value !== null}
				<span class="pip-grid">
					{#each Array(9) as _, position (position)}
						<span class={['pip', { 'is-on': PIPS[value]?.includes(position) }]}></span>
					{/each}
				</span>
			{:else}
				<span class="idle-mark"></span>
			{/if}
		</div>
	{/each}
</div>

<style>
	.dice-pair {
		display: flex;
		gap: clamp(0.3rem, 0.7vw, 0.55rem);
	}

	.die {
		display: grid;
		width: clamp(1.45rem, 2.6vw, 2.55rem);
		aspect-ratio: 1;
		place-items: center;
		border: 1px solid rgb(148 163 184 / 0.35);
		border-radius: clamp(0.3rem, 0.7vw, 0.55rem);
		background: linear-gradient(145deg, #f8fafc, #cbd5e1);
		box-shadow:
			0 2px 0 #64748b,
			0 5px 12px rgb(0 0 0 / 0.5),
			inset 0 1px 0 #ffffff;
	}

	.die-empty {
		background: rgb(15 23 42 / 0.7);
		box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.06);
	}

	.pip-grid {
		display: grid;
		grid-template-rows: repeat(3, 1fr);
		grid-template-columns: repeat(3, 1fr);
		gap: clamp(1px, 0.18vw, 2px);
		width: 72%;
		aspect-ratio: 1;
	}

	.pip {
		width: 100%;
		aspect-ratio: 1;
		border-radius: 999px;
		background: transparent;
	}

	.pip.is-on {
		background: #0f172a;
		box-shadow: inset 0 1px 1px rgb(255 255 255 / 0.25);
	}

	.idle-mark {
		width: 28%;
		aspect-ratio: 1;
		border-radius: 999px;
		background: rgb(148 163 184 / 0.3);
	}
</style>

<script lang="ts">
	interface Props {
		value: number;
		/** Re-triggers the tumble animation when this changes. */
		tumbleKey: number;
		size?: number;
	}

	let { value, tumbleKey, size = 44 }: Props = $props();

	// Classic die face pip coordinates in a 3x3 grid [x, y].
	const PIPS: Record<number, Array<[number, number]>> = {
		1: [[1, 1]],
		2: [[0, 0], [2, 2]],
		3: [[0, 0], [1, 1], [2, 2]],
		4: [[0, 0], [0, 2], [2, 0], [2, 2]],
		5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
		6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
	};

	const pips = $derived(PIPS[value] ?? PIPS[1]);
</script>

<div
	class="die-shell"
	style="width: {size}px; height: {size}px; min-width: {size}px"
	role="img"
	aria-label="Dice showing {value}"
>
	{#key tumbleKey}
		<div class="die-face die-tumble" style="width: {size}px; height: {size}px">
			{#each [0, 1, 2] as y}
				{#each [0, 1, 2] as x}
					<span class="die-cell">
						{#if pips.some(([dx, dy]) => dx === x && dy === y)}
							<span class="die-dot"></span>
						{/if}
					</span>
				{/each}
			{/each}
		</div>
	{/key}
</div>

<style>
	.die-shell {
		display: grid;
		place-items: center;
		filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.55));
	}
	.die-face {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		gap: 2px;
		padding: 5px;
		border-radius: 8px;
		background: linear-gradient(155deg, #f4f6fb 0%, #d7dbe6 55%, #c0c6d6 100%);
		border: 1px solid #98a0b4;
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.85),
			inset 0 -2px 3px rgba(0, 0, 0, 0.22);
		animation: die-tumble 520ms cubic-bezier(0.34, 1.56, 0.64, 1);
		transform-origin: 50% 45%;
	}
	.die-cell {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
	}
	.die-dot {
		width: 68%;
		height: 68%;
		border-radius: 999px;
		background: radial-gradient(circle at 35% 32%, #3b3f52 0%, #14161f 72%);
		box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.28);
	}
</style>

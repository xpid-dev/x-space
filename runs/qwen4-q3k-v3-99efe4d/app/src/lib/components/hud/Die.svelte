<script lang="ts">
	/** Pip cell indices (0–8, row-major 3×3) for each die face. */
	const PIPS: readonly (readonly number[])[] = [
		[4],
		[0, 8],
		[0, 4, 8],
		[0, 2, 6, 8],
		[0, 2, 4, 6, 8],
		[0, 2, 3, 5, 6, 8],
	];

	let { face }: { face: number | null } = $props();
</script>

<div class="die" class:die--empty={face === null} data-face={face ?? ""}>
	{#if face !== null}
		{#each Array.from({ length: 9 }, (_, cell) => cell) as cell (cell)}
			<span class="pip" class:pip--on={PIPS[face - 1].includes(cell)}></span>
		{/each}
	{/if}
</div>
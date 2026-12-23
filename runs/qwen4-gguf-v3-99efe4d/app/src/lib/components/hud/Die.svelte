<script lang="ts">
	import { cn } from "$lib/utils";

	let { value }: { value: number | null } = $props();

	/** Pip layout on a 3×3 face grid (indices row-major 0–8). */
	const PIPS: Record<number, readonly number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};

	const cells = Array.from({ length: 9 }, (_, i) => i);
</script>

<div
	class={cn("die", value === null && "die--idle")}
	data-testid="die"
	data-value={value ?? ""}
	aria-label={value === null ? "Die not yet rolled" : `Die showing ${value}`}
>
	{#each cells as cell (cell)}
		<span
			class="die-pip"
			class:die-pip--on={value !== null && PIPS[value].includes(cell)}
			aria-hidden="true"
		></span>
	{/each}
	{#if value === null}
		<span class="die-q" aria-hidden="true">?</span>
	{/if}
</div>
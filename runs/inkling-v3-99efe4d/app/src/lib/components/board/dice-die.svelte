<script lang="ts">
	/** A tiny 3×3 pip die. value 0 = idle (placeholder). */
	let { value }: { value: number } = $props();

	const PIP_MAP: Record<number, [number, number][]> = {
		1: [[1, 1]],
		2: [
			[0, 0],
			[2, 2],
		],
		3: [
			[0, 0],
			[1, 1],
			[2, 2],
		],
		4: [
			[0, 0],
			[0, 2],
			[2, 0],
			[2, 2],
		],
		5: [
			[0, 0],
			[0, 2],
			[1, 1],
			[2, 0],
			[2, 2],
		],
		6: [
			[0, 0],
			[0, 1],
			[0, 2],
			[2, 0],
			[2, 1],
			[2, 2],
		],
	};

	let activePips = $derived(value >= 1 && value <= 6 ? PIP_MAP[value] : []);
</script>

<span class="die" data-testid="die" data-value={value} aria-label={value > 0 ? `die showing ${value}` : "die not yet rolled"}>
	{#each Array(9) as _, index (index)}
		{@const x = index % 3}
		{@const y = Math.floor(index / 3)}
		<span class="die-pip" class:on={activePips.some(([px, py]) => px === x && py === y)}></span>
	{/each}
</span>

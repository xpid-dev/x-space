<script lang="ts">
	let { dice, rolling = false }: { dice: [number, number] | null; rolling?: boolean } = $props();

	const rotations: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(90deg) rotateY(0deg)",
		3: "rotateX(0deg) rotateY(-90deg)",
		4: "rotateX(0deg) rotateY(90deg)",
		5: "rotateX(-90deg) rotateY(0deg)",
		6: "rotateX(0deg) rotateY(180deg)",
	};
	const pips: Record<number, [number, number][]> = {
		1: [[50, 50]],
		2: [[28, 28], [72, 72]],
		3: [[28, 28], [50, 50], [72, 72]],
		4: [[28, 28], [72, 28], [28, 72], [72, 72]],
		5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
		6: [[28, 28], [72, 28], [28, 50], [72, 50], [28, 72], [72, 72]],
	};
	const faces: { value: number; transform: string }[] = [
		{ value: 1, transform: "rotateY(0deg) translateZ(26px)" },
		{ value: 6, transform: "rotateY(180deg) translateZ(26px)" },
		{ value: 3, transform: "rotateY(90deg) translateZ(26px)" },
		{ value: 4, transform: "rotateY(-90deg) translateZ(26px)" },
		{ value: 5, transform: "rotateX(90deg) translateZ(26px)" },
		{ value: 2, transform: "rotateX(-90deg) translateZ(26px)" },
	];
</script>

<div
	class="flex items-center justify-center gap-4 rounded-lg border border-border-strong bg-black/50 px-4 py-3 shadow-[inset_0_3px_12px_rgba(0,0,0,0.8),inset_0_0_0_1px_rgba(233,238,251,0.04)]"
	style="perspective: 400px;"
	role="group"
	aria-label="Dice tray"
>
	{#each [0, 1] as i (i)}
		{@const value = dice?.[i] ?? 1}
		<div
			class="relative h-[52px] w-[52px] shrink-0 {rolling ? 'animate-[dicetumble_700ms_ease-in-out]' : ''}"
			style="transform-style: preserve-3d; {rolling ? '' : `transform: ${rotations[value]}; transition: transform 180ms ease-out;`}"
			data-dice={i}
			data-value={dice ? value : ""}
		>
			{#each faces as face (face.value)}
				<div
					class="absolute inset-0 flex items-center justify-center rounded-md border border-border-strong bg-[#16233b] shadow-inner"
					style="transform: {face.transform}; backface-visibility: hidden;"
				>
					<svg viewBox="0 0 100 100" class="h-10 w-10" aria-hidden="true">
						{#each pips[face.value] ?? [] as [x, y] (x * 100 + y)}
							<circle cx={x} cy={y} r="8" fill={face.value === 1 ? "var(--signal-amber)" : "var(--signal-ion)"} />
						{/each}
					</svg>
				</div>
			{/each}
		</div>
	{/each}
	{#if dice}
		<span class="font-mono text-sm tabular-nums text-foreground" data-testid="dice-total">{dice[0] + dice[1]}</span>
	{/if}
</div>

<style>
	@keyframes dicetumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg); }
		25% { transform: rotateX(260deg) rotateY(140deg) rotateZ(60deg); }
		50% { transform: rotateX(520deg) rotateY(320deg) rotateZ(160deg); }
		75% { transform: rotateX(780deg) rotateY(500deg) rotateZ(260deg); }
		100% { transform: rotateX(900deg) rotateY(540deg) rotateZ(300deg); }
	}
	@media (prefers-reduced-motion: reduce) {
		.animate-\[dicetumble_700ms_ease-in-out\] { animation: none !important; }
	}
</style>

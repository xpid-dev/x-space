<script lang="ts">
	let { dice, tumbling }: { dice: readonly [number, number] | null; tumbling: boolean } = $props();

	// Settled faces keep a slight 3/4 tilt so the cube reads as 3D, not a flat square.
	const ROT: Record<number, string> = {
		1: "rotateX(-14deg) rotateY(20deg)",
		2: "rotateX(-104deg) rotateY(20deg)",
		3: "rotateX(-14deg) rotateY(-70deg)",
		4: "rotateX(-14deg) rotateY(110deg)",
		5: "rotateX(76deg) rotateY(20deg)",
		6: "rotateX(-14deg) rotateY(200deg)",
	};
	const PIPS: Record<number, [number, number][]> = {
		1: [[50, 50]],
		2: [[28, 28], [72, 72]],
		3: [[26, 26], [50, 50], [74, 74]],
		4: [[28, 28], [72, 28], [28, 72], [72, 72]],
		5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
		6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]],
	};
	const FACES = [
		{ value: 1, transform: "translateZ(22px)" },
		{ value: 6, transform: "rotateY(180deg) translateZ(22px)" },
		{ value: 3, transform: "rotateY(90deg) translateZ(22px)" },
		{ value: 4, transform: "rotateY(-90deg) translateZ(22px)" },
		{ value: 2, transform: "rotateX(90deg) translateZ(22px)" },
		{ value: 5, transform: "rotateX(-90deg) translateZ(22px)" },
	] as const;
</script>

<div class="tray" role="group" aria-label={dice ? `Dice showing ${dice[0]} and ${dice[1]}` : "Dice tray"}>
	{#each [0, 1] as i (i)}
		<div class="die-wrap">
			<div class="die" class:tumbling style={tumbling ? "" : `transform: ${ROT[dice?.[i] ?? 1] ?? ROT[1]}`}>
				{#each FACES as face (face.value)}
					<div class="face" style="transform: {face.transform}">
						{#each PIPS[face.value] as [x, y] (x + "-" + y)}
							<span class="pip" style="left: {x}%; top: {y}%"></span>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	{/each}
	{#if dice && !tumbling}
		<div class="total" data-dice-total={dice[0] + dice[1]}>{dice[0]} + {dice[1]} = {dice[0] + dice[1]}</div>
	{/if}
</div>

<style>
	.tray {
		display: flex; align-items: center; justify-content: center; gap: 18px; flex-wrap: wrap;
		padding: 14px 10px; border: 1px inset var(--border-strong); border-radius: 10px;
		background: radial-gradient(ellipse at 50% 0%, #132036 0%, #080d18 70%);
		box-shadow: inset 0 4px 14px rgba(0, 0, 0, .7), inset 0 -1px 0 rgba(233, 238, 251, .06);
		perspective: 600px;
	}
	.die-wrap { width: 44px; height: 44px; perspective: 600px; }
	.die { position: relative; width: 44px; height: 44px; transform-style: preserve-3d; transition: transform .35s ease; }
	.die.tumbling { animation: tumble .75s cubic-bezier(.3, .7, .4, 1) forwards; }
	.face {
		position: absolute; inset: 0; backface-visibility: hidden;
		background: linear-gradient(145deg, #1a2947, #0b1322);
		border: 1px solid var(--border-strong); border-radius: 8px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, .14);
	}
	.pip {
		position: absolute; width: 9px; height: 9px; margin: -4.5px; border-radius: 999px;
		background: var(--signal-ion); box-shadow: 0 0 5px rgba(75, 225, 255, .8);
	}
	.total { font-family: var(--font-mono); font-size: 12px; letter-spacing: .08em; color: var(--signal-amber); font-variant-numeric: tabular-nums; }
	@keyframes tumble {
		0% { transform: rotateX(0) rotateY(0) rotateZ(0) translateY(0); }
		25% { transform: rotateX(320deg) rotateY(200deg) rotateZ(120deg) translateY(-14px); }
		55% { transform: rotateX(640deg) rotateY(480deg) rotateZ(260deg) translateY(-6px); }
		80% { transform: rotateX(900deg) rotateY(720deg) rotateZ(360deg) translateY(2px); }
		100% { transform: rotateX(1080deg) rotateY(900deg) rotateZ(450deg) translateY(0); }
	}
	@media (prefers-reduced-motion: reduce) {
		.die.tumbling { animation: none; }
		.die { transition: none; }
	}
</style>

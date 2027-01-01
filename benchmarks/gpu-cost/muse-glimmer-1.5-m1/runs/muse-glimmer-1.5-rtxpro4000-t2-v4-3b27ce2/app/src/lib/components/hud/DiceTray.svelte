<script lang="ts">
	let { values, rolling, total }: { values: [number, number]; rolling: boolean; total: number | null } = $props();

	const FACE_ROT: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(90deg) rotateY(0deg)",
		3: "rotateX(0deg) rotateY(-90deg)",
		4: "rotateX(0deg) rotateY(90deg)",
		5: "rotateX(-90deg) rotateY(0deg)",
		6: "rotateX(0deg) rotateY(180deg)",
	};
	const FACE_TRANSFORM: Record<number, string> = {
		1: "translateZ(22px)",
		2: "rotateX(-90deg) translateZ(22px)",
		3: "rotateY(90deg) translateZ(22px)",
		4: "rotateY(-90deg) translateZ(22px)",
		5: "rotateX(90deg) translateZ(22px)",
		6: "rotateY(180deg) translateZ(22px)",
	};
	const PIPS: Record<number, [number, number][]> = {
		1: [[50, 50]],
		2: [[30, 30], [70, 70]],
		3: [[28, 28], [50, 50], [72, 72]],
		4: [[30, 30], [70, 30], [30, 70], [70, 70]],
		5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
		6: [[30, 28], [70, 28], [30, 50], [70, 50], [30, 72], [70, 72]],
	};
</script>

<div class="tray" aria-label="dice tray">
	{#each values as value, i (i)}
		<div class="scene">
			<div class="cube" class:rolling style="transform: {rolling ? undefined : FACE_ROT[value]}">
				{#each [1, 2, 3, 4, 5, 6] as face (face)}
					<div class="face" style="transform: {FACE_TRANSFORM[face]}">
						{#each PIPS[face] as pip (pip[0] + "-" + pip[1])}
							<span class="pip" style="left: {pip[0]}%; top: {pip[1]}%"></span>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	{/each}
	<span class="font-mono total" data-testid="dice-total">{total === null ? "--" : total}</span>
</div>

<style>
	.tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		padding: 12px;
		background: linear-gradient(180deg, #05080f, #0a101d);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(233, 238, 251, 0.06);
		perspective: 500px;
	}
	.scene { width: 44px; height: 44px; perspective: 400px; }
	.cube {
		position: relative;
		width: 44px;
		height: 44px;
		transform-style: preserve-3d;
		transition: transform 140ms ease-out;
	}
	.cube.rolling { animation: tumble 620ms cubic-bezier(0.3, 0.7, 0.4, 1); }
	.face {
		position: absolute;
		inset: 0;
		background: linear-gradient(145deg, #16233b, #0a101d);
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		backface-visibility: hidden;
	}
	.pip {
		position: absolute;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--signal-ion);
		transform: translate(-50%, -50%);
		box-shadow: 0 0 4px rgba(75, 225, 255, 0.8);
	}
	.total {
		min-width: 2ch;
		text-align: center;
		font-size: 20px;
		font-weight: 700;
		color: var(--signal-ion);
	}
	@keyframes tumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg); }
		25% { transform: rotateX(420deg) rotateY(260deg) rotateZ(90deg) translateY(-8px); }
		55% { transform: rotateX(760deg) rotateY(620deg) rotateZ(-60deg); }
		80% { transform: rotateX(990deg) rotateY(900deg) rotateZ(30deg) translateY(-4px); }
		100% { transform: rotateX(1080deg) rotateY(1080deg) rotateZ(0deg); }
	}
	@media (prefers-reduced-motion: reduce) {
		.cube.rolling { animation: none; }
		.cube { transition: none; }
	}
</style>

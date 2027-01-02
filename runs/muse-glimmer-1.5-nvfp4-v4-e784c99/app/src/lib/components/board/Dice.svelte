<script lang="ts">
	import { DICE_TUMBLE_MS } from "$lib/stores/choreography";

	// Faces: front 1, back 6, right 3, left 4, top 2, bottom 5 (opposites sum to 7).
	const FACES = [
		{ value: 1, transform: "rotateY(0deg) translateZ(18px)" },
		{ value: 6, transform: "rotateY(180deg) translateZ(18px)" },
		{ value: 3, transform: "rotateY(90deg) translateZ(18px)" },
		{ value: 4, transform: "rotateY(-90deg) translateZ(18px)" },
		{ value: 2, transform: "rotateX(90deg) translateZ(18px)" },
		{ value: 5, transform: "rotateX(-90deg) translateZ(18px)" },
	] as const;

	const FINAL_ROTATION: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(-90deg) rotateY(0deg)",
		3: "rotateY(-90deg) rotateX(0deg)",
		4: "rotateY(90deg) rotateX(0deg)",
		5: "rotateX(90deg) rotateY(0deg)",
		6: "rotateX(0deg) rotateY(180deg)",
	};

	let {
		faces = [1, 1],
		rolling = false,
		rollKey = 0,
	}: { faces?: readonly [number, number]; rolling?: boolean; rollKey?: number } = $props();

	function pips(value: number): [number, number][] {
		const grid: Record<number, [number, number][]> = {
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
				[2, 0],
				[0, 2],
				[2, 2],
			],
			5: [
				[0, 0],
				[2, 0],
				[1, 1],
				[0, 2],
				[2, 2],
			],
			6: [
				[0, 0],
				[2, 0],
				[0, 1],
				[2, 1],
				[0, 2],
				[2, 2],
			],
		};
		return grid[value] ?? [[1, 1]];
	}
</script>

<div class="dice-tray">
	{#each faces as value, i (i)}
		{#key rollKey}
			<div
				class="die"
				class:tumbling={rolling}
				style="--final: {FINAL_ROTATION[value]}; --tumble: {DICE_TUMBLE_MS}ms"
				data-die={i}
				data-value={rolling ? "" : value}
			>
				{#each FACES as face (face.value)}
					<div class="face" style="transform: {face.transform}">
						{#each pips(face.value) as pip (pip[0] * 3 + pip[1])}
							<span class="pip" style="grid-area: {pip[1] + 1} / {pip[0] + 1}"></span>
						{/each}
					</div>
				{/each}
			</div>
		{/key}
	{/each}
</div>

<style>
	.dice-tray {
		position: relative;
		flex-shrink: 0;
		display: flex;
		justify-content: center;
		gap: 14px;
		padding: 1px;
		border-radius: 8px;
		background:
			radial-gradient(ellipse at 50% 0%, rgba(75, 225, 255, 0.08), transparent 60%),
			var(--background);
		box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(233, 238, 251, 0.06);
		perspective: 500px;
	}
	.die {
		position: relative;
		width: 36px;
		height: 36px;
		transform-style: preserve-3d;
		transform: var(--final);
	}
	.die.tumbling {
		animation: tumble var(--tumble) cubic-bezier(0.25, 0.8, 0.35, 1) both;
	}
	.face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template: repeat(3, 1fr) / repeat(3, 1fr);
		padding: 6px;
		border-radius: 6px;
		border: 1px solid var(--border-strong);
		background: linear-gradient(160deg, var(--surface-elevated), var(--card));
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	.pip {
		width: 8px;
		height: 8px;
		align-self: center;
		justify-self: center;
		border-radius: 999px;
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgba(75, 225, 255, 0.6);
	}
	@keyframes tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg);
		}
		55% {
			transform: rotateX(520deg) rotateY(340deg) rotateZ(120deg);
		}
		80% {
			transform: rotateX(620deg) rotateY(400deg) rotateZ(-30deg) translateY(-4px);
		}
		100% {
			transform: var(--final);
		}
	}
	@media (max-width: 639px) {
	.die {
		width: 32px;
		height: 32px;
	}
	.dice-tray {
		gap: 10px;
		padding: 2px;
	}
}
@media (prefers-reduced-motion: reduce) {
		.die.tumbling {
			animation: none;
		}
	}
</style>

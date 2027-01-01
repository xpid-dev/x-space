<script lang="ts">
	let {
		value,
		rolling = false,
		reducedMotion = false,
	}: { value: number; rolling?: boolean; reducedMotion?: boolean } = $props();

	// Face -> cube rotation bringing that face to the front.
	// Faces: 1 front, 6 back, 2 right, 5 left, 3 top, 4 bottom.
	const FACE_ROTATION: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(0deg) rotateY(-90deg)",
		3: "rotateX(-90deg) rotateY(0deg)",
		4: "rotateX(90deg) rotateY(0deg)",
		5: "rotateX(0deg) rotateY(90deg)",
		6: "rotateX(0deg) rotateY(180deg)",
	};

	const PIPS: Record<number, [number, number][]> = {
		1: [[2, 2]],
		2: [[1, 1], [3, 3]],
		3: [[1, 1], [2, 2], [3, 3]],
		4: [[1, 1], [1, 3], [3, 1], [3, 3]],
		5: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]],
		6: [[1, 1], [1, 2], [1, 3], [3, 1], [3, 2], [3, 3]],
	};

	const transform = $derived(
		rolling && !reducedMotion ? undefined : `translateZ(-28px) ${FACE_ROTATION[value] ?? FACE_ROTATION[1]}`,
	);
</script>

<div class="tray-die" role="img" data-dice-value={value} aria-label="Die showing {value}">
	<div class="cube" class:rolling class:reduced={reducedMotion} style:transform>
		{#each [1, 2, 3, 4, 5, 6] as face (face)}
			<div class="face face-{face}">
				{#each PIPS[face] ?? [] as [r, c] (r + "-" + c)}
					<span class="pip" style="grid-row: {r}; grid-column: {c}"></span>
				{/each}
			</div>
		{/each}
	</div>
</div>

<style>
	.tray-die {
		perspective: 320px;
		width: 56px;
		height: 56px;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.cube {
		position: relative;
		width: 48px;
		height: 48px;
		transform-style: preserve-3d;
		transition: transform 0.18s ease-out;
	}
	.cube.rolling {
		animation: tumble 650ms cubic-bezier(0.3, 0.6, 0.4, 1);
	}
	.cube.reduced {
		animation: none;
		transition: none;
	}
	@keyframes tumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg); }
		25% { transform: rotateX(280deg) rotateY(160deg) rotateZ(90deg); }
		50% { transform: rotateX(520deg) rotateY(380deg) rotateZ(-60deg); }
		75% { transform: rotateX(720deg) rotateY(540deg) rotateZ(30deg); }
		100% { transform: rotateX(900deg) rotateY(720deg) rotateZ(0deg); }
	}
	.face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 7px;
		background: #0e1628;
		border: 1px solid var(--border-strong);
		backface-visibility: hidden;
	}
	.face-1 { transform: translateZ(24px); }
	.face-6 { transform: rotateY(180deg) translateZ(24px); }
	.face-2 { transform: rotateY(90deg) translateZ(24px); }
	.face-5 { transform: rotateY(-90deg) translateZ(24px); }
	.face-3 { transform: rotateX(90deg) translateZ(24px); }
	.face-4 { transform: rotateX(-90deg) translateZ(24px); }
	.pip {
		width: 70%;
		height: 70%;
		margin: auto;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgba(75, 225, 255, 0.7);
	}
</style>

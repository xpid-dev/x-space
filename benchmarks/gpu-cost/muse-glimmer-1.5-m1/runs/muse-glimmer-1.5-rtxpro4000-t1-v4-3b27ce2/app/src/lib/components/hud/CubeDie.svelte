<script lang="ts">
	let { value, tumbling = false, accent = 'var(--signal-ion)' }: {
		value: number;
		tumbling?: boolean;
		accent?: string;
	} = $props();

	// Faces: front 1, right 3, back 6, left 4, top 2, bottom 5.
	const FACE_TRANSFORMS: Record<number, string> = {
		1: 'rotateY(0deg) translateZ(1.7rem)',
		3: 'rotateY(90deg) translateZ(1.7rem)',
		6: 'rotateY(180deg) translateZ(1.7rem)',
		4: 'rotateY(-90deg) translateZ(1.7rem)',
		2: 'rotateX(90deg) translateZ(1.7rem)',
		5: 'rotateX(-90deg) translateZ(1.7rem)',
	};
	const SHOW: Record<number, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		2: 'rotateX(-90deg) rotateY(0deg)',
		3: 'rotateX(0deg) rotateY(-90deg)',
		4: 'rotateX(0deg) rotateY(90deg)',
		5: 'rotateX(90deg) rotateY(0deg)',
		6: 'rotateX(0deg) rotateY(180deg)',
	};
	const PIPS: Record<number, number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};
</script>

<div class="die-wrap" aria-label="Die showing {value}" role="img">
	<div class="die" class:tumbling style="transform: {tumbling ? '' : SHOW[value]}; --accent: {accent}">
		{#each [1, 2, 3, 4, 5, 6] as face (face)}
			<div class="face" style="transform: {FACE_TRANSFORMS[face]}">
				<div class="pips">
					{#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as cell (cell)}
						<span class="pip" class:on={PIPS[face]?.includes(cell)}></span>
					{/each}
				</div>
			</div>
		{/each}
	</div>
</div>

<style>
	.die-wrap { perspective: 500px; display: grid; place-items: center; width: 3.4rem; height: 3.4rem; }
	.die {
		position: relative;
		width: 3.4rem;
		height: 3.4rem;
		transform-style: preserve-3d;
		transition: transform 0.22s ease-out;
	}
	.die.tumbling { animation: tumble 0.7s cubic-bezier(0.3, 0.7, 0.4, 1); }
	@keyframes tumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg); }
		35% { transform: rotateX(320deg) rotateY(240deg) rotateZ(60deg) translateY(-0.6rem); }
		70% { transform: rotateX(620deg) rotateY(560deg) rotateZ(140deg); }
		100% { transform: rotateX(720deg) rotateY(720deg) rotateZ(180deg); }
	}
	.face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		background: linear-gradient(145deg, #16233b, #0a101d);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
		backface-visibility: hidden;
	}
	.pips { display: grid; grid-template-columns: repeat(3, 0.55rem); grid-template-rows: repeat(3, 0.55rem); }
	.pip { border-radius: 999px; }
	.pip.on { background: var(--accent); box-shadow: 0 0 6px var(--accent); }
	@media (prefers-reduced-motion: reduce) {
		.die { transition: none; }
		.die.tumbling { animation: none; }
	}
</style>

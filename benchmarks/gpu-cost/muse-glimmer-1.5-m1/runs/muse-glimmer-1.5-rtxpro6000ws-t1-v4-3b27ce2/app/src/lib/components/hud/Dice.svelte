<script lang="ts">
	let { value, tumbling = false, label }: { value: number; tumbling?: boolean; label: string } = $props();

	const PIPS: Record<number, [number, number][]> = {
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

	// Face transforms: front 1, top 2, right 3, left 4, bottom 5, back 6.
	const FACE_TRANSFOR: Record<number, string> = {
		1: "rotateY(0deg) translateZ(var(--dice-half))",
		2: "rotateX(90deg) translateZ(var(--dice-half))",
		3: "rotateY(90deg) translateZ(var(--dice-half))",
		4: "rotateY(-90deg) translateZ(var(--dice-half))",
		5: "rotateX(-90deg) translateZ(var(--dice-half))",
		6: "rotateY(180deg) translateZ(var(--dice-half))",
	};

	// Rotation that brings the wanted value to the front.
	const SHOW: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(-90deg) rotateY(0deg)",
		3: "rotateX(0deg) rotateY(-90deg)",
		4: "rotateX(0deg) rotateY(90deg)",
		5: "rotateX(90deg) rotateY(0deg)",
		6: "rotateX(0deg) rotateY(180deg)",
	};
</script>

<div class="dice-tray" role="img" aria-label="{label}: showing {value}">
	<div class="cube {tumbling ? 'tumbling' : ''}" style="transform: {SHOW[value] ?? SHOW[1]}">
		{#each [1, 2, 3, 4, 5, 6] as face (face)}
			<div class="face" style="transform: {FACE_TRANSFOR[face]}">
				<div class="pips">
					{#each Array(3).fill(0).map((_, i) => i) as row (row)}
						{#each Array(3).fill(0).map((_, i) => i) as col (col)}
							<span class="pip" class:on={(PIPS[face] ?? []).some(([r, c]) => r === row && c === col)}></span>
						{/each}
					{/each}
				</div>
			</div>
		{/each}
	</div>
</div>

<style>
	.dice-tray {
		--dice-size: 40px;
		--dice-half: 20px;
		perspective: 300px;
		display: grid;
		place-items: center;
		padding: 6px;
	}
	.cube {
		width: var(--dice-size);
		height: var(--dice-size);
		position: relative;
		transform-style: preserve-3d;
		transition: transform 160ms ease-out;
	}
	.cube.tumbling {
		animation: tumble 650ms cubic-bezier(0.3, 0.7, 0.4, 1);
	}
	.face {
		position: absolute;
		inset: 0;
		background: linear-gradient(145deg, #182640, #0a101d);
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		backface-visibility: hidden;
		display: grid;
		place-items: center;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	.pips {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		width: 70%;
		height: 70%;
	}
	.pip {
		width: 70%;
		height: 70%;
		margin: auto;
		border-radius: 50%;
		background: transparent;
	}
	.pip.on {
		background: var(--signal-ion);
		box-shadow: 0 0 4px var(--signal-ion);
	}
	@keyframes tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateZ(0);
		}
		25% {
			transform: rotateX(340deg) rotateY(200deg) rotateZ(60deg) translateZ(10px);
		}
		60% {
			transform: rotateX(560deg) rotateY(470deg) rotateZ(-40deg) translateZ(-6px);
		}
		100% {
			transform: rotateX(720deg) rotateY(720deg) rotateZ(0deg) translateZ(0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.cube {
			transition: none;
		}
		.cube.tumbling {
			animation: none;
		}
	}
</style>

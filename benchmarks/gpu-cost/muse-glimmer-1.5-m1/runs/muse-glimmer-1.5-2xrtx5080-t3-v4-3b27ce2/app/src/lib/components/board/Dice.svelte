<script lang="ts">
	let { face, rolling = false, label }: { face: number; rolling?: boolean; label: string } = $props();

	// Rotation that brings each face to the front.
	const ORIENT: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(0deg) rotateY(-90deg)",
		3: "rotateX(0deg) rotateY(180deg)",
		4: "rotateX(0deg) rotateY(90deg)",
		5: "rotateX(-90deg) rotateY(0deg)",
		6: "rotateX(90deg) rotateY(0deg)",
	};
	const PIPS: Record<number, [number, number][]> = {
		1: [[1, 1]],
		2: [[0, 0], [2, 2]],
		3: [[0, 0], [1, 1], [2, 2]],
		4: [[0, 0], [0, 2], [2, 0], [2, 2]],
		5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
		6: [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]],
	};
	const FACE_TRANSFORM: Record<number, string> = {
		1: "rotateY(0deg) translateZ(28px)",
		2: "rotateY(90deg) translateZ(28px)",
		3: "rotateY(180deg) translateZ(28px)",
		4: "rotateY(-90deg) translateZ(28px)",
		5: "rotateX(90deg) translateZ(28px)",
		6: "rotateX(-90deg) translateZ(28px)",
	};
</script>

<div class="tray" aria-label="{label} die showing {face}" role="img">
	<div class="cube" class:rolling style={!rolling ? `transform: ${ORIENT[face]} rotateX(-12deg) rotateY(10deg)` : ""}>
		{#each [1, 2, 3, 4, 5, 6] as n (n)}
			<div class="face" style="transform: {FACE_TRANSFORM[n]}">
				{#each PIPS[n] as [col, row] (col + "-" + row)}
					<span class="pip" style="grid-column: {col + 1}; grid-row: {row + 1}"></span>
				{/each}
			</div>
		{/each}
	</div>
	<span class="badge">{face}</span>
</div>

<style>
	.tray { position: relative; display: grid; place-items: center; width: 64px; height: 64px; perspective: 320px; background: radial-gradient(circle at 50% 35%, #16233b, #0a101d 70%); border: 1px solid var(--border-strong); border-radius: 10px; box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.7); }
	.cube { position: relative; width: 56px; height: 56px; transform-style: preserve-3d; transition: transform 0.28s ease; }
	.cube.rolling { animation: tumble 0.7s cubic-bezier(0.3, 0.7, 0.4, 1); }
	.face { position: absolute; inset: 0; display: grid; grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(3, 1fr); place-items: center; padding: 9px; background: linear-gradient(145deg, #e9eefb, #b9c4dd); border: 2px solid #1b2537; border-radius: 8px; backface-visibility: hidden; }
	.pip { width: 9px; height: 9px; border-radius: 50%; background: #03121a; box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.6); }
	.badge { position: absolute; right: -7px; bottom: -7px; min-width: 20px; height: 20px; display: grid; place-items: center; padding: 0 4px; font-family: var(--font-mono); font-size: 0.7rem; font-weight: 700; color: #03121a; background: var(--signal-amber); border-radius: 4px; }
	@keyframes tumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg); }
		35% { transform: rotateX(420deg) rotateY(300deg) rotateZ(120deg); }
		70% { transform: rotateX(720deg) rotateY(660deg) rotateZ(260deg); }
		100% { transform: rotateX(720deg) rotateY(720deg) rotateZ(360deg); }
	}
	@media (max-width: 640px) { .tray { width: 52px; height: 52px; } .cube { width: 46px; height: 46px; } }
	@media (prefers-reduced-motion: reduce) { .cube.rolling { animation: none; } .cube { transition: none; } }
</style>

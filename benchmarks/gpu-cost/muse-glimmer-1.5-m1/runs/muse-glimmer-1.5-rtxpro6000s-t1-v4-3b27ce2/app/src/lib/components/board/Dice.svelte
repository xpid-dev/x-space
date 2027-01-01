<script lang="ts">
	import { FACE_ORIENTATIONS, nearestSpin } from "$lib/choreography";

	interface Props {
		face: number;
		rolling: boolean;
		reducedMotion: boolean;
		rollId: number;
	}
	let { face, rolling, reducedMotion, rollId }: Props = $props();

	let rotX = $state(0);
	let rotY = $state(0);
	let tumbling = $state(false);
	// Non-reactive accumulator: reading $state here would self-trigger the effect.
	let lastRot = { x: 0, y: 0 };

	$effect(() => {
		void rollId;
		const target = FACE_ORIENTATIONS[face] ?? { x: 0, y: 0 };
		if (reducedMotion || !rolling) {
			tumbling = false;
			lastRot = { x: target.x, y: target.y };
			rotX = target.x;
			rotY = target.y;
			return;
		}
		tumbling = true;
		lastRot = { x: nearestSpin(lastRot.x, target.x), y: nearestSpin(lastRot.y, target.y) };
		rotX = lastRot.x;
		rotY = lastRot.y;
	});

	const PIPS: Record<number, number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};

	const FACE_TRANSFORMS: Record<number, string> = {
		1: "rotateY(0deg) translateZ(28px)",
		2: "rotateX(90deg) translateZ(28px)",
		3: "rotateY(90deg) translateZ(28px)",
		4: "rotateY(-90deg) translateZ(28px)",
		5: "rotateX(-90deg) translateZ(28px)",
		6: "rotateY(180deg) translateZ(28px)",
	};

	const faces = [1, 2, 3, 4, 5, 6];
</script>

<div
	class="flex min-h-11 min-w-11 items-center justify-center rounded-md bg-black/50 shadow-inner ring-1 ring-[var(--border-strong)]"
	style="perspective: 320px;"
	aria-label="Die showing {face}"
	role="img"
	data-testid="die"
>
	<div style="transform: rotateX(-12deg) rotateY(14deg); transform-style: preserve-3d;">
	<div
		class="relative h-14 w-14"
		style="transform-style: preserve-3d; transform: rotateX({rotX}deg) rotateY({rotY}deg); transition: transform {tumbling
			? '650ms cubic-bezier(.2,.7,.3,1)'
			: '0ms'};"
	>
		{#each faces as value (value)}
			<div
				class="absolute inset-0 flex items-center justify-center rounded-md bg-[#111b2f] shadow-md ring-1 ring-[var(--border-strong)]"
				style="backface-visibility: hidden; transform: {FACE_TRANSFORMS[value]};"
			>
				<div class="grid h-9 w-9 grid-cols-3 grid-rows-3">
					{#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as cell (cell)}
						<span
							class="flex items-center justify-center"
							><span
								class="h-2 w-2 rounded-full {PIPS[value]?.includes(cell)
									? 'bg-[var(--signal-amber)] shadow-[0_0_4px_rgba(255,184,77,.7)]'
									: 'bg-transparent'}"
							></span
						></span>
					{/each}
				</div>
			</div>
		{/each}
	</div>
	</div>
</div>

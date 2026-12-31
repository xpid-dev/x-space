<script lang="ts">
	import type { DieFace } from "$lib/engine/types";
	import { choreographer } from "$lib/motion/choreography.svelte";

	/** Physical face placement inside the cube (front/back/right/left/top/bottom). */
	const FACE_PLACEMENT: Record<DieFace, string> = {
		1: "translateZ(var(--die-half))",
		2: "rotateY(180deg) translateZ(var(--die-half))",
		3: "rotateY(90deg) translateZ(var(--die-half))",
		4: "rotateY(-90deg) translateZ(var(--die-half))",
		5: "rotateX(90deg) translateZ(var(--die-half))",
		6: "rotateX(-90deg) translateZ(var(--die-half))",
	};

	/** Cube rotation that presents face N to the viewer. */
	const FACE_SHOW_ROT: Record<DieFace, { x: number; y: number }> = {
		1: { x: 0, y: 0 },
		2: { x: 0, y: 180 },
		3: { x: 0, y: -90 },
		4: { x: 0, y: 90 },
		5: { x: -90, y: 0 },
		6: { x: 90, y: 0 },
	};

	/** Pip occupancy per face on a 3×3 grid (cells 1–9, reading order). */
	const PIP_LAYOUT: Record<DieFace, readonly number[]> = {
		1: [5],
		2: [1, 9],
		3: [1, 5, 9],
		4: [1, 3, 7, 9],
		5: [1, 3, 5, 7, 9],
		6: [1, 3, 4, 6, 7, 9],
	};

	const CELLS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
	const FACES: readonly DieFace[] = [1, 2, 3, 4, 5, 6];

	let dieA = $state<HTMLElement | null>(null);
	let dieB = $state<HTMLElement | null>(null);
	let animA: Animation | null = null;
	let animB: Animation | null = null;

	let total = $derived(
		choreographer.dice.faces
			? choreographer.dice.faces[0] + choreographer.dice.faces[1]
			: null,
	);

	function showFaceTransform(face: DieFace): string {
		const rot = FACE_SHOW_ROT[face];
		return `rotateX(${rot.x}deg) rotateY(${rot.y}deg)`;
	}

	function reducedMotion(): boolean {
		return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	}

	function tumbleDie(el: HTMLElement, face: DieFace, durationMs: number, seed: number): Animation | null {
		const rot = FACE_SHOW_ROT[face];
		// Settle the base transform on the target face first: WAAPI overrides
		// during the tumble, and there is no snap-back when it ends.
		el.style.transform = showFaceTransform(face);
		const spinsX = 360 * (2 + (seed % 2));
		const spinsY = 360 * (2 + ((seed + 1) % 2));
		const spinsZ = 360 * (1 + (seed % 2));
		return el.animate(
			[
				{ transform: "rotateX(-24deg) rotateY(32deg) rotateZ(0deg)" },
				{
					offset: 0.45,
					transform: `rotateX(${Math.round(spinsX * 0.55)}deg) rotateY(${Math.round(spinsY * 0.5)}deg) rotateZ(${Math.round(spinsZ * 0.5)}deg)`,
				},
				{
					transform: `rotateX(${spinsX + rot.x}deg) rotateY(${spinsY + rot.y}deg) rotateZ(${spinsZ}deg)`,
				},
			],
			{ duration: durationMs, easing: "cubic-bezier(0.3, 0.4, 0.25, 1)" },
		);
	}

	function recoilDie(el: HTMLElement): void {
		const base = el.style.transform;
		el.animate(
			[
				{ transform: `${base} scale(1)` },
				{ offset: 0.4, transform: `${base} scale(1.09)` },
				{ transform: `${base} scale(1)` },
			],
			{ duration: 180, easing: "cubic-bezier(0.3, 0.6, 0.4, 1)" },
		);
	}

	$effect(() => {
		const dice = choreographer.dice;
		const a = dieA;
		const b = dieB;
		if (!dice.faces || !a || !b) return;
		const reduced = reducedMotion();
		if (dice.phase === "tumbling") {
			if (reduced || dice.tumbleMs <= 0) {
				a.style.transform = showFaceTransform(dice.faces[0]);
				b.style.transform = showFaceTransform(dice.faces[1]);
				return;
			}
			animA?.cancel();
			animB?.cancel();
			animA = tumbleDie(a, dice.faces[0], dice.tumbleMs, 0);
			animB = tumbleDie(b, dice.faces[1], dice.tumbleMs, 1);
			return;
		}
		if (dice.phase === "settled") {
			animA?.cancel();
			animB?.cancel();
			a.style.transform = showFaceTransform(dice.faces[0]);
			b.style.transform = showFaceTransform(dice.faces[1]);
			if (!reduced) {
				recoilDie(a);
				recoilDie(b);
			}
		}
	});
</script>

<!-- Recessed tactical dice tray: two physical CSS 3D cubes (preserve-3d),
     cyan/amber pips, tumble → landing recoil → total badge lock-in. -->
<div class="dice-tray" data-dice-tray data-dice-phase={choreographer.dice.phase}>
	<div class="dice-bezel" aria-hidden="true">
		<div class="dice-scene">
			{#snippet dieFaces()}
				{#each FACES as face (face)}
					<div class="die-face" style:transform={FACE_PLACEMENT[face]} data-face={face}>
						{#each CELLS as cell (cell)}
							<span
								class="die-pip"
								class:die-pip-on={PIP_LAYOUT[face].includes(cell)}
								class:die-pip-accent={face === 1 && cell === 5}
							></span>
						{/each}
					</div>
				{/each}
			{/snippet}
			<div class="die" bind:this={dieA} style:--die-half="calc(var(--die-size) / 2)">
				{@render dieFaces()}
			</div>
			<div class="die" bind:this={dieB} style:--die-half="calc(var(--die-size) / 2)">
				{@render dieFaces()}
			</div>
		</div>
	</div>
	{#key choreographer.dice.rollNonce}
		{#if choreographer.dice.phase === "settled" && total !== null}
			<div class="dice-total" data-dice-total={total}>TOTAL {String(total).padStart(2, "0")}</div>
		{/if}
	{/key}
</div>

<style>
	.dice-tray {
		--die-size: clamp(30px, 6.4vmin, 50px);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		flex: none;
	}

	.dice-bezel {
		padding: clamp(8px, 1.4vmin, 14px);
		border-radius: 12px;
		border: 1px solid var(--border-strong);
		background:
			radial-gradient(120% 100% at 50% 0%, rgba(233, 238, 251, 0.05), transparent 55%),
			linear-gradient(180deg, #05080f 0%, var(--muted) 100%);
		box-shadow:
			inset 0 2px 10px rgba(0, 0, 0, 0.8),
			inset 0 -1px 0 rgba(233, 238, 251, 0.06),
			0 1px 0 rgba(233, 238, 251, 0.05);
	}

	.dice-scene {
		display: flex;
		gap: clamp(10px, 1.8vmin, 18px);
		perspective: 460px;
		transform: rotateX(-14deg);
		transform-style: preserve-3d;
	}

	.die {
		position: relative;
		width: var(--die-size);
		height: var(--die-size);
		/* Idle rest pose matches the tumble's opening keyframe so the cube
		   reads as a 3D object at rest (WAAPI/inline transforms override it
		   once a roll is live). */
		transform: rotateX(-24deg) rotateY(32deg);
		transform-style: preserve-3d;
		will-change: transform;
	}

	.die-face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 14%;
		border-radius: 18%;
		border: 1px solid var(--border-strong);
		background:
			radial-gradient(90% 90% at 30% 20%, rgba(233, 238, 251, 0.1), transparent 60%),
			linear-gradient(160deg, var(--surface-bezel) 0%, #0a101d 85%);
		backface-visibility: hidden;
		box-shadow: inset 0 0 8px rgba(0, 0, 0, 0.55);
	}

	.die-pip {
		border-radius: 50%;
	}

	.die-pip-on {
		background: var(--signal-ion);
		box-shadow: 0 0 5px rgba(75, 225, 255, 0.75);
	}

	.die-pip-accent.die-pip-on {
		background: var(--signal-amber);
		box-shadow: 0 0 6px rgba(255, 184, 77, 0.8);
	}

	.dice-total {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: clamp(9px, 1.5vmin, 12px);
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--signal-ion);
		text-shadow: 0 0 10px rgba(75, 225, 255, 0.5);
		animation: dice-total-lock 240ms cubic-bezier(0.3, 0.6, 0.4, 1);
	}

	/* Reduced motion: same scoped selector wins on order (see app.css note). */
	@media (prefers-reduced-motion: reduce) {
		.dice-total {
			animation: none;
		}
	}
</style>
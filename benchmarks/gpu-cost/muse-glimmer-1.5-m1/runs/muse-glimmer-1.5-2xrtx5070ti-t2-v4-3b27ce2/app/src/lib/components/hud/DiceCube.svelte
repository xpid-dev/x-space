<script lang="ts">
	import "./dice.css";

	let { value, tumbling = false, testId }: { value: number; tumbling?: boolean; testId: string } =
		$props();

	const PIPS: Record<number, [number, number][]> = {
		1: [[50, 50]],
		2: [
			[28, 28],
			[72, 72],
		],
		3: [
			[28, 28],
			[50, 50],
			[72, 72],
		],
		4: [
			[28, 28],
			[72, 28],
			[28, 72],
			[72, 72],
		],
		5: [
			[28, 28],
			[72, 28],
			[50, 50],
			[28, 72],
			[72, 72],
		],
		6: [
			[28, 28],
			[72, 28],
			[28, 50],
			[72, 50],
			[28, 72],
			[72, 72],
		],
	};

	const FACE_ROTATIONS: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		6: "rotateX(0deg) rotateY(180deg)",
		3: "rotateX(0deg) rotateY(-90deg)",
		4: "rotateX(0deg) rotateY(90deg)",
		2: "rotateX(-90deg) rotateY(0deg)",
		5: "rotateX(90deg) rotateY(0deg)",
	};

	function faceStyle(face: number): string {
		const transforms: Record<number, string> = {
			1: "translateZ(28px)",
			6: "rotateY(180deg) translateZ(28px)",
			3: "rotateY(90deg) translateZ(28px)",
			4: "rotateY(-90deg) translateZ(28px)",
			2: "rotateX(90deg) translateZ(28px)",
			5: "rotateX(-90deg) translateZ(28px)",
		};
		return `transform: ${transforms[face]};`;
	}
</script>

<div class="dice-stage" data-testid={testId}>
	<!-- Per-face tumble keyframes end exactly on FACE_ROTATIONS[value], so the
	     fill-forwards hold (until choreography finish) shows the rolled face. -->
	<div
		class="dice-cube {tumbling ? `dice-tumbling dice-tumble-to-${value}` : 'dice-settled'}"
		style="transform: {FACE_ROTATIONS[value]};"
		role="img"
		aria-label="Die showing {value}"
	>
		{#each [1, 2, 3, 4, 5, 6] as face (face)}
			<div class="dice-face" style={faceStyle(face)}>
				<svg viewBox="0 0 100 100" aria-hidden="true">
					{#each PIPS[face] as pip (pip[0] * 100 + pip[1])}
						<circle cx={pip[0]} cy={pip[1]} r="8" fill="var(--signal-amber)" />
					{/each}
				</svg>
			</div>
		{/each}
	</div>
</div>

<script lang="ts">
	// Face -> cube rotation that brings that face front. Face transforms
	// live in app.css (.die-face[data-face]); keep this table in sync there.
	const ROTATIONS: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(0deg) rotateY(-90deg)",
		3: "rotateX(-90deg) rotateY(0deg)",
		4: "rotateX(90deg) rotateY(0deg)",
		5: "rotateX(0deg) rotateY(90deg)",
		6: "rotateX(0deg) rotateY(180deg)",
	};
	let { value, tumbling = false }: { value: number; tumbling?: boolean } = $props();
	const faces = [1, 2, 3, 4, 5, 6];
</script>

<div class="die-scene" aria-label="Die showing {value}">
	<div class="die {tumbling ? 'die-tumbling' : ''}" style="transform: {ROTATIONS[value] ?? ROTATIONS[1]}">
		{#each faces as face (face)}
			<div class="die-face" data-face={face}>
				<span class="die-value">{face}</span>
			</div>
		{/each}
	</div>
</div>

<style>
	.die-scene {
		perspective: 400px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 52px;
		height: 52px;
	}
	.die {
		position: relative;
		width: 44px;
		height: 44px;
		transform-style: preserve-3d;
		transition: transform 180ms ease-out;
	}
	.die-tumbling {
		animation: die-tumble 700ms cubic-bezier(0.3, 0.7, 0.4, 1);
	}
	.die-face {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		background: #0d1526;
		border: 1px solid var(--border-strong);
		border-radius: 7px;
		backface-visibility: hidden;
	}
	.die-face[data-face="1"] { transform: translateZ(22px); }
	.die-face[data-face="2"] { transform: rotateY(90deg) translateZ(22px); }
	.die-face[data-face="3"] { transform: rotateX(90deg) translateZ(22px); }
	.die-face[data-face="4"] { transform: rotateX(-90deg) translateZ(22px); }
	.die-face[data-face="5"] { transform: rotateY(-90deg) translateZ(22px); }
	.die-face[data-face="6"] { transform: rotateY(180deg) translateZ(22px); }
	.die-value {
		font-family: var(--font-mono);
		font-size: 20px;
		font-weight: 700;
		color: var(--signal-amber);
		font-variant-numeric: tabular-nums;
	}
	@keyframes die-tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateZ(0);
		}
		35% {
			transform: rotateX(420deg) rotateY(260deg) rotateZ(120deg) translateZ(10px);
		}
		70% {
			transform: rotateX(720deg) rotateY(540deg) rotateZ(240deg) translateZ(-6px);
		}
		100% {
			transform: rotateX(720deg) rotateY(540deg) rotateZ(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.die,
		.die-tumbling {
			animation: none;
			transition: none;
		}
	}
</style>

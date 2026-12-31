<script lang="ts">
	import { gameSession } from '$lib/stores/game.svelte';
	import BoardStage from '$lib/components/board/BoardStage.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
</script>

<!-- Setup is always the first screen; there is no path that skips it. -->
{#if gameSession.screen === 'setup'}
	<SetupScreen />
{:else}
	<div class="board-screen" data-board-screen>
		<BoardStage />
	</div>
{/if}

<style>
	.board-screen {
		width: 100%;
		height: 100dvh;
		overflow: hidden;
		animation: board-enter 300ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	/* 3D depth-settled screen entrance (DESIGN-BRIEF §5.8). */
	@keyframes board-enter {
		from {
			opacity: 0;
			transform: perspective(900px) rotateX(6deg) scale(0.99);
		}
		to {
			opacity: 1;
			transform: perspective(900px) rotateX(0deg) scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.board-screen {
			animation: none;
		}
	}
</style>
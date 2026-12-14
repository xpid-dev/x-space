<script lang="ts">
	import { onMount } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import type { PlayerCount } from '$lib/engine/types';
	import Setup from '$lib/components/Setup.svelte';
	import HelpScreen from '$lib/components/HelpScreen.svelte';
	import Board from '$lib/components/board/Board.svelte';
	import GraphicsBackdrop from '$lib/components/GraphicsBackdrop.svelte';
	import ResumeDialog from '$lib/components/ResumeDialog.svelte';
	import { game, type SetupOptions } from '$lib/stores/game-store.svelte';
	import { graphics } from '$lib/stores/graphics.svelte';

	const reducedMotion = new MediaQuery('(prefers-reduced-motion: reduce)');
	const screen = $derived(game.screen);
	/** Enhanced Visuals — only when motion is allowed (reduced-motion forces Classic). */
	const enhanced = $derived(graphics.enhanced && !reducedMotion.current);

	function transition(action: () => void) {
		if (!reducedMotion.current && typeof document !== 'undefined' && 'startViewTransition' in document) {
			(document as Document & { startViewTransition: (cb: () => void) => void }).startViewTransition(action);
		} else {
			action();
		}
	}

	function launch(count: PlayerCount, options: SetupOptions) {
		transition(() => game.startGame(count, options));
	}

	function newMatch() {
		transition(() => game.resetToSetup());
	}

	function openHelp() {
		transition(() => game.openHelp());
	}

	function closeHelp() {
		transition(() => game.closeHelp());
	}

	function resumeSaved() {
		game.resumeFromSave();
	}

	function discardSaved() {
		game.discardSavedGame();
	}

	onMount(() => {
		// Restore the in-progress match (if any) after the app mounts.
		game.restoreFromSave();
	});
</script>

<div class="app-shell" class:app-enhanced={enhanced}>
	{#if enhanced}
		<GraphicsBackdrop />
	{/if}
	<div class="starfield" aria-hidden="true"></div>
	<div class="app-content">
		{#key screen}
			<div class="screen-enter">
				{#if screen === 'setup'}
					<Setup onLaunch={launch} onHelp={openHelp} />
				{:else if screen === 'help'}
					<HelpScreen onBack={closeHelp} />
				{:else}
					<Board onNewMatch={newMatch} onHelp={openHelp} />
				{/if}
			</div>
		{/key}
	</div>
	{#if game.pendingResume}
		<ResumeDialog state={game.pendingResume} onResume={resumeSaved} onStartNew={discardSaved} />
	{/if}
</div>

<style>
	.app-shell {
		position: relative;
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
	}
	.app-content {
		position: relative;
		z-index: 1;
		flex: 1;
		display: flex;
		flex-direction: column;
	}
	.app-enhanced .starfield {
		display: none;
	}
	.screen-enter {
		flex: 1;
		display: flex;
		flex-direction: column;
		animation: screen-enter 420ms cubic-bezier(0.2, 0.9, 0.35, 1) both;
	}
	@keyframes screen-enter {
		from {
			opacity: 0;
			transform: translateY(14px) scale(0.99);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}
</style>

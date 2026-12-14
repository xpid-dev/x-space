<script lang="ts">
	import BoardScreen from '$lib/components/board/BoardScreen.svelte';
	import SpaceBackdrop from '$lib/components/graphics/SpaceBackdrop.svelte';
	import HelpScreen from '$lib/components/hud/HelpScreen.svelte';
	import SetupScreen from '$lib/components/hud/SetupScreen.svelte';
	import { game } from '$lib/stores/game.svelte';
	import { graphics } from '$lib/stores/graphics.svelte';
	import { installTestSeam } from '$lib/stores/test-seam';

	// Playwright seam: installs `window.__xspace` only with ?xspace-test.
	installTestSeam();

	// The screen follows the store: a live match means the board, otherwise setup.
	const screen = $derived(game.state === null ? 'setup' : 'board');

	// The Help overlay floats above whichever screen is live — it never
	// disturbs the active turn, it just pauses the world.
	let helpOpen = $state(false);
</script>

<svelte:head>
	<title>Space Monopoly — Orbital Command</title>
</svelte:head>

<!--
	Backdrop layers are mutually exclusive: Enhanced Visuals runs the animated
	canvas starfield; Classic HUD keeps the zero-GPU CSS sky. Reduced motion
	forces Classic upstream (see the graphics store), so heavy animation can
	never mount for users who prefer less motion.
-->
{#if graphics.effective === 'enhanced'}
	<SpaceBackdrop />
{:else}
	<div class="starfield" aria-hidden="true"></div>
{/if}

{#key screen}
	<div class="screen-in relative z-10">
		{#if screen === 'setup'}
			<SetupScreen
				saved={game.saved}
				onStart={(config) => game.start(config)}
				onResume={() => game.resume()}
				onDiscard={() => game.reset()}
				onHelp={() => (helpOpen = true)}
			/>
		{:else}
			<BoardScreen
				onNewGame={() => game.reset()}
				onHelp={() => (helpOpen = true)}
				modalOpen={helpOpen}
			/>
		{/if}
	</div>
{/key}

{#if helpOpen}
	<HelpScreen onClose={() => (helpOpen = false)} />
{/if}
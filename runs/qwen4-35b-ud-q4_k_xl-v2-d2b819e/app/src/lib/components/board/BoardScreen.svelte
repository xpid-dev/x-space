<script lang="ts">
	import { CircleQuestionMark, Rocket, RotateCcw } from '@lucide/svelte';
	import { Button } from '$lib/components/ui/button';
	import Board from '$lib/components/board/Board.svelte';
	import PropertyInspector from '$lib/components/board/PropertyInspector.svelte';
	import DialogHost from '$lib/components/dialogs/DialogHost.svelte';
	import GraphicsToggle from '$lib/components/hud/GraphicsToggle.svelte';
	import MuteToggle from '$lib/components/hud/MuteToggle.svelte';
	import TurnHandoff from '$lib/components/hud/TurnHandoff.svelte';
	import { sfx } from '$lib/audio/sfx';
	import { game } from '$lib/stores/game.svelte';

	let { onNewGame, onHelp, modalOpen = false }: {
		onNewGame: () => void;
		onHelp: () => void;
		/** True while the Help overlay owns the screen — shortcuts stand down. */
		modalOpen?: boolean;
	} = $props();

	// Keyboard shortcuts: R rolls, E ends the turn (the store guards phases).
	$effect(() => {
		function onKeydown(event: KeyboardEvent): void {
			if (modalOpen) return;
			if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
			const target = event.target;
			if (target instanceof HTMLElement && target.closest('input, textarea, [contenteditable]')) return;
			const key = event.key.toLowerCase();
			if (key === 'r') game.roll();
			else if (key === 'e') game.endTurn();
		}
		window.addEventListener('keydown', onKeydown);
		return () => window.removeEventListener('keydown', onKeydown);
	});

	// Web Audio autoplay policy: the first user gesture anywhere unlocks the
	// shared AudioContext so the first roll sounds immediately.
	$effect(() => {
		function unlock(): void {
			sfx.unlock();
			window.removeEventListener('pointerdown', unlock);
			window.removeEventListener('keydown', unlock);
		}
		window.addEventListener('pointerdown', unlock);
		window.addEventListener('keydown', unlock);
		return () => {
			window.removeEventListener('pointerdown', unlock);
			window.removeEventListener('keydown', unlock);
		};
	});
</script>

<div class="flex min-h-dvh flex-col">
	<header class="topbar">
		<div class="flex items-center gap-2.5">
			<span class="topbar__logo" aria-hidden="true">
				<Rocket size={15} />
			</span>
			<div class="leading-tight">
				<div class="text-[13px] font-bold tracking-[0.18em] uppercase">Space Monopoly</div>
				<div class="text-[9px] tracking-[0.3em] text-muted-foreground uppercase">Orbital Command</div>
			</div>
		</div>
		<div class="topbar__mid">
			<TurnHandoff />
		</div>
		<div class="flex items-center gap-2 sm:gap-3">
			<span class="hidden text-[9.5px] tracking-[0.14em] text-muted-foreground uppercase lg:inline">
				R&nbsp;roll&nbsp;·&nbsp;E&nbsp;end&nbsp;turn&nbsp;·&nbsp;click&nbsp;a&nbsp;tile
			</span>
			<GraphicsToggle />
			<MuteToggle />
			<Button variant="ghost" size="sm" onclick={onHelp} data-action="help" aria-label="Open handbook">
				<CircleQuestionMark size={13} aria-hidden="true" />
				<span class="hidden sm:inline">Help</span>
			</Button>
			<Button variant="ghost" size="sm" onclick={onNewGame} data-action="new-game" aria-label="New game">
				<RotateCcw size={13} aria-hidden="true" />
				<span class="hidden sm:inline">New game</span>
			</Button>
		</div>
	</header>

	<main class="flex flex-1 items-center justify-center p-3 sm:p-5">
		<Board />
	</main>

	<DialogHost />
	<PropertyInspector />
</div>

<style>
	.topbar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.55rem 1rem;
		border-bottom: 1px solid oklch(0.3 0.03 260 / 0.7);
		background: oklch(0.15 0.025 262 / 0.85);
		backdrop-filter: blur(8px);
	}

	.topbar__mid {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		flex: 1;
	}

	.topbar__logo {
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		border-radius: 9px;
		color: oklch(0.85 0.12 220);
		background: linear-gradient(140deg, oklch(0.3 0.08 250), oklch(0.2 0.05 280));
		border: 1px solid oklch(0.45 0.08 250 / 0.6);
		box-shadow: 0 0 14px -4px oklch(0.6 0.15 220 / 0.7);
	}
</style>
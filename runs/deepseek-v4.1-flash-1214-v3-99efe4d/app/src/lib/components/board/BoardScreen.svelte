<script lang="ts">
	import { BookOpen, Orbit, RotateCcw, Volume2, VolumeX } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { isAiTurnLocked } from "$lib/stores/actionGuard";
	import { aiTurn } from "$lib/stores/aiTurn.svelte";
	import { audioStore } from "$lib/stores/audio.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import AuctionDialog from "$lib/components/hud/AuctionDialog.svelte";
	import BuyDialog from "$lib/components/hud/BuyDialog.svelte";
	import CardDialog from "$lib/components/hud/CardDialog.svelte";
	import GraphicsToggle from "$lib/components/hud/GraphicsToggle.svelte";
	import LiquidationDialog from "$lib/components/hud/LiquidationDialog.svelte";
	import TakeoverDialog from "$lib/components/hud/TakeoverDialog.svelte";
	import TradeReviewDialog from "$lib/components/hud/TradeReviewDialog.svelte";
	import TurnBanner from "$lib/components/hud/TurnBanner.svelte";
	import UpgradeDialog from "$lib/components/hud/UpgradeDialog.svelte";
	import PropertyInspector from "$lib/components/hud/PropertyInspector.svelte";
	import VictoryModal from "$lib/components/hud/VictoryModal.svelte";
	import Board from "./Board.svelte";

	const headerAboveScrim = $derived(isAiTurnLocked(gameStore.state) && !gameStore.helpOpen);

	$effect(() => {
		aiTurn.sync();
		return () => aiTurn.cancel();
	});
</script>

<div class="game-screen" data-screen="board">
	<header class="game-header" class:ai-turn={headerAboveScrim}>
		<div class="brand-lockup">
			<span class="brand-mark" aria-hidden="true"><Orbit /></span>
			<div class="min-w-0 leading-none">
				<p class="brand-title">Space Monopoly</p>
				<p class="brand-sub">Orbital Command // Sector Grid</p>
			</div>
		</div>
		<div class="header-status" aria-hidden="true">
			<span class="status-pulse"></span>
			Hotseat Link
		</div>
		<div class="header-actions">
			<Button
				variant="outline"
				size="sm"
				class="min-h-11 min-w-11 border-white/15 bg-slate-950/60 px-2.5 text-xs text-slate-200 hover:bg-white/10 hover:text-white sm:px-3"
				onclick={() => audioStore.toggle()}
				aria-label={audioStore.muted ? "Unmute sound effects" : "Mute sound effects"}
				aria-pressed={audioStore.muted}
				data-muted={audioStore.muted ? "true" : "false"}
				data-testid="mute-toggle"
			>
				{#if audioStore.muted}
					<VolumeX class="size-3.5" />
				{:else}
					<Volume2 class="size-3.5" />
				{/if}
				<span class="hidden sm:inline">{audioStore.muted ? "Unmute" : "Mute"}</span>
			</Button>
			<GraphicsToggle />
			<Button
				variant="outline"
				size="sm"
				class="min-h-11 min-w-11 border-white/15 bg-slate-950/60 px-2.5 text-xs text-slate-200 hover:bg-white/10 hover:text-white sm:px-3"
				onclick={() => gameStore.openHelp()}
				aria-label="Help"
				data-testid="help-button"
			>
				<BookOpen class="size-3.5" />
				<span class="hidden md:inline">Help</span>
			</Button>
			<Button
				variant="outline"
				size="sm"
				class="min-h-11 min-w-11 border-white/15 bg-slate-950/60 px-2.5 text-xs text-slate-200 hover:bg-white/10 hover:text-white sm:px-3"
				onclick={() => gameStore.newGame()}
				aria-label="New game"
				data-testid="new-game-button"
			>
				<RotateCcw class="size-3.5" />
				<span class="hidden sm:inline">New Game</span>
			</Button>
		</div>
	</header>
	<TurnBanner />
	{#key gameStore.sessionKey}
		<Board />
	{/key}
	<PropertyInspector />
	<BuyDialog />
	<UpgradeDialog />
	<CardDialog />
	<TakeoverDialog />
	<AuctionDialog />
	<TradeReviewDialog />
	<LiquidationDialog />
	<VictoryModal />
</div>

<style>
	.game-screen {
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100dvh;
		overflow: hidden;
		background:
			radial-gradient(circle at 50% 0%, rgba(56, 189, 248, 0.08), transparent 45%),
			#020617;
		animation: screen-fade 360ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.game-header {
		position: relative;
		z-index: 20;
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		min-height: 3.4rem;
		padding: 0.35rem 0.55rem;
		border-bottom: 1px solid rgba(148, 163, 184, 0.12);
		background: rgba(2, 6, 23, 0.78);
		backdrop-filter: blur(14px);
	}

	.game-header.ai-turn {
		z-index: 60;
	}

	.brand-lockup {
		display: flex;
		flex: 0 1 auto;
		align-items: center;
		gap: 0.55rem;
		min-width: 0;
		overflow: hidden;
	}

	.header-actions {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		gap: 0.35rem;
	}

	.brand-mark {
		display: grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		flex: 0 0 auto;
		border-radius: 0.65rem;
		border: 1px solid rgba(56, 189, 248, 0.35);
		background: rgba(56, 189, 248, 0.1);
		color: rgb(125 211 252);
		box-shadow: 0 0 18px rgba(56, 189, 248, 0.16);
	}

	.brand-mark :global(svg) {
		width: 1.05rem;
		height: 1.05rem;
	}

	.brand-title {
		font-size: 0.64rem;
		font-weight: 800;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		white-space: nowrap;
		color: #f1f5f9;
	}

	.brand-sub {
		display: none;
		margin-top: 0.18rem;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 0.5rem;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: rgba(125, 211, 252, 0.68);
	}

	.header-status {
		display: none;
		align-items: center;
		gap: 0.4rem;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 0.56rem;
		letter-spacing: 0.18em;
		text-transform: uppercase;
		color: rgba(148, 163, 184, 0.7);
	}

	.status-pulse {
		width: 0.4rem;
		height: 0.4rem;
		border-radius: 999px;
		background: rgb(52 211 153);
		box-shadow: 0 0 8px rgb(52 211 153);
		animation: status-blink 2.2s ease-in-out infinite;
	}

	@keyframes screen-fade {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes status-blink {
		0%,
		100% {
			opacity: 1;
		}
		50% {
			opacity: 0.35;
		}
	}

	@media (max-width: 480px) {
		.game-header {
			gap: 0.35rem;
			padding: 0.3rem 0.4rem;
		}
		.brand-lockup {
			gap: 0.4rem;
		}
		.brand-mark {
			width: 1.85rem;
			height: 1.85rem;
		}
		.brand-title {
			font-size: 0.6rem;
			letter-spacing: 0.07em;
		}
		.header-actions {
			gap: 0.25rem;
		}
	}

	@media (min-width: 700px) {
		.game-header {
			gap: 0.75rem;
			min-height: 3.7rem;
			padding: 0.4rem 1rem;
		}
		.header-actions {
			gap: 0.4rem;
		}
	}

	@media (min-width: 768px) {
		.brand-title {
			font-size: 0.82rem;
			letter-spacing: 0.16em;
		}
		.brand-sub {
			display: block;
			font-size: 0.54rem;
		}
	}

	@media (min-width: 1160px) {
		.header-status {
			display: flex;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.game-screen,
		.status-pulse {
			animation: none;
		}
	}
</style>

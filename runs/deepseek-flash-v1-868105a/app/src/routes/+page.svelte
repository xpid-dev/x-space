<script lang="ts">
	import { Aperture, CheckCheck, Globe, Orbit, TrendingUp, Waypoints, X } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import Board from '$lib/components/board/Board.svelte';
	import PropertyInspector from '$lib/components/board/PropertyInspector.svelte';
	import SpaceBackdrop from '$lib/components/graphics/SpaceBackdrop.svelte';
	import GameHud from '$lib/components/hud/GameHud.svelte';
	import GraphicsToggle from '$lib/components/hud/GraphicsToggle.svelte';
	import ResumeDialog from '$lib/components/hud/ResumeDialog.svelte';
	import TurnBanner from '$lib/components/hud/TurnBanner.svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { buildMotionPlan, type MotionPlan } from '$lib/graphics/motion';
	import { audioSession } from '$lib/stores/audio.svelte';
	import { gameSession } from '$lib/stores/game.svelte';
	import { graphicsSession } from '$lib/stores/graphics.svelte';

	let gameState = $derived(gameSession.state);
	let muted = $derived(audioSession.muted);
	let resumeOffer = $derived(gameSession.resumeOffer);
	let discarded = $derived(gameSession.discardedSave);
	let enhanced = $derived(graphicsSession.enhanced);
	let inspectedIndex = $state<number | null>(null);
	let motionRun = $state<{ id: number; plan: MotionPlan } | null>(null);
	let handledTransitionId = 0;

	$effect(() => {
		const transition = gameSession.lastTransition;
		const useEnhanced = graphicsSession.enhanced;
		if (!transition) {
			handledTransitionId = 0;
			motionRun = null;
			return;
		}

		// Consume each rules transition once so toggling Enhanced back on never
		// replays an old move from the flight recorder.
		if (transition.id === handledTransitionId) {
			if (!useEnhanced) motionRun = null;
			return;
		}
		handledTransitionId = transition.id;

		if (!useEnhanced) {
			motionRun = null;
			return;
		}

		const plan = buildMotionPlan(transition.previous, transition.next);
		motionRun =
			plan.movements.length > 0 || plan.effects.length > 0
				? { id: transition.id, plan }
				: null;
	});

	function finishMotion(id: number): void {
		if (motionRun?.id === id) motionRun = null;
	}

	let saveStatus = $derived(
		gameSession.ready ? (resumeOffer ? 'Save waiting' : 'Auto-save on') : 'Loading save'
	);

	onMount(() => {
		gameSession.checkForResume();
		return graphicsSession.initialize();
	});

	function toggleMute(): void {
		audioSession.unlock();
		audioSession.toggle();
	}

	function resume(): void {
		gameSession.resumeGame();
		inspectedIndex = null;
	}

	function startFresh(): void {
		gameSession.startFresh();
		inspectedIndex = null;
	}
</script>

<svelte:head>
	<title>Space Monopoly — Orbital Circuit</title>
	<meta
		name="description"
		content="A fast-paced 2–4 player hotseat space Monopoly across a 28-space orbital circuit."
	/>
</svelte:head>

<main
	class={['game-page', { 'is-inspecting': inspectedIndex !== null }]}
	data-testid="game-page"
	data-graphics-mode={enhanced ? 'enhanced' : 'classic'}
>
	{#if enhanced}
		<SpaceBackdrop />
	{/if}
	<TurnBanner state={gameState} />

	<header class="topbar">
		<div class="brand">
			<span class="brand-mark" aria-hidden="true">
				<Orbit size={24} strokeWidth={1.5} />
			</span>
			<div class="brand-copy">
				<h1>Space Monopoly</h1>
				<p>Orbital circuit · hotseat flight deck</p>
			</div>
		</div>
		<div class="topbar-meta">
			<GraphicsToggle />
			<span class="save-status" data-testid="autosave-indicator" data-state={saveStatus}>
				<CheckCheck size={12} strokeWidth={2.2} aria-hidden="true" />
				{saveStatus}
			</span>
			<Badge variant="outline" class="pilot-badge">2–4 pilots</Badge>
			<span class="build-tag">X-SPACE / POC</span>
		</div>
	</header>

	<Board
		state={gameState}
		{inspectedIndex}
		onInspect={(index) => (inspectedIndex = index)}
		motionPlan={motionRun?.plan ?? null}
		onMotionComplete={() => motionRun && finishMotion(motionRun.id)}
	>
		<GameHud
			state={gameState}
			playerCount={gameSession.playerCount}
			{muted}
			motionActive={motionRun !== null}
			onToggleMute={toggleMute}
			onRoll={() => gameSession.roll()}
			onEndTurn={() => gameSession.endTurn()}
			onPayFuel={() => gameSession.payFuel()}
			onUseThrusters={() => gameSession.useThrusters()}
			onNewGame={(count) => {
				inspectedIndex = null;
				gameSession.newGame(count);
			}}
			onStartGame={(count, options) => {
				inspectedIndex = null;
				gameSession.startGame(count, options);
			}}
			onBuy={() => gameSession.buy()}
			onPassPurchase={() => gameSession.passPurchase()}
			onBuyTakeover={() => gameSession.buyTakeover()}
			onDeclineTakeover={() => gameSession.declineTakeover()}
			onDismissCard={() => gameSession.dismissDrawnCard()}
			onBuildUpgrade={() => gameSession.buildUpgrade()}
			onFinishUpgrade={() => gameSession.finishUpgrade()}
			onSellUpgrade={(index) => gameSession.sellUpgrade(index)}
			onMortgage={(index) => gameSession.mortgage(index)}
			onDeclareBankruptcy={() => gameSession.declareBankruptcy()}
		/>
	</Board>

	<footer class="legend" aria-label="Board mechanics legend">
		<span><Globe size={13} strokeWidth={2} aria-hidden="true" /> Earth +200 CR</span>
		<span><Waypoints size={13} strokeWidth={2} aria-hidden="true" /> Wormholes warp 14</span>
		<span><Aperture size={13} strokeWidth={2} aria-hidden="true" /> Black Hole: doubles or fuel</span>
		<span><TrendingUp size={13} strokeWidth={2} aria-hidden="true" /> Rents surge after round 10</span>
		<span class="legend-hint">Tap any sector for its full dossier</span>
		<span class="legend-count">28 sectors / 8×8</span>
	</footer>
</main>

{#if resumeOffer}
	<ResumeDialog offer={resumeOffer} onResume={resume} onFresh={startFresh} />
{/if}

{#if discarded}
	<div class="save-notice" data-testid="save-notice" role="status">
		<span class="save-notice-dot" aria-hidden="true"></span>
		<span>
			{#if discarded.issue === 'incompatible'}
				An older save used an incompatible schema and was cleared. A fresh mission is ready.
			{:else}
				The saved flight deck could not be restored and was cleared. A fresh mission is ready.
			{/if}
		</span>
		<Button
			variant="ghost"
			size="icon"
			class="save-notice-close"
			onclick={() => gameSession.dismissSaveNotice()}
			aria-label="Dismiss save notice"
			data-testid="dismiss-save-notice"
		>
			<X size={14} strokeWidth={2.2} aria-hidden="true" />
		</Button>
	</div>
{/if}

{#if inspectedIndex !== null}
	<PropertyInspector
		gameState={gameState}
		spaceIndex={inspectedIndex}
		onClose={() => (inspectedIndex = null)}
	/>
{/if}

<style>
	.game-page {
		position: relative;
		isolation: isolate;
		display: flex;
		width: 100%;
		min-height: 100dvh;
		flex-direction: column;
		align-items: center;
		gap: clamp(0.5rem, 1.2vw, 0.9rem);
		overflow: hidden;
		padding: clamp(0.55rem, 1.5vw, 1.15rem);
		background:
			radial-gradient(ellipse at 16% -12%, rgb(14 116 144 / 0.2), transparent 44%),
			radial-gradient(ellipse at 90% 110%, rgb(126 34 206 / 0.16), transparent 46%),
			linear-gradient(180deg, #050a16, #02050c 74%);
	}

	.game-page::before {
		position: absolute;
		z-index: -1;
		inset: 0;
		background-image:
			radial-gradient(1px 1px at 12% 18%, rgb(255 255 255 / 0.5), transparent 1.5px),
			radial-gradient(1px 1px at 64% 8%, rgb(186 230 253 / 0.4), transparent 1.5px),
			radial-gradient(1px 1px at 37% 46%, rgb(255 255 255 / 0.28), transparent 1.5px),
			radial-gradient(1px 1px at 82% 33%, rgb(255 255 255 / 0.36), transparent 1.5px),
			radial-gradient(1px 1px at 22% 87%, rgb(196 181 253 / 0.32), transparent 1.5px),
			radial-gradient(1px 1px at 91% 72%, rgb(255 255 255 / 0.3), transparent 1.5px);
		background-size: 420px 360px;
		content: '';
		pointer-events: none;
	}

	.topbar {
		display: flex;
		width: min(94vw, 1120px);
		flex: none;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
	}

	.brand {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 0.65rem;
	}

	.brand-mark {
		display: grid;
		width: 2.35rem;
		aspect-ratio: 1;
		flex: none;
		place-items: center;
		border: 1px solid rgb(56 189 248 / 0.32);
		border-radius: 0.7rem;
		background: linear-gradient(145deg, rgb(8 47 73 / 0.85), rgb(9 16 33 / 0.9));
		color: #67e8f9;
		box-shadow: 0 8px 20px -10px rgb(34 211 238 / 0.6);
	}

	.brand h1 {
		color: #f8fafc;
		font-size: clamp(0.95rem, 1.5vw, 1.2rem);
		font-weight: 780;
		line-height: 1;
		letter-spacing: -0.03em;
	}

	.brand p {
		margin-top: 0.25rem;
		color: #8b9bb0;
		font-size: clamp(0.55rem, 0.7vw, 0.68rem);
		letter-spacing: 0.02em;
	}

	.topbar-meta {
		display: flex;
		flex: none;
		align-items: center;
		gap: 0.6rem;
	}

	.save-status {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		color: #5eead4;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: clamp(0.48rem, 0.6vw, 0.6rem);
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.save-status[data-state='Save waiting'] {
		color: #fcd34d;
	}

	:global(.pilot-badge) {
		border-color: rgb(148 163 184 / 0.22);
		color: #cbd5e1;
		font-size: clamp(0.52rem, 0.64vw, 0.62rem);
		font-weight: 600;
		letter-spacing: 0.03em;
	}

	.build-tag {
		color: #475569;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: clamp(0.46rem, 0.56vw, 0.56rem);
		letter-spacing: 0.08em;
	}

	.legend {
		display: flex;
		width: min(94vw, 1120px);
		flex: none;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem 1.1rem;
		color: #64748b;
		font-size: clamp(0.5rem, 0.62vw, 0.62rem);
	}

	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 0.32rem;
		white-space: nowrap;
	}

	.legend :global(svg) {
		color: #64748b;
	}

	.legend-hint {
		color: #7c8ba1;
		font-style: italic;
	}

	.legend-count {
		margin-left: auto;
		color: #64748b;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		letter-spacing: 0.04em;
	}

	.save-notice {
		position: fixed;
		bottom: 1rem;
		left: 50%;
		z-index: 60;
		display: flex;
		width: min(92vw, 36rem);
		align-items: center;
		gap: 0.5rem;
		padding: 0.55rem 0.65rem 0.55rem 0.75rem;
		border: 1px solid rgb(251 191 36 / 0.32);
		border-radius: 0.7rem;
		background: rgb(30 22 8 / 0.96);
		color: #fde68a;
		font-size: 0.72rem;
		line-height: 1.35;
		box-shadow: 0 18px 44px -20px rgb(0 0 0 / 0.9);
		transform: translateX(-50%);
		animation: notice-in 240ms cubic-bezier(0.16, 1, 0.3, 1) both;
	}

	.save-notice-dot {
		width: 0.45rem;
		aspect-ratio: 1;
		flex: none;
		border-radius: 999px;
		background: #fbbf24;
		box-shadow: 0 0 0 3px rgb(251 191 36 / 0.14);
	}

	:global(.save-notice-close) {
		width: 1.6rem;
		height: 1.6rem;
		flex: none;
		margin-left: auto;
		color: #fcd34d;
	}

	@keyframes notice-in {
		from {
			opacity: 0;
			transform: translate(-50%, 10px);
		}
	}

	@media (min-width: 721px) {
		.game-page {
			justify-content: center;
		}
	}

	@media (min-width: 1024px) {
		.game-page {
			transition: padding-right 220ms cubic-bezier(0.16, 1, 0.3, 1);
		}

		.game-page.is-inspecting {
			padding-right: min(24rem, 34vw);
			--banner-shift: -12rem;
		}

		.game-page.is-inspecting .topbar,
		.game-page.is-inspecting .legend {
			width: min(100%, 1120px);
		}

		.game-page.is-inspecting :global(.board-shell) {
			width: min(100%, calc(100dvh - 8.5rem), 1120px);
		}
	}

	@media (max-width: 720px) {
		.game-page {
			justify-content: flex-start;
			gap: 0.4rem;
			padding: 0.4rem;
		}

		.topbar,
		.legend {
			width: 100%;
		}

		.brand-mark {
			width: 2rem;
		}

		.build-tag,
		.legend-count,
		.legend-hint {
			display: none;
		}

		.save-status {
			display: none;
		}

		.legend {
			gap: 0.3rem 0.75rem;
			font-size: 0.48rem;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.save-notice {
			animation: none;
		}
	}
</style>

<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { Button } from '$lib/components/ui/button';
	import { Dialog, DialogContent, DialogDescription, DialogTitle } from '$lib/components/ui/dialog';
	import { cardById } from '$lib/engine/cards';
	import AuctionPanel from './AuctionPanel.svelte';
	import CardReveal from './CardReveal.svelte';
	import DecisionHandoff from './DecisionHandoff.svelte';
	import DialogUtility from './DialogUtility.svelte';
	import TradePanel from './TradePanel.svelte';
	import VictoryDebrief from './VictoryDebrief.svelte';
	import { getSpace } from '$lib/engine/board';
	import { decisionPlayer } from '$lib/engine/turn';
	import { MOTION } from '$lib/components/motion/choreography';
	import {
		canBuild,
		mortgageValue,
		rentFor,
		saleRefund,
		upgradeCost,
	} from '$lib/engine/economy';
	import { ownsPair, ownedGalaxyCount } from '$lib/engine/holdings';
	import type { GameState, Player, Resolution } from '$lib/engine/types';
	import type { ActionRequest } from './action-types';
	import type { AiSpeed } from '$lib/stores/ai';
	import {
		completeDialogExit,
		dismissRequest,
		baseRent,
		liquidationBalanceLabel,
		liquidationRecovery,
		requestResetExit,
		resolutionDescription,
		propertySpace,
		resolutionTitle,
		tierName,
		type ResetExitPhase,
	} from './dialog-state';
	let {
		game,
		open,
		animationsEnabled = true,
		motionScale = 1,
		actionsLocked = false,
		onReadyChange = () => {},
		onAction: emitAction,
		onHelp,
		aiSpeed,
		onAiSpeedChange,
		suspended = false,
		decisionHandoffPlayer = null,
		onAcknowledge = () => {},
	}: {
		game: GameState;
		open: boolean;
		animationsEnabled?: boolean;
		motionScale?: number;
		actionsLocked?: boolean;
		onReadyChange?: (ready: boolean, resolution: Resolution | null) => void;
		onAction: (request: ActionRequest, sourceResolution?: Resolution) => boolean | void;
		onHelp: () => void;
		aiSpeed: AiSpeed;
		onAiSpeedChange: (speed: AiSpeed) => void;
		suspended?: boolean;
		decisionHandoffPlayer?: Player | null;
		onAcknowledge?: (resolution: Resolution, playerId: number) => void;
	} = $props();
	let displayedResolution = $state<Resolution | null>(untrack(() => game.resolution));
	let revealedResolution = $state<Resolution | null>(null);
	let dialogOpen = $state(untrack(() => open && game.resolution !== null));
	let closing = $state(false);
	let dispatching = $state(false);
	let pendingResolution = $state<Resolution | null>(null);
	let resetExit = $state<ResetExitPhase>('idle');
	const reducedMotion = new MediaQuery('(prefers-reduced-motion: reduce)', false);
	let instantMotion = $derived(reducedMotion.current || !animationsEnabled || motionScale === 0);
	let motionStyle = $derived(`--dialog-in-duration: ${MOTION.dialogEnter * motionScale}ms;--dialog-out-duration: ${MOTION.dialogExit * motionScale}ms;--overlay-in-duration: ${MOTION.overlayEnter * motionScale}ms;--overlay-out-duration: ${MOTION.overlayExit * motionScale}ms;`);
	let controlsLocked = $derived(actionsLocked || dispatching || closing || suspended || !dialogOpen || displayedResolution !== game.resolution);
	let interactionReady = $derived(dialogOpen && !controlsLocked && displayedResolution === game.resolution && (displayedResolution?.kind !== 'card' || revealedResolution === displayedResolution));
	let viewerId = $derived(decisionPlayer(game).id);
	$effect(() => {
		const currentGame = game;
		const ready = dialogOpen && !dispatching && !closing && !suspended && displayedResolution === currentGame.resolution &&
			(displayedResolution?.kind !== 'card' || revealedResolution === displayedResolution);
		onReadyChange(ready, ready ? displayedResolution : null);
	});
	$effect(() => {
		const nextOpen = open;
		const nextResolution = game.resolution;
		const currentResolution = untrack(() => displayedResolution);
		const currentOpen = untrack(() => dialogOpen);
		const isClosing = untrack(() => closing);
		const queued = untrack(() => pendingResolution);
		const resetPhase = untrack(() => resetExit);
		const isSuspended = suspended;
		if (isSuspended) {
			if (untrack(() => dialogOpen)) dialogOpen = false;
			if (resetPhase === 'exiting') closing = false;
			return;
		}
		if (resetPhase === 'exiting' && !isClosing) {
			handleOpenChangeComplete(false);
			return;
		}
		if (resetPhase !== 'idle') return;
		if (instantMotion) {
			displayedResolution = nextOpen ? nextResolution : null;
			dialogOpen = nextOpen && nextResolution !== null;
			closing = false;
			pendingResolution = null;
			return;
		}
		if (queued) {
			if (!nextResolution) {
				displayedResolution = null;
				pendingResolution = null;
				dialogOpen = false;
			} else if (nextOpen) {
				displayedResolution = nextResolution;
				pendingResolution = null;
				dialogOpen = true;
			} else {
				dialogOpen = false;
			}
			closing = false;
			return;
		}
		if (nextOpen && nextResolution) {
			if (currentResolution !== nextResolution) {
				if (currentOpen || isClosing) {
					pendingResolution = nextResolution;
					if (currentOpen) {
						closing = true;
						dialogOpen = false;
					}
				} else {
					displayedResolution = nextResolution;
					dialogOpen = true;
				}
				return;
			}
			closing = false;
			dialogOpen = true;
			return;
		}
		if (currentOpen || isClosing) {
			closing = true;
			dialogOpen = false;
		} else if (!nextOpen && !nextResolution) {
			displayedResolution = null;
			pendingResolution = null;
		}
	});
	function handleOpenChangeComplete(isOpen: boolean): void {
		if (isOpen) return;
		closing = false;
		const completed = completeDialogExit(
			{ resetPhase: resetExit, displayedResolution, pendingResolution, dialogOpen },
			suspended,
		);
		resetExit = completed.resetPhase;
		displayedResolution = completed.displayedResolution;
		pendingResolution = completed.pendingResolution;
		dialogOpen = completed.dialogOpen;
		if (completed.emitReset && onAction({ type: 'reset' }) === false) cancelReset();
	}
	function onAction(request: ActionRequest, sourceResolution?: Resolution): boolean | void {
		if (request.type === 'reset') return emitAction(request) !== false;
		const resolution = displayedResolution;
		if (!resolution || sourceResolution !== resolution || !interactionReady) return;
		dispatching = true;
		emitAction(request, resolution);
		void tick().then(() => { dispatching = false; });
	}
	function player(id: number): Player | undefined { return game.players.find((candidate) => candidate.id === id); }
	function playerName(id: number): string { return player(id)?.name ?? `PLAYER-${id + 1}`; }
	function creditorName(id: number | null): string { return id === null ? 'MISSION CONTROL' : playerName(id); }
	function dismiss(): void {
		if (controlsLocked) return;
		if (displayedResolution?.kind === 'card' && revealedResolution !== displayedResolution) return;
		const request = dismissRequest(displayedResolution);
		if (request && displayedResolution) onAction(request, displayedResolution);
	}
	function handleOpenChange(next: boolean): void {
		if (suspended || actionsLocked) return;
		if (resetExit !== 'idle') {
			if (!next) {
				closing = true;
				dialogOpen = false;
			}
			return;
		}
		if (!next) {
			dismiss();
			if (instantMotion) {
				displayedResolution = null;
				dialogOpen = false;
				closing = false;
				pendingResolution = null;
			} else {
				closing = true;
				dialogOpen = false;
			}
		}
	}
	function cancelReset(): void { resetExit = 'idle'; displayedResolution = game.resolution; pendingResolution = null; dialogOpen = game.resolution !== null; closing = false; }
	function requestReset(): void {
		const transition = requestResetExit(resetExit, instantMotion);
		resetExit = transition.phase;
		if (transition.emitReset) { if (onAction({ type: 'reset' }) === false) cancelReset(); return; }
		pendingResolution = null;
		closing = true;
		dialogOpen = false;
	}
	function escape(event: KeyboardEvent): void {
		if (controlsLocked) {
			event.preventDefault();
			return;
		}
		const kind = displayedResolution?.kind;
		if (kind === 'liquidation' || kind === 'victory') event.preventDefault();
	}
</script>
{#if displayedResolution}
	{@const resolution = displayedResolution}
	<Dialog
		open={dialogOpen}
		onOpenChange={handleOpenChange}
		onOpenChangeComplete={handleOpenChangeComplete}
	>
		<DialogContent
			showClose={false}
			overlayClass="action-overlay"
			overlayStyle={motionStyle}
			class="action-dialog"
			data-action-dialog
			data-resolution={resolution.kind}
			data-actions-locked={controlsLocked}
			style={motionStyle}
			escapeKeydownBehavior={controlsLocked || resolution.kind === 'liquidation' || resolution.kind === 'victory' || (resolution.kind === 'card' && revealedResolution !== resolution) ? 'ignore' : 'close'}
			interactOutsideBehavior="ignore"
			onEscapeKeydown={escape}
		>
			<div class="dialog-kicker"><span></span> ORBITAL OPERATIONS <b>CD-28</b></div>
			<DialogTitle>{resolutionTitle(resolution)}</DialogTitle>
			<DialogDescription>{resolutionDescription(resolution, playerName, creditorName)}</DialogDescription>
			{#if decisionHandoffPlayer}<DecisionHandoff player={decisionHandoffPlayer} onDismiss={() => onAcknowledge(resolution, decisionHandoffPlayer.id)} />{/if}
			<div class="dialog-rule"></div>

			<div inert={controlsLocked}>
			{#if resolution.kind === 'purchase'}
				{@const space = getSpace(resolution.space)}
				{@const commander = player(resolution.playerId)}
				<div class="sector-dossier" style={`--sector: ${space.accent};`}>
					<div><span>SECTOR {String(space.index).padStart(2, '0')}</span><strong>{space.name}</strong></div>
					<div class="price-readout"><strong>{space.price}</strong><span>CR ACQUISITION</span></div>
				</div>
				<div class="telemetry-grid">
					<span>AVAILABLE RESERVE <b>{commander?.credits.toLocaleString() ?? '0'} CR</b></span>
					<span>BASE RENT <b>{baseRent(space)} CR</b></span>
				</div>
				<p class="dialog-note">Ownership locks the sector to your livery. Pass starts an Orbital Auction; the passer is excluded.</p>
				<div class="dialog-actions">
					<Button variant="outline" onclick={() => onAction({ type: 'pass' }, resolution)}>PASS</Button>
					<Button disabled={!commander || commander.credits < space.price} onclick={() => onAction({ type: 'purchase' }, resolution)}>BUY FOR {space.price} CR</Button>
				</div>

			{:else if resolution.kind === 'upgrade' || resolution.kind === 'manage'}
				{@const space = getSpace(resolution.space)}
				{@const holding = game.holdings[resolution.space]}
				{@const commander = player(resolution.playerId)}
				<div class="sector-dossier" style={`--sector: ${space.accent};`}>
					<div><span>SECTOR {String(space.index).padStart(2, '0')}</span><strong>{space.name}</strong></div>
					<div class="price-readout"><strong>{holding.status === 'owned' && holding.kind === 'property' ? tierName(holding.tier) : 'WARP GATE'}</strong><span>CURRENT CONFIGURATION</span></div>
				</div>
				{#if holding.status === 'owned'}
					<div class="telemetry-grid">
						<span>LIVE RENT <b>{rentFor(game.holdings, resolution.space, game.round)} CR</b></span>
						<span>RESERVE <b>{commander?.credits.toLocaleString() ?? '0'} CR</b></span>
					</div>
					{#if space.kind === 'property' && holding.kind === 'property'}
						<p class="dialog-note">
							{holding.mortgaged ? 'Mortgage active · refinance to restore rent and construction.' : `Next structure: ${upgradeCost(propertySpace(space))} CR · Sale refund: ${saleRefund(propertySpace(space))} CR per tier.`}
							{#if holding.tier === 3 && !ownsPair(game.holdings, resolution.space)} Starbase requires the full color pair.{/if}
						</p>
					{:else}
						<p class="dialog-note">Galaxy rent scales with all {ownedGalaxyCount(game.holdings, holding.ownerId)} gates owned by {playerName(holding.ownerId)}.</p>
					{/if}
					{#key resolution}
						<div class="dialog-actions management-actions">
							{#if space.kind === 'property' && holding.kind === 'property' && !holding.mortgaged && holding.tier < 4}
								<Button disabled={!canBuild(game, resolution.space)} onclick={() => onAction({ type: 'upgrade' }, resolution)}>
									{holding.tier === 3 ? 'BUILD STARBASE' : 'BUILD OUTPOST'} · {upgradeCost(propertySpace(space))} CR
								</Button>
							{/if}
							{#if !holding.mortgaged && (space.kind === 'galaxy' || (holding.kind === 'property' && holding.tier === 0))}
								<Button variant="outline" onclick={() => onAction({ type: 'mortgage', space: resolution.space }, resolution)}>MORTGAGE · +{mortgageValue(space)} CR</Button>
							{:else if holding.mortgaged}
								<Button variant="outline" disabled={!commander || commander.credits < mortgageValue(space)} onclick={() => onAction({ type: 'refinance', space: resolution.space }, resolution)}>REFINANCE · −{mortgageValue(space)} CR</Button>
							{/if}
							<Button variant="ghost" onclick={() => onAction({ type: 'skip' }, resolution)}>SKIP</Button>
						</div>
					{/key}
				{/if}

			{:else if resolution.kind === 'auction'}
				<AuctionPanel {game} {resolution} {playerName} onAction={(request) => onAction(request, resolution)} actionsLocked={controlsLocked} {viewerId} />

			{:else if resolution.kind === 'trade'}
				<TradePanel {game} {resolution} {playerName} onAction={(request) => onAction(request, resolution)} actionsLocked={controlsLocked} {viewerId} />

			{:else if resolution.kind === 'liquidation'}
				{@const debtor = player(resolution.debtorId)}
				{@const recovery = liquidationRecovery(game, resolution)}
				<div class="debt-banner">
					<span>DEBT DUE · {playerName(resolution.debtorId)}</span><strong>{resolution.amount} CR</strong>
					<span>{liquidationBalanceLabel(playerName(resolution.debtorId), creditorName(resolution.creditorId), debtor?.credits ?? 0)}</span>
				</div>
				{#key resolution}
					<div class="liquidation-list" aria-label="Debtor assets">
						{#each recovery.assets as index (index)}
							{@const holding = game.holdings[index]}
							{@const space = getSpace(index)}
							{#if holding.status === 'owned' && holding.ownerId === resolution.debtorId}
								<div class="liquidation-asset" data-liquidation-space={index}>
									<div><strong>{space.name}</strong><span>{holding.mortgaged ? 'MORTGAGED' : holding.kind === 'property' ? tierName(holding.tier) : 'GALAXY GATE'}</span></div>
									<div class="asset-actions">
										{#if recovery.structures.includes(index)}
											<Button size="sm" variant="outline" onclick={() => onAction({ type: 'sell', space: index }, resolution)}>SELL TIER · +{saleRefund(propertySpace(space))} CR</Button>
										{/if}
										{#if recovery.mortgageable.includes(index)}
											<Button size="sm" variant="outline" onclick={() => onAction({ type: 'mortgage', space: index }, resolution)}>MORTGAGE · +{mortgageValue(space)} CR</Button>
										{/if}
									</div>
								</div>
							{/if}
						{/each}
					</div>
					<p class="dialog-note" class:warning={!recovery.canPay}>{recovery.copy}</p>
					<div class="dialog-actions liquidation-actions">
						{#if recovery.canUseThruster}
							<Button variant="outline" onclick={() => onAction({ type: 'thruster' }, resolution)}>USE ESCAPE THRUSTER</Button>
						{/if}
						{#if recovery.canBankrupt}
							<Button variant="destructive" onclick={() => onAction({ type: 'bankrupt' }, resolution)}>DECLARE BANKRUPTCY</Button>
						{/if}
						<Button disabled={!recovery.canPay} onclick={() => onAction({ type: 'pay-debt' }, resolution)}>PAY {resolution.amount} CR</Button>
					</div>
				{/key}

			{:else if resolution.kind === 'card'}
				{@const card = cardById(resolution.cardId)}
				{#key resolution}
					<CardReveal {card} {animationsEnabled} {motionScale} revealed={revealedResolution === resolution} onReveal={() => (revealedResolution = resolution)} />
				{/key}
				<p class="dialog-note">File this dispatch to apply its effect. Movement cards replay the ship flight as this panel exits.</p>
				<div class="dialog-actions"><Button disabled={revealedResolution !== resolution} onclick={() => onAction({ type: 'card' }, resolution)}>ACKNOWLEDGE CARD</Button></div>

			{:else if resolution.kind === 'takeover'}
				{@const space = getSpace(resolution.space)}
				{@const commander = player(resolution.playerId)}
				<div class="sector-dossier" style={`--sector: ${space.accent};`}>
					<div><span>SECTOR {String(space.index).padStart(2, '0')}</span><strong>{space.name}</strong></div>
					<div class="price-readout"><strong>{resolution.price}</strong><span>2× TAKEOVER PRICE</span></div>
				</div>
				<div class="telemetry-grid">
					<span>SELLER <b>{playerName(resolution.sellerId)}</b></span>
					<span>YOUR RESERVE <b>{commander?.credits.toLocaleString() ?? '0'} CR</b></span>
				</div>
				<p class="dialog-note">The sector transfers at twice its base price. Its current mortgage flag is preserved. Declining resolves normal rent or liquidation.</p>
				<div class="dialog-actions">
					<Button variant="outline" onclick={() => onAction({ type: 'takeover-decline' }, resolution)}>PAY RENT INSTEAD</Button>
					<Button disabled={!commander || commander.credits < resolution.price} onclick={() => onAction({ type: 'takeover-accept' }, resolution)}>TAKE OVER · {resolution.price} CR</Button>
				</div>

			{:else}
				<VictoryDebrief {game} winnerId={resolution.winnerId} reason={resolution.reason} onReset={requestReset} />
			{/if}
			</div>
			<DialogUtility actionsLocked={controlsLocked} {aiSpeed} {onAiSpeedChange} onHelp={onHelp} onReset={requestReset} />
			</DialogContent>
	</Dialog>
{/if}

<style>
	:global(.action-overlay) { background: rgb(2 6 15 / 82%); backdrop-filter: blur(5px); }
	:global(.action-overlay[data-state='open']) { animation: overlay-in var(--overlay-in-duration, 220ms) ease-out both; }
	:global(.action-overlay[data-state='closed']) { animation: overlay-out var(--overlay-out-duration, 200ms) ease-in both; }
	:global(.action-dialog) { width: min(540px, calc(100vw - 28px)); max-height: calc(100dvh - 28px); overflow-y: auto; padding: 22px; border: 1px solid var(--border-strong); border-radius: 7px; background: linear-gradient(155deg, var(--surface-elevated), var(--card) 72%); box-shadow: inset 0 1px 0 rgb(233 238 251 / 10%), 0 24px 80px rgb(0 0 0 / 70%); transform-style: preserve-3d; translate: none; }
	:global(.action-dialog::before), :global(.action-dialog::after) { content: ''; position: absolute; width: 22px; height: 22px; pointer-events: none; }
	:global(.action-dialog::before) { top: 7px; left: 7px; border-top: 1px solid var(--signal-ion); border-left: 1px solid var(--signal-ion); }
	:global(.action-dialog::after) { right: 7px; bottom: 7px; border-right: 1px solid var(--signal-ion); border-bottom: 1px solid var(--signal-ion); }
	:global(.action-dialog[data-state='open']) { animation: dialog-in var(--dialog-in-duration, 320ms) cubic-bezier(.2, .8, .2, 1) both; }
	:global(.action-dialog[data-state='closed']) { animation: dialog-out var(--dialog-out-duration, 220ms) ease-in both; pointer-events: none; }
	.dialog-kicker { display: flex; align-items: center; gap: 7px; color: var(--signal-ion); font-family: var(--font-mono); font-size: 9px; letter-spacing: .14em; }
	.dialog-kicker span { width: 6px; height: 6px; border-radius: 50%; background: var(--signal-ion); box-shadow: 0 0 8px var(--signal-ion); }
	.dialog-kicker b { margin-left: auto; color: var(--micro-foreground); font-weight: 400; }
	:global(.action-dialog h2) { margin-top: 12px; color: var(--foreground); font-size: 25px; letter-spacing: .04em; }
	:global(.action-dialog [data-dialog-description]) { margin: 7px 0 0; color: var(--muted-foreground); font-size: 13px; line-height: 1.4; }
	.dialog-rule { height: 1px; margin: 17px 0; background: linear-gradient(90deg, var(--signal-ion), var(--border) 45%, transparent); }
	.sector-dossier { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 13px; border: 1px solid color-mix(in srgb, var(--sector) 55%, var(--border)); border-left: 3px solid var(--sector); background: rgb(6 10 19 / 55%); }
	.sector-dossier div { display: flex; flex-direction: column; gap: 4px; }
	.sector-dossier span { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .1em; }
	.sector-dossier strong { font-size: 19px; }
	.sector-dossier .price-readout { align-items: flex-end; text-align: right; }
	.price-readout strong { color: var(--signal-mint); font-family: var(--font-mono); font-size: 18px; }
	.telemetry-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 12px; }
	.telemetry-grid span { display: flex; flex-direction: column; gap: 4px; padding: 8px; border: 1px solid var(--border); color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .08em; }
	.telemetry-grid b { color: var(--foreground); font-size: 13px; font-variant-numeric: tabular-nums; }
	.dialog-note { margin: 13px 0 0; color: var(--muted-foreground); font-size: 12px; line-height: 1.45; }
	.dialog-note.warning { color: var(--signal-crimson); }
	.dialog-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 18px; }
	.dialog-actions :global(button) { min-height: 44px; padding: 0 14px; font-size: 11px; letter-spacing: .04em; }
	.management-actions { justify-content: flex-start; }
	.debt-banner { display: grid; grid-template-columns: 1fr auto; gap: 5px; padding: 13px; border: 1px solid color-mix(in srgb, var(--signal-crimson) 65%, var(--border)); background: rgb(255 92 119 / 7%); }
	.debt-banner span { color: var(--signal-crimson); font-family: var(--font-mono); font-size: 9px; letter-spacing: .1em; }
	.debt-banner span:last-child { grid-column: 1 / -1; color: var(--muted-foreground); }
	.debt-banner strong { color: var(--signal-crimson); font-family: var(--font-mono); font-size: 23px; }
	.liquidation-list { display: flex; flex-direction: column; gap: 7px; max-height: 220px; margin-top: 12px; overflow-y: auto; }
	.liquidation-asset { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px; border: 1px solid var(--border); }
	.liquidation-asset > div:first-child { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
	.liquidation-asset strong { font-size: 13px; }
	.liquidation-asset span { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; }
	.asset-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
	.asset-actions :global(button) { min-height: 44px; padding: 0 7px; font-size: 9px; white-space: normal; }
	.liquidation-actions { justify-content: space-between; }
	@keyframes overlay-in { from { opacity: 0; } to { opacity: 1; } }
	@keyframes overlay-out { from { opacity: 1; } to { opacity: 0; } }
	@keyframes dialog-in { from { opacity: 0; transform: translate(-50%, -50%) perspective(900px) rotateX(8deg) scale(.96); } to { opacity: 1; transform: translate(-50%, -50%) perspective(900px) rotateX(0) scale(1); } }
	@keyframes dialog-out { from { opacity: 1; transform: translate(-50%, -50%) perspective(900px) rotateX(0) scale(1); } to { opacity: 0; transform: translate(-50%, -50%) perspective(900px) rotateX(-5deg) scale(.97); } }
	@media (max-width: 639px) {
		:global(.action-dialog) { padding: 17px; }
		:global(.action-dialog h2) { font-size: 21px; }
		.sector-dossier { padding: 10px; }
		.sector-dossier strong { font-size: 16px; }
		.liquidation-list { max-height: none; overflow-y: visible; }
		.liquidation-asset { align-items: flex-start; flex-direction: column; }
		.asset-actions { justify-content: flex-start; }
		.dialog-actions { display: grid; grid-template-columns: 1fr; }
		.dialog-actions :global(button) { width: 100%; }
	}
	@media (prefers-reduced-motion: reduce) {
		:global(.action-overlay), :global(.action-dialog) { animation: none !important; }
		:global(.action-dialog) { transform: translate(-50%, -50%); }
	}
</style>

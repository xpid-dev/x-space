<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Dialog, DialogContent, DialogDescription, DialogTitle } from '$lib/components/ui/dialog';
	import { ESCAPE_THRUSTER_ID } from '$lib/engine/cards';
	import { validateTradeAssets } from '$lib/engine/trading';
	import { MOTION } from '$lib/components/motion/choreography';
	import { PURCHASABLE_INDICES } from '$lib/engine/types';
	import type { GameState, PurchasableIndex, TradeAsset } from '$lib/engine/types';
	import type { ActionRequest } from './action-types';
	import { creditEntryError } from './trade-utils';

	let {
		game,
		onClose,
		onOffer,
		animationsEnabled = true,
		motionScale = 1,
	}: {
		game: GameState;
		onClose: () => void;
		onOffer: (request: ActionRequest) => void;
		animationsEnabled?: boolean;
		motionScale?: number;
	} = $props();
	let recipientChoice = $state(-1);
	let giveCredits = $state(0);
	let receiveCredits = $state(0);
	let giveSectors = $state<PurchasableIndex[]>([]);
	let receiveSectors = $state<PurchasableIndex[]>([]);
	let giveCard = $state(false);
	let receiveCard = $state(false);
	let currentPlayer = $derived(game.players[game.currentPlayerIndex]);
	let recipients = $derived(game.players.filter((player) => player.id !== game.currentPlayerIndex && player.active && !player.bankrupt));
	let recipientId = $derived(recipientChoice >= 0 ? recipientChoice : (recipients[0]?.id ?? -1));
	let recipient = $derived(game.players.find((player) => player.id === recipientId));
	let motionStyle = $derived.by(() => {
		const scale = animationsEnabled ? motionScale : 0;
		return `--dialog-in-duration: ${MOTION.dialogEnter * scale}ms;--dialog-out-duration: ${MOTION.dialogExit * scale}ms;--overlay-in-duration: ${MOTION.overlayEnter * scale}ms;--overlay-out-duration: ${MOTION.overlayExit * scale}ms;`;
	});
	let giveAssets = $derived.by((): TradeAsset[] => [
		...(giveCredits > 0 ? [{ kind: 'credits' as const, amount: giveCredits }] : []),
		...giveSectors.map((space) => ({ kind: 'sector' as const, space })),
		...(giveCard ? [{ kind: 'card' as const, cardId: ESCAPE_THRUSTER_ID }] : []),
	]);
	let receiveAssets = $derived.by((): TradeAsset[] => [
		...(receiveCredits > 0 ? [{ kind: 'credits' as const, amount: receiveCredits }] : []),
		...receiveSectors.map((space) => ({ kind: 'sector' as const, space })),
		...(receiveCard ? [{ kind: 'card' as const, cardId: ESCAPE_THRUSTER_ID }] : []),
	]);
	let offerError = $derived.by(() => {
		const creditError = creditEntryError(giveCredits, receiveCredits);
		if (creditError) return creditError;
		if (!currentPlayer || !recipient) return 'Select an active recipient';
		return validateTradeAssets(game.players, game.holdings, currentPlayer.id, recipient.id, giveAssets, receiveAssets);
	});

	function chooseRecipient(id: number): void {
		recipientChoice = id;
		giveCredits = 0;
		receiveCredits = 0;
		giveSectors = [];
		receiveSectors = [];
		giveCard = false;
		receiveCard = false;
	}

	function ownedSectors(playerId: number): PurchasableIndex[] {
		return PURCHASABLE_INDICES.filter((index) => {
			const holding = game.holdings[index];
			return holding.status === 'owned' && holding.ownerId === playerId;
		});
	}

	function sectorDisabled(playerId: number, index: PurchasableIndex): boolean {
		const holding = game.holdings[index];
		return holding.status === 'owned' && holding.kind === 'property' && holding.tier > 0 && holding.ownerId === playerId;
	}

	function sectorReason(playerId: number, index: PurchasableIndex): string {
		return sectorDisabled(playerId, index) ? 'Upgraded planets cannot be traded' : 'Tier 0 · mortgage preserved';
	}

	function toggleSector(side: 'give' | 'receive', index: PurchasableIndex): void {
		const current = side === 'give' ? giveSectors : receiveSectors;
		const next = current.includes(index) ? current.filter((candidate) => candidate !== index) : [...current, index];
		if (side === 'give') giveSectors = next;
		else receiveSectors = next;
	}

	function toggleCard(side: 'give' | 'receive'): void {
		if (side === 'give') giveCard = !giveCard;
		else receiveCard = !receiveCard;
	}

	function submit(): void {
		if (offerError || !currentPlayer || !recipient) return;
		onOffer({ type: 'trade-offer', recipientId: recipient.id, give: giveAssets, receive: receiveAssets });
	}
</script>

<Dialog open={true} onOpenChange={(next) => { if (!next) onClose(); }}>
	<DialogContent
		showClose={false}
		overlayClass="action-overlay trade-builder-overlay"
		overlayStyle={motionStyle}
		class="action-dialog trade-builder-dialog"
		data-trade-builder
		style={motionStyle}
		escapeKeydownBehavior="close"
		interactOutsideBehavior="ignore"
	>
		<div class="dialog-kicker"><span></span> ORBITAL OPERATIONS <b>TRADE LINK</b></div>
		<DialogTitle>DIRECT ASSET TRADE</DialogTitle>
		<DialogDescription>Build a two-sided offer. Credits, tier-0 planets, Galaxies, and kept Escape Thrusters can move; upgraded planets stay locked.</DialogDescription>
		<div class="dialog-rule"></div>
		{#if currentPlayer}
			<div class="builder-recipient">
				<label for="trade-recipient">RECIPIENT PILOT</label>
				<select id="trade-recipient" value={recipientId} onchange={(event) => chooseRecipient(Number(event.currentTarget.value))}>
					{#each recipients as player (player.id)}<option value={player.id}>{player.name} · {player.controller.type === 'ai' ? player.controller.profile.toUpperCase() : 'HUMAN'}</option>{/each}
				</select>
			</div>
			<div class="builder-grid">
				<section data-trade-side="give">
					<h3>YOU GIVE · {currentPlayer.name}</h3>
					<label for="give-credits">CREDITS · MAX {currentPlayer.credits}</label>
					<input id="give-credits" type="number" min="0" max={currentPlayer.credits} step="10" bind:value={giveCredits} />
					<div class="asset-options">
						{#each ownedSectors(currentPlayer.id) as index (index)}
							<Button variant={giveSectors.includes(index) ? 'default' : 'outline'} disabled={sectorDisabled(currentPlayer.id, index)} title={sectorReason(currentPlayer.id, index)} onclick={() => toggleSector('give', index)}>{index < 10 ? '0' : ''}{index} · {giveSectors.includes(index) ? 'SELECTED' : 'SECTOR'}</Button>
						{/each}
						{#if currentPlayer.escapeThrusters.includes(ESCAPE_THRUSTER_ID)}<Button variant={giveCard ? 'default' : 'outline'} onclick={() => toggleCard('give')}>ESCAPE THRUSTERS · {giveCard ? 'SELECTED' : 'ADD'}</Button>{/if}
					</div>
				</section>
				<section data-trade-side="receive">
					<h3>YOU RECEIVE · {recipient?.name ?? 'SELECT PILOT'}</h3>
					{#if recipient}
						<label for="receive-credits">CREDITS · MAX {recipient.credits}</label>
						<input id="receive-credits" type="number" min="0" max={recipient.credits} step="10" bind:value={receiveCredits} />
						<div class="asset-options">
							{#each ownedSectors(recipient.id) as index (index)}
								<Button variant={receiveSectors.includes(index) ? 'default' : 'outline'} disabled={sectorDisabled(recipient.id, index)} title={sectorReason(recipient.id, index)} onclick={() => toggleSector('receive', index)}>{index < 10 ? '0' : ''}{index} · {receiveSectors.includes(index) ? 'SELECTED' : 'SECTOR'}</Button>
							{/each}
							{#if recipient.escapeThrusters.includes(ESCAPE_THRUSTER_ID)}<Button variant={receiveCard ? 'default' : 'outline'} onclick={() => toggleCard('receive')}>ESCAPE THRUSTERS · {receiveCard ? 'SELECTED' : 'ADD'}</Button>{/if}
						</div>
					{/if}
				</section>
			</div>
			<div class="offer-summary" aria-live="polite">
				<span>OFFER VALIDATION</span><strong class:error={offerError !== null}>{offerError ?? 'READY TO TRANSMIT'}</strong>
			</div>
			<div class="dialog-actions">
				<Button variant="outline" onclick={onClose}>CANCEL</Button>
				<Button disabled={offerError !== null} onclick={submit}>TRANSMIT OFFER</Button>
			</div>
		{/if}
	</DialogContent>
</Dialog>

<style>
	:global(.trade-builder-overlay) { background: rgb(2 6 15 / 82%); backdrop-filter: blur(5px); }
	:global(.trade-builder-dialog) { width: min(760px, calc(100vw - 28px)); max-height: calc(100dvh - 28px); overflow-y: auto; padding: 22px; border: 1px solid var(--border-strong); border-radius: 7px; background: linear-gradient(155deg, var(--surface-elevated), var(--card) 72%); box-shadow: inset 0 1px 0 rgb(233 238 251 / 10%), 0 24px 80px rgb(0 0 0 / 70%); transform-style: preserve-3d; translate: none; }
	:global(.trade-builder-dialog[data-state='open']) { animation: dialog-in var(--dialog-in-duration, 320ms) cubic-bezier(.2, .8, .2, 1) both; }
	:global(.trade-builder-dialog[data-state='closed']) { animation: dialog-out var(--dialog-out-duration, 220ms) ease-in both; pointer-events: none; }
	:global(.trade-builder-overlay[data-state='open']) { animation: overlay-in var(--overlay-in-duration, 220ms) ease-out both; }
	:global(.trade-builder-overlay[data-state='closed']) { animation: overlay-out var(--overlay-out-duration, 200ms) ease-in both; }
	.dialog-kicker { display: flex; align-items: center; gap: 7px; color: var(--signal-ion); font-family: var(--font-mono); font-size: 9px; letter-spacing: .14em; }
	.dialog-kicker span { width: 6px; height: 6px; border-radius: 50%; background: var(--signal-ion); }
	.dialog-kicker b { margin-left: auto; color: var(--micro-foreground); font-weight: 400; }
	:global(.trade-builder-dialog h2) { margin-top: 12px; font-size: 25px; letter-spacing: .04em; }
	:global(.trade-builder-dialog [data-dialog-description]) { margin: 7px 0 0; color: var(--muted-foreground); font-size: 13px; line-height: 1.4; }
	.dialog-rule { height: 1px; margin: 17px 0; background: linear-gradient(90deg, var(--signal-ion), var(--border) 45%, transparent); }
	.builder-recipient { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; }
	.builder-recipient label, .builder-grid label { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .1em; }
	select, input { min-height: 44px; padding: 0 10px; border: 1px solid var(--border-strong); border-radius: 4px; background: var(--background); color: var(--foreground); font: 13px var(--font-mono); }
	.builder-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
	.builder-grid section { min-width: 0; padding: 12px; border: 1px solid var(--border); }
	.builder-grid h3 { margin: 0 0 12px; color: var(--signal-ion); font-family: var(--font-mono); font-size: 10px; line-height: 1.4; }
	.builder-grid label { display: block; margin: 10px 0 5px; }
	.builder-grid input { width: 100%; }
	.asset-options { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
	.asset-options :global(button) { min-height: 44px; padding: 0 8px; font-size: 9px; line-height: 1.2; white-space: normal; }
	.offer-summary { display: flex; justify-content: space-between; gap: 10px; margin-top: 14px; padding: 10px; border: 1px solid var(--border); color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; }
	.offer-summary strong { color: var(--signal-mint); text-align: right; }
	.offer-summary strong.error { color: var(--signal-crimson); }
	.dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
	.dialog-actions :global(button) { min-height: 44px; padding: 0 14px; font-size: 11px; }
	@keyframes overlay-in { from { opacity: 0; } to { opacity: 1; } }
	@keyframes overlay-out { from { opacity: 1; } to { opacity: 0; } }
	@keyframes dialog-in { from { opacity: 0; transform: translate(-50%, -50%) perspective(900px) rotateX(8deg) scale(.96); } to { opacity: 1; transform: translate(-50%, -50%) perspective(900px) rotateX(0) scale(1); } }
	@keyframes dialog-out { from { opacity: 1; transform: translate(-50%, -50%) perspective(900px) rotateX(0) scale(1); } to { opacity: 0; transform: translate(-50%, -50%) perspective(900px) rotateX(-5deg) scale(.97); } }
	@media (max-width: 639px) {
		:global(.trade-builder-dialog) { padding: 17px; }
		.builder-grid { grid-template-columns: 1fr; }
		.offer-summary { flex-direction: column; }
		.offer-summary strong { text-align: left; }
		.dialog-actions { display: grid; grid-template-columns: 1fr; }
		.dialog-actions :global(button) { width: 100%; }
	}
	@media (prefers-reduced-motion: reduce) {
		:global(.trade-builder-overlay), :global(.trade-builder-dialog) { animation: none !important; }
		:global(.trade-builder-dialog) { transform: translate(-50%, -50%); }
	}
</style>

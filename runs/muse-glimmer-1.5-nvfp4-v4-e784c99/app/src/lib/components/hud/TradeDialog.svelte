<script lang="ts">
	import type { GameStore } from "$lib/stores/game.svelte";
	import { spaceAt } from "$lib/engine/board";
	import { isTradableSpace } from "$lib/engine/trading";
	import type { TradeOffer } from "$lib/engine/types";
	import { Button } from "$lib/components/ui/button";
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from "$lib/components/ui/dialog";

	let { store, onClose }: { store: GameStore; onClose?: () => void } = $props();
	// A pending offer is forced-open; the compose form may be dismissed.
	let open = $state(true);
	const game = $derived(store.game);
	const pending = $derived(game?.pendingTrade ?? null);
	const proposer = $derived(game?.players[game.currentPlayerIndex]);
	const recipient = $derived(pending ? game?.players.find((p) => p.id === pending.recipientId) : undefined);
	const isRecipient = $derived(recipient?.controller === "human");

	let recipientId = $state("");
	let creditsFromProposer = $state(0);
	let creditsFromRecipient = $state(0);
	let spacesFromProposer = $state<number[]>([]);
	let spacesFromRecipient = $state<number[]>([]);
	let thrustersFromProposer = $state(false);
	let thrustersFromRecipient = $state(false);

	const chosenRecipient = $derived(game?.players.find((p) => p.id === recipientId));
	const mySpaces = $derived(
		proposer && game
			? Object.keys(game.ownership)
					.map(Number)
					.filter((idx) => isTradableSpace(game, idx, proposer.id))
			: [],
	);
	const theirSpaces = $derived(
		chosenRecipient && game
			? Object.keys(game.ownership)
					.map(Number)
					.filter((idx) => isTradableSpace(game, idx, chosenRecipient.id))
			: [],
	);
	const isEmpty = $derived(
		creditsFromProposer === 0 &&
			creditsFromRecipient === 0 &&
			spacesFromProposer.length === 0 &&
			spacesFromRecipient.length === 0 &&
			!thrustersFromProposer &&
			!thrustersFromRecipient,
	);
	const validCredits = $derived(
		Number.isInteger(creditsFromProposer) &&
			Number.isInteger(creditsFromRecipient) &&
			creditsFromProposer >= 0 &&
			creditsFromRecipient >= 0 &&
			creditsFromProposer <= (proposer?.credits ?? 0) &&
			creditsFromRecipient <= (chosenRecipient?.credits ?? 0),
	);
	const canPropose = $derived(!!proposer && !!chosenRecipient && !isEmpty && validCredits);
	const others = $derived(
		game?.players.filter((p) => p.id !== proposer?.id && !p.bankrupt) ?? [],
	);

	function toggle(list: number[], idx: number): number[] {
		return list.includes(idx) ? list.filter((i) => i !== idx) : [...list, idx];
	}

	function propose(): void {
		if (!proposer || !chosenRecipient) return;
		const offer: TradeOffer = {
			proposerId: proposer.id,
			recipientId: chosenRecipient.id,
			creditsFromProposer: Math.max(0, Math.floor(creditsFromProposer)),
			creditsFromRecipient: Math.max(0, Math.floor(creditsFromRecipient)),
			spacesFromProposer,
			spacesFromRecipient,
			thrustersFromProposer,
			thrustersFromRecipient,
		};
		store.proposeTrade(offer);
		if (chosenRecipient.controller === "ai") onClose?.();
	}

	function offerLine(o: TradeOffer, state: GameStore["game"]): string {
		if (!state) return "";
		const parts: string[] = [];
		if (o.creditsFromProposer > 0) parts.push(`${o.creditsFromProposer} CR`);
		if (o.creditsFromRecipient > 0) parts.push(`${o.creditsFromRecipient} CR back`);
		for (const idx of o.spacesFromProposer) parts.push(spaceAt(idx).name);
		for (const idx of o.spacesFromRecipient) parts.push(`${spaceAt(idx).name} back`);
		if (o.thrustersFromProposer) parts.push("Escape Thrusters");
		if (o.thrustersFromRecipient) parts.push("Escape Thrusters back");
		return parts.join(" + ") || "—";
	}
</script>

<Dialog bind:open onOpenChange={(isOpen) => { if (!isOpen) { if (store.game?.pendingTrade) open = true; else onClose?.(); } }}>
	<DialogContent class="depth-dialog max-w-md" showClose={false}>
		<div class="depth-inner flex flex-col gap-4">
			{#if pending}
				<DialogHeader>
					<DialogTitle class="font-display tracking-widest">TRADE OFFER</DialogTitle>
					<DialogDescription>
						{pending.proposerId === proposer?.id ? "Your offer" : "Incoming offer"} · {offerLine(pending, game)}
					</DialogDescription>
				</DialogHeader>
				{#if isRecipient}
					<p class="font-mono text-xs text-muted-foreground">
						{recipient?.name}, review the offer. Accepting applies it atomically; declining changes nothing.
					</p>
					<DialogFooter>
						<Button variant="outline" class="min-h-11 flex-1" data-testid="trade-decline" onclick={() => store.declineTrade()}>DECLINE</Button>
						<Button class="min-h-11 flex-1 font-display font-bold tracking-widest" data-testid="trade-accept" onclick={() => store.acceptTrade()}>ACCEPT</Button>
					</DialogFooter>
				{:else}
					<p class="font-mono text-xs text-muted-foreground" aria-live="polite">
						Awaiting {recipient?.name}'s response…
					</p>
				{/if}
			{:else}
				<DialogHeader>
					<DialogTitle class="font-display tracking-widest">PROPOSE TRADE</DialogTitle>
					<DialogDescription>
						{proposer?.name} · {proposer?.credits.toLocaleString()} CR available. Only un-upgraded, unmortgaged sectors and held Escape Thrusters can be traded.
					</DialogDescription>
				</DialogHeader>
				<div class="flex flex-col gap-2">
					<p class="micro-label">Trading partner</p>
					<div class="flex flex-wrap gap-2">
						{#each others as other (other.id)}
							<Button
								variant={recipientId === other.id ? "default" : "outline"}
								class="min-h-11 flex-1"
								data-testid="trade-recipient-{other.id}"
								onclick={() => {
									recipientId = other.id;
									spacesFromRecipient = [];
									thrustersFromRecipient = false;
								}}
							>
								{other.name}{other.controller === "ai" ? " (AI)" : ""}
							</Button>
						{/each}
					</div>
				</div>
				<div class="grid grid-cols-2 gap-2">
					<label class="flex flex-col gap-1 font-mono text-xs text-muted-foreground">
						Your CR
						<input type="number" min={0} max={proposer?.credits ?? 0} step={10} bind:value={creditsFromProposer} data-testid="trade-credits-proposer" class="min-h-11 w-full rounded-md border border-border bg-background px-2 font-mono text-sm tabular-nums text-foreground" />
					</label>
					<label class="flex flex-col gap-1 font-mono text-xs text-muted-foreground">
						Their CR
						<input type="number" min={0} max={chosenRecipient?.credits ?? 0} step={10} bind:value={creditsFromRecipient} data-testid="trade-credits-recipient" disabled={!chosenRecipient} class="min-h-11 w-full rounded-md border border-border bg-background px-2 font-mono text-sm tabular-nums text-foreground" />
					</label>
				</div>
				{#if mySpaces.length > 0}
					<div class="flex flex-col gap-1.5">
						<p class="micro-label">Your tradable sectors</p>
						<div class="flex flex-wrap gap-2">
							{#each mySpaces as idx (idx)}
								<Button variant={spacesFromProposer.includes(idx) ? "default" : "outline"} class="min-h-11" data-testid="trade-space-proposer-{idx}" onclick={() => (spacesFromProposer = toggle(spacesFromProposer, idx))}>
									{spaceAt(idx).name}
								</Button>
							{/each}
						</div>
					</div>
				{/if}
				{#if chosenRecipient && theirSpaces.length > 0}
					<div class="flex flex-col gap-1.5">
						<p class="micro-label">Their tradable sectors</p>
						<div class="flex flex-wrap gap-2">
							{#each theirSpaces as idx (idx)}
								<Button variant={spacesFromRecipient.includes(idx) ? "default" : "outline"} class="min-h-11" data-testid="trade-space-recipient-{idx}" onclick={() => (spacesFromRecipient = toggle(spacesFromRecipient, idx))}>
									{spaceAt(idx).name} back
								</Button>
							{/each}
						</div>
					</div>
				{/if}
				<div class="flex flex-wrap gap-2">
					{#if proposer?.hasEscapeThrusters}
						<Button variant={thrustersFromProposer ? "default" : "outline"} class="min-h-11" data-testid="trade-thrusters-proposer" onclick={() => (thrustersFromProposer = !thrustersFromProposer)}>Escape Thrusters</Button>
					{/if}
					{#if chosenRecipient?.hasEscapeThrusters}
						<Button variant={thrustersFromRecipient ? "default" : "outline"} class="min-h-11" data-testid="trade-thrusters-recipient" onclick={() => (thrustersFromRecipient = !thrustersFromRecipient)}>Their Thrusters</Button>
					{/if}
				</div>
				{#if proposer && chosenRecipient && (mySpaces.length === 0 && theirSpaces.length === 0 && !proposer.hasEscapeThrusters && !chosenRecipient.hasEscapeThrusters)}
					<p class="font-mono text-xs text-muted-foreground">Neither commander has tradable sectors or thrusters — credits only.</p>
				{/if}
				<DialogFooter>
					<Button variant="outline" class="min-h-11 flex-1" onclick={() => onClose?.()}>CANCEL</Button>
					<Button class="min-h-11 flex-1 font-display font-bold tracking-widest" data-testid="trade-propose" disabled={!canPropose} onclick={propose}>PROPOSE</Button>
				</DialogFooter>
			{/if}
		</div>
	</DialogContent>
</Dialog>

<style>
	.micro-label {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--micro-foreground);
	}
</style>

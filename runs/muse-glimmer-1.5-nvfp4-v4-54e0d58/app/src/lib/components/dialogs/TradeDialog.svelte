<script lang="ts">
	import { ArrowLeftRight, Coins, Hand } from '@lucide/svelte';
	import { getSpace } from '$lib/engine/board';
	import { getCardDefinition } from '$lib/engine/cards';
	import type { GameState, PlayerId, TradeOffer } from '$lib/engine/types';
	import { Button } from '$lib/components/ui/button';
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from '$lib/components/ui/dialog';

	interface Props {
		game: GameState;
		open: boolean;
		onClose: () => void;
		onPropose: (offer: TradeOffer) => void;
		onAccept: () => void;
		onDecline: () => void;
	}

	let { game, open, onClose, onPropose, onAccept, onDecline }: Props = $props();

	let pendingTrade = $derived(game.pendingTrade);

	let recipientId: PlayerId | null = $state(null);
	let proposerCredits = $state(0);
	let recipientCredits = $state(0);
	let proposerIndices: number[] = $state([]);
	let recipientIndices: number[] = $state([]);
	let proposerThrusters = $state(0);
	let recipientThrusters = $state(0);

	// Reset the draft each time the compose view opens.
	$effect(() => {
		if (open && !pendingTrade) {
			recipientId = null;
			proposerCredits = 0;
			recipientCredits = 0;
			proposerIndices = [];
			recipientIndices = [];
			proposerThrusters = 0;
			recipientThrusters = 0;
		}
	});

	const proposer = $derived(game.players[game.currentPlayerIndex]);
	const recipient = $derived(recipientId !== null ? game.players.find((p) => p.id === recipientId) : undefined);

	function isKeep(id: string): boolean {
		try {
			return getCardDefinition(id).effect.kind === 'keep';
		} catch {
			return false;
		}
	}
	function thrusterCount(id: PlayerId): number {
		return (game.heldCards[id] ?? []).filter(isKeep).length;
	}
	function tradableIndices(ownerId: PlayerId): number[] {
		return Object.entries(game.ownership)
			.filter(([, o]) => o?.ownerId === ownerId && !o.mortgaged && o.outposts === 0 && !o.starbase)
			.map(([index]) => Number(index))
			.filter((index) => {
				const s = getSpace(index);
				return s.kind === 'property' || s.kind === 'galaxy';
			})
			.sort((a, b) => a - b);
	}
	function blockedIndices(ownerId: PlayerId): { index: number; reason: string }[] {
		return Object.entries(game.ownership)
			.filter(([, o]) => o?.ownerId === ownerId)
			.map(([index]) => Number(index))
			.filter((index) => !tradableIndices(ownerId).includes(index))
			.map((index) => {
				const o = game.ownership[index];
				const reason = o?.mortgaged ? 'mortgaged' : o?.starbase || (o?.outposts ?? 0) > 0 ? 'upgraded' : 'not tradable';
				return { index, reason };
			});
	}

	let isEmpty = $derived(
		proposerCredits === 0 &&
			recipientCredits === 0 &&
			proposerIndices.length === 0 &&
			recipientIndices.length === 0 &&
			proposerThrusters === 0 &&
			recipientThrusters === 0,
	);
	let canPropose = $derived(
		recipient !== undefined &&
			!isEmpty &&
			proposer !== undefined &&
			proposerCredits <= proposer.credits &&
			recipientCredits <= recipient.credits,
	);

	function toggle(list: number[], index: number): number[] {
		return list.includes(index) ? list.filter((i) => i !== index) : [...list, index].sort((a, b) => a - b);
	}
	function submit() {
		if (!proposer || recipientId === null) return;
		onPropose({
			proposerId: proposer.id,
			recipientId,
			proposerCredits,
			recipientCredits,
			proposerIndices: [...proposerIndices],
			recipientIndices: [...recipientIndices],
			proposerThrusters,
			recipientThrusters,
		});
	}
	function describe(offer: TradeOffer): string {
		const parts: string[] = [];
		if (offer.proposerCredits) parts.push(`${offer.proposerCredits} CR`);
		for (const i of offer.proposerIndices) parts.push(getSpace(i).name);
		if (offer.proposerThrusters) parts.push(`${offer.proposerThrusters} Escape Thrusters`);
		if (offer.recipientCredits) parts.push(`${offer.recipientCredits} CR back`);
		for (const i of offer.recipientIndices) parts.push(getSpace(i).name + ' back');
		if (offer.recipientThrusters) parts.push(`${offer.recipientThrusters} Escape Thrusters back`);
		return parts.join(', ') || 'nothing';
	}
</script>

<Dialog
	open={open}
	onOpenChange={(next) => {
		if (!next && !pendingTrade) onClose();
	}}
>
	<DialogContent
		showClose={false}
		data-testid="trade-dialog"
		onEscapeKeydown={(e) => {
			if (pendingTrade) e.preventDefault();
		}}
		onInteractOutside={(e) => {
			if (pendingTrade) e.preventDefault();
		}}
	>
		{#if pendingTrade}
			{@const offer = pendingTrade}
			{@const from = game.players.find((p) => p.id === offer.proposerId)}
			{@const to = game.players.find((p) => p.id === offer.recipientId)}
			<DialogHeader>
				<DialogTitle class="flex items-center gap-2 text-xl">
					<ArrowLeftRight class="h-5 w-5 text-cyan-300" /> Trade Offer
				</DialogTitle>
				<DialogDescription>
					{from?.name} offers {to?.name}: {describe(offer)}.
					Accept to exchange assets now, or decline to keep your holdings.
				</DialogDescription>
			</DialogHeader>
			<p class="text-sm text-slate-300">
				{from?.name} gives {describe({ ...offer, recipientCredits: 0, recipientIndices: [], recipientThrusters: 0 })} ·
				{to?.name} gives {describe({ ...offer, proposerCredits: 0, proposerIndices: [], proposerThrusters: 0 })}
			</p>
			<DialogFooter>
				<Button variant="outline" class="min-h-11 flex-1 sm:flex-none" data-testid="decline-trade" onclick={onDecline}>
					Decline
				</Button>
				<Button class="min-h-11 flex-1 sm:flex-none" data-testid="accept-trade" onclick={onAccept}>Accept Trade</Button>
			</DialogFooter>
		{:else if proposer}
			<DialogHeader>
				<DialogTitle class="flex items-center gap-2 text-xl">
					<ArrowLeftRight class="h-5 w-5 text-cyan-300" /> Propose a Trade
				</DialogTitle>
				<DialogDescription>
					Trade credits, un-upgraded un-mortgaged Planets/Galaxies, and Escape Thrusters with another solvent
					pilot. Upgraded or mortgaged assets cannot be traded.
				</DialogDescription>
			</DialogHeader>

			<div class="flex flex-col gap-4">
				<div>
					<p class="mb-2 text-xs font-semibold tracking-widest text-slate-400 uppercase">Trade with</p>
					<div class="flex flex-wrap gap-2">
						{#each game.players.filter((p) => p.id !== proposer.id && !p.bankrupt) as other (other.id)}
							<Button
								variant={recipientId === other.id ? 'default' : 'outline'}
								class="min-h-11"
								aria-pressed={recipientId === other.id}
								data-testid="trade-recipient-{other.id}"
								onclick={() => (recipientId = other.id)}
							>
								{other.name}{other.controller === 'ai' ? ' · AI' : ''} ({other.credits} CR)
							</Button>
						{/each}
					</div>
				</div>

				{#if recipient}
					<div class="grid gap-4 sm:grid-cols-2">
						<fieldset class="flex flex-col gap-2 rounded-lg border border-cyan-300/20 p-3">
							<legend class="px-1 text-xs font-semibold tracking-widest text-cyan-300 uppercase">{proposer.name} gives</legend>
							<div class="flex items-center gap-2">
								<Button variant="outline" class="min-h-11 w-11 shrink-0" data-testid="trade-proposer-credits-minus" onclick={() => (proposerCredits = Math.max(0, proposerCredits - 10))} aria-label="Less credits">−</Button>
								<span class="flex flex-1 items-center justify-center gap-1 text-sm font-bold"><Coins class="h-4 w-4 text-amber-300" /> {proposerCredits} / {proposer.credits} CR</span>
								<Button variant="outline" class="min-h-11 w-11 shrink-0" data-testid="trade-proposer-credits-plus" onclick={() => (proposerCredits = Math.min(proposer.credits, proposerCredits + 10))} aria-label="More credits">+</Button>
							</div>
							{#each tradableIndices(proposer.id) as index (index)}
								<Button
									variant={proposerIndices.includes(index) ? 'default' : 'outline'}
									class="min-h-11 justify-start"
									aria-pressed={proposerIndices.includes(index)}
									data-testid="trade-proposer-asset-{index}"
									onclick={() => (proposerIndices = toggle(proposerIndices, index))}
								>
									{getSpace(index).name}
								</Button>
							{/each}
							{#each blockedIndices(proposer.id) as blocked (blocked.index)}
								<Button variant="outline" class="min-h-11 justify-start opacity-50" disabled title="{getSpace(blocked.index).name} is {blocked.reason} and cannot be traded">
									{getSpace(blocked.index).name} — {blocked.reason}
								</Button>
							{/each}
							<div class="flex items-center gap-2">
								<Button variant="outline" class="min-h-11 w-11 shrink-0" data-testid="trade-proposer-thrusters-minus" onclick={() => (proposerThrusters = Math.max(0, proposerThrusters - 1))} aria-label="Fewer thrusters">−</Button>
								<span class="flex flex-1 items-center justify-center gap-1 text-sm font-bold"><Hand class="h-4 w-4 text-amber-300" /> Thrusters {proposerThrusters} / {thrusterCount(proposer.id)}</span>
								<Button variant="outline" class="min-h-11 w-11 shrink-0" data-testid="trade-proposer-thrusters-plus" onclick={() => (proposerThrusters = Math.min(thrusterCount(proposer.id), proposerThrusters + 1))} aria-label="More thrusters">+</Button>
							</div>
						</fieldset>

						<fieldset class="flex flex-col gap-2 rounded-lg border border-amber-300/20 p-3">
							<legend class="px-1 text-xs font-semibold tracking-widest text-amber-300 uppercase">{recipient.name} gives</legend>
							<div class="flex items-center gap-2">
								<Button variant="outline" class="min-h-11 w-11 shrink-0" data-testid="trade-recipient-credits-minus" onclick={() => (recipientCredits = Math.max(0, recipientCredits - 10))} aria-label="Less credits back">−</Button>
								<span class="flex flex-1 items-center justify-center gap-1 text-sm font-bold"><Coins class="h-4 w-4 text-amber-300" /> {recipientCredits} / {recipient.credits} CR</span>
								<Button variant="outline" class="min-h-11 w-11 shrink-0" data-testid="trade-recipient-credits-plus" onclick={() => (recipientCredits = Math.min(recipient.credits, recipientCredits + 10))} aria-label="More credits back">+</Button>
							</div>
							{#each tradableIndices(recipient.id) as index (index)}
								<Button
									variant={recipientIndices.includes(index) ? 'default' : 'outline'}
									class="min-h-11 justify-start"
									aria-pressed={recipientIndices.includes(index)}
									data-testid="trade-recipient-asset-{index}"
									onclick={() => (recipientIndices = toggle(recipientIndices, index))}
								>
									{getSpace(index).name}
								</Button>
							{/each}
							{#each blockedIndices(recipient.id) as blocked (blocked.index)}
								<Button variant="outline" class="min-h-11 justify-start opacity-50" disabled title="{getSpace(blocked.index).name} is {blocked.reason} and cannot be traded">
									{getSpace(blocked.index).name} — {blocked.reason}
								</Button>
							{/each}
							<div class="flex items-center gap-2">
								<Button variant="outline" class="min-h-11 w-11 shrink-0" data-testid="trade-recipient-thrusters-minus" onclick={() => (recipientThrusters = Math.max(0, recipientThrusters - 1))} aria-label="Fewer thrusters back">−</Button>
								<span class="flex flex-1 items-center justify-center gap-1 text-sm font-bold"><Hand class="h-4 w-4 text-amber-300" /> Thrusters {recipientThrusters} / {thrusterCount(recipient.id)}</span>
								<Button variant="outline" class="min-h-11 w-11 shrink-0" data-testid="trade-recipient-thrusters-plus" onclick={() => (recipientThrusters = Math.min(thrusterCount(recipient.id), recipientThrusters + 1))} aria-label="More thrusters back">+</Button>
							</div>
						</fieldset>
					</div>
					<p class="text-xs text-slate-400">
						{recipient.controller === 'ai' ? 'AI Pilots evaluate offers instantly by value.' : 'The other captain reviews the offer and accepts or declines.'}
					</p>
				{/if}
			</div>

			<DialogFooter>
				<Button variant="outline" class="min-h-11 flex-1 sm:flex-none" data-testid="trade-cancel" onclick={onClose}>Cancel</Button>
				<Button class="min-h-11 flex-1 sm:flex-none" disabled={!canPropose} data-testid="propose-trade" onclick={submit}>
					Propose Trade
				</Button>
			</DialogFooter>
		{/if}
	</DialogContent>
</Dialog>

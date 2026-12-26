<script lang="ts">
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from "$lib/components/ui/dialog";
	import { Button } from "$lib/components/ui/button";
	import { Badge } from "$lib/components/ui/badge";
	import { spaceAt } from "$lib/engine/board";
	import { ESCAPE_THRUSTERS_ID } from "$lib/engine/cards";
	import { isPriced } from "$lib/engine/economy";
	import { validateTrade, type TradeBundle, type TradeOffer } from "$lib/engine/trading";
	import type { GameState } from "$lib/engine/types";
	import { ArrowLeftRight, Coins } from "@lucide/svelte";

	interface Props {
		/** Build mode when null; review mode when a submitted offer exists. */
		offer: TradeOffer | null;
		game: GameState;
		/** True while the Trade button is open and no offer is pending. */
		open: boolean;
		onSubmit: (offer: TradeOffer) => void;
		onAccept: () => void;
		onDecline: () => void;
		onCancel: () => void;
	}

	let { offer, game, open, onSubmit, onAccept, onDecline, onCancel }: Props = $props();

	const proposerId = $derived(game.currentPlayerIndex);
	const proposer = $derived(game.players[proposerId]);
	const recipients = $derived(game.players.filter((p) => p.id !== proposerId && !p.bankrupt));
	let recipientId = $state<number | null>(null);
	let giveSpaces = $state<number[]>([]);
	let takeSpaces = $state<number[]>([]);
	let giveCredits = $state(0);
	let takeCredits = $state(0);
	let giveThruster = $state(false);
	let takeThruster = $state(false);

	const recipient = $derived(recipientId === null ? undefined : game.players[recipientId]);

	function tradableFor(playerId: number) {
		return Object.entries(game.properties)
			.filter(([, prop]) => prop.ownerId === playerId)
			.map(([index]) => Number(index))
			.filter((index) => isPriced(spaceAt(index)))
			.sort((a, b) => a - b);
	}

	function untradableReason(index: number): string | null {
		const prop = game.properties[index];
		if (!prop) return null;
		if (prop.mortgaged) return "Mortgaged";
		if (prop.tier > 0) return `Tier ${prop.tier} — upgraded`;
		return null;
	}

	const draft: TradeOffer | null = $derived(
		recipient && proposer
			? {
					proposerId,
					recipientId: recipient.id,
					proposerGives: { credits: giveCredits, spaces: [...giveSpaces], thrusters: giveThruster ? 1 : 0 },
					recipientGives: { credits: takeCredits, spaces: [...takeSpaces], thrusters: takeThruster ? 1 : 0 },
				}
			: null,
	);
	const draftCheck = $derived(draft ? validateTrade(game, draft) : { ok: false, reason: "Choose a recipient" });

	function toggle(list: number[], index: number): number[] {
		return list.includes(index) ? list.filter((i) => i !== index) : [...list, index];
	}

	function resetDraft() {
		giveSpaces = [];
		takeSpaces = [];
		giveCredits = 0;
		takeCredits = 0;
		giveThruster = false;
		takeThruster = false;
		recipientId = null;
	}

	const isReview = $derived(offer !== null);
	const reviewRecipient = $derived(offer ? game.players[offer.recipientId] : undefined);
	const reviewProposer = $derived(offer ? game.players[offer.proposerId] : undefined);

	function bundleLines(bundle: TradeBundle): string[] {
		const lines: string[] = [];
		if (bundle.credits > 0) lines.push(`¢${bundle.credits}`);
		for (const index of bundle.spaces) lines.push(spaceAt(index).name);
		if (bundle.thrusters > 0) lines.push("Escape Thrusters");
		return lines.length > 0 ? lines : ["Nothing"];
	}
</script>

<Dialog
	open={open || isReview}
	onOpenChange={(isOpen) => {
		if (!isOpen) {
			if (isReview) onDecline();
			else onCancel();
		}
	}}
>
	<DialogContent showClose={false} class="flex max-h-[calc(100dvh-2rem)] max-w-lg flex-col overflow-y-auto" aria-label={isReview ? "Trade offer" : "Propose a trade"}>
		<DialogHeader>
			<DialogTitle class="flex items-center gap-2">
				<ArrowLeftRight class="h-5 w-5 text-primary" />
				{isReview ? "Trade Offer" : "Propose a Trade"}
			</DialogTitle>
			<DialogDescription>
				{#if isReview && reviewProposer && reviewRecipient}
					{reviewProposer.name} offers {reviewRecipient.name}. Accept to execute instantly, or decline.
				{:else}
					Trade credits, un-upgraded unmortgaged Planets/Galaxies, and Escape Thrusters with any solvent captain.
				{/if}
			</DialogDescription>
		</DialogHeader>

		{#if isReview && offer}
			<div class="flex flex-col gap-2 text-sm">
				<div class="rounded-lg border border-border bg-background/60 p-3">
					<p class="font-semibold">{reviewProposer?.name} gives</p>
					{#each bundleLines(offer.proposerGives) as line (line)}<p>{line}</p>{/each}
				</div>
				<div class="rounded-lg border border-border bg-background/60 p-3">
					<p class="font-semibold">{reviewRecipient?.name} gives</p>
					{#each bundleLines(offer.recipientGives) as line (line)}<p>{line}</p>{/each}
				</div>
			</div>
			<DialogFooter>
				<Button data-testid="trade-decline" variant="secondary" class="min-h-11 flex-1" onclick={onDecline}>Decline</Button>
				<Button data-testid="trade-accept" class="min-h-11 flex-1" onclick={onAccept}>Accept</Button>
			</DialogFooter>
		{:else}
			<div class="flex flex-col gap-3">
				<div>
					<p class="mb-1 text-sm font-semibold">Recipient</p>
					<div class="flex flex-wrap gap-1.5">
						{#each recipients as candidate (candidate.id)}
							<Button
								data-testid="trade-recipient-{candidate.id}"
								variant={recipientId === candidate.id ? "default" : "secondary"}
								class="min-h-11"
								onclick={() => (recipientId = candidate.id)}
							>
								{candidate.name}{candidate.controller === "ai" ? " 🤖" : ""} · ¢{candidate.credits}
							</Button>
						{/each}
					</div>
				</div>
				{#if recipient}
					<div>
						<p class="mb-1 text-sm font-semibold">You give ({proposer?.name})</p>
						<div class="flex flex-wrap gap-1.5">
							{#each tradableFor(proposerId) as index (index)}
								{@const reason = untradableReason(index)}
								<Button
									data-testid="trade-give-{index}"
									variant={giveSpaces.includes(index) ? "default" : "secondary"}
									class="min-h-11"
									disabled={reason !== null}
									title={reason ?? ""}
									onclick={() => (giveSpaces = toggle(giveSpaces, index))}
								>
									{spaceAt(index).name}{reason ? ` (${reason})` : ""}
								</Button>
							{/each}
							{#if proposer?.heldCards.includes(ESCAPE_THRUSTERS_ID)}
								<Button
									data-testid="trade-give-thruster"
									variant={giveThruster ? "default" : "secondary"}
									class="min-h-11"
									onclick={() => (giveThruster = !giveThruster)}
								>Escape Thrusters</Button>
							{/if}
						</div>
						<label class="mt-2 flex items-center gap-2 text-sm">
							<Coins class="h-4 w-4" /> Credits
							<input data-testid="trade-give-credits" type="number" min="0" value={giveCredits || ""} placeholder="0" oninput={(e) => (giveCredits = Math.max(0, Number(e.currentTarget.value) || 0))} class="min-h-11 w-28 rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:ring-2 focus:ring-ring" aria-label="Credits you give" />
						</label>
					</div>
					<div>
						<p class="mb-1 text-sm font-semibold">{recipient.name} gives</p>
						<div class="flex flex-wrap gap-1.5">
							{#each tradableFor(recipient.id) as index (index)}
								{@const reason = untradableReason(index)}
								<Button
									data-testid="trade-take-{index}"
									variant={takeSpaces.includes(index) ? "default" : "secondary"}
									class="min-h-11"
									disabled={reason !== null}
									title={reason ?? ""}
									onclick={() => (takeSpaces = toggle(takeSpaces, index))}
								>
									{spaceAt(index).name}{reason ? ` (${reason})` : ""}
								</Button>
							{/each}
							{#if recipient.heldCards.includes(ESCAPE_THRUSTERS_ID)}
								<Button data-testid="trade-take-thruster" variant={takeThruster ? "default" : "secondary"} class="min-h-11" onclick={() => (takeThruster = !takeThruster)}>Escape Thrusters</Button>
							{/if}
						</div>
						<label class="mt-2 flex items-center gap-2 text-sm">
							<Coins class="h-4 w-4" /> Credits
							<input data-testid="trade-take-credits" type="number" min="0" value={takeCredits || ""} placeholder="0" oninput={(e) => (takeCredits = Math.max(0, Number(e.currentTarget.value) || 0))} class="min-h-11 w-28 rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:ring-2 focus:ring-ring" aria-label="Credits they give" />
						</label>
					</div>
					{#if draftCheck.reason && !draftCheck.ok}
						<p class="text-sm text-destructive" role="alert">{draftCheck.reason}</p>
					{/if}
					<div class="flex flex-wrap gap-2">
						<Badge variant="secondary">{proposer?.name} ¢{proposer?.credits ?? 0}</Badge>
						<Badge variant="secondary">{recipient.name} ¢{recipient.credits}</Badge>
					</div>
				{/if}
			</div>
			<DialogFooter>
				<Button variant="secondary" class="min-h-11 flex-1" onclick={() => { resetDraft(); onCancel(); }}>Cancel</Button>
				<Button data-testid="trade-submit" class="min-h-11 flex-1" disabled={!draftCheck.ok} onclick={() => { if (draft) { const submitted = draft; resetDraft(); onSubmit(submitted); } }}>Send Offer</Button>
			</DialogFooter>
		{/if}
	</DialogContent>
</Dialog>

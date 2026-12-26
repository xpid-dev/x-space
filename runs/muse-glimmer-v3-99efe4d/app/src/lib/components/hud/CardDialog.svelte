<script lang="ts">
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from "$lib/components/ui/dialog";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import type { CardDefinition } from "$lib/engine/cards";
	import { cn } from "$lib/utils";
	import { Bookmark, Radio, Sparkles, Zap } from "@lucide/svelte";

	interface Props {
		/** Drawn card; null = closed. Effect already applied at draw time. */
		card: CardDefinition | null;
		playerName: string;
		onDismiss: () => void;
	}

	let { card, playerName, onDismiss }: Props = $props();

	// Same controlled contract as LandingDialog: onOpenChange pushes chrome
	// dismissal (Escape / overlay) back into the parent. Dismissal only
	// clears pendingCard — it never re-draws or re-applies the effect.
	const isAnomaly = $derived(card?.deck === "anomaly");
</script>

<Dialog
	open={card !== null}
	onOpenChange={(isOpen) => {
		if (!isOpen && card !== null) onDismiss();
	}}
>
	<DialogContent showClose={false} aria-label={isAnomaly ? "Cosmic Anomaly" : "Subspace Transmission"}>
		<DialogHeader>
			<DialogTitle class="flex flex-wrap items-center gap-2">
				{#if isAnomaly}
					<Zap class="h-5 w-5 text-red-300" /> Cosmic Anomaly
				{:else}
					<Radio class="h-5 w-5 text-cyan-300" /> Subspace Transmission
				{/if}
				{#if card?.keepable}
					<Badge variant="secondary"><Bookmark class="mr-1 h-3 w-3" /> Keepable</Badge>
				{/if}
			</DialogTitle>
			<DialogDescription>
				{#if card}
					<span class="text-base font-semibold text-foreground">{card.title}</span>
					<br />
					{card.flavor}
				{/if}
			</DialogDescription>
		</DialogHeader>

		{#if card}
			<div class={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-sm", isAnomaly ? "border-red-400/40 bg-red-950/40" : "border-cyan-400/40 bg-cyan-950/40")}>
				<Sparkles class="mt-0.5 h-4 w-4 shrink-0 text-primary" />
				<p>
					<span class="font-semibold">{playerName}</span> — {card.summary}
					{#if card.keepable}
						<br />It stays in your fleet until a Black Hole consumes it.
					{/if}
				</p>
			</div>
		{/if}

		<DialogFooter>
			<Button class="min-h-11 w-full" onclick={onDismiss}>Got it</Button>
		</DialogFooter>
	</DialogContent>
</Dialog>

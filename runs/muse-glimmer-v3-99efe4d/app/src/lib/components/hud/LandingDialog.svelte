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
	import { spaceAt } from "$lib/engine/board";
	import type { LandingInfo } from "$lib/engine/types";
	import { Building2, Crown, Landmark, Lock, Rocket, Swords } from "@lucide/svelte";

	interface Props {
		/** Buy/upgrade offer; null = closed. */
		action: Exclude<LandingInfo, { kind: "none" } | { kind: "rent" }> | null;
		credits: number;
		onBuy: () => void;
		onPass: () => void;
		onBuild: () => void;
		onTakeover: () => void;
		onSkip: () => void;
		/** Chrome dismissal (Escape / overlay click) resolves as a pass/skip. */
		onDismiss: () => void;
	}

	let { action, credits, onBuy, onPass, onBuild, onTakeover, onSkip, onDismiss }: Props = $props();

	// Controlled contract: Bits UI flips its local `open` on Escape/overlay
	// dismissal, so onOpenChange must push that back into the parent's
	// `action` — otherwise pendingAction stays non-null and Roll/End Turn
	// stay blocked behind an invisible dialog. Button handlers clear
	// `action` directly, so the guard below sees action === null and no-ops.

	// Narrowed derived views keep template access type-safe.
	const buy = $derived(action?.kind === "buy" ? action : null);
	const upgrade = $derived(action?.kind === "upgrade" ? action : null);
	const locked = $derived(action?.kind === "upgrade-locked" ? action : null);
	const takeover = $derived(action?.kind === "takeover" ? action : null);
	// Render content unconditionally: Bits UI keeps it mounted during the
	// exit animation; unmounting here would skip the exit keyframe.
	const space = $derived(action ? spaceAt(action.spaceIndex) : spaceAt(0));
	const groupName = $derived(space.kind === "property" ? space.groupName : "");
	const price = $derived(buy?.price ?? upgrade?.cost ?? locked?.cost ?? takeover?.price ?? 0);
	const canAfford = $derived(price > 0 && credits >= price);
</script>

<Dialog
	open={action !== null}
	onOpenChange={(isOpen) => {
		if (!isOpen && action !== null) {
			if (action.kind === "buy") onPass();
			else onDismiss();
		}
	}}
>
	<DialogContent showClose={false} aria-label={buy ? "Buy property" : "Upgrade property"}>
		<DialogHeader>
			<DialogTitle class="flex items-center gap-2">
				{#if takeover}
					<Swords class="h-5 w-5 text-red-300" /> Take Over {space.name}?
				{:else if buy}
					<Rocket class="h-5 w-5 text-primary" /> Buy {space.name}?
				{:else if locked}
					<Lock class="h-5 w-5 text-amber-300" /> Starbase Locked
				{:else if upgrade}
					<Building2 class="h-5 w-5 text-primary" /> Build on {space.name}?
				{/if}
			</DialogTitle>
			<DialogDescription>
				{#if takeover}
					Buy {space.name} from a rival for ¢{takeover.price} (2× base price). They keep the payment. Your credits: ¢{credits}
				{:else if buy}
					{space.kind === "galaxy" ? "Warp Gate" : groupName} · ¢{buy.price} · Your credits: ¢{credits}
					{#if space.kind === "galaxy"}
						<br />Galaxy rent scales with every Galaxy you hold.
					{/if}
				{:else if locked}
					A Starbase costs ¢{locked.cost} and needs both properties in the {groupName} pair.
					Your credits: ¢{credits}
				{:else if upgrade}
					Build a {upgrade.nextTier === 4 ? "Starbase" : "Outpost"} for ¢{upgrade.cost}.
					Your credits: ¢{credits}
				{/if}
			</DialogDescription>
		</DialogHeader>

		<div class="flex items-center justify-between rounded-lg border border-border bg-background/60 px-3 py-2 text-sm">
			<span class="flex items-center gap-2">
				{#if takeover}
					<Swords class="h-4 w-4 text-red-300" /> Hostile Takeover · {groupName}
				{:else if buy}
					<Landmark class="h-4 w-4 text-primary" /> {space.kind === "galaxy" ? "Galaxy" : "Planet / Moon"}
				{:else if locked}
					<Crown class="h-4 w-4 text-amber-300" /> Tier 4 · Starbase
				{:else if upgrade}
					<Crown class="h-4 w-4 text-primary" /> Tier {upgrade.nextTier}
				{/if}
			</span>
			<span class="font-mono font-bold">¢{price}</span>
		</div>

		<DialogFooter>
			{#if takeover}
				<Button variant="secondary" class="min-h-11 flex-1" onclick={onPass}>Pass</Button>
				<Button class="min-h-11 flex-1" onclick={onTakeover} disabled={!canAfford}>
					Take Over for ¢{takeover.price}
				</Button>
			{:else if buy}
				<Button variant="secondary" class="min-h-11 flex-1" onclick={onPass}>Pass (Auction)</Button>
				<Button class="min-h-11 flex-1" onclick={onBuy} disabled={!canAfford}>
					Buy for ¢{buy.price}
				</Button>
			{:else if locked}
				<Button class="min-h-11 w-full" onclick={onSkip}>Got it</Button>
			{:else if upgrade}
				<Button variant="secondary" class="min-h-11 flex-1" onclick={onSkip}>Skip</Button>
				<Button class="min-h-11 flex-1" onclick={onBuild} disabled={!canAfford}>
					Build {upgrade.nextTier === 4 ? "Starbase" : "Outpost"}
				</Button>
			{/if}
		</DialogFooter>
	</DialogContent>
</Dialog>

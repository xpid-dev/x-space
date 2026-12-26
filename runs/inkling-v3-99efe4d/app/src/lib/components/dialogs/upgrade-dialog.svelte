<script lang="ts">
	import { Rocket, Star, Lock, SkipForward } from "@lucide/svelte";
	import ActionDialogShell from "./action-dialog-shell.svelte";
	import { MAX_OUTPOSTS } from "$lib/engine/economy";
	import type { PropertySpace } from "$lib/engine/types";

	type Availability = {
		outpostCost: number | null;
		starbaseCost: number | null;
		canOutpost: boolean;
		canStarbase: boolean;
		outposts: number;
		starbase: boolean;
		starbaseUnlocked: boolean;
	};

	let {
		open = false,
		onOpenChange,
		space,
		credits,
		availability,
		onBuild,
		onSkip,
	}: {
		open?: boolean;
		onOpenChange?: (open: boolean) => void;
		space: PropertySpace;
		credits: number;
		availability: Availability;
		onBuild: (kind: "outpost" | "starbase") => void;
		onSkip: () => void;
	} = $props();

	const playerOutposts = $derived(availability.outposts);
	const starbaseBuilding = $derived(availability.starbase);
</script>

<ActionDialogShell
	{open}
	{onOpenChange}
	title={starbaseBuilding ? `${space.name} · Starbase active` : `Upgrade · ${space.name}`}
	description={starbaseBuilding
		? "The Starbase is live. The next build replaces it — costs are higher."
		: "Expanding raises rent for every rival who lands here — full color pairs pay double."}
	testid="upgrade-dialog"
>
	<div class="dialog-stat-row">
		<span class="dialog-stat-label">Current tier</span>
		<strong>{starbaseBuilding ? "Starbase" : playerOutposts === 0 ? "No outposts" : `${playerOutposts} / ${MAX_OUTPOSTS} Outposts`}</strong>
	</div>

	{#if !starbaseBuilding}
		<div class="dialog-stat-row">
			<span class="dialog-stat-label">Next outpost</span>
			<strong>{availability.outpostCost !== null ? `${availability.outpostCost} CR` : "—"}</strong>
		</div>
	{/if}

	<div class="dialog-stat-row">
		<span class="dialog-stat-label">Starbase (tier 4)</span>
		<strong>{availability.starbaseCost !== null ? `${availability.starbaseCost} CR` : "—"}</strong>
	</div>

	{#if !availability.starbaseUnlocked}
		<p class="dialog-empty-note">
			<Lock size={12} strokeWidth={2.4} aria-hidden="true" />
			Starbase unlocked with the full color pair — own both {space.group} spaces.
		</p>
	{/if}

	<div class="dialog-buttons">
		<button class="dialog-btn dialog-btn-ghost" data-testid="upgrade-skip-button" onclick={onSkip}>
			<SkipForward size={14} strokeWidth={2.4} aria-hidden="true" />
			<span>Skip</span>
		</button>
		{#if !starbaseBuilding}
			<button
				class="dialog-btn dialog-btn-secondary"
				data-testid="upgrade-outpost-button"
				disabled={!availability.canOutpost}
				onclick={() => onBuild("outpost")}
			>
				<Rocket size={14} strokeWidth={2.4} aria-hidden="true" />
				<span>Outpost · {availability.outpostCost ?? 0} CR</span>
			</button>
		{/if}
		<button
			class="dialog-btn dialog-btn-primary"
			data-testid="upgrade-starbase-button"
			disabled={!availability.canStarbase}
			onclick={() => onBuild("starbase")}
		>
			<Star size={14} strokeWidth={2.4} aria-hidden="true" />
			<span>Starbase · {availability.starbaseCost ?? 0} CR</span>
		</button>
	</div>
</ActionDialogShell>

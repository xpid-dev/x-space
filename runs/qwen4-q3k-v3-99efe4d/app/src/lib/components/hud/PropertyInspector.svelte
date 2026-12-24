<script lang="ts">
	import { Dialog } from "bits-ui";
	import { Globe, Orbit, Sparkles, Tornado, X, Zap } from "@lucide/svelte";
import { Button } from "$lib/components/ui/button";
import { getSpace } from "$lib/engine/board";
import {
	computeRent,
	mortgageValue,
	ownsColorPair,
	pressureMultiplier,
	PRESSURE_START_ROUND,
	upgradeCost,
	upgradeTierCount,
} from "$lib/engine/economy";
import { type Space, type UpgradeLevel } from "$lib/engine/types";
import { game } from "$lib/stores/game.svelte";
import { accentFor, shipFor } from "$lib/components/board/palette";

/**
 * Property Inspector (Milestone 4) — a read-only survey of any board tile:
 * full rent table, upgrade cost, mortgage value, and owner. Opened by clicking
 * (or keyboard-activating) a tile; it mutates nothing, so the active turn is
 * never disrupted. Dismissible via the close button, Escape, or outside click.
 */

let { index, onClose }: { index: number | null; onClose: () => void } = $props();

const open = $derived(index !== null);
const space: Space | null = $derived(index === null ? null : getSpace(index));
const record = $derived(index === null ? undefined : game.state?.ownership[index]);
const accent = $derived(space ? accentFor(space) : "#38bdf8");

const owner = $derived(record ? (game.state?.players[record.ownerId] ?? null) : null);
const ownerColor = $derived(owner ? owner.ship.color : shipFor(record?.ownerId ?? 0).color);
const pairOwned = $derived(index !== null && ownsColorPair(game.state?.ownership ?? {}, index));
const pressure = $derived(game.state ? pressureMultiplier(game.state.round) : 1);
const pressureActive = $derived(pressure > 1);

/** Tier labels for the property rent table (index = upgrade tier). */
const TIER_LABELS = ["Bare land", "1 Outpost", "2 Outposts", "3 Outposts", "Starbase"] as const;

/** Rent for one tier of the landed property, with the System Bonus applied. */
function tierRent(target: Space, tier: number): number {
	if (target.kind !== "property") return 0;
	const base = target.rent[tier] ?? 0;
	return pairOwned ? base * 2 : base;
}

function upgradeLabel(level: UpgradeLevel): string {
	if (level === "starbase") return "Starbase";
	const tiers = upgradeTierCount(level);
	return tiers === 0 ? "No upgrades" : tiers === 1 ? "1 Outpost" : `${tiers} Outposts`;
}

const KIND_LABEL: Record<Space["kind"], string> = {
	property: "Planet / Moon",
	galaxy: "Galaxy",
	corner: "Corner",
	card: "Card space",
};

const CORNER_COPY: Record<string, string> = {
	earth: "Mission Grant: collect 200 CR whenever a ship passes or lands here.",
	"wormhole-alpha": "Wormhole Alpha: warps your ship 14 spaces forward to Wormhole Beta.",
	"black-hole": "The Event Horizon: landing here traps your ship. Escape with doubles or 50 CR fuel.",
	"wormhole-beta": "Wormhole Beta: warps your ship 14 spaces forward to Wormhole Alpha, passing Earth.",
};
</script>

<Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
	<Dialog.Portal>
		<Dialog.Overlay class="dialog-overlay" />
		<Dialog.Content
			class="dialog-panel inspector-panel fixed top-1/2 left-1/2 z-50 grid w-full max-w-lg gap-4 rounded-xl border border-border bg-card p-6 text-card-foreground shadow-2xl"
			escapeKeydownBehavior="close"
			interactOutsideBehavior="close"
			data-testid="inspector"
			style="--accent: {accent}"
		>
			<Dialog.Title class="dialog-title inspector-title">{space?.name ?? "Space"}</Dialog.Title>

			{#if space !== null}
				<div class="inspector-kicker">
					{#if space.kind === "corner"}
						{#if space.corner === "earth"}
							<Globe class="inspector-kind-icon" aria-hidden="true" />
						{:else if space.corner === "black-hole"}
							<Tornado class="inspector-kind-icon" aria-hidden="true" />
						{:else}
							<Orbit class="inspector-kind-icon" aria-hidden="true" />
						{/if}
					{:else if space.kind === "galaxy"}
						<Sparkles class="inspector-kind-icon" aria-hidden="true" />
					{:else if space.kind === "card"}
						<Zap class="inspector-kind-icon" aria-hidden="true" />
					{/if}
					<span class="inspector-kind">{KIND_LABEL[space.kind]}</span>
					{#if record}
						<span class="inspector-owner-chip" style="--owner: {ownerColor}">
							{owner?.name ?? `Player ${record.ownerId + 1}`}
						</span>
					{:else if space.kind === "property" || space.kind === "galaxy"}
						<span class="inspector-unclaimed">Unclaimed</span>
					{/if}
				</div>

				{#if space.kind === "corner" || space.kind === "card"}
					<p class="inspector-desc">
						{space.kind === "corner"
							? (CORNER_COPY[space.corner] ?? "")
							: space.deck === "anomaly"
								? "Cosmic Anomaly: draw a high-variance event card when you land here."
								: "Subspace Transmission: draw a resource, dividend, or repair card when you land here."}
					</p>
				{:else}
					<div class="inspector-stats">
						<div class="inspector-stat">
							<span class="inspector-stat-label">Price</span>
							<span class="inspector-stat-value">{space.price} CR</span>
						</div>
						{#if space.kind === "property"}
							<div class="inspector-stat">
								<span class="inspector-stat-label">Outpost cost</span>
								<span class="inspector-stat-value">{upgradeCost(space)} CR</span>
							</div>
							<div class="inspector-stat">
								<span class="inspector-stat-label">Mortgage</span>
								<span class="inspector-stat-value">{mortgageValue(space)} CR</span>
							</div>
						{/if}
						{#if record}
							<div class="inspector-stat">
								<span class="inspector-stat-label">Built</span>
								<span class="inspector-stat-value">{upgradeLabel(record.upgrades)}</span>
							</div>
							<div class="inspector-stat">
								<span class="inspector-stat-label">Current rent</span>
								<span class="inspector-stat-value inspector-rent-now">
									{computeRent(game.state?.ownership ?? {}, index ?? 0)} CR
								</span>
							</div>
						{/if}
					</div>

					{#if space.kind === "property"}
						<div class="inspector-rent-table" data-testid="inspector-rent-table">
							<span class="inspector-rent-head">Rent table{pairOwned ? " · System Bonus ×2" : ""}</span>
							{#each TIER_LABELS as label, tier (tier)}
								<div
									class="inspector-rent-row"
									class:inspector-rent-row--now={record?.upgrades === (tier === 4 ? "starbase" : tier)}
								>
									<span class="inspector-rent-tier">{label}</span>
									<span class="inspector-rent-value">{tierRent(space, tier)} CR</span>
								</div>
							{/each}
						</div>
					{:else}
						<p class="inspector-desc">
							Galaxy rent scales with the worlds you hold: {space.baseRent} CR, doubled per
							galaxy you control (25 / 50 / 100 / 200 CR).
						</p>
					{/if}

					{#if pressureActive}
						<p class="inspector-pressure" data-testid="inspector-pressure">
							Sector Pressure ×{pressure.toFixed(2)} — rents escalate every round from round
							{PRESSURE_START_ROUND}.
						</p>
					{/if}
				{/if}
			{/if}

			<div class="dialog-actions">
				<Button variant="outline" onclick={() => onClose()} data-testid="inspector-close">
					<X class="btn-icon" aria-hidden="true" /> Close
				</Button>
			</div>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
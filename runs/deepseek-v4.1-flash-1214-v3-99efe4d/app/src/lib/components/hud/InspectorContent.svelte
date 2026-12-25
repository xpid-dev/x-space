<script lang="ts">
	import { Building2, Castle, Globe, Lock, Orbit, Sparkles, Zap } from "@lucide/svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { getSpace } from "$lib/engine/board";
	import { DECK_LABELS } from "$lib/engine/cards";
	import {
		galaxyRent,
		ownedGalaxiesCount,
		ownsPair,
		propertyRent,
		rentForSpace,
		upgradeCost,
	} from "$lib/engine/economy";
	import { BLACK_HOLE_FUEL_COST, EARTH_GRANT } from "$lib/engine/game";
	import { rentEscalationMultiplier, RENT_SURGE_START_ROUND } from "$lib/engine/escalation";
	import type { GameState, UpgradeLevel } from "$lib/engine/types";
	import { GROUP_COLORS, playerColorOf } from "$lib/theme/colors";

	let { spaceIndex, state }: { spaceIndex: number; state: GameState } = $props();

	const space = $derived(getSpace(spaceIndex));
	const entry = $derived(state.ownership[spaceIndex] ?? null);
	const owner = $derived(
		entry ? (state.players.find((player) => player.id === entry.ownerId) ?? null) : null,
	);
	const ownerColor = $derived(owner ? playerColorOf(owner, owner.id) : "#94a3b8");
	const multiplier = $derived(rentEscalationMultiplier(state.round));
	const accent = $derived.by(() => {
		if (space.kind === "property") return GROUP_COLORS[space.colorGroup];
		if (space.kind === "galaxy") return "#c4b5fd";
		if (space.kind === "card") return space.deck === "cosmic-anomaly" ? "#fb7185" : "#67e8f9";
		if (space.corner === "earth") return "#34d399";
		if (space.corner === "black-hole") return "#fb7185";
		return "#c084fc";
	});
	const category = $derived.by(() => {
		if (space.kind === "property") return `${groupLabel(space.colorGroup)} Planet / Moon`;
		if (space.kind === "galaxy") return "Galaxy / Warp Gate";
		if (space.kind === "card") return `${DECK_LABELS[space.deck]} Card Space`;
		return "Corner Sector";
	});
	const highlightLevel = $derived<UpgradeLevel | null>(
		space.kind === "property" && entry ? entry.level : null,
	);
	const ownedGalaxies = $derived(owner ? ownedGalaxiesCount(state, owner.id) : 0);
	const propertyHasPair = $derived(
		space.kind === "property" && owner ? ownsPair(state, owner.id, space.colorGroup) : false,
	);
	const activeRent = $derived(entry && !entry.mortgaged ? rentForSpace(state, spaceIndex) : 0);
	const rentTiers: readonly { key: string; label: string; rent: number }[] = $derived.by(() => {
		if (space.kind !== "property") return [];
		return [
			{ key: "0", label: "Base claim", rent: propertyRent(space, 0, propertyHasPair) },
			{ key: "1", label: "Outpost 1", rent: propertyRent(space, 1, propertyHasPair) },
			{ key: "2", label: "Outpost 2", rent: propertyRent(space, 2, propertyHasPair) },
			{ key: "3", label: "Outpost 3", rent: propertyRent(space, 3, propertyHasPair) },
			{ key: "4", label: "Starbase", rent: propertyRent(space, 4, propertyHasPair) },
		];
	});
	const galaxyTiers = $derived.by(() => {
		if (space.kind !== "galaxy") return [];
		return [1, 2, 3, 4].map((count) => ({
			count,
			rent: galaxyRent(space, count),
		}));
	});

	function groupLabel(group: string): string {
		return group
			.split("-")
			.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
			.join(" ");
	}
</script>

<div
	class="space-y-3.5"
	data-inspector-kind={space.kind}
	style:--inspector-accent={accent}
>
	<div
		class="relative overflow-hidden rounded-xl border p-3"
		style="border-color: color-mix(in srgb, var(--inspector-accent) 42%, transparent); background: radial-gradient(circle at 12% 0%, color-mix(in srgb, var(--inspector-accent) 18%, transparent), transparent 62%), rgba(2, 6, 23, 0.62);"
	>
		<div class="flex items-start gap-2.5">
			<span
				class="grid size-10 shrink-0 place-items-center rounded-lg border"
				style="border-color: color-mix(in srgb, var(--inspector-accent) 55%, transparent); background: color-mix(in srgb, var(--inspector-accent) 14%, #020617); color: var(--inspector-accent);"
				aria-hidden="true"
			>
				{#if space.kind === "property"}
					{#if entry?.level === 4}
						<Castle class="size-4.5" />
					{:else if entry && entry.level > 0}
						<Building2 class="size-4.5" />
					{:else}
						<Sparkles class="size-4.5" />
					{/if}
				{:else if space.kind === "galaxy"}
					<Orbit class="size-4.5" />
				{:else if space.kind === "corner" && space.corner === "earth"}
					<Globe class="size-4.5" />
				{:else if space.kind === "card"}
					<Zap class="size-4.5" />
				{:else}
					<Orbit class="size-4.5" />
				{/if}
			</span>
			<div class="min-w-0 flex-1">
				<p class="font-mono text-[0.58rem] uppercase tracking-[0.16em] text-sky-300/85">
					{category}
				</p>
				<p class="mt-1 text-sm font-semibold tracking-tight text-slate-100">
					Sector {space.index} · {space.id}
				</p>
			</div>
			<Badge
				variant="outline"
				class="shrink-0 border-white/15 bg-black/30 font-mono text-[0.58rem] uppercase tracking-wider"
				style={owner ? `border-color: ${ownerColor}; color: color-mix(in srgb, ${ownerColor} 80%, white 15%);` : ""}
				data-testid="inspector-owner"
			>
				{#if owner}
					{owner.name}
				{:else if space.kind === "property" || space.kind === "galaxy"}
					Unclaimed
				{:else}
					Neutral
				{/if}
			</Badge>
		</div>
	</div>

	{#if space.kind === "property"}
		<div class="grid grid-cols-2 gap-2">
			<div class="inspector-stat">
				<p class="inspector-stat-label">Base price</p>
				<p class="inspector-stat-value">{space.price} CR</p>
			</div>
			<div class="inspector-stat">
				<p class="inspector-stat-label">Upgrade cost</p>
				<p class="inspector-stat-value">{upgradeCost(space)} CR</p>
			</div>
			<div class="inspector-stat">
				<p class="inspector-stat-label">Current status</p>
				<p class="inspector-stat-value">
					{#if !entry}
						Unclaimed
					{:else if entry.mortgaged}
						Mortgaged
					{:else if entry.level === 4}
						Starbase
					{:else if entry.level > 0}
						Outpost {entry.level}
					{:else}
						Bare claim
					{/if}
				</p>
			</div>
			<div class="inspector-stat">
				<p class="inspector-stat-label">Charged rent now</p>
				<p class="inspector-stat-value" data-testid="inspector-active-rent">
					{entry?.mortgaged ? "0 CR · Mortgaged" : `${activeRent} CR`}
				</p>
			</div>
		</div>

		<div>
			<div class="mb-1.5 flex items-center justify-between gap-2">
				<p class="font-mono text-[0.6rem] uppercase tracking-[0.16em] text-slate-400">
					Rent table
				</p>
				<span class="font-mono text-[0.56rem] uppercase tracking-[0.1em] text-slate-400">
					{propertyHasPair ? "Pair bonus active · 2×" : "Base rows · pair doubles"}
				</span>
			</div>
			<div class="overflow-hidden rounded-lg border border-white/10">
				{#each rentTiers as tier, index (tier.key)}
					<div
						class="inspector-rent-row"
						class:is-current={highlightLevel !== null && Number(tier.key) === highlightLevel}
						data-tier={tier.key}
					>
						<span class="flex items-center gap-1.5 text-[0.72rem] text-slate-300">
							{#if tier.key === "4"}
								<Castle class="size-3.5 text-amber-300" />
							{:else if tier.key !== "0"}
								<Building2 class="size-3.5 text-sky-300" />
							{:else}
								<span class="inline-block size-3.5 rounded-sm border border-white/15"></span>
							{/if}
							{tier.label}
						</span>
						<span class="flex items-center gap-2 font-mono text-xs">
							{#if multiplier > 1 && tier.rent > 0}
								<span class="text-slate-400 line-through">{tier.rent}</span>
								<span class="font-bold text-slate-100">{tier.rent * multiplier} CR</span>
							{:else}
								<span class="font-bold text-slate-100">{tier.rent} CR</span>
							{/if}
						</span>
					</div>
					{#if index < rentTiers.length - 1}<div class="h-px bg-white/[0.06]"></div>{/if}
				{/each}
			</div>
			{#if entry?.mortgaged}
				<p class="mt-1.5 flex items-center gap-1.5 text-[0.68rem] leading-snug text-amber-300">
					<Lock class="size-3.5 shrink-0" />
					Mortgaged assets charge 0 rent and cannot be upgraded or seized.
				</p>
			{:else}
				<p class="mt-1.5 text-[0.68rem] leading-snug text-slate-400">
					Owning both planets in {groupLabel(space.colorGroup)} doubles every tier and unlocks the
					Starbase. Build upgrades cost {upgradeCost(space)} CR each.
				</p>
			{/if}
		</div>
	{:else if space.kind === "galaxy"}
		<div class="grid grid-cols-2 gap-2">
			<div class="inspector-stat">
				<p class="inspector-stat-label">Base price</p>
				<p class="inspector-stat-value">{space.price} CR</p>
			</div>
			<div class="inspector-stat">
				<p class="inspector-stat-label">Owner galaxies</p>
				<p class="inspector-stat-value">{owner ? `${ownedGalaxies} of 4` : "—"}</p>
			</div>
			<div class="inspector-stat">
				<p class="inspector-stat-label">Charged rent now</p>
				<p class="inspector-stat-value" data-testid="inspector-active-rent">
					{entry?.mortgaged ? "0 CR · Mortgaged" : `${activeRent} CR`}
				</p>
			</div>
			<div class="inspector-stat">
				<p class="inspector-stat-label">Upgrade cost</p>
				<p class="inspector-stat-value">None</p>
			</div>
		</div>
		<div>
			<p class="mb-1.5 font-mono text-[0.6rem] uppercase tracking-[0.16em] text-slate-400">
				Galaxy rent scaling
			</p>
			<div class="overflow-hidden rounded-lg border border-white/10">
				{#each galaxyTiers as tier (tier.count)}
					<div
						class="inspector-rent-row"
						class:is-current={ownedGalaxies === tier.count && owner !== null}
						data-galaxy-count={tier.count}
					>
						<span class="text-[0.72rem] text-slate-300">
							{tier.count} {tier.count === 1 ? "Galaxy" : "Galaxies"} owned
						</span>
						<span class="font-mono text-xs font-bold text-slate-100">
							{#if multiplier > 1}
								<span class="mr-1.5 font-normal text-slate-400 line-through">{tier.rent}</span>
								{tier.rent * multiplier} CR
							{:else}
								{tier.rent} CR
							{/if}
						</span>
					</div>
				{/each}
			</div>
			<p class="mt-1.5 text-[0.68rem] leading-snug text-slate-400">
				Galaxy rent counts mortgaged Galaxies too. Mortgaged Galaxies charge 0 until recovered.
			</p>
		</div>
	{:else if space.kind === "card"}
		<div class="rounded-xl border border-white/10 bg-white/[0.03] p-3">
			<p class="text-xs leading-relaxed text-slate-300">
				{space.deck === "cosmic-anomaly"
					? "Cosmic Anomaly delivers high-variance events: solar flares, debris fees, salvage credits, a Hyperjump to The Moon, or a Gravity Surge straight into the Black Hole."
					: "Subspace Transmission delivers economy and utility: mining dividends, fuel rebates, relay fees, scientific grants, ship refits, and Escape Thrusters you can keep for a free launch."}
			</p>
			<p class="mt-2 font-mono text-[0.6rem] uppercase tracking-[0.12em] text-slate-500">
				14 unique cards · no repeats until reshuffle
			</p>
		</div>
	{:else}
		<div class="rounded-xl border border-white/10 bg-white/[0.03] p-3">
			{#if space.corner === "earth"}
				<p class="text-xs leading-relaxed text-slate-300">
					Passing or landing on Earth pays the <strong class="text-emerald-200">{EARTH_GRANT} CR</strong>
					Mission Grant. Collect it every time you complete a lap.
				</p>
			{:else if space.corner === "black-hole"}
				<p class="text-xs leading-relaxed text-slate-300">
					Landing here traps your ship in the Event Horizon. Roll doubles to escape free, or pay
					<strong class="text-rose-200"> {BLACK_HOLE_FUEL_COST} CR </strong> fuel to launch using your
					total. Staying keeps you trapped; a held Escape Thruster launches free.
				</p>
			{:else}
				<p class="text-xs leading-relaxed text-slate-300">
					{space.name} warps your ship <strong class="text-violet-200">14 spaces forward</strong> to
					the opposite Wormhole. {space.corner === "wormhole-beta"
						? `Crossing Earth on the warp pays the +${EARTH_GRANT} CR Mission Grant.`
						: "Warps never chain."}
				</p>
			{/if}
		</div>
	{/if}

	{#if multiplier > 1}
		<div
			class="flex items-start justify-between gap-2 rounded-lg border border-amber-300/25 bg-amber-400/[0.07] px-2.5 py-2"
			data-testid="inspector-surge"
		>
			<span class="text-[0.68rem] leading-snug text-amber-200/90">
				Market Surge active from round {RENT_SURGE_START_ROUND}: all charged rents are multiplied by
				the round escalation.
			</span>
			<Badge
				variant="outline"
				class="shrink-0 border-amber-300/40 bg-amber-300/10 font-mono text-xs font-bold text-amber-200"
			>
				×{multiplier}
			</Badge>
		</div>
	{/if}
</div>

<style>
	.inspector-stat {
		min-width: 0;
		padding: 0.55rem 0.65rem;
		border-radius: 0.6rem;
		border: 1px solid rgba(148, 163, 184, 0.12);
		background: rgba(15, 23, 42, 0.45);
	}

	.inspector-stat-label {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 0.56rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: rgb(148, 163, 184);
	}

	.inspector-stat-value {
		margin-top: 0.2rem;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 0.78rem;
		font-weight: 700;
		line-height: 1.2;
		color: rgb(241, 245, 249);
	}

	.inspector-rent-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		padding: 0.42rem 0.65rem;
		background: rgba(2, 6, 23, 0.28);
	}

	.inspector-rent-row.is-current {
		background: color-mix(in srgb, var(--inspector-accent) 15%, rgba(2, 6, 23, 0.5));
		box-shadow: inset 2px 0 0 var(--inspector-accent);
	}
</style>

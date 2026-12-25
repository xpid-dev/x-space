<script lang="ts">
	import { Castle, Globe, House, Lock, Orbit, Sparkles, Zap } from "@lucide/svelte";
	import type { Ownership, Space } from "$lib/engine/types";
	import type { TileInfo } from "./tileInfo";

	let {
		space,
		info,
		owner,
		mortgaged,
	}: {
		space: Space;
		info: TileInfo;
		owner: Ownership | null;
		mortgaged: boolean;
	} = $props();

	const hasUpgrades = $derived(space.kind === "property" && owner !== null && owner.level > 0);
</script>

{#if owner}
	<span class="tile-owner" data-owner-badge={owner.ownerId}>P{owner.ownerId + 1}</span>
{:else if info.icon}
	<span class="tile-icon" aria-hidden="true">
		{#if info.icon === "globe"}
			<Globe />
		{:else if info.icon === "orbit"}
			<Orbit />
		{:else if info.icon === "sparkles"}
			<Sparkles />
		{:else}
			<Zap />
		{/if}
	</span>
{/if}
{#if hasUpgrades && owner}
	<span
		class="tile-upgrades"
		data-upgrade-level={owner.level}
		data-upgrade-icon={owner.level === 4 ? "starbase" : "outpost"}
		aria-hidden="true"
	>
		{#if owner.level === 4}
			<Castle class="upgrade-icon starbase" />
		{:else}
			<House class="upgrade-icon" />
			<span class="upgrade-count">{owner.level}</span>
		{/if}
	</span>
{:else}
	<span class="tile-meta" data-tile-meta>
		{#if mortgaged}
			<Lock class="mortgage-icon" />
			MTG
		{:else}
			{info.meta}{#if info.unit}<span class="tile-unit"> {info.unit}</span>{/if}
		{/if}
	</span>
{/if}

<style>
	.tile-icon {
		display: inline-flex;
		align-items: center;
		flex: 0 0 auto;
	}

	.tile-icon :global(svg) {
		width: clamp(0.55rem, 1.15cqw, 0.9rem);
		height: clamp(0.55rem, 1.15cqw, 0.9rem);
	}

	.tile-meta {
		display: inline-flex;
		align-items: center;
		gap: 0.1rem;
		margin-left: auto;
		overflow: hidden;
		text-overflow: clip;
		opacity: 0.92;
	}

	.tile-meta :global(.mortgage-icon) {
		width: clamp(0.5rem, 1.05cqw, 0.7rem);
		height: clamp(0.5rem, 1.05cqw, 0.7rem);
		color: #fbbf24;
	}

	.tile-owner {
		display: inline-flex;
		align-items: center;
		flex: 0 0 auto;
		padding: 0.06rem 0.2rem;
		border-radius: 0.28rem;
		border: 1px solid color-mix(in srgb, var(--owner-color) 78%, white 8%);
		background: color-mix(in srgb, var(--owner-color) 28%, rgba(2, 6, 23, 0.78));
		color: color-mix(in srgb, var(--owner-color) 70%, white 30%);
		font-size: clamp(0.54rem, 1.08cqw, 0.68rem);
		font-weight: 800;
		line-height: 1;
	}

	.tile-upgrades {
		display: inline-flex;
		align-items: center;
		gap: 0.08rem;
		margin-left: auto;
		color: #fcd34d;
	}

	.tile-upgrades :global(svg) {
		width: clamp(0.6rem, 1.35cqw, 0.86rem);
		height: clamp(0.6rem, 1.35cqw, 0.86rem);
	}

	.tile-upgrades .upgrade-count {
		font-size: clamp(0.54rem, 1.2cqw, 0.72rem);
		font-weight: 800;
		color: #fef3c7;
	}

	.tile-upgrades :global(.starbase) {
		color: #fde047;
		filter: drop-shadow(0 0 6px rgba(253, 224, 71, 0.65));
	}

	@media (max-width: 640px) {
		.tile-unit {
			display: none;
		}
	}
</style>

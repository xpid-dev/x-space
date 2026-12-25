<script lang="ts">
	import type { GridCell } from "./layout";
	import TileBadges from "./TileBadges.svelte";
	import { tileAriaLabel, tileInfoFor, tileLabel } from "./tileInfo";
	import type { Ownership, Player, Space } from "$lib/engine/types";
	import { playerColorOf } from "$lib/theme/colors";

	let {
		space,
		cell,
		ownership = null,
		players = [],
		inspected = false,
		onInspect = null,
	}: {
		space: Space;
		cell: GridCell;
		ownership?: Ownership | null;
		players?: readonly Player[];
		inspected?: boolean;
		onInspect?: (() => void) | null;
	} = $props();

	const owner = $derived(ownership);
	const ownerColor = $derived(owner ? playerColorOf(players.find((p) => p.id === owner.ownerId), owner.ownerId) : "#94a3b8");
	const isStarbase = $derived(owner?.level === 4);
	const mortgaged = $derived(owner?.mortgaged === true);

	const SLOTS = [0, 1, 2, 3] as const;

	const labelText = $derived(tileLabel(space));
	const info = $derived(tileInfoFor(space));
	const ariaLabel = $derived(tileAriaLabel(space, info.tag, owner));

	function handleKeydown(event: KeyboardEvent): void {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			onInspect?.();
		}
	}
</script>

<div
	class="space-tile"
	class:is-inspected={inspected}
	class:is-corner={space.kind === "corner"}
	class:is-galaxy={space.kind === "galaxy"}
	class:is-card={space.kind === "card"}
	class:is-earth={info.tag === "earth"}
	class:is-black-hole={info.tag === "black-hole"}
	class:is-wormhole={info.tag === "wormhole-alpha" || info.tag === "wormhole-beta"}
	class:is-owned={owner !== null}
	class:is-mortgaged={mortgaged}
	class:is-starbase={isStarbase}
	data-tile-index={space.index}
	data-kind={space.kind}
	data-tile-tag={info.tag}
	data-owner={owner ? String(owner.ownerId) : undefined}
	data-upgrade-level={owner ? String(owner.level) : "0"}
	data-mortgaged={mortgaged ? "true" : "false"}
	style:--accent={info.accent}
	style:--owner-color={ownerColor}
	style:grid-row={cell.row}
	style:grid-column={cell.col}
	role="button"
	tabindex="0"
	aria-label={`${ariaLabel}. Open sector inspector`}
	onclick={() => onInspect?.()}
	onkeydown={handleKeydown}
>
	<span class="tile-accent" aria-hidden="true"></span>
	<div class="tile-head">
		<TileBadges {space} {info} {owner} {mortgaged} />
	</div>
	<div class="tile-name-wrap">
		<span class="tile-name" data-tile-name>{labelText}</span>
	</div>
	<div class="token-grid" data-token-grid aria-hidden="true">
		{#each SLOTS as slot (slot)}
			<span class="token-slot" data-slot={slot}></span>
		{/each}
	</div>
</div>

<style>
	.space-tile {
		position: relative;
		display: flex;
		cursor: pointer;
		flex-direction: column;
		gap: 0.12rem;
		min-width: 0;
		min-height: 0;
		padding: 0.24rem 0.2rem 0.18rem;
		overflow: hidden;
		border-radius: clamp(0.25rem, 0.55vw, 0.55rem);
		border: 1px solid color-mix(in srgb, var(--accent) 34%, rgba(148, 163, 184, 0.18));
		background:
			linear-gradient(150deg, color-mix(in srgb, var(--accent) 13%, transparent), transparent 52%),
			linear-gradient(180deg, rgba(15, 23, 42, 0.94), rgba(5, 9, 20, 0.96));
		box-shadow:
			inset 0 0 0 1px rgba(255, 255, 255, 0.025),
			0 2px 10px rgba(0, 0, 0, 0.3);
		color: #e2e8f0;
		transition:
			border-color 140ms ease,
			box-shadow 140ms ease,
			transform 140ms ease;
	}

	.space-tile:hover {
		border-color: color-mix(in srgb, var(--accent) 70%, white 10%);
		box-shadow:
			inset 0 0 0 1px rgba(255, 255, 255, 0.06),
			0 0 16px color-mix(in srgb, var(--accent) 26%, transparent);
	}

	.space-tile:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--accent) 80%, white 20%);
		outline-offset: -2px;
		z-index: 3;
	}

	.space-tile.is-inspected {
		border-color: color-mix(in srgb, var(--accent) 85%, white 15%);
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent),
			0 0 18px color-mix(in srgb, var(--accent) 32%, transparent);
	}

	.tile-accent {
		position: absolute;
		inset: 0 0 auto;
		height: clamp(2px, 0.35vw, 4px);
		background: linear-gradient(
			90deg,
			color-mix(in srgb, var(--accent) 95%, white 5%),
			color-mix(in srgb, var(--accent) 40%, transparent)
		);
		box-shadow: 0 0 12px color-mix(in srgb, var(--accent) 45%, transparent);
	}

	.is-corner {
		background:
			radial-gradient(circle at 50% 25%, color-mix(in srgb, var(--accent) 26%, transparent), transparent 72%),
			linear-gradient(160deg, rgba(20, 30, 55, 0.98), rgba(5, 9, 20, 0.98));
		border-color: color-mix(in srgb, var(--accent) 55%, rgba(255, 255, 255, 0.1));
	}

	.is-galaxy {
		border-color: color-mix(in srgb, var(--accent) 48%, rgba(148, 163, 184, 0.18));
		background:
			radial-gradient(circle at 82% 18%, color-mix(in srgb, var(--accent) 24%, transparent), transparent 55%),
			linear-gradient(180deg, rgba(17, 24, 48, 0.95), rgba(5, 9, 20, 0.97));
	}

	.is-card {
		border-style: dashed;
		border-color: color-mix(in srgb, var(--accent) 45%, rgba(148, 163, 184, 0.22));
	}

	.is-owned {
		border-color: color-mix(in srgb, var(--owner-color) 72%, white 10%);
		box-shadow:
			inset 3px 0 0 var(--owner-color),
			inset 0 0 0 1px rgba(255, 255, 255, 0.04),
			0 0 14px color-mix(in srgb, var(--owner-color) 22%, transparent),
			0 2px 10px rgba(0, 0, 0, 0.3);
	}

	.is-mortgaged {
		border-color: rgba(251, 191, 36, 0.5);
		border-style: dashed;
		background:
			repeating-linear-gradient(
				135deg,
				rgba(251, 191, 36, 0.08) 0 4px,
				transparent 4px 8px
			),
			linear-gradient(180deg, rgba(15, 23, 42, 0.9), rgba(5, 9, 20, 0.95));
		box-shadow:
			inset 3px 0 0 rgba(251, 191, 36, 0.55),
			0 2px 8px rgba(0, 0, 0, 0.3);
	}

	.is-mortgaged .tile-name {
		color: rgba(226, 232, 240, 0.68);
	}

	.tile-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.1rem;
		min-height: clamp(0.65rem, 1.15vw, 0.95rem);
		font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
		font-size: clamp(0.4rem, 0.95cqw, 0.66rem);
		line-height: 1;
		letter-spacing: 0.01em;
		color: color-mix(in srgb, var(--accent) 82%, white 18%);
		white-space: nowrap;
	}

	.tile-name-wrap {
		display: flex;
		flex: 1 1 auto;
		align-items: center;
		justify-content: center;
		min-height: 0;
	}

	.tile-name {
		display: block;
		max-width: 100%;
		font-size: clamp(0.56rem, 1.55cqw, 0.82rem);
		font-weight: 600;
		line-height: 1.08;
		text-align: center;
		hyphens: manual;
		overflow-wrap: normal;
		word-break: normal;
		color: #f1f5f9;
		text-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
	}

	.is-corner .tile-name {
		font-size: clamp(0.6rem, 1.7cqw, 0.9rem);
		font-weight: 700;
		letter-spacing: 0.015em;
	}

	.token-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: repeat(2, minmax(0, 1fr));
		place-items: center;
		gap: clamp(1px, 0.2vw, 3px);
		width: clamp(2.3rem, 5.8cqw, 4.4rem);
		max-width: 100%;
		flex: 0 0 auto;
		margin: 0 auto;
	}

	.token-slot {
		display: block;
		width: var(--token-size);
		height: var(--token-size);
		border-radius: 999px;
		border: 1px dashed rgba(148, 163, 184, 0.14);
	}

	.is-corner .token-slot {
		border-color: rgba(255, 255, 255, 0.1);
	}

	@media (max-width: 640px) {
		.space-tile {
			padding: 0.14rem 0.06rem 0.1rem;
			gap: 0.06rem;
		}

		.tile-name {
			font-size: clamp(0.57rem, 2.2cqw, 0.72rem);
			letter-spacing: -0.015em;
			line-height: 1.04;
		}

		.is-corner .tile-name {
			font-size: clamp(0.58rem, 2.25cqw, 0.74rem);
		}
	}

	@media (min-width: 1024px) {
		/* Landscape tiles place the 2x2 token sub-grid beside the label so the
		   label can wrap without ever colliding with occupied slots. */
		.space-tile {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto;
			grid-template-rows: auto minmax(0, 1fr);
			column-gap: 0.35rem;
			row-gap: 0.15rem;
			padding: 0.32rem 0.42rem 0.24rem;
		}
		.tile-head {
			grid-column: 1 / -1;
			grid-row: 1;
		}
		.tile-name-wrap {
			grid-column: 1;
			grid-row: 2;
			min-width: 0;
		}
		.token-grid {
			grid-column: 2;
			grid-row: 2;
			align-self: center;
			width: auto;
			max-width: none;
			grid-template-columns: repeat(2, auto);
			margin: 0;
		}
		.tile-name {
			font-size: clamp(0.66rem, 1.2cqw, 0.92rem);
		}
		.is-corner .tile-name {
			font-size: clamp(0.72rem, 1.35cqw, 1rem);
		}
	}
</style>

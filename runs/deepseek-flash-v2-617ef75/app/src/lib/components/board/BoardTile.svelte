<script lang="ts">
	import { CircleDot, Globe, House, Orbit, Radio, Sparkles, Star, Zap } from "@lucide/svelte";
	import { COLOR_GROUP_BY_ID } from "$lib/engine/board";
	import { ownsFullGroup, rentForSpace } from "$lib/engine/economy";
	import type { GameState, Player, Space } from "$lib/engine/types";
	import { playerColor } from "$lib/playerTheme";
	import { cn } from "$lib/utils";
	import ShipToken from "./ShipToken.svelte";

	let {
		space,
		game,
		hiddenPlayerId = null,
		inspected = false,
		enhanced = false,
		onInspect = () => {},
	}: {
		space: Space;
		game: GameState;
		hiddenPlayerId?: number | null;
		inspected?: boolean;
		enhanced?: boolean;
		onInspect?: () => void;
	} = $props();

	const players = $derived(game.players);
	const vortex = $derived(
		enhanced &&
			space.kind === "corner" &&
			space.corner === "black-hole" &&
			players.some((player) => player.inBlackHole && !player.bankrupt),
	);
	const group = $derived(space.kind === "property" ? COLOR_GROUP_BY_ID[space.group] : null);
	const holding = $derived(
		space.kind === "property" || space.kind === "galaxy"
			? (game.holdings[space.index] ?? null)
			: null,
	);
	const owner = $derived(
		holding && holding.ownerId !== null ? (game.players[holding.ownerId] ?? null) : null,
	);
	const ownerColor = $derived(owner ? playerColor(owner.colorIndex) : null);
	const upgrades = $derived(holding?.upgrades ?? 0);
	const mortgaged = $derived(holding?.mortgaged ?? false);
	const rent = $derived(owner ? rentForSpace(game, space.index) : 0);
	const pairOwned = $derived(
		space.kind === "property" && owner ? ownsFullGroup(game, owner.id, space.group) : false,
	);
	const outpostSlots = $derived(
		upgrades > 0 && upgrades < 4 ? Array.from({ length: upgrades }, (_, index) => index) : [],
	);
	const upgradeLabel = $derived(
		upgrades >= 4 ? "Starbase" : upgrades > 0 ? `${upgrades} Outpost${upgrades > 1 ? "s" : ""}` : "",
	);

	const accent = $derived.by(() => {
		if (space.kind === "property") return COLOR_GROUP_BY_ID[space.group]?.color ?? "#38bdf8";
		if (space.kind === "galaxy") return "#fbbf24";
		if (space.kind === "card") {
			return space.deck === "cosmic-anomaly" ? "#fb923c" : "#2dd4bf";
		}
		switch (space.corner) {
			case "earth":
				return "#34d399";
			case "wormhole-alpha":
				return "#c084fc";
			case "wormhole-beta":
				return "#818cf8";
			case "black-hole":
				return "#fb7185";
		}
	});

	const glow = $derived.by(() => {
		const hex = accent.replace("#", "");
		const r = Number.parseInt(hex.slice(0, 2), 16);
		const g = Number.parseInt(hex.slice(2, 4), 16);
		const b = Number.parseInt(hex.slice(4, 6), 16);
		return `rgba(${r}, ${g}, ${b}, 0.45)`;
	});

	const subLabel = $derived.by(() => {
		if (space.kind === "property") return group?.name ?? "";
		if (space.kind === "galaxy") return "WARP GATE";
		if (space.kind === "card") {
			return space.deck === "cosmic-anomaly" ? "COSMIC DECK" : "SUBSPACE DECK";
		}
		switch (space.corner) {
			case "earth":
				return `+${space.grant ?? 200} GRANT`;
			case "wormhole-alpha":
				return "WARP → 21";
			case "wormhole-beta":
				return "WARP → 7 · +200";
			case "black-hole":
				return "EVENT HORIZON";
		}
	});

	const footerLabel = $derived.by(() => {
		if (owner) {
			if (mortgaged) return "LIEN";
			if (space.kind === "property" || space.kind === "galaxy") return `R ${rent} CR`;
		}
		if (space.kind === "property" || space.kind === "galaxy") {
			return `${space.basePrice} CR`;
		}
		if (space.kind === "card") return `S${String(space.index).padStart(2, "0")}`;
		return space.corner === "earth" ? "GO" : `S${String(space.index).padStart(2, "0")}`;
	});

	const footerClass = $derived(
		cn(
			"tile-price",
			owner && !mortgaged && "tile-price--rent",
			owner && mortgaged && "tile-price--lien",
		),
	);

	const titleText = $derived.by(() => {
		if (space.kind === "property") {
			const parts = [`${space.name} · ${group?.name ?? "Planet"}`];
			if (!owner) {
				parts.push(`Price: ${space.basePrice} CR`, `Base rent: ${space.baseRent} CR`);
			} else {
				parts.push(`Owner: ${owner.name}`);
				if (mortgaged) {
					parts.push("Mortgaged — no rent");
				} else {
					parts.push(
						`Rent: ${rent} CR${pairOwned ? " (2× System Bonus)" : ""}`,
					);
				}
				if (upgrades > 0) parts.push(upgradeLabel);
			}
			return parts.join(" · ");
		}
		if (space.kind === "galaxy") {
			const parts = [`${space.name} · Warp Gate`];
			if (!owner) {
				parts.push(`Price: ${space.basePrice} CR`, "Rent scales 25 / 50 / 100 / 200 CR");
			} else {
				parts.push(`Owner: ${owner.name}`);
				parts.push(mortgaged ? "Mortgaged — no rent" : `Rent: ${rent} CR`);
			}
			return parts.join(" · ");
		}
		if (space.kind === "card") return `${space.name} · ${subLabel}`;
		return `${space.name} · ${subLabel}`;
	});

	const occupiedSlots = $derived.by(() => {
		const slots: (Player | undefined)[] = [undefined, undefined, undefined, undefined];
		for (const player of players) {
			if (player.position === space.index) {
				slots[player.id % 4] = player;
			}
		}
		return slots;
	});

	const tileClasses = $derived(
		cn(
			"board-tile",
			space.kind === "property" && "board-tile--property",
			space.kind === "galaxy" && "board-tile--galaxy",
			space.kind === "card" && "board-tile--card",
			space.kind === "card" && space.deck === "cosmic-anomaly" && "board-tile--cosmic",
			space.kind === "card" && space.deck === "subspace-transmission" && "board-tile--subspace",
			space.kind === "corner" && "board-tile--corner",
			space.kind === "corner" && `board-tile--${space.corner}`,
			owner && "board-tile--owned",
			owner && mortgaged && "board-tile--mortgaged",
			inspected && "board-tile--inspected",
			enhanced && "board-tile--enhanced",
			vortex && "board-tile--vortex",
		),
	);

	const style = $derived(
		[
			`grid-row: ${space.row + 1} / span 1`,
			`grid-column: ${space.col + 1} / span 1`,
			`--tile-accent: ${accent}`,
			`--tile-glow: ${glow}`,
			ownerColor ? `--owner-color: ${ownerColor.hex}` : "",
			ownerColor ? `--owner-glow: ${ownerColor.glow}` : "",
			ownerColor ? `--owner-ink: ${ownerColor.ink}` : "",
		]
			.filter(Boolean)
			.join("; "),
	);
</script>

<div
	class={tileClasses}
	{style}
	role="button"
	tabindex="0"
	aria-haspopup="dialog"
	aria-label={`Inspect ${space.name} — ${titleText}`}
	title={titleText}
	data-testid={`tile-${space.index}`}
	data-space={space.index}
	data-row={space.row}
	data-col={space.col}
	data-kind={space.kind}
	data-group={space.kind === "property" ? space.group : undefined}
	data-owner={owner ? owner.id : undefined}
	data-upgrades={owner ? upgrades : undefined}
	data-mortgaged={owner && mortgaged ? "true" : undefined}
	data-pair={pairOwned ? "true" : undefined}
	data-inspected={inspected ? "true" : undefined}
	onclick={onInspect}
	onkeydown={(event) => {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			onInspect();
		}
	}}
>
	{#if vortex}
		<span class="tile-vortex" data-testid="black-hole-vortex" aria-hidden="true">
			<span class="tile-vortex-ring tile-vortex-ring--a"></span>
			<span class="tile-vortex-ring tile-vortex-ring--b"></span>
		</span>
	{/if}

	{#if space.kind === "property"}
		<span class="tile-group-bar" aria-hidden="true"></span>
	{/if}

	{#if owner}
		<span
			class="tile-owner"
			data-testid={`owner-badge-${space.index}`}
			aria-label={`Owned by ${owner.name}`}
			title={`Owned by ${owner.name}`}
		>
			{owner.id + 1}
		</span>
	{/if}

	{#if owner && upgrades > 0}
		<span
			class="tile-upgrades"
			class:tile-upgrades--base={upgrades >= 4}
			data-testid={`upgrades-${space.index}`}
			data-upgrades={upgrades}
			aria-label={upgradeLabel}
			title={upgradeLabel}
		>
			{#if upgrades >= 4}
				<Star size={9} fill="currentColor" strokeWidth={2.2} />
			{:else}
				{#each outpostSlots as slot (slot)}
					<House size={8} fill="currentColor" strokeWidth={2.4} />
				{/each}
			{/if}
		</span>
	{/if}

	<div class="tile-main">
		<span class="tile-emblem" aria-hidden="true">
			{#if space.kind === "property"}
				<span class="tile-dot"></span>
			{:else if space.kind === "galaxy"}
				<Sparkles />
			{:else if space.kind === "card"}
				{#if space.deck === "cosmic-anomaly"}
					<Zap />
				{:else}
					<Radio />
				{/if}
			{:else if space.corner === "earth"}
				<Globe />
			{:else if space.corner === "black-hole"}
				<CircleDot />
			{:else}
				<Orbit />
			{/if}
		</span>
		<span class="tile-name">{space.name}</span>
		<span class="tile-sub">{subLabel}</span>
	</div>

	<div class="tile-footer">
		<span class={footerClass} data-testid={`tile-rent-${space.index}`}>{footerLabel}</span>
		<div class="token-grid" data-testid={`token-grid-${space.index}`}>
			{#each occupiedSlots as occupant, slot (slot)}
				<div class="token-slot">
					{#if occupant}
						<ShipToken
							playerId={occupant.id}
							colorIndex={occupant.colorIndex}
							shipIcon={occupant.shipIcon}
							hidden={hiddenPlayerId === occupant.id}
							data-testid={`token-p${occupant.id}`}
							data-player={occupant.id}
							data-space={space.index}
							aria-label={`${occupant.name} on ${space.name}`}
							title={`${occupant.name} · ${occupant.credits} CR`}
						/>
					{/if}
				</div>
			{/each}
		</div>
	</div>
</div>

<style>
	.board-tile {
		--tile-pad: clamp(2px, 0.6cqw, 5px);
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		padding: var(--tile-pad);
		border-radius: clamp(5px, 1.05cqw, 9px);
		border: 1px solid color-mix(in oklab, var(--tile-accent) 26%, rgba(148, 163, 184, 0.16));
		background:
			radial-gradient(circle at 50% 0%, color-mix(in oklab, var(--tile-accent) 18%, transparent), transparent 68%),
			linear-gradient(164deg, rgba(26, 38, 64, 0.94), rgba(8, 14, 28, 0.97) 72%);
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.06),
			inset 0 0 18px rgba(0, 0, 0, 0.25),
			0 2px 8px rgba(0, 0, 0, 0.35);
		overflow: hidden;
		isolation: isolate;
		cursor: pointer;
		transition:
			transform 160ms ease,
			border-color 160ms ease,
			box-shadow 160ms ease;
	}

	.board-tile:focus-visible {
		z-index: 5;
		outline: 2px solid color-mix(in oklab, var(--tile-accent) 75%, white);
		outline-offset: 1px;
	}

	.board-tile--enhanced .tile-emblem {
		filter: drop-shadow(0 0 7px var(--tile-glow));
	}

	.board-tile--enhanced.board-tile--corner {
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.09),
			inset 0 0 28px color-mix(in oklab, var(--tile-accent) 16%, transparent),
			0 2px 12px rgba(0, 0, 0, 0.42);
	}

	.tile-vortex {
		position: absolute;
		inset: 0;
		z-index: 0;
		display: grid;
		place-items: center;
		pointer-events: none;
		overflow: hidden;
		border-radius: inherit;
		opacity: 0.9;
	}

	.tile-vortex-ring {
		position: absolute;
		width: 72%;
		aspect-ratio: 1;
		border-radius: 50%;
		background: conic-gradient(
			from 0deg,
			transparent 0deg,
			rgba(251, 113, 133, 0.9) 70deg,
			rgba(255, 255, 255, 0.7) 105deg,
			transparent 170deg,
			rgba(192, 132, 252, 0.65) 240deg,
			transparent 300deg
		);
		-webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px));
		mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px));
		mix-blend-mode: screen;
		animation: tile-vortex-spin 3.2s linear infinite;
	}

	.tile-vortex-ring--b {
		width: 46%;
		opacity: 0.8;
		animation-duration: 2.1s;
		animation-direction: reverse;
	}

	@keyframes tile-vortex-spin {
		to {
			transform: rotate(360deg);
		}
	}

	.board-tile--inspected {
		z-index: 4;
		border-color: color-mix(in oklab, var(--tile-accent) 82%, white);
		box-shadow:
			inset 0 0 0 1px color-mix(in oklab, var(--tile-accent) 45%, transparent),
			0 0 0 2px color-mix(in oklab, var(--tile-accent) 35%, transparent),
			0 0 24px -2px var(--tile-glow);
	}

	.board-tile:hover {
		z-index: 3;
		transform: translateY(-2px);
		border-color: color-mix(in oklab, var(--tile-accent) 65%, rgba(148, 163, 184, 0.2));
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.08),
			0 0 18px -4px var(--tile-glow),
			0 6px 16px rgba(0, 0, 0, 0.45);
	}

	.board-tile--property {
		padding-top: calc(var(--tile-pad) + clamp(3px, 0.7cqw, 5px));
	}

	.board-tile.board-tile--owned {
		border-color: color-mix(in oklab, var(--owner-color) 72%, rgba(148, 163, 184, 0.18));
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.09),
			inset 0 0 16px color-mix(in oklab, var(--owner-color) 10%, transparent),
			0 0 16px -4px var(--owner-glow),
			0 2px 8px rgba(0, 0, 0, 0.35);
	}

	.board-tile.board-tile--owned:hover {
		border-color: color-mix(in oklab, var(--owner-color) 88%, white);
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.1),
			0 0 20px -3px var(--owner-glow),
			0 6px 16px rgba(0, 0, 0, 0.45);
	}

	.board-tile.board-tile--mortgaged {
		border-color: rgba(251, 191, 36, 0.48);
		border-style: dashed;
	}

	.board-tile--mortgaged::after {
		content: "";
		position: absolute;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		background: repeating-linear-gradient(
			135deg,
			rgba(251, 191, 36, 0.11) 0 5px,
			transparent 5px 11px
		);
	}

	.tile-owner {
		position: absolute;
		top: calc(var(--tile-pad) + clamp(4px, 0.72cqw, 6px));
		right: var(--tile-pad);
		z-index: 3;
		display: grid;
		place-items: center;
		width: clamp(12px, 2.25cqw, 15px);
		height: clamp(12px, 2.25cqw, 15px);
		border-radius: 999px;
		background: var(--owner-color);
		border: 1px solid color-mix(in oklab, var(--owner-color) 45%, white);
		box-shadow:
			0 0 0 1px rgba(4, 8, 20, 0.65),
			0 0 9px var(--owner-glow);
		color: var(--owner-ink);
		font-family: var(--font-mono);
		font-size: clamp(0.38rem, 0.82cqw, 0.5rem);
		font-weight: 800;
		line-height: 1;
		animation: badge-in 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.tile-upgrades {
		position: absolute;
		top: calc(var(--tile-pad) + clamp(4px, 0.72cqw, 6px));
		left: var(--tile-pad);
		z-index: 3;
		display: inline-flex;
		align-items: center;
		gap: clamp(1px, 0.2cqw, 2px);
		padding: clamp(1px, 0.22cqw, 2px) clamp(2px, 0.34cqw, 3px);
		border-radius: 0.3rem;
		background: rgba(3, 8, 18, 0.82);
		border: 1px solid color-mix(in oklab, var(--owner-color) 45%, rgba(148, 163, 184, 0.25));
		color: color-mix(in oklab, var(--owner-color) 72%, white);
		box-shadow: 0 0 8px -2px var(--owner-glow);
	}

	.tile-upgrades--base {
		color: #fde68a;
		border-color: rgba(251, 191, 36, 0.55);
		box-shadow: 0 0 10px -2px rgba(251, 191, 36, 0.7);
	}

	@keyframes badge-in {
		from {
			opacity: 0;
			transform: scale(0.55);
		}
		to {
			opacity: 1;
			transform: scale(1);
		}
	}

	.tile-group-bar {
		position: absolute;
		inset: 0 0 auto 0;
		height: clamp(3px, 0.7cqw, 5px);
		background: linear-gradient(
			90deg,
			var(--tile-accent),
			color-mix(in oklab, var(--tile-accent) 65%, white)
		);
		box-shadow: 0 0 12px var(--tile-glow);
	}

	.board-tile--galaxy {
		background:
			radial-gradient(circle at 50% 10%, rgba(251, 191, 36, 0.2), transparent 62%),
			linear-gradient(164deg, rgba(42, 34, 18, 0.82), rgba(11, 14, 28, 0.97) 74%);
		border-color: rgba(251, 191, 36, 0.34);
	}

	.board-tile--cosmic {
		background:
			radial-gradient(circle at 50% 10%, rgba(251, 146, 60, 0.18), transparent 62%),
			linear-gradient(164deg, rgba(46, 25, 20, 0.8), rgba(10, 13, 26, 0.97) 74%);
	}

	.board-tile--subspace {
		background:
			radial-gradient(circle at 50% 10%, rgba(45, 212, 191, 0.17), transparent 62%),
			linear-gradient(164deg, rgba(14, 42, 46, 0.78), rgba(9, 14, 27, 0.97) 74%);
	}

	.board-tile--corner {
		border-color: color-mix(in oklab, var(--tile-accent) 42%, rgba(148, 163, 184, 0.16));
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.08),
			inset 0 0 26px color-mix(in oklab, var(--tile-accent) 12%, transparent),
			0 2px 10px rgba(0, 0, 0, 0.4);
	}

	.board-tile--earth {
		background:
			radial-gradient(circle at 50% 12%, rgba(52, 211, 153, 0.26), transparent 64%),
			linear-gradient(160deg, rgba(10, 42, 42, 0.88), rgba(7, 14, 26, 0.98) 76%);
	}

	.board-tile--wormhole-alpha {
		background:
			radial-gradient(circle at 50% 12%, rgba(192, 132, 252, 0.26), transparent 64%),
			linear-gradient(160deg, rgba(33, 22, 62, 0.86), rgba(8, 12, 26, 0.98) 76%);
	}

	.board-tile--wormhole-beta {
		background:
			radial-gradient(circle at 50% 12%, rgba(129, 140, 248, 0.28), transparent 64%),
			linear-gradient(160deg, rgba(23, 28, 72, 0.86), rgba(8, 12, 26, 0.98) 76%);
	}

	.board-tile--black-hole {
		background:
			radial-gradient(circle at 50% 42%, rgba(0, 0, 0, 0.95) 0%, rgba(0, 0, 0, 0.72) 24%, transparent 50%),
			radial-gradient(circle at 50% 12%, rgba(251, 113, 133, 0.3), transparent 64%),
			linear-gradient(160deg, rgba(48, 14, 28, 0.9), rgba(7, 8, 18, 0.99) 78%);
	}

	.tile-main {
		position: relative;
		z-index: 1;
		display: flex;
		flex: 1;
		min-height: 0;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: clamp(1px, 0.32cqw, 3px);
		text-align: center;
	}

	.tile-emblem {
		display: grid;
		place-items: center;
		flex: none;
		width: clamp(11px, 2.15cqw, 17px);
		height: clamp(11px, 2.15cqw, 17px);
		color: var(--tile-accent);
		filter: drop-shadow(0 0 5px var(--tile-glow));
	}

	.tile-emblem :global(svg) {
		width: 100%;
		height: 100%;
		stroke-width: 2.1;
	}

	.tile-dot {
		width: 52%;
		aspect-ratio: 1;
		border-radius: 2px;
		transform: rotate(45deg);
		background: var(--tile-accent);
		box-shadow: 0 0 9px var(--tile-glow);
	}

	.board-tile--corner .tile-emblem {
		width: clamp(14px, 2.6cqw, 21px);
		height: clamp(14px, 2.6cqw, 21px);
	}

	.tile-name {
		max-width: 100%;
		font-size: clamp(0.5rem, 1.32cqw, 0.72rem);
		font-weight: 800;
		line-height: 1.06;
		letter-spacing: -0.012em;
		color: #f4f7ff;
		overflow-wrap: break-word;
		text-wrap: balance;
	}

	.board-tile--corner .tile-name {
		font-size: clamp(0.52rem, 1.42cqw, 0.78rem);
	}

	.tile-sub {
		max-width: 100%;
		font-family: var(--font-mono);
		font-size: clamp(0.34rem, 0.88cqw, 0.5rem);
		font-weight: 600;
		line-height: 1.12;
		letter-spacing: 0.02em;
		text-transform: uppercase;
		color: color-mix(in oklab, var(--tile-accent) 58%, var(--muted-foreground));
		overflow-wrap: break-word;
	}

	.tile-footer {
		position: relative;
		z-index: 1;
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 2px;
		min-height: clamp(20px, 4.3cqw, 31px);
		margin-top: clamp(1px, 0.3cqw, 3px);
	}

	.tile-price {
		align-self: flex-end;
		padding-bottom: 1px;
		font-family: var(--font-mono);
		font-size: clamp(0.34rem, 0.82cqw, 0.5rem);
		font-weight: 700;
		letter-spacing: -0.02em;
		white-space: nowrap;
		color: color-mix(in oklab, var(--foreground) 58%, var(--muted-foreground));
	}

	.tile-price--rent {
		color: #86efac;
	}

	.tile-price--lien {
		color: #fde68a;
	}

	.token-grid {
		display: grid;
		flex: none;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: repeat(2, minmax(0, 1fr));
		gap: clamp(1px, 0.28cqw, 2px);
		width: clamp(22px, 4.45cqw, 31px);
		aspect-ratio: 1;
		font-size: clamp(8px, 1.5cqw, 10.5px);
	}

	.token-slot {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
	}

</style>

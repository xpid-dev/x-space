<script lang="ts">
	import {
		CircleDot,
		Coins,
		Globe,
		House,
		Layers,
		Orbit,
		Radio,
		Sparkles,
		Star,
		TrendingUp,
		X,
		Zap,
	} from "@lucide/svelte";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { Button } from "$lib/components/ui/button";
	import * as Dialog from "$lib/components/ui/dialog";
	import { COLOR_GROUP_BY_ID, getSpace } from "$lib/engine/board";
	import {
		playerGalaxyCount,
		ownsFullGroup,
		RELAY_ESCALATION_INTERVAL_ROUNDS,
		RELAY_ESCALATION_STEP,
		rentEscalationMultiplier,
		rentForGalaxyCount,
		rentForPropertyTier,
		rentForSpace,
		STARBASE_TIER,
		SYSTEM_BONUS_MULTIPLIER,
		upgradeTierName,
	} from "$lib/engine/economy";
	import type { GameState } from "$lib/engine/types";
	import { playerColor } from "$lib/playerTheme";

	let {
		spaceIndex,
		game,
		onClose,
	}: {
		spaceIndex: number | null;
		game: GameState;
		onClose: () => void;
	} = $props();

	let lastIndex = $state(0);
	$effect(() => {
		if (spaceIndex !== null) lastIndex = spaceIndex;
	});

	const space = $derived(getSpace(lastIndex));
	const open = $derived(spaceIndex !== null);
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
	const group = $derived(space.kind === "property" ? COLOR_GROUP_BY_ID[space.group] : null);
	const pairOwned = $derived(
		space.kind === "property" && owner ? ownsFullGroup(game, owner.id, space.group) : false,
	);
	const escalation = $derived(rentEscalationMultiplier(game.round));
	const liveRent = $derived(owner ? rentForSpace(game, space.index) : 0);
	const galaxyCount = $derived(
		space.kind === "galaxy" && owner ? playerGalaxyCount(game, owner.id) : 0,
	);
	const occupants = $derived(
		game.players.filter((player) => !player.bankrupt && player.position === space.index),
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

	const kindLabel = $derived.by(() => {
		if (space.kind === "property") return `${group?.name ?? "Planet"} · Planet / Moon`;
		if (space.kind === "galaxy") return "Warp Gate · Galaxy";
		if (space.kind === "card") {
			return space.deck === "cosmic-anomaly"
				? "Cosmic Anomaly card sector"
				: "Subspace Transmission card sector";
		}
		switch (space.corner) {
			case "earth":
				return "Home Dock · Mission Grant";
			case "wormhole-alpha":
				return "Wormhole Alpha · Warps to 21";
			case "wormhole-beta":
				return "Wormhole Beta · Warps to 7";
			case "black-hole":
				return "Event Horizon · Containment";
		}
	});

	const propertyRows = $derived.by(() => {
		if (space.kind !== "property") return [];
		return Array.from({ length: STARBASE_TIER + 1 }, (_, tier) => ({
			tier,
			label: upgradeTierName(tier),
			base: rentForPropertyTier(space, tier, false, 1),
			pair: rentForPropertyTier(space, tier, true, 1),
		}));
	});

	const galaxyRows = $derived.by(() => {
		if (space.kind !== "galaxy") return [];
		return [1, 2, 3, 4].map((count) => ({
			count,
			base: rentForGalaxyCount(space, count, 1),
		}));
	});

	const specialCopy = $derived.by(() => {
		if (space.kind === "corner") {
			if (space.corner === "earth") {
				return {
					title: "Mission Grant",
					body: `Passing or landing on Earth pays +${space.grant ?? 200} CR from the Sol Relay. This dock cannot be bought or upgraded.`,
				};
			}
			if (space.corner === "black-hole") {
				return {
					title: "Event Horizon",
					body: "Landing here traps your ship. Roll doubles to escape, or pay 50 CR fuel before rolling. On the third failed trapped turn, 50 CR fuel is charged automatically when affordable.",
				};
			}
			const target = space.warpTarget;
			return {
				title: space.corner === "wormhole-alpha" ? "Alpha → Beta" : "Beta → Alpha",
				body:
					space.corner === "wormhole-alpha"
						? "Landing here warps your ship 14 sectors forward to Wormhole Beta (21) without collecting a grant."
						: "Landing here warps your ship 14 sectors forward to Wormhole Alpha (7), crossing Earth and collecting the +200 CR Mission Grant.",
			};
		}
		if (space.kind === "card") {
			return {
				title: space.deck === "cosmic-anomaly" ? "Cosmic Anomaly Deck" : "Subspace Transmission Deck",
				body:
					space.deck === "cosmic-anomaly"
						? "Draw the top Cosmic Anomaly card. High-variance events: solar flares, gravity pulls, teleports, and sudden windfalls."
						: "Draw the top Subspace Transmission card. Resource dividends, hull fees, relay beacons, and keepable Escape Thrusters.",
			};
		}
		return null;
	});

	const title = $derived(space.name);
</script>

<Dialog.Root {open} onOpenChange={(next) => { if (!next) onClose(); }}>
	<Dialog.Content
		class="dialog-panel game-dialog inspector-dialog"
		style={`--dialog-accent: ${accent}`}
		data-testid="property-inspector"
		showClose={false}
	>
		<span class="inspector-accent-line" aria-hidden="true"></span>
		<header class="inspector-head">
			<div class="inspector-title-row">
				<span class="inspector-emblem" aria-hidden="true">
					{#if space.kind === "property"}
						<span class="inspector-dot"></span>
					{:else if space.kind === "galaxy"}
						<Sparkles size={17} />
					{:else if space.kind === "card"}
						{#if space.deck === "cosmic-anomaly"}
							<Zap size={17} />
						{:else}
							<Radio size={17} />
						{/if}
					{:else if space.corner === "earth"}
						<Globe size={17} />
					{:else if space.corner === "black-hole"}
						<CircleDot size={17} />
					{:else}
						<Orbit size={17} />
					{/if}
				</span>
				<div class="inspector-heading">
					<span class="inspector-eyebrow">
						SECTOR {String(space.index).padStart(2, "0")} · {kindLabel}
					</span>
					<Dialog.Title class="inspector-title" data-testid="inspector-name">{title}</Dialog.Title>
					<Dialog.Description class="inspector-desc">
						{#if space.kind === "property"}
							{group?.name ?? "Planet"} pair member · {owner
								? `held by ${owner.name}`
								: "unclaimed — available on landing"}
						{:else if space.kind === "galaxy"}
							Warp Gate · {owner ? `held by ${owner.name}` : "unclaimed — available on landing"}
						{:else}
							Special sector · not ownable
						{/if}
					</Dialog.Description>
				</div>
			</div>
			<Button
				type="button"
				variant="outline"
				size="sm"
				class="inspector-close"
				data-testid="inspector-close-button"
				onclick={onClose}
			>
				<X size={14} />
				Close
			</Button>
		</header>

		<div class="inspector-body">
			{#if space.kind === "property" || space.kind === "galaxy"}
				<section
					class="inspector-owner-card"
					class:inspector-owner-card--owned={owner !== null}
					style={ownerColor ? `--owner-color: ${ownerColor.hex}` : undefined}
				>
					<div class="owner-main">
						{#if owner}
							<span class="owner-token">
								<ShipToken
									playerId={owner.id}
									colorIndex={owner.colorIndex}
									shipIcon={owner.shipIcon}
								/>
							</span>
							<div class="owner-copy">
								<span class="owner-label">OWNER</span>
								<span class="owner-name" data-testid="inspector-owner">{owner.name}</span>
							</div>
						{:else}
							<span class="owner-vacant-mark" aria-hidden="true">
								<House size={18} />
							</span>
							<div class="owner-copy">
								<span class="owner-label">OWNER</span>
								<span class="owner-name" data-testid="inspector-owner">Unclaimed</span>
							</div>
						{/if}
						<div class="owner-badges">
							{#if mortgaged}
								<span class="status-chip status-chip--lien">MORTGAGED · NO RENT</span>
							{/if}
							{#if space.kind === "property" && upgrades >= 4}
								<span class="status-chip status-chip--base">
									<Star size={10} fill="currentColor" /> STARBASE
								</span>
							{:else if space.kind === "property" && upgrades > 0}
								<span class="status-chip">
									<House size={10} /> {upgradeTierName(upgrades)}
								</span>
							{/if}
							{#if pairOwned}
								<span class="status-chip status-chip--pair">
									<Sparkles size={10} /> SYSTEM BONUS ×{SYSTEM_BONUS_MULTIPLIER}
								</span>
							{/if}
						</div>
					</div>
					<div class="owner-numbers">
						<div class="owner-figure">
							<span class="owner-figure-label">LIVE RENT · ROUND {game.round}</span>
							<span class="owner-figure-value" data-testid="inspector-live-rent">
								{owner ? `${liveRent.toLocaleString("en-US")} CR` : `${space.basePrice} CR`}
							</span>
							<span class="owner-figure-note">
								{owner ? "charged on landing" : "purchase price"}
							</span>
						</div>
						<div class="owner-figure">
							<span class="owner-figure-label">BASE PRICE</span>
							<span class="owner-figure-value owner-figure-value--price">
								{space.basePrice.toLocaleString("en-US")} CR
							</span>
							<span class="owner-figure-note">
								{mortgaged ? "lien active" : "unmortgaged"}
							</span>
						</div>
					</div>
				</section>

				{#if space.kind === "property"}
					<section class="inspector-panel" data-testid="inspector-rent-table">
						<div class="panel-head">
							<span class="panel-title">
								<TrendingUp size={13} />
								FULL RENT TABLE
							</span>
							<span class="panel-meta">BASE RANGE · ESCALATION APPLIED LIVE</span>
						</div>
						<div class="rent-table" role="table" aria-label={`${space.name} rent table`}>
							<div class="rent-row rent-row--head" role="row">
								<span role="columnheader">DEVELOPMENT TIER</span>
								<span role="columnheader">BASE RENT</span>
								<span role="columnheader">PAIR ×{SYSTEM_BONUS_MULTIPLIER}</span>
							</div>
							{#each propertyRows as row (row.tier)}
								<div
									class="rent-row"
									class:rent-row--current={owner !== null && row.tier === upgrades}
									role="row"
									data-testid={`inspector-rent-row-${row.tier}`}
								>
									<span class="rent-tier" role="cell">
										{#if row.tier === 4}
											<Star size={11} fill="currentColor" />
										{:else if row.tier > 0}
											<House size={11} />
										{/if}
										{row.label}
										{#if owner !== null && row.tier === upgrades}
											<span class="current-flag">CURRENT</span>
										{/if}
									</span>
									<span class="rent-value" role="cell">{row.base} CR</span>
									<span class="rent-value rent-value--pair" role="cell">{row.pair} CR</span>
								</div>
							{/each}
						</div>
					</section>

					<div class="inspector-grid">
						<section class="inspector-figure">
							<span class="figure-label">UPGRADE COST</span>
							<span class="figure-value" data-testid="inspector-upgrade-cost">
								{space.upgradeCost} CR
							</span>
							<span class="figure-note">
								{space.kind === "property" && upgrades >= STARBASE_TIER
									? "Tier 4 / 4 · Starbase complete"
									: `Per Outpost / Starbase tier · sell back 50%`}
							</span>
						</section>
						<section class="inspector-figure">
							<span class="figure-label">DEVELOPMENT</span>
							<span class="figure-value">
								{upgrades >= STARBASE_TIER ? "STARBASE" : `TIER ${upgrades} / ${STARBASE_TIER}`}
							</span>
							<span class="figure-note">
								{upgrades >= 3 && upgrades < 4 && !pairOwned
									? "Own both pair worlds to unlock the Starbase"
									: "Outposts 1–3 need no pair; Starbase needs the pair"}
							</span>
						</section>
					</div>
				{:else}
					<section class="inspector-panel" data-testid="inspector-rent-table">
						<div class="panel-head">
							<span class="panel-title">
								<Layers size={13} />
								GALAXY RENT TABLE
							</span>
							<span class="panel-meta">SCALES WITH GALAXIES OWNED</span>
						</div>
						<div class="rent-table rent-table--galaxy" role="table" aria-label={`${space.name} rent table`}>
							<div class="rent-row rent-row--galaxy rent-row--head" role="row">
								<span role="columnheader">GALAXIES HELD</span>
								<span role="columnheader">BASE RENT</span>
								<span role="columnheader">LIVE ×{escalation}</span>
							</div>
							{#each galaxyRows as row (row.count)}
								<div
									class="rent-row rent-row--galaxy"
									class:rent-row--current={owner !== null && galaxyCount === row.count}
									role="row"
									data-testid={`inspector-rent-row-${row.count}`}
								>
									<span class="rent-tier" role="cell">
										<Sparkles size={11} />
										{row.count} GALAX{row.count === 1 ? "Y" : "IES"}
										{#if owner !== null && galaxyCount === row.count}
											<span class="current-flag">CURRENT</span>
										{/if}
									</span>
									<span class="rent-value" role="cell">{row.base} CR</span>
									<span class="rent-value rent-value--pair" role="cell">
										{rentForGalaxyCount(space, row.count, game.round)} CR
									</span>
								</div>
							{/each}
						</div>
					</section>

					<div class="inspector-grid">
						<section class="inspector-figure">
							<span class="figure-label">UPGRADE COST</span>
							<span class="figure-value" data-testid="inspector-upgrade-cost">Not upgradeable</span>
							<span class="figure-note">Warp Gates never build Outposts or Starbases.</span>
						</section>
						<section class="inspector-figure">
							<span class="figure-label">OWNER GALAXIES</span>
							<span class="figure-value">{owner ? `${galaxyCount} / 4` : "—"}</span>
							<span class="figure-note">Rent scales 25 / 50 / 100 / 200 CR before escalation.</span>
						</section>
					</div>
				{/if}
			{:else if specialCopy}
				<section class="inspector-panel inspector-special">
					<div class="panel-head">
						<span class="panel-title">
							{#if space.kind === "card"}
								<Layers size={13} />
							{:else if space.kind === "corner" && space.corner === "earth"}
								<Globe size={13} />
							{:else if space.kind === "corner" && space.corner === "black-hole"}
								<CircleDot size={13} />
							{:else}
								<Orbit size={13} />
							{/if}
							{specialCopy.title}
						</span>
						<span class="panel-meta">NOT OWNABLE</span>
					</div>
					<p class="special-copy">{specialCopy.body}</p>
					<div class="special-facts">
						<div class="special-fact">
							<span class="figure-label">OWNER</span>
							<span class="figure-value" data-testid="inspector-owner">None</span>
						</div>
						<div class="special-fact">
							<span class="figure-label">UPGRADE COST</span>
							<span class="figure-value" data-testid="inspector-upgrade-cost">Not upgradeable</span>
						</div>
						<div class="special-fact">
							<span class="figure-label">RENT TABLE</span>
							<span class="figure-value">No rent</span>
						</div>
					</div>
				</section>
			{/if}

			<section class="escalation-note" data-testid="inspector-escalation">
				<span class="escalation-badge">RELAY ESCALATION ×{escalation}</span>
				<p>
					Every {RELAY_ESCALATION_INTERVAL_ROUNDS} rounds rent increases by +{RELAY_ESCALATION_STEP}×
					(×1 in rounds 1–6, ×4 in 7–12, ×7 in 13–18…). Round {game.round} currently multiplies
					all rent by <strong>×{escalation}</strong>.
				</p>
			</section>

			{#if occupants.length > 0}
				<section class="inspector-occupants">
					<span class="panel-title">
						<Coins size={13} />
						SHIPS ON SECTOR
					</span>
					<div class="occupant-list">
						{#each occupants as player (player.id)}
							<span class="occupant-chip">
								<span class="occupant-token">
									<ShipToken
										playerId={player.id}
										colorIndex={player.colorIndex}
										shipIcon={player.shipIcon}
									/>
								</span>
								{player.name}
								{#if player.inBlackHole && space.kind === "corner" && space.corner === "black-hole"}
									<span class="occupant-flag">TRAPPED</span>
								{/if}
							</span>
						{/each}
					</div>
				</section>
			{/if}
		</div>

		<footer class="inspector-footer">
			<span class="inspector-footnote">
				Close returns to the active turn without spending an action.
			</span>
			<Button
				type="button"
				class="inspector-done"
				data-testid="inspector-done-button"
				onclick={onClose}
			>
				Close Inspector
			</Button>
		</footer>
	</Dialog.Content>
</Dialog.Root>

<style>
	:global(.inspector-dialog) {
		--dialog-accent: #22d3ee;
		width: min(calc(100vw - 1.5rem), 34rem);
		max-width: 34rem;
		max-height: min(90dvh, 52rem);
	}

	.inspector-accent-line {
		position: absolute;
		inset: 0 0 auto 0;
		height: 2px;
		z-index: 2;
		background: linear-gradient(
			90deg,
			transparent,
			var(--dialog-accent),
			color-mix(in oklab, var(--dialog-accent) 55%, white),
			transparent
		);
		box-shadow: 0 0 18px color-mix(in oklab, var(--dialog-accent) 65%, transparent);
	}

	.inspector-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.8rem;
		padding: 1rem 1.15rem 0.85rem;
		border-bottom: 1px solid rgba(148, 163, 184, 0.12);
		background:
			radial-gradient(
				circle at 8% 0%,
				color-mix(in oklab, var(--dialog-accent) 17%, transparent),
				transparent 58%
			),
			linear-gradient(180deg, rgba(18, 30, 54, 0.55), transparent);
		flex: none;
	}

	.inspector-title-row {
		display: flex;
		align-items: flex-start;
		gap: 0.7rem;
		min-width: 0;
	}

	.inspector-emblem {
		display: grid;
		place-items: center;
		flex: none;
		width: 2.4rem;
		height: 2.4rem;
		border-radius: 0.78rem;
		border: 1px solid color-mix(in oklab, var(--dialog-accent) 44%, rgba(148, 163, 184, 0.2));
		background: color-mix(in oklab, var(--dialog-accent) 14%, rgba(5, 11, 24, 0.88));
		color: color-mix(in oklab, var(--dialog-accent) 78%, white);
		box-shadow:
			0 0 18px -6px color-mix(in oklab, var(--dialog-accent) 70%, transparent),
			inset 0 1px 0 rgba(255, 255, 255, 0.08);
	}

	.inspector-dot {
		width: 0.78rem;
		height: 0.78rem;
		border-radius: 3px;
		transform: rotate(45deg);
		background: var(--dialog-accent);
		box-shadow: 0 0 12px var(--dialog-accent);
	}

	.inspector-heading {
		display: flex;
		flex-direction: column;
		gap: 0.18rem;
		min-width: 0;
	}

	.inspector-eyebrow {
		font-family: var(--font-mono);
		font-size: 0.5rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: color-mix(in oklab, var(--dialog-accent) 78%, white);
	}

	:global(.inspector-title) {
		margin: 0;
		font-size: clamp(1.2rem, 2.5vw, 1.45rem);
		font-weight: 800;
		line-height: 1.08;
		letter-spacing: -0.03em;
		color: var(--foreground);
	}

	:global(.inspector-desc) {
		margin: 0.1rem 0 0;
		font-size: 0.72rem;
		line-height: 1.45;
		color: var(--muted-foreground);
	}

	:global(.inspector-close) {
		flex: none;
		height: 1.8rem;
		padding-inline: 0.5rem;
		gap: 0.26rem;
		border-color: rgba(148, 163, 184, 0.24);
		background: rgba(8, 15, 30, 0.6);
		font-family: var(--font-mono);
		font-size: 0.5rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
	}

	:global(.inspector-close:hover) {
		border-color: color-mix(in oklab, var(--dialog-accent) 50%, transparent);
		background: color-mix(in oklab, var(--dialog-accent) 10%, rgba(8, 15, 30, 0.6));
		color: var(--foreground);
	}

	.inspector-body {
		display: flex;
		flex-direction: column;
		gap: 0.72rem;
		min-height: 0;
		padding: 0.85rem 1.15rem 0.95rem;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: rgba(148, 163, 184, 0.35) transparent;
	}

	.inspector-owner-card {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.7rem;
		padding: 0.7rem 0.8rem;
		border-radius: 0.85rem;
		border: 1px solid color-mix(in oklab, var(--dialog-accent) 28%, rgba(148, 163, 184, 0.18));
		background:
			radial-gradient(
				circle at 100% 0%,
				color-mix(in oklab, var(--dialog-accent) 13%, transparent),
				transparent 56%
			),
			rgba(5, 11, 24, 0.62);
	}

	.inspector-owner-card--owned {
		border-color: color-mix(in oklab, var(--owner-color, var(--dialog-accent)) 42%, rgba(148, 163, 184, 0.18));
	}

	.owner-main {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.55rem;
		min-width: 0;
	}

	.owner-token {
		display: block;
		flex: none;
		width: 2.15rem;
		height: 2.15rem;
		font-size: 0.82rem;
	}

	.owner-vacant-mark {
		display: grid;
		place-items: center;
		flex: none;
		width: 2.15rem;
		height: 2.15rem;
		border-radius: 0.65rem;
		border: 1px dashed rgba(148, 163, 184, 0.32);
		background: rgba(8, 15, 30, 0.6);
		color: var(--muted-foreground);
	}

	.owner-copy {
		display: flex;
		flex-direction: column;
		gap: 0.08rem;
		min-width: 0;
	}

	.owner-label {
		font-family: var(--font-mono);
		font-size: 0.42rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
	}

	.owner-name {
		font-size: 0.9rem;
		font-weight: 800;
		line-height: 1.15;
		color: var(--foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.owner-badges {
		display: flex;
		flex-wrap: wrap;
		gap: 0.26rem;
	}

	.status-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.22rem;
		padding: 0.16rem 0.36rem;
		border-radius: 0.34rem;
		border: 1px solid rgba(148, 163, 184, 0.26);
		background: rgba(8, 15, 30, 0.58);
		font-family: var(--font-mono);
		font-size: 0.42rem;
		font-weight: 800;
		letter-spacing: 0.07em;
		color: color-mix(in oklab, var(--dialog-accent) 68%, white);
		white-space: nowrap;
	}

	.status-chip--pair {
		border-color: rgba(52, 211, 153, 0.42);
		background: rgba(52, 211, 153, 0.1);
		color: #6ee7b7;
	}

	.status-chip--lien {
		border-color: rgba(251, 191, 36, 0.45);
		background: rgba(251, 191, 36, 0.1);
		color: #fde68a;
	}

	.status-chip--base {
		border-color: rgba(251, 191, 36, 0.45);
		color: #fde68a;
	}

	.owner-numbers {
		display: flex;
		gap: 0.75rem;
		flex: none;
	}

	.owner-figure {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.08rem;
		line-height: 1.15;
	}

	.owner-figure-label {
		font-family: var(--font-mono);
		font-size: 0.4rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		color: var(--muted-foreground);
	}

	.owner-figure-value {
		font-family: var(--font-mono);
		font-size: 0.82rem;
		font-weight: 800;
		color: #6ee7b7;
	}

	.owner-figure-value--price {
		color: color-mix(in oklab, var(--foreground) 78%, var(--muted-foreground));
	}

	.owner-figure-note {
		font-family: var(--font-mono);
		font-size: 0.4rem;
		color: var(--muted-foreground);
	}

	.inspector-panel {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 0.72rem 0.78rem;
		border-radius: 0.85rem;
		border: 1px solid rgba(148, 163, 184, 0.16);
		background: rgba(4, 9, 20, 0.56);
	}

	.panel-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.panel-title {
		display: inline-flex;
		align-items: center;
		gap: 0.32rem;
		font-family: var(--font-mono);
		font-size: 0.52rem;
		font-weight: 800;
		letter-spacing: 0.12em;
		color: var(--foreground);
	}

	.panel-title :global(svg) {
		color: var(--dialog-accent);
	}

	.panel-meta {
		font-family: var(--font-mono);
		font-size: 0.42rem;
		font-weight: 600;
		letter-spacing: 0.07em;
		color: var(--muted-foreground);
	}

	.rent-table {
		display: flex;
		flex-direction: column;
		gap: 0.22rem;
	}

	.rent-row {
		display: grid;
		grid-template-columns: minmax(0, 1.4fr) minmax(0, 0.7fr) minmax(0, 0.7fr);
		align-items: center;
		gap: 0.4rem;
		padding: 0.32rem 0.42rem;
		border-radius: 0.45rem;
		border: 1px solid transparent;
	}

	.rent-row--head {
		padding-block: 0.12rem;
		font-family: var(--font-mono);
		font-size: 0.4rem;
		font-weight: 700;
		letter-spacing: 0.09em;
		color: var(--muted-foreground);
	}

	.rent-row--head span:not(:first-child) {
		text-align: right;
	}

	.rent-row:not(.rent-row--head) {
		background: rgba(8, 15, 30, 0.5);
		border-color: rgba(148, 163, 184, 0.08);
	}

	.rent-row--current {
		border-color: color-mix(in oklab, var(--dialog-accent) 42%, transparent);
		background: color-mix(in oklab, var(--dialog-accent) 9%, rgba(8, 15, 30, 0.62));
	}

	.rent-tier {
		display: inline-flex;
		align-items: center;
		gap: 0.28rem;
		font-size: 0.66rem;
		font-weight: 700;
		color: color-mix(in oklab, var(--foreground) 86%, var(--muted-foreground));
		min-width: 0;
	}

	.rent-tier :global(svg) {
		flex: none;
		color: color-mix(in oklab, var(--dialog-accent) 66%, white);
	}

	.current-flag {
		padding: 0.08rem 0.24rem;
		border-radius: 0.24rem;
		border: 1px solid color-mix(in oklab, var(--dialog-accent) 48%, transparent);
		font-family: var(--font-mono);
		font-size: 0.36rem;
		font-weight: 800;
		letter-spacing: 0.07em;
		color: color-mix(in oklab, var(--dialog-accent) 78%, white);
		white-space: nowrap;
	}

	.rent-value {
		text-align: right;
		font-family: var(--font-mono);
		font-size: 0.66rem;
		font-weight: 800;
		color: var(--foreground);
		white-space: nowrap;
	}

	.rent-value--pair {
		color: #6ee7b7;
	}

	.inspector-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.55rem;
	}

	.inspector-figure {
		display: flex;
		flex-direction: column;
		gap: 0.14rem;
		padding: 0.62rem 0.7rem;
		border-radius: 0.75rem;
		border: 1px solid rgba(148, 163, 184, 0.14);
		background: rgba(4, 9, 20, 0.48);
		min-width: 0;
	}

	.figure-label {
		font-family: var(--font-mono);
		font-size: 0.42rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}

	.figure-value {
		font-family: var(--font-mono);
		font-size: 0.84rem;
		font-weight: 800;
		color: color-mix(in oklab, var(--dialog-accent) 72%, white);
		line-height: 1.15;
	}

	.figure-note {
		font-size: 0.56rem;
		line-height: 1.38;
		color: var(--muted-foreground);
	}

	.inspector-special {
		gap: 0.65rem;
	}

	.special-copy {
		margin: 0;
		font-size: 0.72rem;
		line-height: 1.55;
		color: color-mix(in oklab, var(--foreground) 80%, var(--muted-foreground));
	}

	.special-facts {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.45rem;
	}

	.special-fact {
		display: flex;
		flex-direction: column;
		gap: 0.12rem;
		padding: 0.48rem 0.52rem;
		border-radius: 0.6rem;
		border: 1px solid rgba(148, 163, 184, 0.12);
		background: rgba(8, 15, 30, 0.48);
		min-width: 0;
	}

	.special-fact .figure-value {
		font-size: 0.66rem;
	}

	.escalation-note {
		display: flex;
		align-items: flex-start;
		gap: 0.55rem;
		padding: 0.55rem 0.65rem;
		border-radius: 0.7rem;
		border: 1px solid rgba(251, 191, 36, 0.24);
		background: rgba(251, 191, 36, 0.06);
	}

	.escalation-badge {
		flex: none;
		padding: 0.2rem 0.42rem;
		border-radius: 0.34rem;
		border: 1px solid rgba(251, 191, 36, 0.42);
		background: rgba(251, 191, 36, 0.12);
		font-family: var(--font-mono);
		font-size: 0.44rem;
		font-weight: 800;
		letter-spacing: 0.07em;
		color: #fde68a;
		white-space: nowrap;
	}

	.escalation-note p {
		margin: 0;
		font-size: 0.6rem;
		line-height: 1.48;
		color: color-mix(in oklab, #fde68a 62%, var(--muted-foreground));
	}

	.escalation-note strong {
		color: #fef3c7;
	}

	.inspector-occupants {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.occupant-list {
		display: flex;
		flex-wrap: wrap;
		gap: 0.34rem;
	}

	.occupant-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.34rem;
		padding: 0.2rem 0.45rem 0.2rem 0.24rem;
		border-radius: 999px;
		border: 1px solid rgba(148, 163, 184, 0.18);
		background: rgba(8, 15, 30, 0.58);
		font-size: 0.62rem;
		font-weight: 700;
		color: var(--foreground);
	}

	.occupant-token {
		display: block;
		width: 1.2rem;
		height: 1.2rem;
		font-size: 0.5rem;
	}

	.occupant-flag {
		font-family: var(--font-mono);
		font-size: 0.4rem;
		font-weight: 800;
		letter-spacing: 0.07em;
		color: #fda4af;
	}

	.inspector-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.7rem;
		flex: none;
		flex-wrap: wrap;
		padding: 0.65rem 1.15rem 0.8rem;
		border-top: 1px solid rgba(148, 163, 184, 0.12);
		background: rgba(3, 8, 18, 0.4);
	}

	.inspector-footnote {
		font-family: var(--font-mono);
		font-size: 0.44rem;
		letter-spacing: 0.03em;
		color: var(--muted-foreground);
	}

	:global(.inspector-done) {
		height: 2.1rem;
		padding-inline: 0.85rem;
		border-radius: 0.6rem;
		background: linear-gradient(110deg, #67e8f9, #38bdf8 55%, #818cf8);
		color: #04131f;
		font-size: 0.7rem;
		font-weight: 800;
		box-shadow: 0 8px 20px -12px rgba(34, 211, 238, 0.8);
	}

	@media (max-width: 520px) {
		.inspector-head,
		.inspector-body,
		.inspector-footer {
			padding-inline: 0.85rem;
		}
		.owner-main {
			flex-direction: column;
			align-items: flex-start;
		}
		.owner-numbers {
			flex-direction: column;
			gap: 0.4rem;
		}
		.owner-figure {
			align-items: flex-start;
		}
		.inspector-owner-card {
			flex-direction: column;
			align-items: stretch;
		}
		.inspector-grid,
		.special-facts {
			grid-template-columns: minmax(0, 1fr);
		}
		.inspector-footnote {
			display: none;
		}
		:global(.inspector-done) {
			width: 100%;
		}
	}
</style>

<script lang="ts">
	import { X, Wrench, Flame, Wallet, Crown, Coins } from "@lucide/svelte";
	import { BOARD_INDEX_MAP, PROPERTY_GROUP_COLORS } from "$lib/engine/board";
	import { escalationMultiplier } from "$lib/engine/economy";
	import { rentTable } from "$lib/engine/rent-table";
	import { gameStore } from "$lib/stores/game.svelte";
	import type { GameState } from "$lib/engine/types";
	import { PLAYER_COLORS } from "./board/geometry";

	let {
		state,
		index,
		onClose,
	}: {
		state: GameState;
		index: number;
		onClose: () => void;
	} = $props();

	// Close on Escape — captured before game hotkeys (board handles its own
	// Space/Enter handling, so stopPropagation keeps them from firing).
	$effect(() => {
		const onKeydown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				event.stopPropagation();
				onClose();
			}
		};
		window.addEventListener("keydown", onKeydown, true);
		return () => window.removeEventListener("keydown", onKeydown, true);
	});

	const space = $derived(BOARD_INDEX_MAP.get(index) ?? null);
	const table = $derived(rentTable(state, index));
	const ownership = $derived(state.ownership[index]);
	const owner = $derived(ownership ? state.players[ownership.ownerId] : null);
	const ownerColor = $derived(
		ownership
			? (gameStore.playerColors[ownership.ownerId] ?? PLAYER_COLORS[ownership.ownerId % 4])
			: null,
	);
	const activePlayerId = $derived(state.currentPlayerIndex);
	const isActiveOwner = $derived(ownership?.ownerId === activePlayerId);
	const escalation = $derived(escalationMultiplier(state.round));
	const accent = $derived(
		space?.type === "property"
			? (PROPERTY_GROUP_COLORS[space.group] ?? "#7dd3fc")
			: space?.type === "galaxy"
				? "#c084fc"
				: "#7dd3fc",
	);

	const kindEyebrow = $derived.by((): string => {
		if (!space) return "Unknown";
		if (space.type === "property") return `Property · ${space.group}`;
		if (space.type === "galaxy") return "Galaxy";
		if (space.type === "card") return space.deck === "anomaly" ? "Anomaly Card" : "Transmission Card";
		if (space.mechanic === "earth") return "Earth";
		if (space.mechanic === "black-hole") return "Black Hole";
		return "Warp Gate";
	});

	const kindHint = $derived.by((): string | null => {
		if (!space) return null;
		if (space.type === "card") return "Landing draws a card; the card defines what happens next.";
		if (space.type !== "corner") return null;
		if (space.mechanic === "earth")
			return "Earn +200 credits when you land here — the grant for the year.";
		if (space.mechanic === "black-hole")
			return "Event Horizon — landing here traps the ship in the black hole.";
		return "Warp gate — landing here snaps the ship across the board to a matching gate.";
	});
</script>

<aside
	class="inspector"
	data-testid="property-inspector"
	role="region"
	aria-label="Property inspector"
	style="--inspector-accent: {accent};"
>
	<header class="inspector-header">
		<div class="inspector-heading">
			<span class="inspector-eyebrow">{kindEyebrow}</span>
			<h3 class="inspector-name">{space?.name ?? "Unknown"}</h3>
		</div>
		<button
			type="button"
			class="inspector-close"
			data-testid="inspector-close"
			aria-label="Close inspector"
			onclick={onClose}
		>
			<X size={14} strokeWidth={2.4} aria-hidden="true" />
		</button>
	</header>

	<div class="inspector-body">
		{#if space}
			{#if !table}
				<!-- Non-buyable space — informational reference card -->
				<div class="inspector-owner">
					<span class="inspector-owner-dot" style="--dot: {accent};" aria-hidden="true"></span>
					<span class="inspector-owner-name">Non-buyable space</span>
				</div>
				{#if kindHint}
					<p class="inspector-hint">{kindHint}</p>
				{/if}
			{:else}
				<!-- Owner -->
				<div class="inspector-owner">
					<span class="inspector-owner-dot" style="--dot: {ownerColor ?? accent};" aria-hidden="true"></span>
					<span class="inspector-owner-name">
						{#if owner}
							Player {owner.id + 1} · {owner.name}
						{:else}
							Unowned
						{/if}
					</span>
					{#if isActiveOwner}
						<span class="inspector-badge">Your space</span>
					{/if}
				</div>

				<!-- Rent table -->
				<div class="inspector-section">
					<h4 class="inspector-section-title">Rent · {table.kind === "galaxy" ? "per-galaxy tier" : "per-tier"}</h4>
					<ul class="inspector-rows" data-testid="inspector-rent-rows">
						{#each table.rows as row (row.key)}
							<li class="inspector-row" class:inspector-row--active={row.active}>
								<span class="inspector-row-label">{row.label}</span>
								<span class="inspector-row-rent">
									{row.bonusedRent ?? row.rent}
									{#if !row.bonusedRent && row.active}
										<span class="inspector-row-hint">base</span>
									{/if}
									{#if row.bonusedRent}
										<span class="inspector-row-hint">pair</span>
									{/if}
								</span>
								{#if row.active}
									<span class="inspector-row-marker" aria-label="Current tier">★</span>
								{/if}
							</li>
						{/each}
					</ul>
					{#if escalation > 1}
						<p class="inspector-escalation" data-testid="inspector-escalation">
							<Flame size={12} strokeWidth={2.4} aria-hidden="true" />
							Late-round rent scaling ×{escalation.toFixed(2).replace(/\.?0+$/, "")} — applied to every tier.
						</p>
					{/if}
				</div>

				<!-- Current rent -->
				<div class="inspector-current" data-testid="inspector-current-rent">
					<span class="inspector-current-label">Rent due today</span>
					<span class="inspector-current-value">{table.currentRent} cr</span>
				</div>

				<!-- Upgrade / next action -->
				{#if table.nextUpgradeLabel}
					<div class="inspector-next" data-testid="inspector-next-upgrade">
						<Wrench size={13} strokeWidth={2.2} aria-hidden="true" />
						<span class="inspector-next-label">
							Next: {table.nextUpgradeLabel}
							<span class="inspector-next-cost">{table.nextUpgradeCost} cr</span>
						</span>
					</div>
				{:else if ownership}
					<div class="inspector-next inspector-next--maxed">
						<Crown size={13} strokeWidth={2.2} aria-hidden="true" />
						<span class="inspector-next-label">Maxed out — no upgrades left</span>
					</div>
				{/if}

				<!-- Buy / mortgage -->
				<div class="inspector-meta">
					<span class="inspector-meta-item">
						<Wallet size={12} strokeWidth={2.2} aria-hidden="true" />
						Buy · {table.basePrice} cr
					</span>
					<span class="inspector-meta-item">
						<Coins size={12} strokeWidth={2.2} aria-hidden="true" />
						Mortgage · {table.mortgageValue} cr
					</span>
				</div>
			{/if}
		{:else}
			<p class="inspector-hint">This space is not on the board.</p>
		{/if}
	</div>
</aside>

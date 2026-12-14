<script lang="ts">
	import { House, Sparkles, Star, TrendingUp } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { COLOR_GROUP_BY_ID, getSpace } from "$lib/engine/board";
	import {
		ownsFullGroup,
		rentEscalationMultiplier,
		rentForPropertyTier,
		upgradeTierName,
	} from "$lib/engine/economy";
	import type { GameState, PendingUpgrade } from "$lib/engine/types";
	import ActionDialog from "./ActionDialog.svelte";

	let {
		open,
		pending,
		game,
		onBuild,
		onSkip,
	}: {
		open: boolean;
		pending: PendingUpgrade | null;
		game: GameState;
		onBuild: () => void;
		onSkip: () => void;
	} = $props();

	const space = $derived(pending ? getSpace(pending.spaceIndex) : null);
	const property = $derived(space?.kind === "property" ? space : null);
	const group = $derived(property ? COLOR_GROUP_BY_ID[property.group] : null);
	const actor = $derived(pending ? (game.players[pending.playerId] ?? null) : null);
	const pairOwned = $derived(
		Boolean(property && pending && ownsFullGroup(game, pending.playerId, property.group)),
	);
	const canAfford = $derived(
		pending !== null && actor !== null && actor.credits >= pending.cost,
	);
	const remaining = $derived(pending && actor ? actor.credits - pending.cost : 0);
	const escalation = $derived(rentEscalationMultiplier(game.round));
	const currentRent = $derived(
		property && pending
			? rentForPropertyTier(property, pending.currentTier, pairOwned, game.round)
			: 0,
	);
	const nextRent = $derived(
		property && pending
			? rentForPropertyTier(property, pending.nextTier, pairOwned, game.round)
			: 0,
	);
	const nextLabel = $derived(pending ? upgradeTierName(pending.nextTier) : "Upgrade");
	const pairNames = $derived.by(() => {
		if (!group) return "";
		return group.spaceIndices.map((index) => getSpace(index).name).join(" + ");
	});
	const isStarbase = $derived(pending?.nextTier === 4);
	const title = $derived.by(() => {
		if (!space) return "Orbital Development";
		return isStarbase ? `${space.name} · Starbase` : `${space.name} · Upgrade`;
	});
	const eyebrow = $derived(isStarbase ? "STARBASE AUTHORIZATION" : "ORBITAL DEVELOPMENT");
	const description = $derived.by(() => {
		if (!pending || !property || !actor) return "";
		if (isStarbase) {
			return `${actor.name}, your ${group?.name ?? "system"} pair is complete. Build a Starbase on ${property.name} for ${pending.cost} CR.`;
		}
		return `${actor.name}, develop ${property.name} while docked here. Build ${nextLabel} for ${pending.cost} CR.`;
	});
</script>

{#snippet icon()}
	{#if isStarbase}
		<Star />
	{:else}
		<House />
	{/if}
{/snippet}

{#snippet footer()}
	<Button
		type="button"
		class="dialog-btn dialog-btn--primary"
		data-testid="build-upgrade-button"
		disabled={!canAfford}
		onclick={onBuild}
	>
		{#if isStarbase}
			<Star size={14} />
		{:else}
			<House size={14} />
		{/if}
		Build {nextLabel} — {pending?.cost ?? 0} CR
	</Button>
	<Button
		type="button"
		variant="outline"
		class="dialog-btn dialog-btn--outline"
		data-testid="skip-upgrade-button"
		onclick={onSkip}
	>
		Skip
	</Button>
{/snippet}

<ActionDialog
	{open}
	{eyebrow}
	{title}
	{description}
	tone={isStarbase ? "amber" : "violet"}
	testId="upgrade-dialog"
	icon={icon}
	footer={footer}
	onOpenChange={(next) => {
		if (!next) onSkip();
	}}
>
	{#if pending && property && actor}
		<div class="tier-panel" style:--sector-accent={group?.color ?? "#38bdf8"}>
			<div class="tier-head">
				<span class="tier-group">
					<span class="group-dot"></span>
					{group?.name ?? "Planet"}
				</span>
				<span class="tier-count">
					TIER {pending.currentTier} → {pending.nextTier}
				</span>
			</div>

			<div class="tier-track" aria-label={`Development tier ${pending.currentTier} of 4`}>
				{#each [1, 2, 3, 4] as tier (tier)}
					<span
						class="tier-node"
						class:tier-node--done={tier <= pending.currentTier}
						class:tier-node--next={tier === pending.nextTier}
						class:tier-node--base={tier === 4}
						title={tier === 4 ? "Starbase" : `Outpost ${tier}`}
					>
						{#if tier === 4}
							<Star size={15} />
						{:else}
							<House size={15} />
						{/if}
					</span>
				{/each}
			</div>

			<div class="tier-caption">
				<span>{upgradeTierName(pending.currentTier)}</span>
				<span class="tier-caption-arrow">→</span>
				<span class="tier-caption-next">{nextLabel}</span>
			</div>
		</div>

		<div class="stat-grid">
			<div class="stat">
				<span class="stat-label">RENT NOW</span>
				<span class="stat-value" data-testid="upgrade-rent-current">{currentRent} CR</span>
			</div>
			<div class="stat stat--highlight">
				<span class="stat-label">RENT AFTER BUILD</span>
				<span class="stat-value stat-value--rent" data-testid="upgrade-rent-next">
					<TrendingUp size={13} />
					{nextRent} CR
				</span>
			</div>
			<div class="stat stat--wide">
				<span class="stat-label">BUILD COST · SYSTEM BONUS</span>
				<span class="stat-value stat-value--split">
					<span>{pending.cost} CR</span>
					<span class:bonus-on={pairOwned} class="bonus-flag">
						{#if pairOwned}
							<Sparkles size={11} /> 2× PAIR ACTIVE
						{:else}
							PAIR INCOMPLETE
						{/if}
					</span>
				</span>
			</div>
		</div>

		<div class="balance-preview" class:balance-preview--short={!canAfford}>
			<span class="balance-item">
				<span class="balance-label">YOUR CREDITS</span>
				<span class="balance-value">{actor.credits.toLocaleString("en-US")} CR</span>
			</span>
			<span class="balance-arrow" aria-hidden="true">→</span>
			<span class="balance-item">
				<span class="balance-label">AFTER BUILD</span>
				<span class="balance-value" class:balance-value--safe={canAfford}>
					{canAfford ? `${remaining.toLocaleString("en-US")} CR` : "Insufficient"}
				</span>
			</span>
			{#if !canAfford}
				<span class="insufficient-note">
					Short {Math.max(0, (pending?.cost ?? 0) - actor.credits)} CR — skip this landing and
					buy an Outpost after your next Mission Grant.
				</span>
			{/if}
		</div>

		<p class="dialog-hint">
			{#if isStarbase}
				<Star size={12} />
				Starbase tier 4 replaces your Outposts and charges the top rent tier.
			{:else}
				<House size={12} />
				Outposts need no pair. Own both {pairNames} to double rent and unlock the Starbase.
			{/if}
			{#if escalation > 1}
				<span class="escalation-inline">Relay Escalation ×{escalation} included.</span>
			{/if}
		</p>
	{/if}
</ActionDialog>

<style>
	.tier-panel {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		padding: 0.75rem;
		border-radius: 0.85rem;
		border: 1px solid color-mix(in oklab, var(--sector-accent) 30%, rgba(148, 163, 184, 0.18));
		background:
			radial-gradient(
				circle at 50% 0%,
				color-mix(in oklab, var(--sector-accent) 15%, transparent),
				transparent 64%
			),
			rgba(5, 11, 24, 0.58);
	}

	.tier-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.tier-group {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-family: var(--font-mono);
		font-size: 0.56rem;
		font-weight: 700;
		letter-spacing: 0.09em;
		text-transform: uppercase;
		color: color-mix(in oklab, var(--sector-accent) 72%, white);
	}

	.group-dot {
		width: 0.42rem;
		height: 0.42rem;
		border-radius: 2px;
		transform: rotate(45deg);
		background: var(--sector-accent);
		box-shadow: 0 0 7px var(--sector-accent);
	}

	.tier-count {
		font-family: var(--font-mono);
		font-size: 0.52rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}

	.tier-track {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 0.4rem;
	}

	.tier-node {
		display: grid;
		place-items: center;
		height: 2.35rem;
		border-radius: 0.6rem;
		border: 1px solid rgba(148, 163, 184, 0.18);
		background: rgba(3, 8, 18, 0.55);
		color: rgba(148, 163, 184, 0.45);
		transition:
			border-color 180ms ease,
			background 180ms ease,
			color 180ms ease,
			box-shadow 180ms ease;
	}

	.tier-node--done {
		border-color: color-mix(in oklab, var(--sector-accent) 36%, rgba(148, 163, 184, 0.2));
		background: color-mix(in oklab, var(--sector-accent) 10%, rgba(3, 8, 18, 0.6));
		color: color-mix(in oklab, var(--sector-accent) 72%, white);
	}

	.tier-node--next {
		border-color: color-mix(in oklab, var(--sector-accent) 80%, white);
		background: color-mix(in oklab, var(--sector-accent) 18%, rgba(6, 12, 26, 0.7));
		color: #ffffff;
		box-shadow:
			0 0 0 1px color-mix(in oklab, var(--sector-accent) 45%, transparent),
			0 0 20px -6px var(--sector-accent);
		animation: pulse-ring 2.2s ease-in-out infinite;
	}

	.tier-node--base.tier-node--next {
		color: #fde68a;
		border-color: rgba(251, 191, 36, 0.75);
		background: rgba(251, 191, 36, 0.14);
		box-shadow:
			0 0 0 1px rgba(251, 191, 36, 0.35),
			0 0 22px -4px rgba(251, 191, 36, 0.65);
	}

	.tier-caption {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.45rem;
		font-family: var(--font-mono);
		font-size: 0.58rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		color: var(--muted-foreground);
	}

	.tier-caption-arrow {
		opacity: 0.6;
	}

	.tier-caption-next {
		color: color-mix(in oklab, var(--sector-accent) 72%, white);
	}

	.stat-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
	}

	.stat {
		display: flex;
		flex-direction: column;
		gap: 0.18rem;
		padding: 0.5rem 0.55rem;
		border-radius: 0.6rem;
		border: 1px solid rgba(148, 163, 184, 0.12);
		background: rgba(3, 8, 18, 0.5);
	}

	.stat--highlight {
		border-color: rgba(52, 211, 153, 0.24);
		background: linear-gradient(130deg, rgba(52, 211, 153, 0.09), rgba(3, 8, 18, 0.5));
	}

	.stat--wide {
		grid-column: 1 / -1;
	}

	.stat-label {
		font-family: var(--font-mono);
		font-size: 0.48rem;
		font-weight: 700;
		letter-spacing: 0.13em;
		color: var(--muted-foreground);
	}

	.stat-value {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		font-family: var(--font-mono);
		font-size: 0.8rem;
		font-weight: 800;
		color: var(--foreground);
	}

	.stat-value--rent {
		color: #6ee7b7;
	}

	.stat-value--split {
		justify-content: space-between;
		gap: 0.5rem;
		font-size: 0.72rem;
	}

	.bonus-flag {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.12rem 0.32rem;
		border-radius: 0.3rem;
		border: 1px solid rgba(148, 163, 184, 0.2);
		font-size: 0.48rem;
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
	}

	.bonus-flag.bonus-on {
		border-color: rgba(251, 191, 36, 0.45);
		background: rgba(251, 191, 36, 0.1);
		color: #fde68a;
	}

	.balance-preview {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		padding: 0.62rem 0.75rem;
		border-radius: 0.7rem;
		border: 1px solid rgba(52, 211, 153, 0.22);
		background: linear-gradient(120deg, rgba(52, 211, 153, 0.09), rgba(4, 10, 22, 0.55));
	}

	.balance-preview--short {
		border-color: rgba(251, 113, 133, 0.32);
		background: linear-gradient(120deg, rgba(251, 113, 133, 0.11), rgba(20, 6, 14, 0.55));
	}

	.balance-item {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}

	.balance-label {
		font-family: var(--font-mono);
		font-size: 0.46rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}

	.balance-value {
		font-family: var(--font-mono);
		font-size: 0.74rem;
		font-weight: 800;
		color: var(--foreground);
	}

	.balance-value--safe {
		color: #6ee7b7;
	}

	.balance-arrow {
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 0.72rem;
	}

	.insufficient-note {
		width: 100%;
		font-family: var(--font-mono);
		font-size: 0.54rem;
		line-height: 1.35;
		color: #fda4af;
	}

	.escalation-inline {
		display: block;
		margin-top: 0.22rem;
		font-family: var(--font-mono);
		font-size: 0.5rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		color: #fdba74;
	}

	.dialog-hint {
		display: flex;
		align-items: flex-start;
		gap: 0.35rem;
		margin: 0;
		font-size: 0.66rem;
		line-height: 1.45;
		color: var(--muted-foreground);
	}

	.dialog-hint :global(svg) {
		flex: none;
		margin-top: 0.1rem;
		color: #fbbf24;
	}
</style>

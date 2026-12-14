<script lang="ts">
	import {
		Clock,
		Coins,
		MapPin,
		Play,
		Radio,
		RotateCcw,
		Save,
		Sparkles,
		TriangleExclamationPoint,
	} from "@lucide/svelte";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { getSpace } from "$lib/engine/board";
	import { playerNetWorth } from "$lib/engine/economy";
	import type { PersistedGame } from "$lib/stores/persistence";

	let {
		saved,
		onResume,
		onStartNew,
	}: {
		saved: PersistedGame;
		onResume: () => void;
		onStartNew: () => void;
	} = $props();

	const state = $derived(saved.state);
	const active = $derived(state.players[state.currentPlayerIndex] ?? state.players[0]);
	const winner = $derived(state.winnerId !== null ? (state.players[state.winnerId] ?? null) : null);
	const savedAtLabel = $derived(
		new Date(saved.savedAt).toLocaleString("en-US", {
			month: "short",
			day: "numeric",
			hour: "numeric",
			minute: "2-digit",
		}),
	);
	const assetCount = (playerId: number) =>
		state.holdings.filter((holding) => holding.ownerId === playerId).length;
	const modifierChips = $derived.by(() => {
		const labels: string[] = [];
		if (state.modifiers.quickStart) labels.push("QUICK START");
		if (state.modifiers.turnLimit) labels.push("TURN LIMIT 20");
		if (state.modifiers.hostileTakeover) labels.push("HOSTILE TAKEOVER");
		return labels;
	});
</script>

<section class="resume-screen" data-testid="resume-prompt">
	<div class="resume-aura" aria-hidden="true"></div>
	<header class="resume-head">
		<div class="resume-head-main">
			<Badge variant="outline" class="resume-badge">
				<Radio size={12} />
				AUTO-SAVE DETECTED
			</Badge>
			<h1 class="resume-title">
				{winner ? "Mission Complete" : "Mission in Progress"}
			</h1>
			<p class="resume-copy">
				{#if winner}
					{saved.state.players.length} pilots wrapped the Sol Relay mission in round
					{state.round}. Reopen the final transmission or configure a fresh launch.
				{:else}
					A live Sol Relay transmission was recovered from this terminal. Resume the exact
					board, balances, deck order, and turn state — or scrub the log and start fresh.
				{/if}
			</p>
		</div>
		<div class="resume-stamp">
			<span class="resume-stamp-label">
				<Clock size={11} />
				SAVED {savedAtLabel.toUpperCase()}
			</span>
			<div class="resume-stats">
				<span class="resume-stat">
					<span class="resume-stat-label">ROUND</span>
					<span class="resume-stat-value">{String(state.round).padStart(2, "0")}</span>
				</span>
				<span class="resume-stat">
					<span class="resume-stat-label">PILOTS</span>
					<span class="resume-stat-value">{state.players.length}</span>
				</span>
				<span class="resume-stat">
					<span class="resume-stat-label">TURN</span>
					<span class="resume-stat-value resume-stat-value--status">
						{winner ? "COMPLETE" : state.turnPhase === "end" ? "RESOLVE" : "READY"}
					</span>
				</span>
			</div>
		</div>
	</header>

	<div class="resume-roster" aria-label="Saved pilot roster">
		{#each state.players as player (player.id)}
			{@const space = getSpace(player.position)}
			<div
				class="resume-pilot"
				class:resume-pilot--active={player.id === state.currentPlayerIndex && !player.bankrupt}
				class:resume-pilot--out={player.bankrupt}
				data-testid={`resume-pilot-${player.id}`}
			>
				<span class="resume-token">
					<ShipToken
						playerId={player.id}
						colorIndex={player.colorIndex}
						shipIcon={player.shipIcon}
					/>
				</span>
				<div class="resume-pilot-copy">
					<span class="resume-pilot-name">
						{player.name}
						{#if !player.bankrupt && player.id === state.currentPlayerIndex}
							<span class="resume-turn-chip">
								<Sparkles size={9} />
								{winner ? "WINNER" : "AT THE HELM"}
							</span>
						{/if}
					</span>
					<span class="resume-pilot-detail">
						{#if player.bankrupt}
							<TriangleExclamationPoint size={10} /> Retired from relay
						{:else}
							<MapPin size={10} /> {space.name}
							<span class="resume-sep">·</span>
							{assetCount(player.id)} asset{assetCount(player.id) === 1 ? "" : "s"}
						{/if}
					</span>
				</div>
				<div class="resume-pilot-numbers">
					<span class="resume-credits">
						<Coins size={11} />
						{player.credits.toLocaleString("en-US")} CR
					</span>
					<span class="resume-worth">
						NET {playerNetWorth(state, player.id).toLocaleString("en-US")} CR
					</span>
				</div>
			</div>
		{/each}
	</div>

	{#if saved.headline}
		<div class="resume-last-event">
			<span class="resume-last-label">
				<Save size={11} />
				LAST TRANSMISSION
			</span>
			<p>{saved.headline}</p>
		</div>
	{/if}

	{#if modifierChips.length > 0}
		<div class="resume-modifiers">
			<span class="resume-modifiers-label">ACTIVE MODIFIERS</span>
			{#each modifierChips as chip (chip)}
				<span class="resume-modifier-chip">{chip}</span>
			{/each}
		</div>
	{/if}

	<div class="resume-actions">
		<Button
			type="button"
			size="lg"
			class="resume-btn resume-btn--primary"
			data-testid="resume-game-button"
			onclick={onResume}
		>
			<Play size={17} fill="currentColor" />
			Resume Game
		</Button>
		<Button
			type="button"
			variant="outline"
			size="lg"
			class="resume-btn resume-btn--ghost"
			data-testid="start-new-game-button"
			onclick={onStartNew}
		>
			<RotateCcw size={15} />
			Start New Game
		</Button>
	</div>
	<p class="resume-note">
		<Save size={11} />
		Auto-save keeps every turn, balance, and deck shuffle in this browser — no account needed.
	</p>
</section>


<style>
	.resume-screen {
		position: relative;
		width: min(100%, 47rem);
		margin-inline: auto;
		display: flex;
		flex-direction: column;
		gap: 1.05rem;
		padding: clamp(1.1rem, 2.8vw, 1.75rem);
		border-radius: 1.35rem;
		border: 1px solid rgba(103, 232, 249, 0.26);
		background:
			radial-gradient(circle at 85% -8%, rgba(34, 211, 238, 0.18), transparent 48%),
			radial-gradient(circle at 4% 100%, rgba(167, 139, 250, 0.14), transparent 52%),
			linear-gradient(160deg, rgba(19, 32, 58, 0.96), rgba(5, 10, 22, 0.985) 66%);
		box-shadow:
			0 36px 96px -32px rgba(0, 0, 0, 0.96),
			0 0 0 1px rgba(255, 255, 255, 0.035),
			0 0 70px -24px rgba(34, 211, 238, 0.55),
			inset 0 1px 0 rgba(255, 255, 255, 0.09);
		animation: rise-in 460ms cubic-bezier(0.22, 1, 0.36, 1) both;
		overflow: hidden;
	}

	.resume-aura {
		position: absolute;
		inset: -40% -20% auto auto;
		width: 26rem;
		height: 26rem;
		border-radius: 999px;
		pointer-events: none;
		background: radial-gradient(circle, rgba(34, 211, 238, 0.11), transparent 62%);
	}

	.resume-head {
		position: relative;
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 1rem;
		padding-bottom: 0.95rem;
		border-bottom: 1px solid rgba(148, 163, 184, 0.14);
	}

	.resume-head-main {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.5rem;
		min-width: 0;
	}

	:global(.resume-badge) {
		gap: 0.34rem;
		border-color: rgba(34, 211, 238, 0.4);
		background: rgba(34, 211, 238, 0.1);
		color: #a5f3fc;
		font-family: var(--font-mono);
		font-size: 0.52rem;
		font-weight: 800;
		letter-spacing: 0.14em;
	}

	.resume-title {
		margin: 0;
		font-size: clamp(1.55rem, 4vw, 2.15rem);
		font-weight: 800;
		line-height: 1.04;
		letter-spacing: -0.035em;
		color: var(--foreground);
	}

	.resume-copy {
		margin: 0;
		max-width: 34rem;
		font-size: 0.8rem;
		line-height: 1.58;
		color: var(--muted-foreground);
	}

	.resume-stamp {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.55rem;
		flex: none;
	}

	.resume-stamp-label {
		display: inline-flex;
		align-items: center;
		gap: 0.32rem;
		font-family: var(--font-mono);
		font-size: 0.48rem;
		font-weight: 700;
		letter-spacing: 0.09em;
		color: var(--muted-foreground);
		white-space: nowrap;
	}

	.resume-stats {
		display: flex;
		gap: 0.4rem;
	}

	.resume-stat {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 0.14rem;
		min-width: 3.45rem;
		padding: 0.38rem 0.5rem;
		border-radius: 0.6rem;
		border: 1px solid rgba(148, 163, 184, 0.16);
		background: rgba(3, 8, 18, 0.5);
	}

	.resume-stat-label {
		font-family: var(--font-mono);
		font-size: 0.42rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}

	.resume-stat-value {
		font-family: var(--font-mono);
		font-size: 0.86rem;
		font-weight: 800;
		line-height: 1;
		color: var(--primary);
	}

	.resume-stat-value--status {
		font-size: 0.54rem;
		letter-spacing: 0.06em;
		color: #6ee7b7;
	}

	.resume-roster {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.42rem;
	}

	.resume-pilot {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.52rem 0.65rem;
		border-radius: 0.72rem;
		border: 1px solid rgba(148, 163, 184, 0.14);
		background: rgba(4, 9, 20, 0.52);
	}

	.resume-pilot--active {
		border-color: rgba(34, 211, 238, 0.42);
		background: linear-gradient(110deg, rgba(34, 211, 238, 0.12), rgba(5, 11, 24, 0.56) 60%);
		box-shadow: inset 0 0 22px rgba(34, 211, 238, 0.06);
	}

	.resume-pilot--out {
		opacity: 0.62;
		border-color: rgba(251, 113, 133, 0.18);
	}

	.resume-token {
		display: block;
		flex: none;
		width: 1.85rem;
		height: 1.85rem;
		font-size: 0.78rem;
	}

	.resume-pilot-copy {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		min-width: 0;
		flex: 1;
	}

	.resume-pilot-name {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.8rem;
		font-weight: 800;
		color: var(--foreground);
		line-height: 1.15;
		min-width: 0;
	}

	.resume-turn-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		padding: 0.12rem 0.32rem;
		border-radius: 999px;
		border: 1px solid rgba(52, 211, 153, 0.4);
		background: rgba(52, 211, 153, 0.12);
		font-family: var(--font-mono);
		font-size: 0.42rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		color: #6ee7b7;
		white-space: nowrap;
	}

	.resume-pilot-detail {
		display: inline-flex;
		align-items: center;
		gap: 0.28rem;
		font-family: var(--font-mono);
		font-size: 0.54rem;
		color: var(--muted-foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.resume-sep {
		opacity: 0.6;
	}

	.resume-pilot-numbers {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.1rem;
		flex: none;
	}

	.resume-credits {
		display: inline-flex;
		align-items: center;
		gap: 0.26rem;
		font-family: var(--font-mono);
		font-size: 0.72rem;
		font-weight: 800;
		color: #6ee7b7;
	}

	.resume-worth {
		font-family: var(--font-mono);
		font-size: 0.44rem;
		font-weight: 600;
		letter-spacing: 0.05em;
		color: var(--muted-foreground);
	}

	.resume-last-event {
		display: flex;
		flex-direction: column;
		gap: 0.28rem;
		padding: 0.6rem 0.75rem;
		border-radius: 0.7rem;
		border: 1px solid rgba(148, 163, 184, 0.14);
		background: rgba(3, 8, 18, 0.44);
	}

	.resume-last-label {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-family: var(--font-mono);
		font-size: 0.44rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
	}

	.resume-last-event p {
		margin: 0;
		font-size: 0.72rem;
		font-weight: 600;
		line-height: 1.4;
		color: color-mix(in oklab, var(--foreground) 84%, var(--muted-foreground));
	}

	.resume-modifiers {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.34rem;
	}

	.resume-modifiers-label {
		font-family: var(--font-mono);
		font-size: 0.46rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}

	.resume-modifier-chip {
		padding: 0.18rem 0.42rem;
		border-radius: 0.34rem;
		border: 1px solid rgba(251, 191, 36, 0.34);
		background: rgba(251, 191, 36, 0.08);
		font-family: var(--font-mono);
		font-size: 0.48rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		color: #fde68a;
	}

	.resume-actions {
		display: flex;
		flex-direction: column-reverse;
		gap: 0.55rem;
		padding-top: 0.2rem;
	}

	:global(.resume-btn) {
		height: 2.75rem;
		border-radius: 0.8rem;
		font-size: 0.82rem;
		font-weight: 800;
	}

	:global(.resume-btn--primary) {
		background: linear-gradient(110deg, oklch(0.84 0.14 190), oklch(0.73 0.17 255));
		color: #04131f;
		box-shadow:
			0 12px 30px -14px rgba(34, 211, 238, 0.75),
			inset 0 1px 0 rgba(255, 255, 255, 0.45);
	}

	:global(.resume-btn--primary:hover) {
		background: linear-gradient(110deg, oklch(0.88 0.14 190), oklch(0.77 0.17 255));
	}

	:global(.resume-btn--ghost) {
		border-color: rgba(148, 163, 184, 0.24);
		background: rgba(8, 15, 30, 0.5);
		color: var(--muted-foreground);
	}

	:global(.resume-btn--ghost:hover) {
		border-color: rgba(251, 113, 133, 0.34);
		background: rgba(251, 113, 133, 0.08);
		color: #fecdd3;
	}

	:global(.resume-btn:focus-visible) {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}

	.resume-note {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.34rem;
		margin: 0;
		font-family: var(--font-mono);
		font-size: 0.48rem;
		font-weight: 600;
		letter-spacing: 0.03em;
		color: var(--muted-foreground);
		text-align: center;
	}

	@media (min-width: 620px) {
		.resume-actions {
			flex-direction: row;
			justify-content: flex-end;
		}
		:global(.resume-btn--primary) {
			min-width: 12rem;
		}
	}

	@media (max-width: 560px) {
		.resume-head {
			flex-direction: column;
		}
		.resume-stamp {
			align-items: flex-start;
		}
		.resume-worth {
			display: none;
		}
	}
</style>

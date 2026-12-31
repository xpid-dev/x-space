<script lang="ts">
	import { PLAYER_LIVERIES } from "$lib/components/board/art";
	import FleetToken from "$lib/components/board/FleetToken.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import { ScrollArea } from "$lib/components/ui/scroll-area";
	import { burnFuel, endTurn, gameStore, resetToSetup, roll } from "$lib/stores/game.svelte";
	import { formatCredits, pad2 } from "$lib/utils";
	import DiceTray from "./DiceTray.svelte";

	const game = $derived(gameStore.game);
	const fleet = $derived(game?.players ?? []);
	const active = $derived(game ? game.players[game.currentPlayerIndex] : undefined);
	const settling = $derived(gameStore.settling);
	const phase = $derived(game?.phase ?? "roll");
	const canRoll = $derived(phase === "roll" && !settling);
	const trapped = $derived(active?.inBlackHole ?? false);

	let sentinelEl = $state<HTMLElement | null>(null);

	// Keep the dispatch log pinned to the latest transmission.
	$effect(() => {
		const count = gameStore.log.length;
		if (count === 0) return;
		sentinelEl?.scrollIntoView({ block: "nearest" });
	});

	function liveryFor(playerId: number): string {
		return PLAYER_LIVERIES[playerId] ?? "var(--signal-ion)";
	}

	function hint(): string {
		if (settling) return "Telemetry in flight…";
		if (trapped && phase === "roll") return "Event Horizon lock — roll doubles or burn fuel";
		if (phase === "resolved") return "Sector resolved — end turn to hand off";
		return active ? `${active.name}, you have the con — roll dice` : "";
	}
</script>

<Card class="deck-card flex h-full flex-col gap-2 overflow-hidden p-2.5 md:p-3">
	<header class="flex flex-none items-center justify-between gap-2">
		<div>
			<p class="deck-kicker">COMMAND DECK</p>
			<h2 class="deck-turn" data-testid="turn-counter">TURN {pad2((game?.turnCount ?? 0) + 1)}</h2>
		</div>
		<Button
			variant="ghost"
			size="sm"
			class="h-12 px-3 text-[10px] tracking-[0.14em] text-muted-foreground"
			onclick={resetToSetup}
		>
			NEW MISSION
		</Button>
	</header>

	<section class="commander-row flex flex-none items-center gap-2" aria-label="Active commander">
		{#if active}
			<span class="commander-token flex-none">
				<FleetToken hullClass={active.hullClass} livery={liveryFor(active.id)} label={active.name} />
			</span>
			<div class="min-w-0 flex-1">
				<p class="commander-name truncate" data-testid="active-name">{active.name}</p>
				<p class="commander-credits" data-testid="active-credits">
					{formatCredits(active.credits)} CR
				</p>
			</div>
			{#if trapped}
				<Badge variant="destructive" class="flex-none" data-testid="trap-badge">
					EVENT HORIZON {active.blackHoleTurns}/3
				</Badge>
			{/if}
		{/if}
	</section>

	<section class="standings flex flex-none flex-wrap gap-1" aria-label="Fleet standings">
		{#each fleet as player (player.id)}
			<div
				class="standing-chip"
				class:standing-active={player.id === active?.id}
				data-standing={player.id}
			>
				<span class="standing-token">
					<FleetToken
						hullClass={player.hullClass}
						livery={liveryFor(player.id)}
						label={`${player.name} standings`}
					/>
				</span>
				<span class="standing-name">{player.name}</span>
				<span class="standing-sec" data-testid={`standing-pos-${player.id}`}>
					SEC {pad2(player.pos)}
				</span>
				<span class="standing-cr">{formatCredits(player.credits)} CR</span>
				{#if player.inBlackHole}
					<span class="standing-trap">TRAP</span>
				{/if}
			</div>
		{/each}
	</section>

	<div class="flex-none">
		<DiceTray />
	</div>

	<section class="cta-zone flex flex-none flex-col gap-1.5">
		{#if trapped && phase === "roll"}
			<div class="flex gap-1.5">
				<Button
					class="h-12 flex-1 text-sm font-semibold tracking-[0.08em]"
					disabled={!canRoll}
					onclick={roll}
					data-testid="roll-for-doubles"
				>
					ROLL FOR DOUBLES
				</Button>
				<Button
					variant="secondary"
					class="h-12 flex-1 border border-border-strong text-sm font-semibold tracking-[0.08em]"
					disabled={!canRoll}
					onclick={burnFuel}
					data-testid="burn-fuel"
				>
					BURN 50 CR FUEL
				</Button>
			</div>
		{:else if phase === "resolved"}
			<Button
				class="h-12 w-full text-sm font-semibold tracking-[0.08em]"
				disabled={settling}
				onclick={endTurn}
				data-testid="end-turn"
			>
				END TURN
			</Button>
		{:else}
			<Button
				class="h-12 w-full text-sm font-semibold tracking-[0.08em]"
				disabled={!canRoll}
				onclick={roll}
				data-testid="roll-dice"
			>
				ROLL DICE
			</Button>
		{/if}
		<p class="deck-hint" data-testid="deck-hint">{hint()}</p>
	</section>

	<ScrollArea class="log-area min-h-16 flex-1 rounded-md border border-border bg-muted/40">
		<ul class="log-list" data-testid="dispatch-log">
			{#each gameStore.log as line, index (index)}
				<li class="log-line" class:log-line-latest={index === gameStore.log.length - 1}>
					{line}
				</li>
			{/each}
			<li bind:this={sentinelEl} aria-hidden="true"></li>
		</ul>
	</ScrollArea>
</Card>

<style>
	/* Applied to the shadcn Card root (child component element). */
	:global(.deck-card) {
		border-color: var(--border-strong);
		background:
			radial-gradient(140% 90% at 50% -10%, rgba(75, 225, 255, 0.05), transparent 55%),
			var(--card);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 10px 30px rgba(0, 0, 0, 0.55);
	}

	.deck-kicker {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.22em;
		color: var(--micro-foreground);
	}

	.deck-turn {
		font-family: var(--font-mono);
		font-size: 14px;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.1em;
		color: var(--foreground);
	}

	.commander-token {
		width: 30px;
		height: 30px;
		filter: drop-shadow(0 0 6px color-mix(in srgb, var(--signal-ion) 35%, transparent));
	}

	.commander-name {
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.06em;
		color: var(--signal-ion);
	}

	.commander-credits {
		font-family: var(--font-mono);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
	}

	.standing-chip {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 3px 6px;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: color-mix(in srgb, var(--surface-elevated) 70%, transparent);
	}

	.standing-active {
		border-color: color-mix(in srgb, var(--signal-ion) 60%, transparent);
		background: color-mix(in srgb, var(--signal-ion) 9%, transparent);
		box-shadow: 0 0 8px color-mix(in srgb, var(--signal-ion) 25%, transparent);
	}

	.standing-token {
		width: 14px;
		height: 14px;
		flex: none;
	}

	.standing-name,
	.standing-sec,
	.standing-cr {
		font-family: var(--font-mono);
		font-size: 9px;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.06em;
		white-space: nowrap;
	}

	.standing-name {
		color: var(--foreground);
	}

	.standing-sec,
	.standing-cr {
		color: var(--muted-foreground);
	}

	.standing-trap {
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.1em;
		color: var(--signal-crimson);
		border: 1px solid color-mix(in srgb, var(--signal-crimson) 55%, transparent);
		border-radius: 2px;
		padding: 0 3px;
	}

	.deck-hint {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.08em;
		text-align: center;
		color: var(--micro-foreground);
		min-height: 12px;
	}

	/* Applied to the bits-ui ScrollArea root (child component element). */
	:global(.log-area) {
		scrollbar-width: thin;
		scrollbar-color: var(--border-strong) transparent;
	}

	.log-list {
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: 6px 8px;
	}

	.log-line {
		font-family: var(--font-mono);
		font-size: 9.5px;
		line-height: 1.35;
		letter-spacing: 0.04em;
		color: var(--muted-foreground);
	}

	.log-line-latest {
		color: var(--foreground);
	}
</style>
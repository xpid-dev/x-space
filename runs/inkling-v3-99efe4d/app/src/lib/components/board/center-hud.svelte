<script lang="ts">
	import { Dices, Eclipse, Flag, Fuel, Crown, ShieldCheck } from "@lucide/svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent } from "$lib/components/ui/card";
	import { ScrollArea } from "$lib/components/ui/scroll-area";
	import { FUEL_COST } from "$lib/engine/game";
	import { PLAYER_COLORS } from "./geometry";
	import { getShipIcon } from "$lib/components/player-meta";
	import { gameStore } from "$lib/stores/game.svelte";
	import { sfxDice } from "$lib/audio/sfx";
	import DiceDie from "./dice-die.svelte";

	let { settling, controlsLocked = false }: { settling: boolean; controlsLocked?: boolean } = $props();

	const gameState = $derived(gameStore.state);
	const player = $derived(gameState ? gameState.players[gameState.currentPlayerIndex] : null);
	const color = $derived(
		player ? (gameStore.playerColors[player.id] ?? PLAYER_COLORS[player.id % 4] ?? "#22d3ee") : "#22d3ee",
	);
	const icon = $derived(player ? (gameStore.playerIcons[player.id] ?? "Rocket") : "Rocket");
	const Icon = $derived(getShipIcon(icon));
	const round = $derived(gameState?.round ?? 1);
	const winner = $derived(gameState?.winnerIndex ?? null);
	const canRoll = $derived(!settling && !controlsLocked && !!player && player.bankrupt !== true && winner === null);
	const canEndTurn = $derived(!controlsLocked && !!player && player.bankrupt !== true && winner === null);
	const trapped = $derived(!!player?.inBlackHole);
	const affordable = $derived(player ? player.credits >= FUEL_COST : false);
	const thrusters = $derived(player?.escapeThrusters ?? 0);
	const canUseThrusters = $derived(
		trapped && thrusters > 0 && !controlsLocked && !!player && !player.bankrupt && winner === null,
	);
	const logEntries = $derived(gameState?.log ?? []);
	let logRoot: HTMLElement | null = $state(null);

	// Keep the activity log pinned to the latest entry (no smooth scrolling).
	$effect(() => {
		void logEntries.length;
		const viewport = logRoot?.querySelector<HTMLElement>("[data-scroll-area-viewport]");
		if (viewport) viewport.scrollTop = viewport.scrollHeight;
	});
</script>

{#if player && gameState}
	<Card class="hud" data-testid="hud">
		<CardContent class="hud-body">
			<div class="hud-turn">
				<div class="hud-player">
					<span class="hud-dot" style="--player-color: {color};" aria-hidden="true">
						<Icon size={12} strokeWidth={2.4} />
					</span>
					<div class="hud-player-text">
						<p class="hud-player-label">{player.inBlackHole ? "In the Event Horizon" : winner === player.id ? "Match winner" : `Your turn · Round ${round}`}</p>
						<p class="hud-player-name" data-testid="hud-player">{player.name}</p>
					</div>
				</div>
				<div class="hud-credits" data-testid="hud-credits">{player.credits} <small>CR</small></div>
			</div>

			{#if winner === player.id}
				<Badge variant="outline" class="hud-trapped-chip hud-winner-chip" data-testid="winner-chip">
					<Crown size={13} strokeWidth={2.2} aria-hidden="true" />
					<span>Champion — match won</span>
				</Badge>
			{:else if trapped}
				<Badge variant="outline" class="hud-trapped-chip" data-testid="trapped-chip">
					<Eclipse size={13} strokeWidth={2.2} aria-hidden="true" />
					<span>Black Hole — turn {player.blackHoleTurns + 1} survived</span>
				</Badge>
			{:else if player.bankrupt}
				<Badge variant="outline" class="hud-trapped-chip hud-bankrupt-chip" data-testid="bankrupt-chip">
					<span>Bankrupt — skipped</span>
				</Badge>
			{/if}

			<div class="hud-dice-row" data-testid="dice-display">
				<DiceDie value={gameState.dice?.first ?? 0} />
				<DiceDie value={gameState.dice?.second ?? 0} />
				{#if gameState.dice}
					<span class="hud-total">{gameState.dice.total}</span>
				{:else}
					<span class="hud-total">—</span>
				{/if}
			</div>

			<div class="hud-actions">
				<Button
					variant="default"
					size="lg"
					class="hud-action-btn hud-action-primary"
					data-testid="roll-button"
					disabled={!canRoll}
					onclick={() => {
						sfxDice();
						gameStore.roll();
					}}
				>
					<Dices size={16} strokeWidth={2.4} aria-hidden="true" />
					<span>Roll</span>
				</Button>
				<Button
					variant="secondary"
					size="lg"
					class="hud-action-btn hud-action-secondary"
					data-testid="end-turn-button"
					disabled={!canEndTurn}
					onclick={() => gameStore.endTurn()}
				>
					<Flag size={14} strokeWidth={2.4} aria-hidden="true" />
					<span>End turn</span>
				</Button>
				{#if trapped && affordable && !controlsLocked && !player.bankrupt && winner === null}
					<Button
						variant="secondary"
						size="lg"
						class="hud-action-btn hud-action-fuel"
						data-testid="fuel-button"
						onclick={() => gameStore.payFuel()}
					>
						<Fuel size={14} strokeWidth={2.4} aria-hidden="true" />
						<span>Pay fuel · {FUEL_COST} CR</span>
					</Button>
				{/if}
				{#if canUseThrusters}
					<Button
						variant="secondary"
						size="lg"
						class="hud-action-btn hud-action-thrusters"
						data-testid="thrusters-button"
						title="Escape for free — {thrusters} card held"
						onclick={() => gameStore.useEscapeThrusters()}
					>
						<ShieldCheck size={15} strokeWidth={2.2} aria-hidden="true" />
						<span>Escape Thrusters · {thrusters} left</span>
					</Button>
				{/if}
			</div>

			<ScrollArea class="hud-log" data-testid="hud-log" bind:ref={logRoot}>
				{#each logEntries as entry (entry.id)}
					<p class="hud-log-entry">{entry.text}</p>
				{/each}
			</ScrollArea>
		</CardContent>
	</Card>
{/if}

<script lang="ts">
	import HullSvg from "$lib/components/board/HullSvg.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card";
	import { gameStore } from "$lib/stores/game.svelte";
	import { cn } from "$lib/utils";
	import DiceTray from "./DiceTray.svelte";
	import FleetStandings from "./FleetStandings.svelte";

	/**
	 * Center Command Deck: active commander status, fleet standings,
	 * recessed 3D dice tray, primary Ion Cyan action CTA, and the
	 * Mission Dispatch Log.
	 */
	let { docked = false }: { docked?: boolean } = $props();

	const game = $derived(gameStore.game);
	const active = $derived(game?.players[game.currentPlayerIndex] ?? null);
	const busy = gameStore.busy;
</script>

<Card
	class={cn(
		"deck relative rounded-xl border-border-strong bg-card/95 shadow-[0_18px_50px_rgba(0,0,0,0.6)] backdrop-blur-sm",
		docked ? "p-2" : "p-3",
	)}
	aria-label="Command Deck"
	data-deck
>
	<span class="hud-corner hud-corner-tl" aria-hidden="true"></span>
	<span class="hud-corner hud-corner-tr" aria-hidden="true"></span>
	<span class="hud-corner hud-corner-bl" aria-hidden="true"></span>
	<span class="hud-corner hud-corner-br" aria-hidden="true"></span>

	{#if game && active}
		<CardHeader class={cn("space-y-0 p-0", docked ? "pb-1" : "pb-1.5")}>
			<div class="flex items-center justify-between gap-2">
				<CardTitle
					class={cn("font-display font-bold text-foreground", docked ? "text-[11px]" : "text-xs")}
					style="letter-spacing: 0.22em"
				>
					COMMAND DECK
				</CardTitle>
				<span class="font-mono text-[9px] text-micro-foreground" style="letter-spacing: 0.14em">
					ROUND {String(game.round).padStart(2, "0")}
					{#if gameStore.seeded}
						· SEED {String(gameStore.testSeed ?? 0)}
					{/if}
				</span>
			</div>
		</CardHeader>

		<CardContent class={cn("flex flex-col p-0", docked ? "gap-1.5" : "gap-2")}>
			<!-- Active commander status -->
			<div
				class="flex items-center gap-2 rounded-md border border-border bg-surface-elevated/70 px-2 py-1.5"
				style="--livery: {active.livery}"
			>
				<span class={cn("shrink-0", docked ? "size-7" : "size-8")}>
					<HullSvg shipId={active.shipId} livery={active.livery} />
				</span>
				<span class="flex min-w-0 flex-1 flex-col gap-0.5">
					<span class="flex items-baseline gap-1.5">
						<span
							class={cn("truncate font-display font-bold uppercase", docked ? "text-[11px]" : "text-xs")}
							style="letter-spacing: 0.1em; color: {active.livery}"
							data-active-commander={active.id}
						>
							{active.name}
						</span>
						<span class="font-mono text-[8px] text-micro-foreground" style="letter-spacing: 0.12em">
							SEC {String(gameStore.display[game.currentPlayerIndex] ?? 0).padStart(2, "0")}
						</span>
					</span>
					{#if active.inBlackHole}
						<span
							class="font-mono text-[8px] leading-tight text-signal-crimson"
							style="letter-spacing: 0.08em"
							data-eh-lock
						>
							EVENT HORIZON LOCK — ROLL DOUBLES OR BURN 50 CR FUEL
						</span>
					{/if}
				</span>
				<span
					class={cn("shrink-0 font-mono font-semibold text-foreground", docked ? "text-xs" : "text-sm")}
					style="font-variant-numeric: tabular-nums; letter-spacing: 0.06em"
				>
					{active.credits.toLocaleString("en-US")} CR
				</span>
			</div>

			<FleetStandings compact={docked} />

			<DiceTray
				roll={gameStore.dice}
				rolling={gameStore.phase === "dice"}
				tumbleMs={gameStore.tumbleMs}
				nonce={gameStore.rollNonce}
				compact={docked}
			/>

			<!-- Primary action CTA -->
			<div class="flex flex-col gap-1.5">
				{#if !game.rolledThisTurn}
					<Button
						class={cn(
							"w-full font-display font-bold text-primary-foreground",
							docked ? "h-12 text-xs" : "h-12 text-sm",
						)}
						style="letter-spacing: 0.18em; box-shadow: 0 0 18px rgba(75, 225, 255, 0.35)"
						onclick={() => gameStore.roll()}
						disabled={busy}
						data-cta="roll"
					>
						ROLL DICE
					</Button>
					{#if active.inBlackHole}
						<Button
							variant="outline"
							class={cn("w-full font-display", "h-12 text-[10px]")}
							style="letter-spacing: 0.14em; border-color: color-mix(in srgb, var(--signal-amber) 55%, var(--border)); color: var(--signal-amber)"
							onclick={() => gameStore.burnFuel()}
							disabled={busy}
							data-cta="burn-fuel"
						>
							BURN FUEL · −50 CR
						</Button>
					{/if}
				{:else}
					<Button
						class={cn(
							"w-full font-display font-bold",
							docked ? "h-12 text-xs" : "h-12 text-sm",
						)}
						style="letter-spacing: 0.18em"
						onclick={() => gameStore.endTurnAction()}
						disabled={busy}
						data-cta="end-turn"
					>
						END TURN
					</Button>
				{/if}
			</div>

			<!-- Mission Dispatch Log (natively scrollable + keyboard focusable) -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				class={cn(
					"overflow-y-auto rounded-md border border-border bg-background/70 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
					docked ? "h-14" : "h-20",
				)}
				tabindex="0"
				role="log"
				aria-label="Mission Dispatch Log"
				data-dispatch-log
			>
				<ul class="flex flex-col gap-0.5 p-1.5">
					{#each gameStore.log as line, lineIndex (`${lineIndex}:${line}`)}
						<li
							class={cn(
								"font-mono leading-snug",
								docked ? "text-[8px]" : "text-[9px]",
								lineIndex === 0 ? "text-signal-ion" : "text-muted-foreground",
							)}
							style="letter-spacing: 0.04em"
						>
							{line}
						</li>
					{/each}
				</ul>
			</div>

			<div class="flex items-center justify-between">
				<Badge variant="outline" class="border-border bg-transparent font-mono text-[8px] text-micro-foreground" style="letter-spacing: 0.12em">
					HOTSEAT · 28-SECTOR RING
				</Badge>
				<Button
					variant="ghost"
					size="sm"
					class={cn("font-display text-[10px] text-muted-foreground", docked ? "h-12" : "h-8")}
					style="letter-spacing: 0.14em"
					onclick={() => gameStore.newGame()}
					data-cta="new-game"
				>
					NEW GAME
				</Button>
			</div>
		</CardContent>
	{/if}
</Card>

<style>
	.hud-corner {
		position: absolute;
		width: 12px;
		height: 12px;
		opacity: 0.75;
		pointer-events: none;
	}
	.hud-corner-tl {
		top: -1px;
		left: -1px;
		border-top: 2px solid var(--signal-ion);
		border-left: 2px solid var(--signal-ion);
		border-top-left-radius: 4px;
	}
	.hud-corner-tr {
		top: -1px;
		right: -1px;
		border-top: 2px solid var(--signal-ion);
		border-right: 2px solid var(--signal-ion);
		border-top-right-radius: 4px;
	}
	.hud-corner-bl {
		bottom: -1px;
		left: -1px;
		border-bottom: 2px solid var(--signal-ion);
		border-left: 2px solid var(--signal-ion);
		border-bottom-left-radius: 4px;
	}
	.hud-corner-br {
		bottom: -1px;
		right: -1px;
		border-bottom: 2px solid var(--signal-ion);
		border-right: 2px solid var(--signal-ion);
		border-bottom-right-radius: 4px;
	}
</style>
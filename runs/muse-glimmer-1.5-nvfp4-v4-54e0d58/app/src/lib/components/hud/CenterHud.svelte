<script lang="ts">
	import { ArrowLeftRight, Coins, Dices, Fuel, Hand, HelpCircle, RotateCcw, ScrollText, Volume2, VolumeX } from '@lucide/svelte';
	import { muted } from '$lib/audio/sfx';
	import type { GameState } from '$lib/engine/types';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import GraphicsToggle from '$lib/components/graphics/GraphicsToggle.svelte';
	import AiSpeedToggle from './AiSpeedToggle.svelte';
	import { AI_PROFILES } from '$lib/engine/ai';

	interface Props {
		game: GameState;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onUseThrusters: () => void;
		onHelp: () => void;
		onOpenTrade?: () => void;
		isAiTurn?: boolean;
	}

	let { game, onRoll, onEndTurn, onPayEscape, onUseThrusters, onHelp, onOpenTrade, isAiTurn = false }: Props = $props();

	let active = $derived(game.players[game.currentPlayerIndex]);
	let auctionBidder = $derived(
		game.pendingAction?.type === 'auction'
			? game.players.find((p) => p.id === (game.pendingAction as Extract<typeof game.pendingAction, { type: 'auction' }>).currentBidderId)
			: undefined,
	);

	let heldThrusters = $derived(
		(active?.id !== undefined ? (game.heldCards[active.id] ?? []) : []).filter((id) =>
			id.endsWith(':escape-thrusters') || id.endsWith(':emergency-thrusters'),
		).length,
	);
	let blocked = $derived(game.pendingAction !== null || game.pendingTrade !== null || game.winnerId !== null || isAiTurn);
	let canPay = $derived(active?.inBlackHole && active.credits >= 50 && !blocked);
	let status = $derived(
		isAiTurn
			? `AI Pilot ${active?.name ?? ''} is thinking…`
			: game.winnerId !== null
			? 'The galaxy has a winner. Start a new game when ready.'
			: auctionBidder
				? `Orbital auction: ${auctionBidder.name} is bidding…`
				: game.pendingTrade
					? 'A trade offer awaits a decision.'
					: game.pendingAction
						? 'A decision is pending — resolve the dialog to continue.'
				: active?.inBlackHole
					? 'Trapped in the Black Hole — roll doubles, pay 50 fuel, or survive 3 attempts.'
					: game.hasRolled
						? 'Rolled. End the turn when ready.'
						: 'Roll the dice to warp forward.',
	);

	// Keep the newest log entry in view without a blind scroll on mount.
	// Scoped to this HUD's own subtree via bind:this, never a global query.
	let logRoot: HTMLDivElement | undefined = $state();
	$effect(() => {
		const latest = game.log.at(-1)?.seq;
		if (latest === undefined || !logRoot) return;
		const vp = logRoot.querySelector<HTMLElement>('[data-scroll-area-viewport]');
		if (vp) vp.scrollTop = vp.scrollHeight;
	});
</script>

<Card class="flex h-full min-h-0 flex-col border-cyan-300/20 bg-slate-950/80 backdrop-blur">
	<CardContent class="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-3 text-center sm:gap-3 sm:p-5">
		<p class="text-[10px] font-semibold tracking-[0.3em] text-cyan-300/80 uppercase sm:text-xs">Mission Control</p>
		{#if active}
			<div class="flex flex-wrap items-center justify-center gap-2">
				<Badge style="background-color: {active.color}; color: #020617">{active.name}</Badge>
				{#if active.controller === 'ai' && active.aiProfile}
					<Badge variant="outline" data-testid="hud-ai-badge">AI Pilot · {AI_PROFILES[active.aiProfile].label}</Badge>
				{/if}
				<Badge variant="outline" data-testid="hud-credits">
					<Coins class="mr-1 h-3 w-3" />{active.credits} Credits
				</Badge>
			</div>
		{/if}
		<div class="flex items-center gap-2" aria-label="Dice result">
			{#each game.lastRoll ?? [null, null] as die, i (i)}
				<span
					class="flex h-11 w-11 items-center justify-center rounded-lg border border-cyan-300/30 bg-slate-900 text-lg font-bold text-cyan-100 shadow-[0_0_18px_rgba(34,211,238,0.25)] sm:h-12 sm:w-12"
				>
					{die ?? '–'}
				</span>
			{/each}
		</div>
		<p class="max-w-xs text-xs leading-snug text-slate-300 sm:text-sm" data-testid="hud-status">{status}</p>
		<div class="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
			<Button
				class="min-h-11 flex-1 sm:flex-none"
				disabled={!active || game.hasRolled || blocked}
				onclick={onRoll}
				data-testid="roll-dice"
			>
				<Dices class="mr-1 h-4 w-4" /> Roll Dice
			</Button>
			{#if active?.inBlackHole}
				<Button
					class="min-h-11 flex-1 sm:flex-none"
					variant="secondary"
					disabled={!canPay}
					onclick={onPayEscape}
					data-testid="pay-fuel"
				>
					<Fuel class="mr-1 h-4 w-4" /> Pay 50 Fuel
				</Button>
				{#if heldThrusters > 0}
					<Button
						class="min-h-11 flex-1 sm:flex-none"
						variant="secondary"
						disabled={blocked}
						onclick={onUseThrusters}
						data-testid="use-thrusters"
					>
						<Hand class="mr-1 h-4 w-4" /> Use Escape Thrusters ({heldThrusters})
					</Button>
				{/if}
			{/if}
			<Button
				class="min-h-11 flex-1 sm:flex-none"
				variant="secondary"
				disabled={blocked}
				onclick={onOpenTrade}
				data-testid="open-trade"
			>
				<ArrowLeftRight class="mr-1 h-4 w-4" /> Trade
			</Button>
			<Button
				class="min-h-11 flex-1 sm:flex-none"
				variant="outline"
				disabled={blocked}
				onclick={onEndTurn}
				data-testid="end-turn"
			>
				<RotateCcw class="mr-1 h-4 w-4" /> End Turn
			</Button>
		</div>
		<AiSpeedToggle />
		<div class="flex items-center justify-center gap-1">
			<Button variant="ghost" size="sm" class="min-h-11" data-testid="help-from-board" onclick={onHelp}>
				<HelpCircle class="mr-1 h-4 w-4 text-cyan-300" /> Help
			</Button>
			<Button
				variant="ghost"
				size="sm"
				class="min-h-11"
				data-testid="mute-toggle"
				aria-label="{$muted ? 'Unmute' : 'Mute'} sound effects"
				aria-pressed={$muted}
				onclick={() => muted.update((value) => !value)}
			>
				{#if $muted}<VolumeX class="mr-1 h-4 w-4 text-amber-300" /> Muted{:else}<Volume2 class="mr-1 h-4 w-4 text-cyan-300" /> Sound On{/if}
			</Button>
		</div>
		<GraphicsToggle />
		<div class="flex flex-wrap justify-center gap-1.5">
			{#each game.players as player (player.id)}
				<Badge
					variant={player.id === game.currentPlayerIndex ? 'default' : 'secondary'}
					style={player.id === game.currentPlayerIndex ? `background-color: ${player.color}; color: #020617` : ''}
				>
					{player.name}{player.controller === 'ai' ? ' · AI' : ''} · Space {player.position}{player.inBlackHole ? ' · trapped' : ''}{player.bankrupt ? ' · bankrupt' : ''}
				</Badge>
			{/each}
		</div>
		<div bind:this={logRoot} class="flex min-h-0 w-full flex-1 flex-col" data-testid="activity-log">
			<p class="mb-1 flex items-center justify-center gap-1 text-[10px] font-semibold tracking-[0.25em] text-slate-400 uppercase">
				<ScrollText class="h-3 w-3" /> Activity
			</p>
			<ScrollArea class="min-h-0 flex-1 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2 text-left">
				{#if game.log.length === 0}
					<p class="text-xs text-slate-500">No transmissions yet — roll to begin.</p>
				{:else}
					<ul class="flex flex-col gap-1">
						{#each game.log as entry (entry.seq)}
							<li class="text-xs leading-snug text-slate-300" data-testid="log-entry-{entry.seq}">
								<span class="mr-1 text-slate-500">#{entry.seq}</span>{entry.message}
							</li>
						{/each}
					</ul>
				{/if}
			</ScrollArea>
		</div>
	</CardContent>
</Card>

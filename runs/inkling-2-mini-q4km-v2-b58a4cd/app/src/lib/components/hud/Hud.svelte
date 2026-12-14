<script lang="ts">
	import { Card } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import {
		Antenna,
		Coins,
		Dices,
		Eclipse,
		Flag,
		Fuel,
		HandCoins,
		Landmark,
		Orbit,
		Rocket,
		Skull,
		Sparkles,
		TrendingDown,
		Trophy,
		Radio,
		HelpCircle,
		Zap,
	} from '@lucide/svelte';
	import DiceFace from '$lib/components/board/DiceFace.svelte';
	import { shipIcon } from '$lib/ship-icons';
	import { game } from '$lib/stores/game-store.svelte';
	import { getActivePlayer } from '$lib/engine/game';
	import type { LogEntry } from '$lib/engine/types';
	import { playerColor } from '$lib/utils';
	import { cn } from '$lib/utils';

	interface Props {
		disabled: boolean;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onPlayThrusters: () => void;
		onHelp: () => void;
	}

	let { disabled, onRoll, onEndTurn, onPayFuel, onPlayThrusters, onHelp }: Props = $props();

	const gameState = $derived.by(() => game.state);
	const active = $derived(gameState ? getActivePlayer(gameState) : null);
	const activeColor = $derived(active ? playerColor(active.id, active.color) : '#38bdf8');
	const activeIcon = $derived(active ? shipIcon(active.icon) : Rocket);
	const awaiting = $derived(gameState?.awaitingEscape ?? null);
	const lastRoll = $derived(gameState?.lastRoll ?? null);
	const turn = $derived(gameState?.turnNumber ?? 1);
	const log = $derived(gameState?.log ?? []);
	const hasRolled = $derived(gameState?.rolledThisTurn ?? false);
	const dialogOpen = $derived(
		Boolean(
			gameState?.pendingPurchase ||
				gameState?.pendingUpgrade ||
				gameState?.pendingLiquidation ||
				gameState?.pendingCard ||
				gameState?.pendingTakeover,
		),
	);
	const victory = $derived(gameState?.victory ?? null);

	const diceTotal = $derived(lastRoll ? lastRoll.die1 + lastRoll.die2 : null);

	const kindIcon = (kind: LogEntry['kind']) => {
		switch (kind) {
			case 'roll': return Dices;
			case 'move': return Rocket;
			case 'grant': return Coins;
			case 'warp': return Orbit;
			case 'trap': return Eclipse;
			case 'escape': return Fuel;
			case 'awaiting-fuel': return Fuel;
			case 'turn': return Flag;
			case 'buy': return HandCoins;
			case 'pass': return Flag;
			case 'rent': return Coins;
			case 'upgrade': return Antenna;
			case 'sell': return TrendingDown;
			case 'mortgage': return Landmark;
			case 'bankrupt': return Skull;
			case 'victory': return Trophy;
		}
	};

	const kindClass = (kind: LogEntry['kind']) => {
		switch (kind) {
			case 'grant': return 'text-emerald-300';
			case 'warp': return 'text-violet-300';
			case 'trap': return 'text-rose-300';
			case 'escape': return 'text-amber-300';
			case 'awaiting-fuel': return 'text-amber-300';
			case 'turn': return 'text-cyan-200';
			case 'buy': return 'text-emerald-300';
			case 'pass': return 'text-slate-300';
			case 'rent': return 'text-amber-200';
			case 'upgrade': return 'text-sky-300';
			case 'sell': return 'text-amber-300';
			case 'mortgage': return 'text-slate-300';
			case 'bankrupt': return 'text-rose-300';
			case 'victory': return 'text-yellow-300';
			default: return 'text-slate-200';
		}
	};

	const rollDisabled = $derived(disabled || hasRolled || Boolean(victory) || Boolean(awaiting));

	// Auto-scroll the mission log to the newest entry.
	let logAreaEl = $state<HTMLDivElement | null>(null);
	$effect(() => {
		const count = log.length;
		if (count === 0) return;
		const viewport = logAreaEl?.querySelector('[data-scroll-area-viewport]');
		if (viewport) viewport.scrollTop = viewport.scrollHeight;
	});
</script>

{#if gameState && active}
	<Card class="hud-shell hud-glow">
		<div class="hud-inner">
			<!-- Active player row -->
			<div class="active-row">
				<div class="avatar" style="--avatar-color: {activeColor}; --pulse-color: {activeColor}">
					<activeIcon class="size-5" style="color: {activeColor}; transform: rotate(38deg)" aria-hidden="true"></activeIcon>
				</div>
				<div class="active-meta">
					<div class="active-name">{active.name}</div>
					<div class="active-sub">
						{#if active.inBlackHole}
							<span class="trap-badge"><Eclipse class="size-3" /> In Black Hole</span>
						{:else if victory}
							<span class="turn-badge"><Trophy class="size-3" aria-hidden="true" /> Match Over</span>
						{:else}
							<span class="turn-badge">Active · Turn {turn}</span>
						{/if}
					</div>
				</div>
				<div class="credits">
					<span class="credits-value">{active.credits.toLocaleString()}</span>
					<span class="credits-label">Cr</span>
					{#if (active.keepCards?.length ?? 0) > 0}
						<span class="keep-chip" title="Cards kept — can be played as an escape">
							<Zap class="size-3" aria-hidden="true" />
							{active.keepCards.length}
						</span>
					{/if}
				</div>
			</div>

			<!-- Dice row -->
			<div class="dice-row">
				{#if lastRoll}
					<div class="dice-flex">
						<DiceFace value={lastRoll.die1} tumbleKey={game.diceId} size={40} />
						<DiceFace value={lastRoll.die2} tumbleKey={game.diceId} size={40} />
						<span class="dice-total">{diceTotal}</span>
					</div>
				{:else}
					<div class="dice-placeholder">
						<Sparkles class="size-5" aria-hidden="true" />
						<span>Roll the dice to begin</span>
					</div>
				{/if}
			</div>

			<!-- Actions -->
			<div class="actions">
				{#if awaiting}
					<Button
						class="flex-1 justify-center h-10 text-xs font-extrabold uppercase tracking-widest"
						onclick={onPayFuel}
						disabled={disabled || !awaiting.canAfford}
					>
						<Fuel class="size-4" aria-hidden="true" />
						Pay Fuel ({awaiting.fuelCost} Cr)
					</Button>
					{#if awaiting.canPlayThrusters}
						<Button variant="secondary" size="sm" onclick={onPlayThrusters} disabled={disabled}>
							<Zap class="size-4" aria-hidden="true" />
							Escape Thrusters
						</Button>
					{/if}
					<Button variant="ghost" size="sm" onclick={onEndTurn} disabled={disabled}>
						Stay Trapped
					</Button>
				{:else}
					<Button
						class="flex-1 justify-center h-12 text-sm font-extrabold uppercase tracking-[0.18em]"
						onclick={onRoll}
						disabled={rollDisabled}
						aria-label="Roll dice"
					>
						<Dices class="size-4" aria-hidden="true" />
						Roll Dice
					</Button>
					<Button variant="outline" size="sm" onclick={onEndTurn} disabled={disabled || dialogOpen || Boolean(victory)}>
						End Turn
					</Button>
				{/if}
			</div>

			<!-- Action log -->
			<div class="log-wrap">
				<div class="log-title">
					<Radio class="size-3" aria-hidden="true" />
					Mission Log
					<span class="log-trail" aria-hidden="true"></span>
					<button
						type="button"
						class="help-button"
						onclick={onHelp}
						aria-label="Open the how-to-play guide"
						title="How to Play"
					>
						<HelpCircle class="size-3.5" aria-hidden="true" />
					</button>
				</div>
				<ScrollArea class="log-area" bind:ref={logAreaEl}>
					<ul class="log-list">
						{#each log as entry (entry.id)}
							{@const Icon = kindIcon(entry.kind)}
							<li class="log-entry">
								<Icon class={cn('size-3.5 shrink-0', kindClass(entry.kind))} aria-hidden="true" />
								<span class="log-message">{entry.message}</span>
							</li>
						{/each}
						<li class="log-entry log-cursor-row" aria-hidden="true">
							<span class="log-cursor">▍</span>
						</li>
					</ul>
				</ScrollArea>
			</div>
		</div>
	</Card>
{/if}

<style>
	.hud-inner {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		padding: clamp(10px, 1.7cqw, 22px);
		gap: clamp(7px, 1.15cqw, 14px);
		justify-content: flex-start;
		position: relative;
		z-index: 1;
	}
	.active-row {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 0;
	}
	.avatar {
		width: clamp(34px, 4.6cqw, 48px);
		height: clamp(34px, 4.6cqw, 48px);
		border-radius: 999px;
		display: grid;
		place-items: center;
		background: radial-gradient(circle at 34% 30%, #1a2338, #0a0f1d 72%);
		border: 2px solid var(--avatar-color);
		box-shadow: 0 0 12px color-mix(in srgb, var(--avatar-color) 45%, transparent);
		flex-shrink: 0;
		animation: pulse-ring 2.2s ease-in-out infinite;
	}
	.active-meta {
		min-width: 0;
		flex: 1;
	}
	.active-name {
		font-weight: 800;
		font-size: clamp(14px, 2cqw, 22px);
		letter-spacing: 0.01em;
		line-height: 1.1;
		color: #f2f5fb;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.active-sub {
		margin-top: 2px;
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
	}
	.turn-badge,
	.trap-badge {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: clamp(8px, 1.1cqw, 11px);
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: #7ee7f9;
	}
	.trap-badge { color: #fda4af; }
	.credits {
		text-align: right;
		flex-shrink: 0;
		display: flex;
		align-items: baseline;
		gap: 4px;
		flex-wrap: wrap;
		justify-content: flex-end;
	}
	.keep-chip {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		margin-left: 4px;
		padding: 2px 7px;
		border-radius: 999px;
		font-size: 10px;
		font-weight: 800;
		letter-spacing: 0.06em;
		color: #7ee7f9;
		border: 1px solid rgba(125, 231, 249, 0.4);
		background: rgba(125, 231, 249, 0.1);
	}
	.credits-value {
		font-size: clamp(15px, 2.2cqw, 24px);
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		color: #fde68a;
		text-shadow: 0 0 18px rgba(253, 230, 138, 0.28);
	}
	.credits-label {
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: #b6a468;
	}
	.dice-row {
		display: flex;
		justify-content: center;
		min-height: 0;
	}
	.dice-flex {
		display: flex;
		align-items: center;
		gap: clamp(6px, 1cqw, 12px);
	}
	.dice-total {
		font-size: clamp(18px, 2.8cqw, 32px);
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		color: #e9ecf6;
		letter-spacing: -0.02em;
		text-shadow: 0 0 22px rgba(56, 189, 248, 0.35);
	}
	.dice-placeholder {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: clamp(11px, 1.5cqw, 15px);
		font-weight: 600;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: #67e0ee;
		padding: 6px 10px;
	}
	.actions {
		display: flex;
		gap: 8px;
		align-items: stretch;
	}
	.log-wrap {
		min-height: 0;
		flex: 1 1 auto;
		display: flex;
		flex-direction: column;
		background: linear-gradient(180deg, rgba(14, 22, 40, 0.42), rgba(8, 12, 24, 0.42));
		border: 1px solid oklch(0.28 0.045 258);
		border-radius: 10px;
		padding: 6px 8px;
		gap: 4px;
	}
	.help-button {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		border-radius: 999px;
		border: 1px solid rgba(125, 211, 252, 0.35);
		background: rgba(9, 14, 26, 0.65);
		color: #9fd8ee;
		cursor: pointer;
		transition: color 150ms ease, border-color 150ms ease, transform 150ms ease;
	}
	.help-button:hover {
		color: #d9f5ff;
		border-color: rgba(125, 211, 252, 0.65);
		transform: translateY(-1px);
	}
	.log-title {
		display: flex;
		align-items: center;
		gap: 7px;
		font-size: 9px;
		font-weight: 800;
		letter-spacing: 0.24em;
		text-transform: uppercase;
		color: #6fa6c4;
		padding: 1px 2px;
	}
	.log-trail {
		flex: 1;
		height: 1px;
		background: linear-gradient(90deg, rgba(111, 166, 196, 0.5), transparent);
	}
	.log-list {
		list-style: none;
		width: 100%;
		margin: 0;
		padding: 2px 2px 6px 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	.log-entry {
		display: flex;
		align-items: flex-start;
		gap: 6px;
		padding: 2.5px 0;
		font-size: clamp(9px, 1.2cqw, 12px);
		line-height: 1.3;
		color: #b8c1d6;
	}
	.log-message {
		color: #b8c1d6;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.log-cursor-row {
		color: #67e0ee;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 13px;
		padding: 0 2px 0;
	}
	.log-cursor {
		animation: blink-cursor 1.1s steps(2, start) infinite;
	}
</style>

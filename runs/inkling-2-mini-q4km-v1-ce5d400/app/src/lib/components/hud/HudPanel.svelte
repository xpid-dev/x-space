<script lang="ts">
	import ShipIcon from '$lib/components/ShipIcon.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import { FUEL_COST, getActivePlayer } from '$lib/engine/game';
	import type { GameState } from '$lib/engine/types';
	import { Rocket, SkipForward, DollarSign, Eclipse, Repeat, Activity, ShieldCheck } from '@lucide/svelte';
	import type { Snippet } from 'svelte';
	import { cn } from '$lib/utils';

	let {
		game,
		disabled = false,
		onRoll,
		onEndTurn,
		onPayFuel,
		onUseEscapeThrusters,
		children,
	}: {
		game: GameState;
		disabled?: boolean;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onUseEscapeThrusters: () => void;
		children?: Snippet;
	} = $props();

	const active = $derived(getActivePlayer(game));
	const trapped = $derived(active.inBlackHole);
	const keptEscapeThrusters = $derived(
		active.keptCards.filter((id) => id === 'subspace.escape-thrusters').length,
	);
	const entries = $derived(game.log.slice(-50));

	let logRef = $state<HTMLDivElement | undefined>(undefined);
	$effect(() => {
		const count = entries.length;
		if (count > 0) {
			const viewport = logRef?.querySelector<HTMLElement>('[data-scroll-area-viewport]');
			if (viewport) viewport.scrollTop = viewport.scrollHeight;
		}
	});
</script>

<Card class="flex h-full w-full flex-col justify-between gap-2 overflow-hidden border-border/60 bg-background/80 p-3 shadow-[0_0_60px_rgba(34,211,238,0.07)] backdrop-blur-sm sm:p-4">
	<!-- Active player strip -->
	<div class="flex items-center justify-between gap-2">
		<div class="flex items-center gap-2">
			<span
				class="flex size-8 items-center justify-center rounded-full text-black/80 ring-2 ring-black/30"
				style={`background-color:${active.color}`}
			>
				<ShipIcon icon={active.icon} class="size-4" aria-hidden="true" />
			</span>
			<div class="min-w-0">
				<p class="truncate text-sm font-bold tracking-wide text-foreground">{active.name}</p>
				<p class="text-[10px] uppercase tracking-widest text-muted-foreground">
					Turn {game.turn}
				</p>
			</div>
		</div>
		<span
			class={cn(
				'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest',
				trapped
					? 'border-fuchsia-400/40 bg-fuchsia-500/10 text-fuchsia-300'
					: 'border-primary/40 bg-primary/10 text-primary',
			)}
		>
			{#if trapped}
				<Eclipse class="size-3" aria-hidden="true" /> trapped
			{:else}
				<Rocket class="size-3" aria-hidden="true" /> flying
			{/if}
		</span>
	</div>

	<!-- Dice -->
	<div class="flex items-center justify-center gap-3 py-1">
		{#each [game.lastRoll?.d1 ?? null, game.lastRoll?.d2 ?? null] as die, i (i)}
			<div
				class={cn(
					'flex size-10 items-center justify-center rounded-lg border text-xl font-bold shadow-inner sm:size-12 sm:text-2xl',
					die !== null
						? 'border-primary/40 bg-secondary text-foreground shadow-[0_0_12px_rgba(34,211,238,0.25)]'
						: 'border-border/50 bg-muted/40 text-muted-foreground/50',
				)}
				data-die={die ?? 'blank'}
			>
				{die ?? '–'}
			</div>
		{/each}
	</div>

	<!-- Status line -->
	<div class="flex items-center justify-center gap-3 text-[11px] font-medium text-muted-foreground">
		<span class="inline-flex items-center gap-1">
			<DollarSign class="size-3 text-primary" aria-hidden="true" />
			{active.credits} CR
		</span>
		<span>Space {active.position}</span>
	</div>

	<!-- Controls -->
	<div class="flex flex-col gap-2">
		{#if keptEscapeThrusters > 0}
			<div
				class="flex items-center gap-1.5 rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-1"
				data-testid="escape-thrusters-chip"
			>
				<ShieldCheck class="size-3.5 text-emerald-300" aria-hidden="true" />
				<span class="text-[10px] font-semibold uppercase tracking-widest text-emerald-200">
					Escape Thrusters ×{keptEscapeThrusters} in hand
				</span>
			</div>
		{/if}
		{#if trapped}
			<div class="flex gap-2">
				<Button
					type="button"
					variant="destructive"
					class="h-9 flex-1"
					disabled={disabled}
					onclick={onPayFuel}
					data-testid="pay-fuel-button"
				>
					<Eclipse class="size-4" aria-hidden="true" />
					Pay fuel ({FUEL_COST} CR)
				</Button>
				{#if keptEscapeThrusters > 0}
					<Button
						type="button"
						variant="outline"
						class="h-9 flex-1 border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/10 hover:text-emerald-100"
						disabled={disabled}
						onclick={onUseEscapeThrusters}
						data-testid="escape-thrusters-button"
					>
						<ShieldCheck class="size-4" aria-hidden="true" />
						Escape free (thrusters)
					</Button>
				{/if}
			</div>
		{/if}
		<div class="flex gap-2">
			<Button type="button" class="h-9 flex-1" disabled={disabled} onclick={onRoll} data-testid="roll-dice-button">
				<Repeat class="size-4" aria-hidden="true" />
				Roll Dice
			</Button>
			<Button
				type="button"
				variant="outline"
				class="h-9"
				disabled={disabled}
				onclick={onEndTurn}
				data-testid="end-turn-button"
			>
				<SkipForward class="size-4" aria-hidden="true" />
				End Turn
			</Button>
		</div>
	</div>

	<!-- Activity log -->
	<div class="flex min-h-0 flex-col border-t border-border/40 pt-2">
		<p class="mb-1 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/80">
			<Activity class="size-3" aria-hidden="true" /> Activity log
		</p>
		<ScrollArea ref={logRef} class="h-20 sm:h-24 w-full rounded-md border border-border/40 bg-card/40">
			<ol class="flex flex-col gap-[3px] p-2" data-testid="activity-log">
				{#each entries as entry (entry.id)}
					<li class="text-[10px] leading-snug text-muted-foreground/95">
						<span class="mr-1 text-primary/70">»</span>{entry.text}
					</li>
				{/each}
			</ol>
		</ScrollArea>
	</div>

	{#if children}{@render children()}{/if}
</Card>

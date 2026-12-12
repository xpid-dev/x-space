<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogHeader,
		DialogTitle,
		DialogFooter,
	} from '$lib/components/ui/dialog';
	import { getCardDef } from '$lib/engine/cards';
	import type { GameState } from '$lib/engine/types';
	import {
		Eclipse,
		Flame,
		Rocket,
		Mountain,
		CloudLightning,
		Tornado,
		Radar,
		Sparkles,
		Telescope,
		Radiation,
		Star,
		CircleDashed,
		Zap,
		Waves,
		Orbit,
		Pickaxe,
		ShieldCheck,
		Wrench,
		Microscope,
		Fuel,
		Lightbulb,
		Package,
		Antenna,
		SatelliteDish,
		Signal,
		Ship,
		Database,
		Shield,
		Hammer,
		Moon,
		Atom,
		type LucideProps,
	} from '@lucide/svelte';
	import { cn } from '$lib/utils';

	let {
		game,
		onContinue,
		onKeep,
	}: {
		game: GameState;
		onContinue: () => void;
		onKeep: () => void;
	} = $props();

	const pending = $derived(game.pendingInteraction?.kind === 'card' ? game.pendingInteraction : null);
	const def = $derived(pending ? getCardDef(pending.cardId) : null);
	const active = $derived(game.players[game.currentPlayerIndex]);

	const CARD_ICONS: Record<string, import('svelte').Component<LucideProps>> = {
		'anomaly.gravity-surge': Eclipse,
		'anomaly.solar-flare': Flame,
		'anomaly.hyperjump': Rocket,
		'anomaly.asteroid-field': Mountain,
		'anomaly.ion-storm': CloudLightning,
		'anomaly.void-rift': Tornado,
		'anomaly.pulsar-pulse': Radar,
		'anomaly.comet-strike': Sparkles,
		'anomaly.gravitational-lens': Telescope,
		'anomaly.cosmic-radiation': Radiation,
		'anomaly.micrometeorites': Sparkles,
		'anomaly.star-collapse': Star,
		'anomaly.dark-matter-leak': CircleDashed,
		'anomaly.hypervelocity-debris': Zap,
		'anomaly.nebula-oblivion': Waves,
		'anomaly.micro-gravity-drift': Orbit,
		'subspace.mining-dividend': Pickaxe,
		'subspace.escape-thrusters': ShieldCheck,
		'subspace.hull-repair': Wrench,
		'subspace.scientific-dividend': Microscope,
		'subspace.fuel-cache': Fuel,
		'subspace.research-bonus': Lightbulb,
		'subspace.salvage-rights': Package,
		'subspace.deep-field-echo': Antenna,
		'subspace.orbital-bailout': SatelliteDish,
		'subspace.signal-booster': Signal,
		'subspace.korvette-contract': Ship,
		'subspace.data-harvest': Database,
		'subspace.shield-calibration': Shield,
		'subspace.astro-engineering-uplift': Hammer,
		'subspace.lunar-courier-drop': Moon,
		'subspace.quantum-scanner': Atom,
	};

	const Icon = $derived(pending ? (CARD_ICONS[pending.cardId] ?? Atom) : Atom);
	const isAnomaly = $derived(def?.cardType === 'cosmic-anomaly');
	const isKeepable = $derived(!!def?.keepable);
</script>

<Dialog open={!!pending}>
	<DialogContent showClose={false} class="sm:max-w-md" data-testid="card-dialog">
		{#if pending && def}
			<DialogHeader class="items-center text-center">
				<span
					class={cn(
						'mb-1 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest',
						isAnomaly
							? 'border-rose-400/40 bg-rose-500/10 text-rose-300'
							: 'border-cyan-400/40 bg-cyan-500/10 text-cyan-300',
					)}
				>
					{isAnomaly ? 'Cosmic Anomaly' : 'Subspace Transmission'}
				</span>
				<div
					class={cn(
						'mx-auto flex size-16 items-center justify-center rounded-2xl ring-2 ring-offset-4 ring-offset-card',
						isAnomaly
							? 'bg-rose-500/15 text-rose-300 ring-rose-400/50'
							: 'bg-cyan-500/15 text-cyan-300 ring-cyan-400/50',
					)}
				>
					<Icon class="size-8" aria-hidden="true" />
				</div>
				<DialogTitle class="text-2xl font-black tracking-wide" data-testid="card-name">
					{def.name}
				</DialogTitle>
				<DialogDescription class="text-sm">
					{active.name} drew this card. {def.summary}
				</DialogDescription>
			</DialogHeader>

			{#if pending.outcome.length > 0}
				<div class="rounded-lg border border-border/60 bg-secondary/40 px-3 py-2">
					<p class="mb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
						Effect applied
					</p>
					<ul class="flex flex-col gap-1 text-left">
						{#each pending.outcome as line (line)}
							<li class="text-xs leading-snug text-foreground/90">» {line}</li>
						{/each}
					</ul>
				</div>
			{/if}

			{#if isKeepable}
				<DialogFooter class="flex-col gap-2 sm:flex-row sm:justify-end">
					<Button type="button" variant="outline" onclick={onContinue} data-testid="card-discard-button">
						Discard
					</Button>
					<Button type="button" onclick={onKeep} data-testid="card-keep-button">
						<ShieldCheck class="size-4" aria-hidden="true" />
						Keep in hand
					</Button>
				</DialogFooter>
			{:else}
				<DialogFooter>
					<Button type="button" class="w-full sm:w-auto" onclick={onContinue} data-testid="card-continue-button">
						Continue
					</Button>
				</DialogFooter>
			{/if}
		{/if}
	</DialogContent>
</Dialog>

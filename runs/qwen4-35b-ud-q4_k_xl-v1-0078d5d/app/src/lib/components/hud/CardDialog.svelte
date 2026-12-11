<script lang="ts">
	import BatteryCharging from '@lucide/svelte/icons/battery-charging';
	import Banknote from '@lucide/svelte/icons/banknote';
	import Coins from '@lucide/svelte/icons/coins';
	import Flame from '@lucide/svelte/icons/flame';
	import Galaxy from '@lucide/svelte/icons/galaxy';
	import Gem from '@lucide/svelte/icons/gem';
	import Gift from '@lucide/svelte/icons/gift';
	import HandCoins from '@lucide/svelte/icons/hand-coins';
	import MoonStar from '@lucide/svelte/icons/moon-star';
	import Orbit from '@lucide/svelte/icons/orbit';
	import Radio from '@lucide/svelte/icons/radio';
	import Rocket from '@lucide/svelte/icons/rocket';
	import Satellite from '@lucide/svelte/icons/satellite';
	import SatelliteDish from '@lucide/svelte/icons/satellite-dish';
	import Shield from '@lucide/svelte/icons/shield';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Sun from '@lucide/svelte/icons/sun';
	import Telescope from '@lucide/svelte/icons/telescope';
	import Tornado from '@lucide/svelte/icons/tornado';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import Users from '@lucide/svelte/icons/users';
	import Wind from '@lucide/svelte/icons/wind';
	import Wrench from '@lucide/svelte/icons/wrench';
	import Zap from '@lucide/svelte/icons/zap';
	import { Button } from '$lib/components/ui/button';
	import {
		Content,
		Description,
		Footer,
		Header,
		Root as Dialog,
		Title,
	} from '$lib/components/ui/dialog';
	import { DECK_NAMES, getCard } from '$lib/engine/cards';
	import { dismissCardAction, gameState } from '$lib/stores/game.svelte';
	import { cn } from '$lib/utils';

	const state = $derived(gameState());
	// Priority: liquidation/buy/upgrade prompts and the victory screen take
	// precedence; the card reveal appears once they are resolved.
	const open = $derived(state.lastCard !== null && state.pending === null && state.winner === null);
	const drawn = $derived(state.lastCard);
	const card = $derived(drawn ? getCard(drawn.cardId) : null);

	const ICONS: Record<string, typeof Sparkles> = {
		batterycharging: BatteryCharging,
		banknote: Banknote,
		coins: Coins,
		flame: Flame,
		galaxy: Galaxy,
		gem: Gem,
		gift: Gift,
		'hand-coins': HandCoins,
		'moon-star': MoonStar,
		orbit: Orbit,
		radio: Radio,
		rocket: Rocket,
		satellite: Satellite,
		'satellite-dish': SatelliteDish,
		shield: Shield,
		sparkles: Sparkles,
		sun: Sun,
		telescope: Telescope,
		tornado: Tornado,
		'undo-2': Undo2,
		users: Users,
		wind: Wind,
		wrench: Wrench,
		zap: Zap,
	};
</script>

<!-- Interstellar card reveal — styled, non-dismissible except via Continue. -->
<Dialog {open} onOpenChange={() => {}}>
	<Content
		showClose={false}
		class="max-w-sm text-center"
		data-testid="card-dialog"
		data-deck={drawn?.deck ?? ''}
		data-card={drawn?.cardId ?? ''}
	>
		{#if drawn && card}
			{@const CardGlyph = (ICONS[card.icon] ?? Sparkles)}
			<Header class="items-center gap-3">
				<span
					class={cn(
						'flex size-14 items-center justify-center rounded-full',
						drawn.deck === 'anomaly'
							? 'bg-destructive/15 text-destructive'
							: 'bg-primary/15 text-primary'
					)}
					aria-hidden="true"
				>
					<CardGlyph class="size-7" />
				</span>
				<Title class="text-xl tracking-tight uppercase">{card.name}</Title>
				<Description class="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
					{DECK_NAMES[drawn.deck]}
				</Description>
			</Header>
			<Description class="text-sm text-foreground/90" data-testid="card-summary">
				{card.summary}
			</Description>
			{#if card.effect.type === 'keepCard'}
				<p class="text-xs font-medium text-primary" data-testid="card-keep-note">
					Kept in your hand — play it from the HUD while trapped.
				</p>
			{/if}
			<Footer class="sm:justify-center">
				<Button onclick={dismissCardAction} data-testid="card-dismiss-button">Continue</Button>
			</Footer>
		{/if}
	</Content>
</Dialog>
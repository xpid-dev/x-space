<script lang="ts">
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { createGame } from '$lib/engine/game';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';

	let { onLaunch }: { onLaunch: (playerCount: number) => void } = $props();
	let selected = $state(2);
	const fleet = $derived(createGame(selected).players);
</script>

<main
	class="flex h-dvh w-full items-center justify-center overflow-y-auto p-4"
	style="background-image: radial-gradient(circle at 50% 30%, rgba(75,225,255,0.10), transparent 55%), linear-gradient(rgba(75,225,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(75,225,255,0.05) 1px, transparent 1px); background-size: 100% 100%, 44px 44px, 44px 44px;"
>
	<Card class="w-full max-w-xl border-border-strong bg-card/95">
		<CardHeader class="text-center">
			<p class="font-mono text-[11px] uppercase tracking-[0.3em] text-muted-foreground">
				Mission Briefing · Fleet Configuration
			</p>
			<CardTitle class="text-3xl font-bold tracking-tight">SPACE MONOPOLY</CardTitle>
			<CardDescription>
				Hotseat flight on a 28-sector ring. Roll, warp, dodge the Black Hole, and bank the Earth grant.
			</CardDescription>
		</CardHeader>
		<CardContent class="space-y-5">
			<fieldset>
				<legend class="mb-2 font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
					Commanders
				</legend>
				<div class="grid grid-cols-3 gap-2">
					{#each [2, 3, 4] as count (count)}
						<Button
							variant={selected === count ? 'default' : 'outline'}
							aria-pressed={selected === count}
							class="min-h-12"
							onclick={() => (selected = count)}
						>
							{count} Players
						</Button>
					{/each}
				</div>
			</fieldset>
			<ul class="grid grid-cols-2 gap-2">
				{#each fleet as player (player.id)}
					<li class="flex items-center gap-2 rounded-md border border-border bg-background/60 px-3 py-2">
						<span class="h-9 w-9 shrink-0">
							<ShipToken {player} />
						</span>
						<span>
							<span class="block text-sm font-semibold" style="color:{player.color}">{player.callsign}</span>
							<Badge variant="secondary" class="font-mono uppercase tracking-wider">{player.hull} hull</Badge>
						</span>
					</li>
				{/each}
			</ul>
			<Button size="lg" class="min-h-12 w-full text-base" onclick={() => onLaunch(selected)}>
				Launch Mission
			</Button>
			<p class="text-center font-mono text-[11px] uppercase tracking-wider text-micro-foreground">
				28 sectors · 2d6 · +200 CR on Earth flyby
			</p>
		</CardContent>
	</Card>
</main>

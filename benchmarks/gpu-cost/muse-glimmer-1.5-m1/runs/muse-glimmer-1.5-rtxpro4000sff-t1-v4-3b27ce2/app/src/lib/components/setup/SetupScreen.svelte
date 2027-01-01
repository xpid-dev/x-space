<script lang="ts">
	import { HULLS } from '$lib/engine/types';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import ShipToken from '$lib/components/board/ShipToken.svelte';

	let { onLaunch }: { onLaunch: (count: 2 | 3 | 4) => void } = $props();
	let playerCount = $state<2 | 3 | 4>(2);
</script>

<main class="setup-bg flex min-h-dvh w-full items-center justify-center overflow-x-hidden p-4">
	<Card class="w-full max-w-3xl border-[var(--border-strong)] bg-[var(--card)] shadow-2xl">
		<CardHeader class="items-center text-center">
			<p class="font-mono text-[11px] tracking-[0.3em] text-[var(--signal-ion)]">
				CASSINI TELEMETRY · ORBITAL FLIGHT DECK
			</p>
			<CardTitle class="font-display text-4xl font-bold tracking-wide sm:text-5xl">
				SPACE MONOPOLY
			</CardTitle>
			<CardDescription class="font-mono text-xs tracking-widest">
				MISSION BRIEFING &amp; FLEET CONFIGURATION
			</CardDescription>
		</CardHeader>
		<CardContent class="flex flex-col gap-5">
			<fieldset>
				<legend class="mb-2 font-mono text-[11px] tracking-[0.14em] text-[var(--muted-foreground)]">
					FLEET SEATS
				</legend>
				<div class="grid grid-cols-3 gap-2" role="group" aria-label="Player count">
					{#each [2, 3, 4] as count (count)}
						<Button
							variant={playerCount === count ? 'default' : 'secondary'}
							class="h-12 font-mono font-bold"
							aria-pressed={playerCount === count}
							onclick={() => (playerCount = count as 2 | 3 | 4)}
						>
							{count} PLAYERS
						</Button>
					{/each}
				</div>
			</fieldset>

			<ul class="grid grid-cols-2 gap-2 sm:grid-cols-4">
				{#each HULLS.slice(0, playerCount) as hull, i (hull.id)}
					<li
						class="flex flex-col items-center gap-1 rounded-lg border p-3 text-center"
						style="border-color: {hull.color}"
					>
						<span class="h-10 w-10">
							<ShipToken playerId={i} hull={hull.id} color={hull.color} space={0} />
						</span>
						<span class="font-display text-sm font-bold">{hull.label}</span>
						<span class="font-mono text-[11px] text-[var(--muted-foreground)]">
							{hull.callsign} · HUMAN
						</span>
					</li>
				{/each}
			</ul>

			<p class="font-mono text-xs leading-relaxed text-[var(--muted-foreground)]">
				28 sectors · 2d6 warp drive · Wormholes 07↔21 · Black Hole at 14 · Earth grant +200 CR.
				Hotseat play — pass the deck between commanders.
			</p>

			<Button
				size="lg"
				class="h-14 w-full text-lg font-bold tracking-[0.2em]"
				onclick={() => onLaunch(playerCount)}
			>
				LAUNCH MISSION
			</Button>
		</CardContent>
	</Card>
</main>

<style>
	.setup-bg {
		background:
			radial-gradient(circle at 20% 15%, rgba(143, 123, 255, 0.16), transparent 45%),
			radial-gradient(circle at 85% 85%, rgba(75, 225, 255, 0.12), transparent 45%),
			var(--background);
	}
</style>

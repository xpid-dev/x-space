<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { PLAYER_DEFAULTS } from '$lib/engine/game';
	import type { PlayerCount } from '$lib/engine/types';
	import ShipToken from './board/ShipToken.svelte';

	let { onLaunch }: { onLaunch: (count: PlayerCount) => void } = $props();
	let playerCount: PlayerCount = $state(2);
</script>

<main
	class="flex min-h-dvh w-full items-center justify-center overflow-x-hidden bg-[var(--background)] p-4 sm:p-6"
	data-testid="setup-screen"
>
	<div class="w-full max-w-2xl">
		<header class="mb-5 text-center">
			<p class="font-mono text-[11px] tracking-[0.3em] text-[var(--signal-ion)] uppercase">
				Cassini Telemetry · Mission Briefing
			</p>
			<h1 class="font-display text-4xl font-bold tracking-wide sm:text-5xl">SPACE MONOPOLY</h1>
			<p class="mt-2 font-mono text-xs tracking-[0.14em] text-muted-foreground uppercase">
				Orbital Flight Deck — 28 sectors · 2–4 commanders · Hotseat
			</p>
		</header>

		<Card class="border-[var(--border-strong)] bg-[var(--card)] shadow-2xl">
			<CardHeader>
				<CardTitle class="font-display tracking-wide">Fleet Configuration</CardTitle>
			</CardHeader>
			<CardContent class="flex flex-col gap-5">
				<fieldset>
					<legend class="mb-2 font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
						Number of players
					</legend>
					<div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Number of players">
						{#each [2, 3, 4] as count (count)}
							<button
								type="button"
								role="radio"
								aria-checked={playerCount === count}
								class="min-h-[44px] rounded-md border px-4 font-display text-lg font-bold {playerCount ===
								count
									? 'border-[var(--signal-ion)] bg-[color-mix(in_srgb,var(--signal-ion)_15%,transparent)] text-[var(--signal-ion)]'
									: 'border-border bg-black/30 text-foreground'}"
								data-testid="player-count-{count}"
								onclick={() => (playerCount = count as PlayerCount)}
							>
								{count}
							</button>
						{/each}
					</div>
				</fieldset>

				<ul class="grid gap-2 sm:grid-cols-2">
					{#each PLAYER_DEFAULTS.slice(0, playerCount) as defaults, i (i)}
						<li class="flex min-h-[44px] items-center gap-3 rounded-md border border-border bg-black/30 px-3 py-2">
							<span class="h-8 w-8 shrink-0">
								<ShipToken
									player={{ id: i, name: defaults.name, hullIndex: i as 0 | 1 | 2 | 3, livery: defaults.livery, credits: 1500, position: 0, inBlackHole: false, blackHoleTurns: 0 }}
								/>
							</span>
							<span>
								<span class="block font-display text-sm font-semibold tracking-wide">{defaults.name}</span>
								<span class="block font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
									Seat {i + 1} · Human pilot
								</span>
							</span>
						</li>
					{/each}
				</ul>

				<Button
					type="button"
					size="lg"
					class="min-h-[52px] w-full font-display text-lg font-bold tracking-[0.2em]"
					data-testid="launch-mission"
					onclick={() => onLaunch(playerCount)}
				>
					LAUNCH MISSION
				</Button>
			</CardContent>
		</Card>

		<p class="mt-4 text-center font-mono text-[11px] tracking-[0.14em] text-[var(--micro-foreground)] uppercase">
			Roll dice · Warp the holes · Mind the Black Hole · Collect 200 CR on Earth
		</p>
	</div>
</main>

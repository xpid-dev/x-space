<script lang="ts">
	import Badge from '$lib/components/ui/badge/badge.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Card from '$lib/components/ui/card';
	import { FLEET } from '$lib/components/board/fleet';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import type { PlayerCount } from '$lib/engine/types';

	interface Props {
		onLaunch: (count: PlayerCount) => void;
	}
	let { onLaunch }: Props = $props();
	let selected = $state<PlayerCount>(2);
</script>

<main class="setup" data-testid="setup-screen">
	<div class="setup-inner">
		<header class="masthead">
			<p class="font-mono micro">ORBITAL OPERATIONS · CASSINI TELEMETRY</p>
			<h1 class="title">SPACE MONOPOLY</h1>
			<p class="subtitle">Mission Briefing &amp; Fleet Configuration</p>
		</header>

		<Card.Root class="briefing">
			<Card.Header>
				<Card.Title class="font-display tracking-widest">FLEET SEATS</Card.Title>
				<Card.Description>Choose how many commanders take the helm. Ships start at Earth with 1,500 CR.</Card.Description>
			</Card.Header>
			<Card.Content class="briefing-body">
				<div class="count-row" role="radiogroup" aria-label="Player count">
					{#each [2, 3, 4] as count (count)}
						<Button
							role="radio"
							aria-checked={selected === count}
							data-testid="player-count-{count}"
							variant={selected === count ? 'default' : 'outline'}
							class="count-btn min-h-11"
							onclick={() => (selected = count as PlayerCount)}
						>
							{count} PLAYERS
						</Button>
					{/each}
				</div>
				<ul class="fleet-preview">
					{#each FLEET.slice(0, selected) as ship, i (i)}
						<li>
							<span class="mini-ship"><ShipToken id={i} name={ship.hull} color={ship.color} position={0} active={false} inBlackHole={false} hopping={false} testId={false} /></span>
							<span class="font-display">{ship.hull}</span>
							<Badge variant="outline" class="font-mono">SEAT {i + 1}</Badge>
						</li>
					{/each}
				</ul>
				<p class="font-mono micro">RING: 28 SECTORS · WORMHOLES 07↔21 · BLACK HOLE 14 · EARTH GRANT +200 CR</p>
				<Button data-testid="launch-mission" class="launch min-h-12" onclick={() => onLaunch(selected)}>
					LAUNCH MISSION
				</Button>
			</Card.Content>
		</Card.Root>
	</div>
</main>

<style>
	.setup {
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1rem;
		background:
			radial-gradient(ellipse 80% 50% at 50% -10%, rgba(75, 225, 255, 0.12), transparent 60%),
			radial-gradient(ellipse 60% 40% at 80% 110%, rgba(143, 123, 255, 0.12), transparent 60%),
			var(--background);
	}
	.setup-inner {
		width: min(560px, 100%);
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.masthead {
		text-align: center;
	}
	.micro {
		font-size: 11px;
		letter-spacing: 0.16em;
		color: var(--micro-foreground);
	}
	.title {
		font-size: clamp(2rem, 8vw, 3.4rem);
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--foreground);
		line-height: 1.05;
		text-shadow: 0 0 24px rgba(75, 225, 255, 0.35);
	}
	.subtitle {
		color: var(--muted-foreground);
		margin-top: 0.25rem;
	}
	:global(.briefing-body) {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.count-row {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.5rem;
	}
	:global(.count-btn) {
		min-height: 44px;
	}
	.fleet-preview {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}
	.fleet-preview li {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.45rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--surface-elevated);
	}
	.mini-ship {
		width: 30px;
		height: 30px;
		flex: none;
		display: inline-flex;
	}
	:global(.launch) {
		min-height: 48px;
		font-size: 1rem;
		font-weight: 700;
		letter-spacing: 0.1em;
	}
</style>

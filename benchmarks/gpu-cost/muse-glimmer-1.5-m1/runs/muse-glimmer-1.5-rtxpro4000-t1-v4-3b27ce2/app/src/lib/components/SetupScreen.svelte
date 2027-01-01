<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import ShipToken from '$lib/components/board/ShipToken.svelte';

	let { onLaunch }: { onLaunch: (count: number) => void } = $props();
	let count = $state(2);
	let showManual = $state(false);

	const FLEET = [
		{ name: 'VANGUARD-1', hull: 'vanguard' as const, color: '#4be1ff' },
		{ name: 'CASSINI-2', hull: 'cassini' as const, color: '#4fe3a5' },
		{ name: 'HELIOS-3', hull: 'helios' as const, color: '#ffb84d' },
		{ name: 'AEGIS-4', hull: 'aegis' as const, color: '#8f7bff' },
	];
</script>

<main class="setup">
	<header class="hero">
		<p class="micro">ORBITAL FLIGHT DECK · CASSINI TELEMETRY</p>
		<h1>SPACE MONOPOLY</h1>
		<p class="tagline">28 sectors. Four hulls. One mission grant at a time.</p>
	</header>

	<Card class="panel">
		<p class="micro">MISSION BRIEFING &amp; FLEET CONFIGURATION</p>
		<p class="label">FLEET SIZE</p>
		<div class="counts" role="group" aria-label="Player count">
			{#each [2, 3, 4] as n (n)}
				<Button
					variant={count === n ? 'default' : 'outline'}
					size="lg"
					aria-pressed={count === n}
					onclick={() => (count = n)}
				>
					{n} PLAYERS
				</Button>
			{/each}
		</div>

		<p class="label">FLEET MANIFEST</p>
		<ul class="manifest">
			{#each FLEET.slice(0, count) as ship (ship.name)}
				<li>
					<span class="token"><ShipToken hull={ship.hull} color={ship.color} name={ship.name} /></span>
					<span class="ship-name">{ship.name}</span>
					<span class="ship-hull">{ship.hull.toUpperCase()}</span>
				</li>
			{/each}
		</ul>

		<Button size="lg" class="launch" onclick={() => onLaunch(count)}>LAUNCH MISSION</Button>
		<Button variant="ghost" size="lg" onclick={() => (showManual = !showManual)} aria-expanded={showManual}>
			{showManual ? 'HIDE FLIGHT MANUAL' : 'FLIGHT MANUAL'}
		</Button>
	</Card>

	{#if showManual}
		<Card class="panel manual">
			<p class="label">FLIGHT MANUAL</p>
			<ul>
				<li>Roll 2 dice and fly clockwise, tile by tile, around 28 sectors.</li>
				<li>Passing or landing on Earth (00) credits a 200 CR Mission Grant.</li>
				<li>Wormholes (07 and 21) warp you 14 sectors forward.</li>
				<li>The Black Hole (14) traps your ship: roll doubles or burn 50 CR of fuel. On your 3rd trapped turn, fuel is auto-burned if you can afford it.</li>
				<li>End your turn to hand the helm to the next commander.</li>
			</ul>
		</Card>
	{/if}
</main>

<style>
	.setup {
		min-height: 100dvh;
		display: grid;
		align-content: center;
		justify-items: center;
		gap: 1rem;
		padding: 1.25rem;
		background:
			radial-gradient(ellipse at 50% -10%, rgba(75, 225, 255, 0.12), transparent 55%),
			radial-gradient(ellipse at 80% 110%, rgba(143, 123, 255, 0.1), transparent 50%),
			var(--background);
	}
	.hero { text-align: center; }
	.micro { font-family: var(--font-mono); font-size: 0.65rem; letter-spacing: 0.2em; color: var(--micro-foreground); }
	h1 { font-family: var(--font-display); font-size: clamp(2.2rem, 7vw, 4rem); font-weight: 700; letter-spacing: 0.04em; }
	.tagline { color: var(--muted-foreground); margin-top: 0.25rem; }
	:global(.panel) { width: min(30rem, 100%); padding: 1.25rem; display: grid; gap: 0.75rem; }
	:global(.panel) :global(button) { min-height: 44px; }
	.label { font-family: var(--font-mono); font-size: 0.65rem; letter-spacing: 0.14em; color: var(--muted-foreground); }
	.counts { display: flex; gap: 0.5rem; flex-wrap: wrap; }
	.counts :global(button) { flex: 1 1 30%; min-height: 44px; font-family: var(--font-display); }
	.manifest { display: grid; gap: 0.4rem; }
	.manifest li { display: flex; align-items: center; gap: 0.75rem; padding: 0.4rem 0.5rem; border: 1px solid var(--border); border-radius: 0.45rem; }
	.token { width: 2rem; height: 2rem; flex: none; }
	.ship-name { font-family: var(--font-display); font-weight: 600; }
	.ship-hull { margin-left: auto; font-family: var(--font-mono); font-size: 0.65rem; letter-spacing: 0.12em; color: var(--muted-foreground); }
	:global(.launch) { background: var(--signal-ion); color: #03121a; font-family: var(--font-display); font-size: 1.05rem; letter-spacing: 0.08em; min-height: 52px; }
	:global(.manual) ul { display: grid; gap: 0.45rem; font-size: 0.9rem; color: var(--muted-foreground); list-style: disc; padding-left: 1.1rem; }
</style>

<script lang="ts">
	import { HULL_ORDER } from '$lib/engine/game';
	import { game, liveryFor } from '$lib/stores/game.svelte';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { Button } from '$lib/components/ui/button';

	let playerCount = $state<2 | 3 | 4>(2);

	const COUNTS: readonly (2 | 3 | 4)[] = [2, 3, 4];
	const seats = $derived(HULL_ORDER.slice(0, playerCount));

	function choose(count: 2 | 3 | 4): void {
		playerCount = count;
	}
</script>

<main class="setup" data-screen="setup">
	<div class="atmosphere" aria-hidden="true"></div>

	<div class="panel">
		<header class="lockup">
			<p class="subtitle mono">ORBITAL FLIGHT DECK // TACTICAL STAR CHART v1.0</p>
			<h1 class="title">SPACE MONOPOLY</h1>
			<p class="brief">
				Mission briefing: deploy 2–4 starships onto the 28-sector ring around Earth. Warp
				through wormholes, dodge the Black Hole's Event Horizon, and bank Mission Grants on
				every Earth flyby.
			</p>
		</header>

		<section class="config" aria-label="Fleet configuration">
			<h2 class="micro-label">FLEET SEATS</h2>
			<div class="count-picker" role="group" aria-label="Number of players">
				{#each COUNTS as count (count)}
					<Button
						variant={playerCount === count ? 'default' : 'outline'}
						class="h-12 min-w-0 px-2 text-xs font-semibold tracking-[0.12em]"
						aria-pressed={playerCount === count}
						onclick={() => choose(count)}
					>
						{count} PLAYERS
					</Button>
				{/each}
			</div>

			<div class="seats">
				{#each seats as hull, i (hull)}
					<div class="seat-card">
						<span class="seat-hull">
							<ShipToken hull={hull} color={liveryFor(hull)} size={44} />
						</span>
						<span class="seat-name">{hull.toUpperCase()}-{i + 1}</span>
						<span class="seat-livery" style="background:{liveryFor(hull)}" aria-hidden="true"></span>
					</div>
				{/each}
			</div>
		</section>

		<Button
			class="h-13 w-full text-base font-bold tracking-[0.2em] shadow-[0_0_22px_rgba(75,225,255,0.35)]"
			onclick={() => game.startGame(playerCount)}
			data-testid="launch-mission"
		>
			LAUNCH MISSION
		</Button>

		<p class="footer mono">HOTSEAT MODE · NO TRADING PHASE · 28-SECTOR RING · WORMHOLES 07 ⇄ 21</p>
	</div>
</main>

<style>
	.setup {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 100dvh;
		padding: 16px;
		overflow: hidden;
	}

	.atmosphere {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background:
			radial-gradient(1px 1px at 12% 22%, rgba(233, 238, 251, 0.4) 0, transparent 100%),
			radial-gradient(1px 1px at 78% 12%, rgba(233, 238, 251, 0.3) 0, transparent 100%),
			radial-gradient(1.5px 1.5px at 32% 78%, rgba(143, 123, 255, 0.35) 0, transparent 100%),
			radial-gradient(1px 1px at 88% 64%, rgba(75, 225, 255, 0.3) 0, transparent 100%),
			radial-gradient(1px 1px at 55% 40%, rgba(233, 238, 251, 0.22) 0, transparent 100%),
			repeating-linear-gradient(0deg, rgba(75, 225, 255, 0.025) 0 1px, transparent 1px 72px),
			repeating-linear-gradient(90deg, rgba(75, 225, 255, 0.025) 0 1px, transparent 1px 72px),
			radial-gradient(circle at 50% 42%, transparent 0 26%, rgba(143, 123, 255, 0.05) 26.2% 26.5%, transparent 26.7% 40%, rgba(75, 225, 255, 0.04) 40.2% 40.4%, transparent 40.6%),
			radial-gradient(ellipse at 50% 30%, #0b1322 0%, var(--background) 70%);
	}

	.panel {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 22px;
		width: 100%;
		max-width: 640px;
		padding: 28px 22px;
		border-radius: 16px;
		border: 1px solid var(--border-strong);
		background:
			linear-gradient(180deg, rgba(75, 225, 255, 0.05), transparent 22%),
			var(--card);
		box-shadow:
			0 24px 70px rgba(0, 0, 0, 0.7),
			inset 0 1px 0 rgba(233, 238, 251, 0.09);
	}

	.lockup {
		display: flex;
		flex-direction: column;
		gap: 8px;
		text-align: center;
	}

	.subtitle {
		font-size: 10px;
		letter-spacing: 0.26em;
		color: var(--signal-ion);
	}

	.title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(30px, 7vw, 44px);
		line-height: 1;
		letter-spacing: 0.06em;
		color: var(--foreground);
		text-shadow: 0 0 26px rgba(75, 225, 255, 0.25);
	}

	.brief {
		font-size: 12px;
		line-height: 1.6;
		color: var(--muted-foreground);
	}

	.config {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 14px;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--muted);
	}

	.micro-label {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 11px;
		letter-spacing: 0.22em;
		color: var(--micro-foreground);
	}

	.count-picker {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
	}

	.seats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		gap: 8px;
	}

	.seat-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 10px 8px;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: var(--surface-elevated);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.07);
	}

	.seat-hull {
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
	}

	.seat-name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 12px;
		letter-spacing: 0.1em;
	}

	.seat-livery {
		width: 42px;
		height: 4px;
		border-radius: 2px;
		opacity: 0.9;
	}

	.footer {
		font-size: 9px;
		letter-spacing: 0.18em;
		text-align: center;
		color: var(--micro-foreground);
	}

	.mono {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
	}
</style>
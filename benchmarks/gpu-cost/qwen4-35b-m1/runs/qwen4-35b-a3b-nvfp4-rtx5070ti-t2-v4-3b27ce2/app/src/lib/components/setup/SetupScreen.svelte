<script lang="ts">
	import HullSvg from "$lib/components/board/HullSvg.svelte";
	import { Button } from "$lib/components/ui/button";
	import { gameStore } from "$lib/stores/game.svelte";
	import { cn } from "$lib/utils";

	/**
	 * Mission Briefing & Fleet Configuration — the app's first screen.
	 * There is no path straight to the board: launching the mission is
	 * the only way in, and it calls createGame(playerCount).
	 */
	let playerCount = $state<2 | 3 | 4>(2);

	const SEATS = [
		{ shipId: "vanguard", name: "VANGUARD-1", livery: "#4be1ff" },
		{ shipId: "cassini", name: "CASSINI-2", livery: "#4fe3a5" },
		{ shipId: "helios", name: "HELIOS-3", livery: "#ffb84d" },
		{ shipId: "aegis", name: "AEGIS-4", livery: "#8f7bff" },
	] as const;

	const COUNTS = [2, 3, 4] as const;

	const BRIEFING = [
		{
			color: "var(--signal-mint)",
			text: "Fly the 28-sector ring clockwise from Earth — every pass credits the +200 CR Mission Grant.",
		},
		{
			color: "var(--signal-violet)",
			text: "Wormhole Alpha (07) and Beta (21) warp your ship half the ring; the Beta jump pays the Earth grant.",
		},
		{
			color: "var(--signal-crimson)",
			text: "The Black Hole (14) locks your hull — roll doubles or burn 50 CR thruster fuel to break free.",
		},
		{
			color: "var(--signal-ion)",
			text: "Hotseat pass-and-play: the Command Deck hands each commander the console in turn.",
		},
	] as const;
</script>

<div class="h-dvh w-full overflow-hidden">
	<main
		class="screen-enter relative flex h-full w-full flex-col items-center justify-center overflow-y-auto bg-background px-4 pb-6 pt-8"
		data-setup
	>
	<div class="atmosphere" aria-hidden="true"></div>
	<span class="reticle reticle-tl" aria-hidden="true"></span>
	<span class="reticle reticle-tr" aria-hidden="true"></span>
	<span class="reticle reticle-bl" aria-hidden="true"></span>
	<span class="reticle reticle-br" aria-hidden="true"></span>

	<header class="relative z-10 mt-1 text-center">
		<div class="mx-auto mb-3 size-12 text-signal-ion" aria-hidden="true">
			<svg viewBox="0 0 48 48" width="100%" height="100%">
				<circle cx="24" cy="24" r="9" fill="none" stroke="currentColor" stroke-width="1.6" />
				<ellipse cx="24" cy="24" rx="20" ry="7.5" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.8" transform="rotate(-20 24 24)" />
				<ellipse cx="24" cy="24" rx="20" ry="7.5" fill="none" stroke="currentColor" stroke-width="0.8" opacity="0.4" transform="rotate(28 24 24)" />
				<circle cx="24" cy="24" r="3.2" fill="currentColor" />
			</svg>
		</div>
		<h1
			class="font-display text-[26px] font-bold leading-none text-foreground sm:text-4xl md:text-5xl"
			style="letter-spacing: 0.16em"
		>
			SPACE MONOPOLY
		</h1>
		<p
			class="mt-2 text-balance font-mono text-[9px] text-signal-ion sm:text-[10px]"
			style="letter-spacing: 0.3em"
		>
			ORBITAL FLIGHT DECK · CASSINI TELEMETRY
		</p>
	</header>

	<section class="relative z-10 mt-7 w-full max-w-2xl" aria-label="Fleet configuration">
		<h2
			class="mb-2 font-mono text-[9px] text-micro-foreground"
			style="letter-spacing: 0.22em"
		>
			FLEET CONFIGURATION — SELECT COMMANDERS
		</h2>

		<div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Number of commanders">
			{#each COUNTS as count (count)}
				<button
					type="button"
					role="radio"
					aria-checked={playerCount === count}
					class={cn(
						"flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-lg border px-2 py-2 transition-colors",
						playerCount === count
							? "border-signal-ion/70 bg-signal-ion/10 shadow-[0_0_16px_rgba(75,225,255,0.2)]"
							: "border-border bg-surface-elevated hover:border-border-strong",
					)}
					onclick={() => {
						playerCount = count;
					}}
					data-seat-count={count}
				>
					<span
						class={cn(
							"font-mono text-2xl font-bold leading-none",
							playerCount === count ? "text-signal-ion" : "text-foreground",
						)}
					>
						{count}
					</span>
					<span class="font-mono text-[8px] text-micro-foreground" style="letter-spacing: 0.18em">
						COMMANDERS
					</span>
				</button>
			{/each}
		</div>

		<!-- .seat-grid: 2-column roster on narrow screens (callsigns stay legible
		at 3–4 commanders); one column per seat from the sm breakpoint up. -->
		<div class="seat-grid mt-3" style="--seats: {playerCount}">
			{#each SEATS.slice(0, playerCount) as seat (seat.name)}
				<div
					class="flex flex-col gap-1 rounded-lg border border-border bg-card/80 px-2.5 py-2"
					style="--livery: {seat.livery}"
				>
					<div class="flex items-center gap-2">
						<span class="size-7 shrink-0">
							<HullSvg shipId={seat.shipId} livery={seat.livery} />
						</span>
						<span
							class="min-w-0 truncate font-display text-[10px] font-semibold uppercase"
							style="letter-spacing: 0.1em; color: {seat.livery}"
							data-seat-name
						>
							{seat.name}
						</span>
						<span
							class="ml-auto size-2.5 shrink-0 rounded-full"
							style="background: {seat.livery}; box-shadow: 0 0 8px {seat.livery}"
							aria-hidden="true"
						></span>
					</div>
					<span
						class="whitespace-nowrap font-mono text-[8px] text-micro-foreground"
						style="letter-spacing: 0.12em"
						data-seat-reserve
					>
						1,500 CR RESERVE
					</span>
				</div>
			{/each}
		</div>
	</section>

	<section class="relative z-10 mt-5 w-full max-w-2xl rounded-lg border border-border bg-card/60 p-3" aria-label="Mission briefing">
		<h2 class="mb-2 font-mono text-[9px] text-micro-foreground" style="letter-spacing: 0.22em">
			MISSION BRIEFING
		</h2>
		<ul class="flex flex-col gap-1.5">
			{#each BRIEFING as item (item.text)}
				<li class="flex items-start gap-2">
					<span
						class="mt-1 size-1.5 shrink-0 rounded-full"
						style="background: {item.color}; box-shadow: 0 0 6px {item.color}"
						aria-hidden="true"
					></span>
					<span class="text-[11px] leading-snug text-muted-foreground">{item.text}</span>
				</li>
			{/each}
		</ul>
	</section>

	<div class="relative z-10 mt-6 flex w-full max-w-md flex-col items-center gap-2">
		<Button
			class="h-14 w-full font-display text-base font-bold text-primary-foreground"
			style="letter-spacing: 0.24em; box-shadow: 0 0 26px rgba(75, 225, 255, 0.4)"
			onclick={() => gameStore.startGame(playerCount)}
			data-cta="launch"
		>
			LAUNCH MISSION
		</Button>
		<p class="font-mono text-[8px] text-micro-foreground" style="letter-spacing: 0.18em">
			{#if gameStore.seeded}
				TEST SEED {String(gameStore.testSeed ?? 0)} · DICE SEEDED
			{:else}
				HOTSEAT PASS-AND-PLAY · STATIC ORBITAL BUILD
			{/if}
		</p>
	</div>
	</main>
</div>

<style>
	.seat-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
	}
	@media (min-width: 640px) {
		.seat-grid {
			grid-template-columns: repeat(var(--seats, 2), minmax(0, 1fr));
		}
	}
	.atmosphere {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background:
			radial-gradient(90% 60% at 50% -10%, rgba(75, 225, 255, 0.09), transparent 60%),
			radial-gradient(60% 45% at 85% 110%, rgba(143, 123, 255, 0.08), transparent 65%),
			repeating-linear-gradient(0deg, transparent 0 47px, rgba(42, 56, 82, 0.22) 47px 48px),
			repeating-linear-gradient(90deg, transparent 0 47px, rgba(42, 56, 82, 0.22) 47px 48px);
	}
	.reticle {
		position: absolute;
		width: 22px;
		height: 22px;
		opacity: 0.6;
		pointer-events: none;
		z-index: 10;
	}
	.reticle-tl {
		top: 10px;
		left: 10px;
		border-top: 2px solid var(--signal-ion);
		border-left: 2px solid var(--signal-ion);
	}
	.reticle-tr {
		top: 10px;
		right: 10px;
		border-top: 2px solid var(--signal-ion);
		border-right: 2px solid var(--signal-ion);
	}
	.reticle-bl {
		bottom: 10px;
		left: 10px;
		border-bottom: 2px solid var(--signal-ion);
		border-left: 2px solid var(--signal-ion);
	}
	.reticle-br {
		bottom: 10px;
		right: 10px;
		border-bottom: 2px solid var(--signal-ion);
		border-right: 2px solid var(--signal-ion);
	}
</style>
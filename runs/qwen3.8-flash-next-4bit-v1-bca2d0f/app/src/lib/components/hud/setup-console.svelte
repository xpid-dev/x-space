<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import ShipToken from '$lib/components/board/ship-token.svelte';
	import { SHIPS, SHIP_CLASSES, SHIP_HUES } from '$lib/engine/ships';
	import { MODIFIERS, TURN_LIMIT_ROUNDS } from '$lib/engine/modifiers';
	import type { ModifierConfig, Occupant, ShipClass, ShipHue } from '$lib/engine/types';
	import type { GameSession, MatchConfig } from '$lib/stores/game.svelte';
	import { cn } from '$lib/utils';

	/**
	 * The New Game Setup screen: crew size, pilots, paint jobs and the optional
	 * Fast-Pace Modifiers. Everything a match needs before the first roll lives
	 * here, so the board itself is never asked to double as a settings page.
	 */
	let {
		session,
		onstart,
		class: className,
	}: {
		session: GameSession;
		/** What the page does with a finished setup (start the match). */
		onstart?: (config: MatchConfig) => void;
		class?: string;
	} = $props();

	/** One editable seat. Seats beyond `pilots` keep their edits for later. */
	interface Seat {
		name: string;
		hue: ShipHue;
		shipClass: ShipClass;
	}

	/** What the session is currently flying, so a replay starts the same way. */
	/** The stock flight, so the console never opens with an empty seat. */
	function draft(): Seat[] {
		return ['Ship A', 'Ship B', 'Ship C', 'Ship D'].map((name, seat) => ({
			name,
			hue: SHIP_HUES[seat] ?? 'ion',
			shipClass: SHIP_CLASSES[seat] ?? 'dart',
		}));
	}

	const NO_MODIFIERS: ModifierConfig = {
		quickStart: false,
		turnLimit: false,
		hostileTakeover: false,
	};

	/** The crew sizes a match can be played at. */
	const seatCounts: (2 | 3 | 4)[] = [2, 3, 4];

	let pilots = $state<2 | 3 | 4>(4);
	let seats = $state<Seat[]>(draft());
	let modifiers = $state<Record<keyof ModifierConfig, boolean>>({ ...NO_MODIFIERS });

	/** A marker big enough to read the silhouette and the paint job together. */
	function marker(seat: Seat): Occupant {
		const index = seats.indexOf(seat);

		return {
			index: 0,
			playerId: `P${index + 1}`,
			label: `P${index + 1}`,
			hue: seat.hue,
			shipClass: seat.shipClass,
			kind: 'active',
			slot: 0,
		};
	}

	/** A paint job two seats both wear is the one worth warning about. */
	function crowded(seat: Seat): boolean {
		return (
			seats.slice(0, pilots).filter((other) => other.hue === seat.hue && other !== seat).length >
			0
		);
	}

	function launch(): void {
		const crew = seats.slice(0, pilots);

		onstart?.({
			playerCount: pilots as 2 | 3 | 4,
			names: crew.map((seat) => seat.name.trim() || `Ship ${String.fromCharCode(65 + seats.indexOf(seat))}`),
			hues: crew.map((seat) => seat.hue),
			shipClasses: crew.map((seat) => seat.shipClass),
			modifiers: { ...modifiers },
		});
	}

	/** Back to the stock flight: four seats, default handles, no modifiers. */
	function reset(): void {
		pilots = 4;
		seats = draft();
		modifiers = { ...NO_MODIFIERS };
	}

	const rounds = $derived(modifiers.turnLimit ? TURN_LIMIT_ROUNDS : 40);
</script>

<section
	aria-label="New game setup"
	data-testid="setup-console"
	class={cn('panel flex h-full min-h-0 flex-col gap-2', className)}
>
	<header class="flex shrink-0 flex-wrap items-start justify-between gap-2">
		<div class="min-w-0">
			<h2 class="text-[0.7rem] font-semibold uppercase tracking-[0.16em]">Flight Setup</h2>
			<p class="text-[0.5625rem] text-muted-foreground">
				2–4 pilots · 28 spaces · 28 cards in two piles · {rounds} rounds
			</p>
		</div>
		<div class="flex shrink-0 items-center gap-1.5" data-testid="seat-picker">
			{#each seatCounts as count (count)}
				<button
					type="button"
					class="chip"
					class:chip--on={pilots === count}
					aria-pressed={pilots === count}
					data-action="seat-count"
					data-seats={count}
					onclick={() => (pilots = count)}
				>
					{count} Pilots
				</button>
			{/each}
		</div>
	</header>

	<div class="grid min-h-0 flex-1 grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_19rem]">
		<section class="flex min-h-0 flex-col gap-1.5">
			<h3 class="text-[0.5625rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
				Crew Manifest
			</h3>
			<ol class="grid min-h-0 grid-cols-1 gap-1.5 overflow-y-auto pr-1 md:grid-cols-2">
				{#each seats.slice(0, pilots) as seat, index (index)}
					<li class="pilot" data-testid="pilot-seat" data-pilot={index + 1}>
						<div class="flex items-center gap-1.5">
							<span class="size-6 shrink-0 text-muted-foreground">
								<ShipToken marker={marker(seat)} class="bg-transparent" />
							</span>
							<span class="min-w-0">
								<span class="block text-[0.5rem] uppercase tracking-[0.14em] text-muted-foreground">
									Seat {index + 1} · P{index + 1}
								</span>
								<input
									class="block w-full rounded-sm border border-border bg-background px-1 py-0.5 text-[0.6875rem] font-semibold focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
									class:border-destructive={crowded(seat)}
									type="text"
									maxlength={18}
									aria-label={`Pilot ${index + 1} call sign`}
									placeholder={`Ship ${String.fromCharCode(65 + index)}`}
									bind:value={seat.name}
									data-pilot-name={index + 1}
								/>
							</span>
						</div>

						<div class="flex flex-wrap gap-1">
							{#each SHIP_HUES as hue (hue)}
								<button
									type="button"
									class="chip chip--sm"
									class:chip--on={seat.hue === hue}
									aria-pressed={seat.hue === hue}
									aria-label={`Paint pilot ${index + 1} in ${hue}`}
									data-pilot-hue={index + 1}
									data-hue={hue}
									onclick={() => (seat.hue = hue)}
								>
									{hue}
								</button>
							{/each}
							{#each SHIP_CLASSES as shipClass (shipClass)}
								<button
									type="button"
									class="chip chip--sm"
									class:chip--on={seat.shipClass === shipClass}
									aria-pressed={seat.shipClass === shipClass}
									aria-label={`Fly pilot ${index + 1} in a ${SHIPS[shipClass].name}`}
									data-pilot-class={index + 1}
									data-class={shipClass}
									onclick={() => (seat.shipClass = shipClass)}
								>
									{SHIPS[shipClass].name}
								</button>
							{/each}
						</div>

						<p class="text-[0.5rem] uppercase tracking-[0.12em] text-muted-foreground">
							{SHIPS[seat.shipClass].name} · {seat.hue}
							{#if crowded(seat)}
								<span class="text-destructive-foreground"> · paint shared with another seat</span>
							{/if}
						</p>
					</li>
				{/each}
			</ol>
		</section>

		<section class="flex min-h-0 flex-col gap-1.5">
			<h3 class="text-[0.5625rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
				Fast-Pace Modifiers
			</h3>
			<ul class="flex flex-col gap-1">
				<li class="rounded-md border border-border bg-secondary/40 px-2 py-1.5" data-testid="rules-summary">
					<p class="text-[0.5625rem] leading-snug text-muted-foreground">
						{rounds} rounds, then the highest net worth (credits plus property value) wins. Off
						means last crew standing wins.
					</p>
				</li>
				{#each MODIFIERS as modifier (modifier.id)}
					<li class="flex items-start justify-between gap-2 rounded-md bg-secondary/40 px-2 py-1.5">
						<div class="min-w-0">
							<h4 class="text-[0.5625rem] font-semibold uppercase tracking-[0.1em]">
								{modifier.label}
							</h4>
							<p class="text-[0.5625rem] leading-snug text-muted-foreground">{modifier.blurb}</p>
						</div>
						<button
							type="button"
							class="chip chip--sm shrink-0"
							class:chip--on={modifiers[modifier.id]}
							aria-pressed={modifiers[modifier.id]}
							aria-label={`${modifier.label} modifier`}
							data-modifier={modifier.id}
							onclick={() => (modifiers[modifier.id] = !modifiers[modifier.id])}
						>
							{modifiers[modifier.id] ? 'On' : 'Off'}
						</button>
					</li>
				{/each}
			</ul>
		</section>
	</div>

	<footer class="flex shrink-0 flex-wrap items-center justify-between gap-2">
		<p class="min-w-0 text-[0.5625rem] text-muted-foreground">
			Hotseat: every pilot shares this screen, so pass the die with the handover banner.
		</p>
		<div class="flex shrink-0 items-center gap-1.5">
			<button
				type="button"
				class="text-[0.5rem] uppercase tracking-[0.14em] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
				data-action="reset-setup"
				onclick={reset}
			>
				Reset
			</button>
			<Button
				size="sm"
				class="h-8 text-[0.625rem]"
				data-action="launch"
				onclick={() =>
					launch()}
			>
				Launch Match
			</Button>
		</div>
	</footer>
</section>

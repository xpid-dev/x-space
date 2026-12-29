<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Switch } from "$lib/components/ui/switch";
	import {
		ChevronDown,
		CircleQuestionMark,
		FastForward,
		Gauge,
		History,
		Hourglass,
		Play,
		Swords,
		Users,
	} from "@lucide/svelte";
	import { SHIP_ICONS } from "$lib/card-copy";
	import { DEFAULT_PLAYERS, type PlayerCount } from "$lib/engine/game";
	import type {
		AiProfileId,
		GameConfig,
		PlayerConfig,
		PlayerController,
		SpeedModifiers,
	} from "$lib/engine/types";
	import { game } from "$lib/stores/game.svelte";
	import { cn } from "$lib/utils";
	import { onMount, tick } from "svelte";

	let crew = $state<PlayerCount>(2);
	const counts: readonly PlayerCount[] = [2, 3, 4];

	// Four roster slots; only the first `crew` join the match. Colors stay
	// distinct by swapping with whoever holds the picked swatch.
	let roster = $state<PlayerConfig[]>(DEFAULT_PLAYERS.map((p) => ({ ...p })));
	let quickStart = $state(false);
	let turnLimit = $state(false);
	let hostileTakeover = $state(false);

	/** Strategy profile tooltips (docs/7-milestone-ai-opponents.md §1). */
	const AI_PROFILES = ["conservative", "aggressive"] as const;
	const PROFILE_HINTS: Record<AiProfileId, string> = {
		conservative: "Conservative: keeps a credit cushion, buys safe, rides out traps.",
		aggressive: "Aggressive: spends to the buffer, seizes planets, buys its way out.",
	};

	function setController(slot: number, controller: PlayerController): void {
		roster = roster.map((p, i) => (i === slot ? { ...p, controller } : p));
	}

	// The profile picker expands the seat row by ~46px; on short viewports it
	// lands below the scroll band's fold (QA-2). Nudge it into view the moment
	// it appears instead of leaving a clipped sliver. Instant, not smooth: the
	// nudge is tiny, and instant is what reduced motion gets anyway.
	function configureAiSeat(slot: number, button: EventTarget | null): void {
		setController(slot, "ai");
		// tick() never rejects; `void` marks the deliberate fire-and-forget.
		void tick().then(() => {
			const row = button instanceof HTMLElement ? button.closest(".setup-pilot-row") : null;
			row?.querySelector(".setup-profile-toggle")?.scrollIntoView({ block: "nearest" });
		});
	}

	function setProfile(slot: number, aiProfile: AiProfileId): void {
		roster = roster.map((p, i) => (i === slot ? { ...p, aiProfile } : p));
	}

	function pickColor(slot: number, color: number): void {
		const current = roster[slot]?.colorIndex;
		if (current === undefined || current === color) return;
		// Swap with whoever holds the swatch — including inactive slots, so the
		// colors stay distinct even if the crew later grows into that seat.
		const holder = roster.findIndex((p, i) => i !== slot && p.colorIndex === color);
		roster = roster.map((p, i) => {
			if (i === slot) return { ...p, colorIndex: color };
			if (i === holder) return { ...p, colorIndex: current };
			return p;
		});
	}

	function startMatch(): void {
		const modifiers: SpeedModifiers = { quickStart, turnLimit, hostileTakeover };
		const players: readonly PlayerConfig[] = roster.slice(0, crew).map((p, i) => ({
			...p,
			name: p.name.trim() === "" ? (DEFAULT_PLAYERS[i]?.name ?? `Pilot ${String(i + 1)}`) : p.name.trim(),
		}));
		const config: GameConfig = { players, modifiers };
		game.start(config);
	}

	// Client-only: surface a resumable save (if any) once the screen mounts.
	onMount(() => {
		game.refreshResumeOffer();
	});

	// Fold affordance (M8 polish): the scroll band can hide the modifiers
	// (and lower roster rows) below the fold on short viewports. Show a
	// bottom fade + chevron exactly while content remains below the fold —
	// pointer-events: none, so it can never shadow a control (QA-2).
	let scrollEl = $state<HTMLElement | undefined>(undefined);
	let foldVisible = $state(false);

	function syncFold(): void {
		const el = scrollEl;
		if (!el) {
			foldVisible = false;
			return;
		}
		foldVisible = el.scrollHeight - el.scrollTop - el.clientHeight > 12;
	}

	$effect(() => {
		const el = scrollEl;
		if (!el) return;
		syncFold();
		el.addEventListener("scroll", syncFold, { passive: true });
		// The panel resizes with crew size, AI profile pickers and name edits;
		// observing it (plus the band) keeps the hint honest without polls.
		const observer = new ResizeObserver(syncFold);
		observer.observe(el);
		const panel = el.firstElementChild;
		if (panel) observer.observe(panel);
		return () => {
			el.removeEventListener("scroll", syncFold);
			observer.disconnect();
		};
	});

	const offer = $derived(game.resumeOffer);
	const offerRound = $derived(offer?.state.round ?? 0);
	const offerAlive = $derived(offer ? offer.state.players.filter((p) => !p.bankrupt).length : 0);
</script>

<main class="setup-root" aria-label="New game setup">
	<div class="setup-orbit setup-orbit--a" aria-hidden="true"></div>
	<div class="setup-orbit setup-orbit--b" aria-hidden="true"></div>

	<!-- Scroll region: title, roster and modifiers scroll inside this band.
	     The action dock below it lives in normal flow (QA-2), so the primary
	     CTA is always visible without ever covering a roster control. -->
	<div class="setup-scroll" bind:this={scrollEl}>
		<div class="setup-panel">
			<h1 class="setup-title">
				<span class="setup-title-top">SPACE</span>
				<span class="setup-title-bottom">MONOPOLY</span>
			</h1>
			<p class="setup-tagline">
				Hotseat strategy across 28 spaces of deep orbit — wormholes, event horizons and one
				Moon worth killing for.
			</p>

			{#if offer}
				<section class="setup-resume" data-testid="resume-offer" aria-label="Saved game found">
					<div class="setup-resume-copy">
						<h2 class="setup-resume-title">
							<History aria-hidden="true" /> Saved Expedition
						</h2>
						<p class="setup-resume-detail">
							Round {offerRound} · {offerAlive} {offerAlive === 1 ? "pilot" : "pilots"} solvent
						</p>
					</div>
					<div class="setup-resume-actions">
						<Button
							class="setup-resume-btn"
							size="lg"
							data-testid="resume-game"
							onclick={() => game.resume()}
						>
							<History aria-hidden="true" /> Resume Game
						</Button>
						<Button
							class="setup-resume-btn setup-resume-btn--ghost"
							variant="outline"
							size="lg"
							data-testid="start-new-game"
							onclick={() => game.dismissResumeOffer()}
						>
							<Play aria-hidden="true" /> Start New Game
						</Button>
					</div>
				</section>
			{/if}

			<section class="setup-crew" aria-labelledby="crew-label">
				<h2 id="crew-label" class="setup-section-label">
					<Users class="setup-section-icon" aria-hidden="true" /> Crew size
				</h2>
				<div class="setup-counts" role="radiogroup" aria-label="Number of players">
					{#each counts as count (count)}
						<Button
							variant={crew === count ? "default" : "outline"}
							role="radio"
							aria-checked={crew === count}
							class={cn("setup-count-btn", crew === count && "setup-count-btn--on")}
							onclick={() => (crew = count)}
						>
							{count}
						</Button>
					{/each}
				</div>

				<ul class="setup-pilots" data-testid="setup-pilots">
					{#each roster.slice(0, crew) as pilot, i (i)}
						{@const ShipIcon = SHIP_ICONS[pilot.iconIndex % SHIP_ICONS.length]}
						<li class="setup-pilot-row" style="--ship: var(--ship-{pilot.colorIndex + 1})">
							<span class="setup-pilot-avatar" aria-hidden="true">
								<ShipIcon class="setup-pilot-ship" />
							</span>
							<input
								class="setup-name-input"
								type="text"
								bind:value={roster[i].name}
								maxlength={14}
								spellcheck={false}
								aria-label={`Player ${String(i + 1)} name`}
								placeholder={DEFAULT_PLAYERS[i]?.name}
								data-testid={`setup-name-${String(i + 1)}`}
							/>
							<span class="setup-pick-group setup-pick-group--swatches" role="group" aria-label={`Player ${String(i + 1)} ship color`}>
								{#each [0, 1, 2, 3] as color (color)}
									<button
										type="button"
										class="setup-swatch"
										class:setup-swatch--on={pilot.colorIndex === color}
										style="--swatch: var(--ship-{color + 1})"
										aria-label={`Ship color ${String(color + 1)} for player ${String(i + 1)}`}
										aria-pressed={pilot.colorIndex === color}
										onclick={() => pickColor(i, color)}
									></button>
								{/each}
							</span>
							<span class="setup-pick-group setup-pick-group--icons" role="group" aria-label={`Player ${String(i + 1)} ship icon`}>
								{#each SHIP_ICONS as ShipIcon, iconIdx (iconIdx)}
									<button
										type="button"
										class="setup-icon-btn"
										class:setup-icon-btn--on={pilot.iconIndex === iconIdx}
										aria-label={`Ship icon ${String(iconIdx + 1)} for player ${String(i + 1)}`}
										aria-pressed={pilot.iconIndex === iconIdx}
										onclick={() => (roster[i] = { ...pilot, iconIndex: iconIdx })}
									>
										<ShipIcon class="setup-icon-glyph" aria-hidden="true" />
									</button>
								{/each}
							</span>
							<span class="setup-seat">
								<span
									class="setup-seat-toggle"
									role="radiogroup"
									aria-label={`Player ${String(i + 1)} controller`}
								>
									<button
										type="button"
										role="radio"
										class="setup-seat-btn"
										class:setup-seat-btn--on={pilot.controller === "human"}
										aria-checked={pilot.controller === "human"}
										title="A human pilot at this device"
										data-testid={`setup-seat-human-${String(i + 1)}`}
										onclick={() => setController(i, "human")}
									>
										Human
									</button>
									<button
										type="button"
										role="radio"
										class="setup-seat-btn"
										class:setup-seat-btn--on={pilot.controller === "ai"}
										aria-checked={pilot.controller === "ai"}
										title="An autonomous AI Pilot flies this seat"
										data-testid={`setup-seat-ai-${String(i + 1)}`}
										onclick={(e) => configureAiSeat(i, e.currentTarget)}
									>
										AI Pilot
									</button>
								</span>
								{#if pilot.controller === "ai"}
									<span
										class="setup-seat-toggle setup-profile-toggle"
										role="radiogroup"
										aria-label={`Player ${String(i + 1)} AI strategy`}
									>
										{#each AI_PROFILES as profile (profile)}
											<button
												type="button"
												role="radio"
												class="setup-seat-btn setup-profile-btn"
												class:setup-seat-btn--on={pilot.aiProfile === profile}
												aria-checked={pilot.aiProfile === profile}
												title={PROFILE_HINTS[profile]}
												data-testid={`setup-profile-${profile}-${String(i + 1)}`}
												onclick={() => setProfile(i, profile)}
											>
												{profile === "conservative" ? "Conservative" : "Aggressive"}
											</button>
										{/each}
									</span>
								{/if}
							</span>
						</li>
					{/each}
				</ul>
			</section>

			<section class="setup-mods" aria-labelledby="mods-label">
				<h2 id="mods-label" class="setup-section-label">
					<Gauge class="setup-section-icon" aria-hidden="true" /> Fast-Pace Modifiers
					<span class="setup-mods-hint">optional · all off by default</span>
				</h2>
				<div class="setup-mod">
					<span class="setup-mod-copy">
						<span class="setup-mod-name"><FastForward aria-hidden="true" /> Quick Start</span>
						<span class="setup-mod-desc"
							>Deal 2 random unowned properties to each player at game start.</span
						>
					</span>
					<Switch bind:checked={quickStart} class="setup-switch" aria-label="Quick Start modifier" />
				</div>
				<div class="setup-mod">
					<span class="setup-mod-copy">
						<span class="setup-mod-name"><Hourglass aria-hidden="true" /> Turn Limit</span>
						<span class="setup-mod-desc"
							>End the match after 20 rounds — highest net worth (credits + property value)
							wins.</span
						>
					</span>
					<Switch bind:checked={turnLimit} class="setup-switch" aria-label="Turn Limit modifier" />
				</div>
				<div class="setup-mod">
					<span class="setup-mod-copy">
						<span class="setup-mod-name"><Swords aria-hidden="true" /> Hostile Takeover</span>
						<span class="setup-mod-desc"
							>Landing on an opponent's un-upgraded planet lets you buy it from them for 2× base
							price.</span
						>
					</span>
					<Switch bind:checked={hostileTakeover} class="setup-switch" aria-label="Hostile Takeover modifier" />
				</div>
			</section>
		</div>
		<div class="setup-fold" class:setup-fold--on={foldVisible} aria-hidden="true">
			<ChevronDown class="setup-fold-icon" />
		</div>
	</div>

	<div class="setup-dock">
		<div class="setup-actions">
			<Button class="setup-start" size="lg" onclick={startMatch} data-testid="start-match">
				<Play aria-hidden="true" /> Start Match
			</Button>
			<Button
				class="setup-help"
				variant="outline"
				size="lg"
				onclick={() => game.openHelp()}
				data-testid="setup-help"
			>
				<CircleQuestionMark aria-hidden="true" /> How to Play
			</Button>
		</div>
		<p class="setup-footnote">2–4 pilots · human or AI · one device</p>
	</div>
</main>
<script lang="ts">
	import { CircleQuestionMark, History, Rocket, SlidersHorizontal, Users } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent } from "$lib/components/ui/card";
	import { Switch } from "$lib/components/ui/switch";
	import { DEFAULT_SHIP_ICONS } from "$lib/engine/game";
	import type { GameState, ShipColorId, ShipIconId, ShipSetup, SpeedModifiers } from "$lib/engine/types";
	import GraphicsToggle from "$lib/components/hud/GraphicsToggle.svelte";
	import MuteToggle from "$lib/components/hud/MuteToggle.svelte";
	import { DEFAULT_ROSTER, SHIP_COLORS } from "$lib/ship-colors";
	import { SHIP_ICON_IDS, SHIP_ICONS } from "$lib/ship-icons";

	/** Everything the launch button hands to a new match. */
	export interface LaunchConfig {
		players: ShipSetup[];
		modifiers: SpeedModifiers;
	}

	let { onStart, onHelp, saved = null, onResume, onDiscard }: {
		onStart: (config: LaunchConfig) => void;
		onHelp: () => void;
		/** A resumable match detected at boot (null when storage is empty/corrupt). */
		saved?: GameState | null;
		onResume: () => void;
		onDiscard: () => void;
	} = $props();

	interface CrewSlot {
		name: string;
		color: ShipColorId;
		icon: ShipIconId;
	}

	const counts = [2, 3, 4] as const;
	const colorIds = Object.keys(SHIP_COLORS) as ShipColorId[];

	let crew = $state<2 | 3 | 4>(2);
	let slots = $state<CrewSlot[]>(
		DEFAULT_ROSTER.map((member, id) => ({
			name: member.name,
			color: member.color,
			icon: DEFAULT_SHIP_ICONS[id]!,
		})),
	);
	let quickStart = $state(false);
	let turnLimit = $state(false);
	let hostileTakeover = $state(false);

	const visibleSlots = $derived(slots.slice(0, crew));

	function selectCount(next: 2 | 3 | 4): void {
		crew = next;
	}

	function onKeydown(event: KeyboardEvent): void {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target;
		if (target instanceof HTMLElement && target.closest("input, textarea, [contenteditable]")) {
			return;
		}
		if (event.key === "ArrowRight" || event.key === "ArrowDown") {
			selectCount(crew === 4 ? 2 : ((crew + 1) as 2 | 3 | 4));
			event.preventDefault();
		} else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
			selectCount(crew === 2 ? 4 : ((crew - 1) as 2 | 3 | 4));
			event.preventDefault();
		}
	}

	/** True when another visible slot already flies this color. */
	function colorTaken(color: ShipColorId, except: number): boolean {
		return visibleSlots.some((slot, index) => index !== except && slot.color === color);
	}

	/** Pick a color; if a rival holds it, swap silhouettes so crews stay distinct. */
	function pickColor(index: number, color: ShipColorId): void {
		const rival = visibleSlots.findIndex(
			(slot, other) => other !== index && slot.color === color,
		);
		const previous = slots[index]!.color;
		slots[index] = { ...slots[index]!, color };
		if (rival !== -1) {
			slots[rival] = { ...slots[rival]!, color: previous };
		}
	}

	function pickIcon(index: number, icon: ShipIconId): void {
		slots[index] = { ...slots[index]!, icon };
	}

	function launch(): void {
		onStart({
			players: visibleSlots.map((slot) => ({
				name: slot.name,
				shipColor: slot.color,
				shipIcon: slot.icon,
			})),
			modifiers: { quickStart, turnLimit, hostileTakeover },
		});
	}

	const MODIFIERS = [
		{
			key: "quick-start" as const,
			name: "Quick Start",
			desc: "Deal 2 random unowned planets to each captain at launch.",
			get: () => quickStart,
			set: (value: boolean) => (quickStart = value),
		},
		{
			key: "turn-limit" as const,
			name: "Turn Limit",
			desc: "End the match after 20 rounds — highest net worth wins.",
			get: () => turnLimit,
			set: (value: boolean) => (turnLimit = value),
		},
		{
			key: "hostile-takeover" as const,
			name: "Hostile Takeover",
			desc: "Landing on a rival's unbuilt planet offers a 2× list buyout.",
			get: () => hostileTakeover,
			set: (value: boolean) => (hostileTakeover = value),
		},
	];
</script>

<svelte:window onkeydown={onKeydown} />

<main
	class="flex min-h-dvh justify-center overflow-y-auto p-4 sm:p-8"
	aria-labelledby="setup-title"
>
	<div class="meteor" aria-hidden="true"></div>

	<Card
		class="setup-console my-auto w-full max-w-3xl border-border/80 bg-card/85 shadow-[0_0_60px_-18px_var(--void-glow)] backdrop-blur-sm"
	>
		<CardContent class="flex flex-col gap-6 p-5 sm:gap-7 sm:p-9">
			{#if saved}
				<div class="resume" data-resume-banner role="group" aria-label="Resume saved mission">
					<span class="resume__icon" aria-hidden="true">
						<History size={16} />
					</span>
					<div class="resume__copy">
						<span class="resume__title">Saved mission found</span>
						<span class="resume__detail">
							Turn {saved.turn} ·
							{saved.players.filter((player) => !player.bankrupt).length} ships flying ·
							{saved.players.map((player) => player.name).join(", ")}
						</span>
					</div>
					<div class="resume__actions">
						<Button size="sm" data-action="resume" onclick={onResume}>
							<Rocket size={13} aria-hidden="true" />
							Resume game
						</Button>
						<Button
							variant="ghost"
							size="sm"
							data-action="discard-save"
							onclick={onDiscard}
						>
							Start new game
						</Button>
					</div>
				</div>
			{/if}

			<header class="space-y-3 text-center">
				<p class="text-[11px] font-semibold tracking-[0.35em] text-primary/90 uppercase">
					Orbital Command · New Game
				</p>
				<h1 id="setup-title" class="text-4xl font-bold tracking-tight text-balance sm:text-5xl">
					SPACE
					<span
						class="bg-gradient-to-r from-cyan-300 via-sky-400 to-fuchsia-400 bg-clip-text text-transparent"
						>MONOPOLY</span
					>
				</h1>
				<p class="text-sm text-muted-foreground">
					Twenty-eight spaces around a dying solar system. One Moon worth killing for.
				</p>
			</header>

			<section aria-label="Crew size" class="space-y-3">
				<div
					class="flex items-center gap-2 text-[11px] font-semibold tracking-[0.25em] text-muted-foreground uppercase"
				>
					<Users class="size-3.5" aria-hidden="true" />
					Crew size
				</div>
				<div
					role="radiogroup"
					aria-label="Number of players"
					class="grid grid-cols-3 gap-3"
				>
					{#each counts as count (count)}
						<button
							type="button"
							role="radio"
							aria-checked={crew === count}
							onclick={() => selectCount(count)}
							class="group flex flex-col items-center gap-2 rounded-xl border px-3 py-3.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring {crew ===
								count
								? 'border-primary bg-primary/10'
								: 'border-border hover:border-primary/60'}"
						>
							<span
								class="text-2xl font-bold tabular-nums {crew === count
									? 'text-primary'
									: 'text-foreground/80'}"
							>
								{count}
							</span>
							<span class="flex items-center gap-1" aria-hidden="true">
								{#each slots.slice(0, count) as slot (slot.color)}
									<span
										class="size-2 rounded-full"
										style="background: {SHIP_COLORS[slot.color].css}; box-shadow: 0 0 6px {SHIP_COLORS[slot.color].glow};"
									></span>
								{/each}
							</span>
							<span
								class="text-[10px] font-semibold tracking-[0.2em] text-muted-foreground uppercase"
							>
								{count} players
							</span>
						</button>
					{/each}
				</div>
			</section>

			<section aria-label="Flight roster" class="space-y-3">
				<div class="flex items-center justify-between gap-2">
					<span
						class="text-[11px] font-semibold tracking-[0.25em] text-muted-foreground uppercase"
					>
						Flight roster
					</span>
					<span class="text-[10px] text-muted-foreground/80">
						Callsigns, hull colors &amp; silhouettes
					</span>
				</div>
				<ul class="flex flex-col gap-2">
					{#each visibleSlots as slot, index (index)}
						{@const ship = SHIP_COLORS[slot.color]}
						{@const silhouette = SHIP_ICONS[slot.icon]}
						{@const Silhouette = silhouette.Icon}
						<li
							class="slot"
							data-slot={index}
							style="--ship: {ship.css}; --ship-glow: {ship.glow};"
						>
							<span class="slot__preview" aria-hidden="true">
								<Silhouette size={15} />
							</span>

							<div class="slot__identity">
								<label class="slot__label" for="callsign-{index}">Player {index + 1}</label>
								<input
									id="callsign-{index}"
									class="slot__name"
									type="text"
									value={slot.name}
									maxlength={14}
									placeholder={DEFAULT_ROSTER[index]!.name}
									aria-label="Player {index + 1} callsign"
									oninput={(event) => {
										const value = event.currentTarget.value;
										slots[index] = { ...slot, name: value };
									}}
								/>
							</div>

							<div class="slot__picker" role="group" aria-label="Player {index + 1} ship color">
								{#each colorIds as color (color)}
									<button
										type="button"
										class="slot__swatch"
										class:slot__swatch--on={slot.color === color}
										class:slot__swatch--taken={colorTaken(color, index) && slot.color !== color}
										aria-label={SHIP_COLORS[color].label}
										aria-pressed={slot.color === color}
										title={colorTaken(color, index) && slot.color !== color
											? `${SHIP_COLORS[color].label} (swaps with its current pilot)`
											: SHIP_COLORS[color].label}
										onclick={() => pickColor(index, color)}
										style="--swatch: {SHIP_COLORS[color].css}; --swatch-glow: {SHIP_COLORS[color].glow};"
									></button>
								{/each}
							</div>

							<div class="slot__picker" role="group" aria-label="Player {index + 1} ship silhouette">
								{#each SHIP_ICON_IDS as iconId (iconId)}
									{@const option = SHIP_ICONS[iconId]}
									{@const OptionIcon = option.Icon}
									<button
										type="button"
										class="slot__icon"
										class:slot__icon--on={slot.icon === iconId}
										aria-label={option.label}
										aria-pressed={slot.icon === iconId}
										title={option.label}
										onclick={() => pickIcon(index, iconId)}
									>
										<OptionIcon size={13} />
									</button>
								{/each}
							</div>
						</li>
					{/each}
				</ul>
			</section>

			<section aria-label="Fast-Pace modifiers" class="space-y-3">
				<div
					class="flex items-center gap-2 text-[11px] font-semibold tracking-[0.25em] text-muted-foreground uppercase"
				>
					<SlidersHorizontal class="size-3.5" aria-hidden="true" />
					Fast-Pace modifiers
					<span class="normal-case tracking-normal text-muted-foreground/70">
						— optional, all off by default
					</span>
				</div>
				<div class="flex flex-col gap-2">
					{#each MODIFIERS as modifier (modifier.key)}
						<div class="modifier" data-modifier={modifier.key}>
							<div class="modifier__copy">
								<span class="modifier__name">{modifier.name}</span>
								<span class="modifier__desc">{modifier.desc}</span>
							</div>
							<Switch
								checked={modifier.get()}
								onCheckedChange={modifier.set}
								aria-label="{modifier.name} modifier"
							/>
						</div>
					{/each}
				</div>
			</section>

			<footer class="flex flex-col items-center gap-3">
				<Button
					size="lg"
					class="w-full text-sm font-bold tracking-[0.2em] uppercase sm:w-auto sm:px-10"
					onclick={launch}
					data-action="launch"
				>
					<Rocket class="size-4" aria-hidden="true" />
					Launch mission
				</Button>
				<div class="flex items-center gap-3">
					<button type="button" class="setup-help" data-action="help" onclick={onHelp}>
						<CircleQuestionMark class="size-3.5" aria-hidden="true" />
						How to play
					</button>
					<GraphicsToggle />
					<MuteToggle />
				</div>
				<p class="text-center text-[11px] text-muted-foreground">
					Hotseat play — pass the controls each turn. Everyone launches from Earth with 1,500 CR.
					Your mission auto-saves after every turn.
				</p>
			</footer>
		</CardContent>
	</Card>
</main>

<style>
	.resume {
		display: flex;
		align-items: center;
		gap: 0.8rem;
		flex-wrap: wrap;
		padding: 0.7rem 0.9rem;
		border: 1px solid oklch(0.55 0.12 220 / 0.5);
		border-radius: 12px;
		background:
			radial-gradient(ellipse 90% 160% at 0% 50%, oklch(0.3 0.09 230 / 0.25), transparent 60%),
			oklch(0.17 0.03 262 / 0.8);
		box-shadow: 0 0 22px -10px oklch(0.6 0.15 220 / 0.6);
	}

	.resume__icon {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		flex-shrink: 0;
		border-radius: 9px;
		color: oklch(0.85 0.12 220);
		border: 1px solid oklch(0.5 0.1 230 / 0.6);
		background: oklch(0.2 0.04 262);
	}

	.resume__copy {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
		flex: 1 1 10rem;
	}

	.resume__title {
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: oklch(0.92 0.01 240);
	}

	.resume__detail {
		font-size: 10.5px;
		line-height: 1.4;
		color: oklch(0.68 0.02 250);
	}

	.resume__actions {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-shrink: 0;
	}

	.slot {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		padding: 0.5rem 0.7rem;
		border: 1px solid oklch(0.32 0.04 262 / 0.8);
		border-radius: 12px;
		background:
			radial-gradient(ellipse 60% 140% at 0% 50%, color-mix(in srgb, var(--ship) 9%, transparent), transparent 60%),
			oklch(0.16 0.028 262 / 0.7);
		transition: border-color 0.2s ease, box-shadow 0.2s ease;
	}

	.slot:hover {
		border-color: color-mix(in srgb, var(--ship) 45%, oklch(0.32 0.04 262));
		box-shadow: 0 0 16px -8px var(--ship-glow);
	}

	.slot__preview {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		flex-shrink: 0;
		border-radius: 999px;
		color: var(--ship);
		border: 1.5px solid var(--ship);
		background:
			radial-gradient(circle at 35% 28%, color-mix(in srgb, var(--ship) 30%, transparent), transparent 62%),
			oklch(0.15 0.02 260);
		box-shadow: 0 0 12px -3px var(--ship-glow);
	}

	.slot__identity {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
		flex: 1 1 9rem;
	}

	.slot__label {
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: oklch(0.6 0.03 250);
		cursor: pointer;
	}

	.slot__name {
		width: 100%;
		min-width: 0;
		padding: 0.3rem 0.55rem;
		border: 1px solid oklch(0.36 0.04 262);
		border-radius: 8px;
		font-size: 13px;
		font-weight: 600;
		color: oklch(0.95 0.01 240);
		background: oklch(0.13 0.02 262 / 0.8);
		transition: border-color 0.15s ease, box-shadow 0.15s ease;
	}

	.slot__name::placeholder {
		color: oklch(0.45 0.03 250);
	}

	.slot__name:focus {
		outline: none;
		border-color: var(--ship);
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--ship) 30%, transparent);
	}

	.slot__picker {
		display: flex;
		align-items: center;
		gap: 4px;
		flex-shrink: 0;
	}

	.slot__swatch {
		width: 18px;
		height: 18px;
		border-radius: 999px;
		border: 2px solid transparent;
		background: var(--swatch);
		box-shadow: 0 0 8px -2px var(--swatch-glow);
		cursor: pointer;
		transition: transform 0.12s ease, border-color 0.12s ease, opacity 0.12s ease;
	}

	.slot__swatch:hover {
		transform: scale(1.15);
	}

	.slot__swatch--on {
		border-color: oklch(0.95 0.01 240);
		transform: scale(1.12);
	}

	.slot__swatch--taken {
		opacity: 0.35;
	}

	.slot__icon {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 8px;
		border: 1px solid oklch(0.36 0.04 262);
		color: oklch(0.66 0.03 250);
		background: oklch(0.15 0.025 262 / 0.8);
		cursor: pointer;
		transition: color 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease;
	}

	.slot__icon:hover {
		color: oklch(0.9 0.02 240);
		border-color: oklch(0.5 0.06 255);
	}

	.slot__icon--on {
		color: var(--ship);
		border-color: var(--ship);
		box-shadow: 0 0 10px -3px var(--ship-glow), inset 0 0 8px -5px var(--ship-glow);
	}

	.modifier {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.9rem;
		padding: 0.55rem 0.75rem;
		border: 1px solid oklch(0.3 0.04 262 / 0.75);
		border-radius: 11px;
		background: oklch(0.16 0.026 262 / 0.65);
	}

	.modifier__copy {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.modifier__name {
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: oklch(0.92 0.01 240);
	}

	.modifier__desc {
		font-size: 10.5px;
		line-height: 1.4;
		color: oklch(0.66 0.02 250);
	}

	.setup-help {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.35rem 0.9rem;
		border-radius: 999px;
		border: 1px solid oklch(0.38 0.05 262);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: oklch(0.78 0.03 250);
		background: oklch(0.17 0.03 262 / 0.7);
		cursor: pointer;
		transition: color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
	}

	.setup-help:hover {
		color: oklch(0.93 0.01 240);
		border-color: oklch(0.55 0.1 240);
		box-shadow: 0 0 14px -5px oklch(0.6 0.15 220 / 0.7);
	}

	@media (max-width: 560px) {
		.slot {
			flex-wrap: wrap;
		}

		.slot__identity {
			flex: 1 1 100%;
			order: -1;
		}
	}
</style>
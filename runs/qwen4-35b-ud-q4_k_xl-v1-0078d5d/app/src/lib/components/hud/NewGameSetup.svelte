<script lang="ts">
	import Orbit from '@lucide/svelte/icons/orbit';
	import Radar from '@lucide/svelte/icons/radar';
	import Rocket from '@lucide/svelte/icons/rocket';
	import Satellite from '@lucide/svelte/icons/satellite';
	import { Button } from '$lib/components/ui/button';
	import {
		Content,
		Description,
		Footer,
		Header,
		Root as Dialog,
		Title,
	} from '$lib/components/ui/dialog';
	import { Switch } from '$lib/components/ui/switch';
	import type { PlayerColor, PlayerCount, PlayerIcon } from '$lib/engine/types';
	import {
		closeSetup,
		launchSetupGame,
		setDraftColor,
		setDraftIcon,
		setDraftModifier,
		setDraftName,
		setDraftPlayerCount,
		setupDraftState,
		setupScreenOpen,
	} from '$lib/stores/game.svelte';
	import { cn } from '$lib/utils';

	const draft = $derived(setupDraftState());
	const open = $derived(setupScreenOpen());

	const COLORS: { id: PlayerColor; swatch: string; label: string }[] = [
		{ id: 'cyan', swatch: 'bg-cyan-400', label: 'Cyan' },
		{ id: 'amber', swatch: 'bg-amber-400', label: 'Amber' },
		{ id: 'fuchsia', swatch: 'bg-fuchsia-400', label: 'Fuchsia' },
		{ id: 'emerald', swatch: 'bg-emerald-400', label: 'Emerald' },
	];
	const ICONS: { id: PlayerIcon; icon: typeof Rocket; label: string }[] = [
		{ id: 'rocket', icon: Rocket, label: 'Rocket' },
		{ id: 'satellite', icon: Satellite, label: 'Satellite' },
		{ id: 'orbit', icon: Orbit, label: 'Orbit' },
		{ id: 'radar', icon: Radar, label: 'Radar' },
	];

	function colorTakenByOther(seat: number, color: PlayerColor): boolean {
		return draft.players.some((player, other) => other !== seat && player.color === color);
	}

	const MODIFIERS = [
		{
			key: "quickStart",
			label: "Quick Start",
			description: "Deal 2 random unowned properties to each player at game start.",
		},
		{
			key: "turnLimit",
			label: "Turn Limit",
			description: "Match ends after 20 rounds — highest net worth wins.",
		},
		{
			key: "hostileTakeover",
			label: "Hostile Takeover",
			description:
				"Landing on an opponent's un-upgraded planet lets you buy it for 2× base price.",
		},
	] as const;
</script>

<!-- New Game Setup: commanders, ships & Fast-Pace Modifiers. -->
<Dialog
	{open}
	onOpenChange={(next) => {
		if (!next) closeSetup();
	}}
>
	<Content showClose={false} class="max-w-lg" data-testid="new-game-setup-dialog">
		<Header>
			<Title class="text-lg tracking-tight uppercase">New Mission Setup</Title>
			<Description>
				Crew up your fleet and bend the rules with optional Fast-Pace Modifiers.
			</Description>
		</Header>

		<div class="flex flex-col gap-4">
			<!-- Player count -->
			<div class="flex items-center gap-2" role="group" aria-label="Player count">
				<span
					class="w-24 shrink-0 text-xs font-semibold tracking-widest text-muted-foreground uppercase"
				>
					Commanders
				</span>
				{#each [2, 3, 4] as option (option)}
					<button
						type="button"
						class="rounded-md border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none {draft.playerCount ===
						option
							? 'border-ring/70 bg-accent text-foreground'
							: 'border-border bg-background/60 text-muted-foreground'}"
						onclick={() => setDraftPlayerCount(option as PlayerCount)}
						data-testid="setup-count-{option}"
						aria-pressed={draft.playerCount === option}
					>
						{option}P
					</button>
				{/each}
			</div>

			<!-- Per-player configuration -->
			<ul class="grid gap-2 sm:grid-cols-2">
				{#each Array.from({ length: draft.playerCount }, (_, seat) => seat) as seat (seat)}
					<li
						class="flex flex-col gap-2 rounded-lg border border-border/70 bg-background/40 p-2.5"
						data-testid="setup-player-{seat}"
					>
						<div class="flex items-center gap-2">
							<span
								class={cn(
									"size-2.5 shrink-0 rounded-full",
									COLORS.find((color) => color.id === draft.players[seat].color)?.swatch
								)}
								aria-hidden="true"
							></span>
							<input
								type="text"
								value={draft.players[seat].name}
								placeholder="Player {seat + 1}"
								maxlength="16"
								class="w-full rounded-md border border-border bg-background px-2 py-1 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
								aria-label="Player {seat + 1} name"
								data-testid="setup-name-{seat}"
								oninput={(event) => setDraftName(seat, event.currentTarget.value)}
							/>
						</div>
						<div class="flex items-center gap-1.5">
							{#each COLORS as color (color.id)}
								<button
									type="button"
									class={cn(
										"size-5 rounded-full border-2 transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
										color.swatch,
										draft.players[seat].color === color.id
											? "border-foreground"
											: "border-transparent",
										colorTakenByOther(seat, color.id) && "opacity-30"
									)}
									onclick={() => setDraftColor(seat, color.id)}
									title={color.label}
									aria-label="Player {seat + 1} color {color.label}"
									data-testid="setup-color-{seat}-{color.id}"
									aria-pressed={draft.players[seat].color === color.id}
								></button>
							{/each}
							<span class="mx-1 h-4 w-px bg-border" aria-hidden="true"></span>
							{#each ICONS as ship (ship.id)}
								{@const ShipGlyph = ship.icon}
								<button
									type="button"
									class={cn(
										"flex size-6 items-center justify-center rounded-md border transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
										draft.players[seat].icon === ship.id
											? "border-ring/70 bg-accent text-foreground"
											: "border-border text-muted-foreground hover:bg-accent/60"
									)}
									onclick={() => setDraftIcon(seat, ship.id)}
									title={ship.label}
									aria-label="Player {seat + 1} ship {ship.label}"
									data-testid="setup-icon-{seat}-{ship.id}"
									aria-pressed={draft.players[seat].icon === ship.id}
								>
									<ShipGlyph class="size-3.5" />
								</button>
							{/each}
						</div>
					</li>
				{/each}
			</ul>

			<!-- Fast-Pace Modifiers -->
			<div class="flex flex-col gap-2">
				<span class="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
					Fast-Pace Modifiers
				</span>
				{#each MODIFIERS as modifier (modifier.key)}
					<label
						class="flex cursor-pointer items-center gap-3 rounded-lg border border-border/70 bg-background/40 px-3 py-2 hover:bg-accent/40"
						data-testid="modifier-{modifier.key}"
					>
						<Switch
							checked={draft.speed[modifier.key]}
							onCheckedChange={(next) => setDraftModifier(modifier.key, next)}
							data-testid="toggle-{modifier.key}"
						/>
						<span class="flex min-w-0 flex-col">
							<span class="text-sm font-medium">{modifier.label}</span>
							<span class="text-xs text-muted-foreground">{modifier.description}</span>
						</span>
					</label>
				{/each}
			</div>
		</div>

		<Footer class="sm:justify-end">
			<Button variant="outline" onclick={closeSetup} data-testid="cancel-setup-button">
				Cancel
			</Button>
			<Button onclick={launchSetupGame} data-testid="launch-button">
				<Rocket class="size-4" />
				Launch Mission
			</Button>
		</Footer>
	</Content>
</Dialog>
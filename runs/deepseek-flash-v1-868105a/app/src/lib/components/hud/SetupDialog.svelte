<script lang="ts">
	import { Check, Rocket, Sparkles, Swords, Timer, Users, X, Zap } from '@lucide/svelte';
	import { untrack } from 'svelte';
	import ShipGlyph from '$lib/components/board/ShipGlyph.svelte';
	import { PLAYER_HEX } from '$lib/components/board/theme';
	import GraphicsToggle from '$lib/components/hud/GraphicsToggle.svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import {
		Content as DialogContent,
		Description as DialogDescription,
		Footer as DialogFooter,
		Header as DialogHeader,
		Root as DialogRoot,
		Title as DialogTitle
	} from '$lib/components/ui/dialog';
	import { Switch } from '$lib/components/ui/switch';
	import {
		PLAYER_COLORS,
		PLAYER_ICONS,
		PLAYER_NAMES,
		type NewGameOptions,
		type PlayerCount
	} from '$lib/engine/game';
	import type { PlayerColor, ShipIcon, SpeedModifiers } from '$lib/engine/types';
	import { graphicsSession } from '$lib/stores/graphics.svelte';

	interface SetupPlayer {
		name: string;
		color: PlayerColor;
		icon: ShipIcon;
	}

	let {
		playerCount,
		onStart,
		onClose
	}: {
		playerCount: PlayerCount;
		onStart: (count: PlayerCount, options: NewGameOptions) => void;
		onClose: () => void;
	} = $props();

	const PLAYER_COUNTS: readonly PlayerCount[] = [2, 3, 4];

	let count = $state<PlayerCount>(untrack(() => playerCount));
	let players = $state<SetupPlayer[]>(
		Array.from({ length: 4 }, (_, index) => ({
			name: PLAYER_NAMES[index] ?? `Pilot ${index + 1}`,
			color: PLAYER_COLORS[index] ?? 'cyan',
			icon: PLAYER_ICONS[index] ?? 'rocket'
		}))
	);
	let modifiers = $state<SpeedModifiers>({
		quickStart: false,
		turnLimit: false,
		hostileTakeover: false
	});

	function setCount(next: PlayerCount): void {
		count = next;
	}

	function chooseColor(index: number, color: PlayerColor): void {
		const current = players[index];
		if (!current || current.color === color) return;

		const rival = players.findIndex(
			(player, playerIndex) => playerIndex < count && playerIndex !== index && player.color === color
		);
		if (rival >= 0) {
			const rivalPlayer = players[rival];
			if (rivalPlayer) rivalPlayer.color = current.color;
		}
		current.color = color;
	}

	function launch(): void {
		onStart(count, {
			players: players.slice(0, count).map((player) => ({
				name: player.name.trim() || `Pilot ${players.indexOf(player) + 1}`,
				color: player.color,
				icon: player.icon
			})),
			modifiers: { ...modifiers }
		});
		onClose();
	}
</script>

<DialogRoot open={true} onOpenChange={(open) => (!open ? onClose() : undefined)}>
	<DialogContent
		class="setup-dialog"
		showClose={false}
		data-testid="setup-dialog"
		onEscapeKeydown={(event) => event.preventDefault()}
		onInteractOutside={(event) => event.preventDefault()}
	>
		<DialogHeader class="setup-header">
			<div class="setup-kicker">
				<Rocket size={14} strokeWidth={2.2} aria-hidden="true" />
				New game setup
			</div>
			<DialogTitle class="setup-title">Configure the flight deck</DialogTitle>
			<DialogDescription class="setup-description">
				Pick your pilots, ship colours, and optional fast-pace rules before launch.
			</DialogDescription>
		</DialogHeader>

		<div class="setup-section">
			<div class="section-head">
				<span class="section-label">
					<Users size={13} strokeWidth={2.2} aria-hidden="true" />
					Pilots
				</span>
				<div class="count-selector" role="group" aria-label="Player count">
					{#each PLAYER_COUNTS as option (option)}
						<Button
							size="sm"
							variant={count === option ? 'secondary' : 'ghost'}
							class="count-option"
							aria-pressed={count === option}
							onclick={() => setCount(option)}
							data-testid={`setup-count-${option}`}
						>
							{option}P
						</Button>
					{/each}
				</div>
			</div>

			<div class="pilot-list">
				{#each players.slice(0, count) as player, index (index)}
					<div
						class="pilot-row"
						style:--ship={PLAYER_HEX[player.color]}
						data-testid={`setup-player-${index}`}
					>
						<span class="pilot-mark" aria-hidden="true">
							<ShipGlyph icon={player.icon} size={16} strokeWidth={2.1} />
						</span>
						<div class="pilot-fields">
							<label class="pilot-name-label" for={`pilot-name-${index}`}>
								P{index + 1} call sign
							</label>
							<input
								id={`pilot-name-${index}`}
								class="pilot-name"
								bind:value={player.name}
								maxlength="18"
								autocomplete="off"
								spellcheck="false"
								data-testid={`setup-name-${index}`}
							/>
							<div class="pilot-pickers">
								<div class="swatches" role="group" aria-label={`Ship colour for P${index + 1}`}>
									{#each PLAYER_COLORS as color (color)}
										<button
											type="button"
											class={['swatch', { 'swatch-selected': player.color === color }]}
											style:--swatch={PLAYER_HEX[color]}
											aria-label={`${color} ship`}
											aria-pressed={player.color === color}
											onclick={() => chooseColor(index, color)}
											data-testid={`setup-color-${index}-${color}`}
										></button>
									{/each}
								</div>
								<div class="icons" role="group" aria-label={`Ship icon for P${index + 1}`}>
									{#each PLAYER_ICONS as icon (icon)}
										<button
											type="button"
											class={['icon-option', { 'icon-selected': player.icon === icon }]}
											aria-label={`${icon} ship`}
											aria-pressed={player.icon === icon}
											onclick={() => (player.icon = icon)}
											data-testid={`setup-icon-${index}-${icon}`}
										>
											<ShipGlyph {icon} size={13} strokeWidth={2} />
										</button>
									{/each}
								</div>
							</div>
						</div>
					</div>
				{/each}
			</div>
		</div>

		<div class="setup-section">
			<div class="section-head">
				<span class="section-label">
					<Zap size={13} strokeWidth={2.2} aria-hidden="true" />
					Fast-pace modifiers
				</span>
				<Badge variant="outline" class="optional-badge">Optional</Badge>
			</div>

			<div class="modifier-list">
				<label class="modifier" for="modifier-quick-start">
					<span class="modifier-icon" aria-hidden="true"><Zap size={15} strokeWidth={2} /></span>
					<span class="modifier-copy">
						<span class="modifier-title">Quick Start</span>
						<span class="modifier-text">Deal 2 random unowned properties to each pilot.</span>
					</span>
					<Switch id="modifier-quick-start" bind:checked={modifiers.quickStart} />
				</label>

				<label class="modifier" for="modifier-turn-limit">
					<span class="modifier-icon" aria-hidden="true"><Timer size={15} strokeWidth={2} /></span>
					<span class="modifier-copy">
						<span class="modifier-title">Turn Limit</span>
						<span class="modifier-text">
							End after 20 rounds. Highest net worth wins.
						</span>
					</span>
					<Switch id="modifier-turn-limit" bind:checked={modifiers.turnLimit} />
				</label>

				<label class="modifier" for="modifier-hostile-takeover">
					<span class="modifier-icon" aria-hidden="true"><Swords size={15} strokeWidth={2} /></span>
					<span class="modifier-copy">
						<span class="modifier-title">Hostile Takeover</span>
						<span class="modifier-text">
							Seize un-upgraded rival planets for 2× base price on landing.
						</span>
					</span>
					<Switch id="modifier-hostile-takeover" bind:checked={modifiers.hostileTakeover} />
				</label>
			</div>
		</div>

		<div class="setup-section">
			<div class="section-head">
				<span class="section-label">
					<Sparkles size={13} strokeWidth={2.2} aria-hidden="true" />
					Visual mode
				</span>
				<Badge variant="outline" class="optional-badge">Saved</Badge>
			</div>
			<div class="visual-row">
				<GraphicsToggle testIdPrefix="setup-graphics" />
				<p class="visual-help" data-testid="setup-graphics-status">{graphicsSession.status}</p>
			</div>
		</div>

		<DialogFooter class="setup-actions">
			<Button variant="ghost" class="cancel-button" onclick={onClose} data-testid="close-setup-button">
				<X size={15} strokeWidth={2} aria-hidden="true" />
				Cancel
			</Button>
			<Button class="launch-button" onclick={launch} data-testid="start-game-button">
				<Check size={16} strokeWidth={2.4} aria-hidden="true" />
				Launch Mission
			</Button>
		</DialogFooter>
	</DialogContent>
</DialogRoot>

<style>
	:global(.setup-dialog) {
		display: flex;
		width: min(94vw, 34rem);
		max-height: min(90dvh, 44rem);
		flex-direction: column;
		gap: 0.9rem;
		overflow: auto;
		border: 1px solid rgb(56 189 248 / 0.26);
		border-radius: 1.15rem;
		background:
			radial-gradient(ellipse at 12% 0%, rgb(34 211 238 / 0.13), transparent 44%),
			radial-gradient(ellipse at 90% 102%, rgb(168 85 247 / 0.12), transparent 46%),
			linear-gradient(160deg, #0b1628, #050a14 74%);
		padding: 1.2rem 1.3rem 1.15rem;
		color: #e2e8f0;
		box-shadow:
			0 34px 90px -22px rgb(0 0 0 / 0.94),
			inset 0 1px 0 rgb(255 255 255 / 0.07);
	}

	:global(.setup-header) {
		gap: 0.35rem;
		text-align: left;
	}

	.setup-kicker {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		color: #67e8f9;
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.13em;
		text-transform: uppercase;
	}

	:global(.setup-title) {
		color: #f8fafc;
		font-size: clamp(1.45rem, 3.4vw, 1.95rem);
		font-weight: 750;
		line-height: 1;
		letter-spacing: -0.035em;
	}

	:global(.setup-description) {
		color: #94a3b8;
		font-size: 0.74rem;
		line-height: 1.4;
	}

	.setup-section {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding-top: 0.15rem;
	}

	.section-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.section-label {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		color: #cbd5e1;
		font-size: 0.58rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
	}

	.count-selector {
		display: flex;
		gap: 0.15rem;
		padding: 0.12rem;
		border: 1px solid rgb(148 163 184 / 0.14);
		border-radius: 0.5rem;
		background: rgb(2 6 23 / 0.45);
	}

	:global(.count-option) {
		height: 1.55rem;
		padding: 0 0.5rem;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.62rem;
	}

	:global(.optional-badge) {
		border-color: rgb(148 163 184 / 0.22);
		color: #94a3b8;
		font-size: 0.5rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	.pilot-list,
	.modifier-list {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.visual-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.45rem 0.7rem;
	}

	.visual-help {
		flex: 1 1 12rem;
		color: #7c8ba1;
		font-size: 0.63rem;
		line-height: 1.35;
	}

	.pilot-row {
		display: flex;
		align-items: flex-start;
		gap: 0.55rem;
		padding: 0.55rem 0.6rem;
		border: 1px solid color-mix(in srgb, var(--ship) 26%, rgb(148 163 184 / 0.14));
		border-radius: 0.7rem;
		background:
			linear-gradient(100deg, color-mix(in srgb, var(--ship) 8%, transparent), transparent 60%),
			rgb(2 6 23 / 0.45);
	}

	.pilot-mark {
		display: grid;
		width: 1.95rem;
		aspect-ratio: 1;
		flex: none;
		place-items: center;
		border: 1px solid color-mix(in srgb, var(--ship) 50%, #0f172a);
		border-radius: 0.6rem;
		background: radial-gradient(circle, color-mix(in srgb, var(--ship) 30%, #0f172a), #070d1b 74%);
		color: color-mix(in srgb, var(--ship) 80%, #ffffff);
	}

	.pilot-fields {
		display: flex;
		min-width: 0;
		flex: 1;
		flex-direction: column;
		gap: 0.28rem;
	}

	.pilot-name-label {
		color: #64748b;
		font-size: 0.48rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	.pilot-name {
		width: 100%;
		min-width: 0;
		height: 1.85rem;
		border: 1px solid rgb(148 163 184 / 0.2);
		border-radius: 0.45rem;
		background: rgb(2 6 23 / 0.65);
		padding: 0 0.5rem;
		color: #f8fafc;
		font-size: 0.78rem;
		font-weight: 600;
		outline: none;
	}

	.pilot-name:focus {
		border-color: color-mix(in srgb, var(--ship) 55%, #38bdf8);
		box-shadow: 0 0 0 2px color-mix(in srgb, var(--ship) 18%, transparent);
	}

	.pilot-pickers {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.swatches,
	.icons {
		display: flex;
		gap: 0.25rem;
	}

	.swatch {
		width: 1.1rem;
		aspect-ratio: 1;
		border: 1px solid rgb(148 163 184 / 0.25);
		border-radius: 999px;
		background: var(--swatch);
		cursor: pointer;
		opacity: 0.65;
		transition:
			opacity 140ms ease,
			transform 140ms ease;
	}

	.swatch:hover {
		opacity: 0.9;
		transform: scale(1.08);
	}

	.swatch-selected {
		outline: 2px solid var(--swatch);
		outline-offset: 2px;
		opacity: 1;
	}

	.icon-option {
		display: grid;
		width: 1.4rem;
		height: 1.4rem;
		place-items: center;
		border: 1px solid rgb(148 163 184 / 0.18);
		border-radius: 0.35rem;
		background: rgb(2 6 23 / 0.5);
		color: #64748b;
		cursor: pointer;
	}

	.icon-option:hover {
		color: #cbd5e1;
	}

	.icon-selected {
		border-color: color-mix(in srgb, var(--ship) 55%, transparent);
		background: color-mix(in srgb, var(--ship) 14%, rgb(2 6 23 / 0.5));
		color: color-mix(in srgb, var(--ship) 82%, #ffffff);
	}

	.modifier {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		padding: 0.52rem 0.6rem;
		border: 1px solid rgb(148 163 184 / 0.14);
		border-radius: 0.65rem;
		background: rgb(2 6 23 / 0.42);
		cursor: pointer;
	}

	.modifier:hover {
		border-color: rgb(56 189 248 / 0.28);
	}

	.modifier-icon {
		display: grid;
		width: 1.7rem;
		aspect-ratio: 1;
		flex: none;
		place-items: center;
		border: 1px solid rgb(56 189 248 / 0.2);
		border-radius: 0.45rem;
		background: rgb(8 47 73 / 0.32);
		color: #67e8f9;
	}

	.modifier-copy {
		display: flex;
		min-width: 0;
		flex: 1;
		flex-direction: column;
		gap: 0.06rem;
	}

	.modifier-title {
		color: #f1f5f9;
		font-size: 0.72rem;
		font-weight: 700;
	}

	.modifier-text {
		color: #64748b;
		font-size: 0.56rem;
		line-height: 1.3;
	}

	:global(.setup-actions) {
		flex-direction: row;
		justify-content: flex-end;
		gap: 0.45rem;
		padding-top: 0.15rem;
	}

	:global(.cancel-button) {
		color: #94a3b8;
	}

	:global(.launch-button) {
		background: linear-gradient(135deg, #22d3ee, #0ea5e9);
		color: #03121d;
		font-weight: 750;
		box-shadow: 0 8px 22px -10px rgb(34 211 238 / 0.8);
	}

	:global(.launch-button:hover) {
		background: linear-gradient(135deg, #67e8f9, #38bdf8);
	}
</style>

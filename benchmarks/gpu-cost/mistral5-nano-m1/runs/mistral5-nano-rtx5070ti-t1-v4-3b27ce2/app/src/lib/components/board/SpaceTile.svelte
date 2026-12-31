<script lang="ts">
	import type { EffectKind } from '$lib/choreography/types';
	import type { Player, Space } from '$lib/engine/types';
	import SpaceIcon from './SpaceIcon.svelte';

	let {
		space,
		players,
		activePlayerId,
		effect = 'none',
		effectIndex = null,
		effectTargetIndex = null,
		effectTargetActive = false,
		earthPulse = false,
	}: {
		space: Space;
		players: Player[];
		activePlayerId?: string;
		effect?: EffectKind;
		effectIndex?: number | null;
		effectTargetIndex?: number | null;
		effectTargetActive?: boolean;
		earthPulse?: boolean;
	} = $props();

	const occupants = $derived(players.filter((player) => player.position === space.index));
	const isWarpExit = $derived(effect === 'warp' && effectTargetActive && effectTargetIndex === space.index);
	const isEffect = $derived(effect !== 'none' && (effectIndex === space.index || isWarpExit));
	const isEarthPulse = $derived(space.index === 0 && earthPulse);

	function readout(space: Space): string {
		switch (space.kind) {
			case 'property':
				return `${space.price} CR`;
			case 'galaxy':
				return `${space.price} CR · GATE`;
			case 'card':
				return space.deck === 'anomaly' ? 'EVENT DECK' : 'SIGNAL DECK';
			case 'corner':
				switch (space.corner) {
					case 'earth':
						return '+200 CR GRANT';
					case 'black-hole':
						return '50 CR FUEL';
					case 'wormhole-alpha':
						return 'WARP → 21';
					case 'wormhole-beta':
						return 'WARP → 07';
				}
		}
	}
</script>

<article
	class="space-tile"
	class:active={occupants.some((player) => player.id === activePlayerId)}
	class:effect={isEffect}
	class:earth-pulse={isEarthPulse}
	data-space-index={space.index}
	data-testid={`space-${space.index}`}
	data-player-count={occupants.length}
	style={`--space-color: ${space.color}`}
>
	<div class="tile-ribbon">
		<span class="orbital-index">{String(space.index).padStart(2, '0')}</span>
		<SpaceIcon {space} class="space-icon" />
	</div>
	<div class="tile-copy">
		<h3>{space.name}</h3>
		<span class="tile-readout">{readout(space)}</span>
	</div>
	<div class="ship-dock" role="group" aria-label={`Docking bay for sector ${space.index}`}>
		{#each [0, 1, 2, 3] as slot (slot)}
			<div class="dock-slot" data-player-slot={slot}></div>
		{/each}
	</div>
	{#if isEffect || isEarthPulse}
		<div
			class="space-effect"
			class:warp={effect === 'warp'}
			class:warp-exit={isWarpExit}
			aria-hidden="true"
		>
			<span></span>
		</div>
	{/if}
	{#if isEarthPulse}<span class="earth-grant" aria-hidden="true">+200 CR</span>{/if}
</article>

<style>
	.space-tile {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		height: 100%;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		border-radius: 5px;
		background: linear-gradient(145deg, var(--surface-elevated), var(--card) 70%);
		box-shadow: inset 0 1px rgb(233 238 251 / 8%), 0 4px 10px rgb(0 0 0 / 25%);
		color: var(--space-color);
		transition: transform 160ms ease, border-color 160ms ease;
	}
	.space-tile:hover { transform: translateZ(5px); border-color: var(--space-color); }
	.space-tile.active { border-color: var(--space-color); box-shadow: inset 0 1px rgb(233 238 251 / 12%), 0 0 0 1px color-mix(in srgb, var(--space-color) 35%, transparent); }
	.tile-ribbon { display: flex; align-items: center; justify-content: space-between; min-height: 22px; padding: 2px 5px; background: color-mix(in srgb, var(--space-color) 18%, var(--card)); border-bottom: 1px solid color-mix(in srgb, var(--space-color) 45%, var(--border)); }
	.orbital-index { font-family: var(--font-mono); font-size: 9px; font-weight: 700; letter-spacing: .12em; color: var(--foreground); }
	.tile-ribbon :global(.space-icon) { width: 21px; height: 21px; flex: none; }
	.tile-copy { min-height: 0; padding: 4px 5px 1px; }
	.tile-copy h3 { margin: 0; overflow-wrap: normal; word-break: normal; hyphens: none; font-size: 10px; font-weight: 600; line-height: 1.05; color: var(--foreground); }
	.tile-readout { display: block; margin-top: 3px; font-family: var(--font-mono); font-size: 8px; line-height: 1.1; letter-spacing: .04em; color: var(--muted-foreground); white-space: nowrap; }
	.ship-dock { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: repeat(2, 1fr); gap: 0; min-height: 27px; margin: auto 4px 3px; padding: 1px; border: 1px solid var(--border); border-radius: 3px; background: rgb(3 8 17 / 65%); }
	.dock-slot { display: grid; place-items: center; min-width: 0; min-height: 12px; }
	.space-effect { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
	.space-effect span { width: 70%; aspect-ratio: 1; border: 2px solid var(--space-color); border-radius: 50%; animation: effect-ring 700ms ease-out both; }
	.effect .space-effect span { box-shadow: 0 0 18px var(--space-color), inset 0 0 12px var(--space-color); }
	.space-effect.warp span { animation-duration: 750ms; }
	.space-effect.warp-exit span { border-color: var(--primary); box-shadow: 0 0 24px var(--signal-violet), inset 0 0 16px var(--primary); }
	.earth-pulse .space-effect span { border-color: var(--signal-mint); animation-duration: 650ms; }
	.earth-grant { position: absolute; z-index: 3; left: 50%; top: 18%; padding: 2px 4px; border: 1px solid var(--signal-mint); border-radius: 3px; background: rgb(4 15 18 / 88%); color: var(--signal-mint); font-family: var(--font-mono); font-size: 8px; font-weight: 700; white-space: nowrap; pointer-events: none; animation: earth-grant 650ms ease-out both; }
	@keyframes effect-ring { from { opacity: 0; transform: rotateX(65deg) scale(.25); } 45% { opacity: 1; } to { opacity: 0; transform: rotateX(65deg) scale(1.35); } }
	@keyframes earth-grant { from { opacity: 0; transform: translate(-50%, 8px) rotateX(35deg); } 25% { opacity: 1; } to { opacity: 0; transform: translate(-50%, -24px) rotateX(35deg); } }
	@media (max-width: 700px) {
		.tile-copy h3 { font-size: 9px; line-height: 1.1; }
		.tile-readout { font-size: 8px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.space-tile:hover { transform: none; }
		.space-effect span, .earth-grant { animation: none; }
	}
</style>

<script lang="ts">
	import { effectDuration, MOTION, type ActiveEffect } from '$lib/components/motion/choreography';
	import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '$lib/components/ui/popover';
	import type { Holding, Holdings, Player, Space, SpaceIndex } from '$lib/engine/types';
	import { inspectorAssetValues, rentEscalationLabel, rentProgression, systemBonus } from './inspector';
	import CelestialIcon from './CelestialIcon.svelte';
	import StructureIcon from './StructureIcon.svelte';

	let {
		space,
		layoutStyle,
		effects,
		arrivalSpace,
		arrivalKey,
		holding,
		holdings,
		owner,
		rent = 0,
		round,
		enhanced = false,
		motionScale = 1,
	}: {
		space: Space;
		layoutStyle: string;
		effects: ActiveEffect[];
		arrivalSpace: SpaceIndex | null;
		arrivalKey: number;
		holding?: Holding;
		holdings: Holdings;
		owner?: Player;
		rent?: number;
		round: number;
		enhanced?: boolean;
		motionScale?: number;
	} = $props();

	let constructing = $derived(
		effects.some((effect) => effect.space === space.index && effect.kind === 'construction'),
	);
	let trigger = $state<HTMLButtonElement | null>(null);
	let rentRows = $derived(rentProgression(space, holdings, round));
	let bonus = $derived(systemBonus(space, holdings, owner?.id));
	let assetValues = $derived(inspectorAssetValues(space, holding));

	function kindLabel(value: Space): string {
		if (value.kind === 'property') return 'PROPERTY';
		if (value.kind === 'galaxy') return 'GALAXY GATE';
		if (value.kind === 'card') return value.deck === 'anomaly' ? 'ANOMALY DECK' : 'TRANSMISSION DECK';
		return value.corner === 'earth' ? 'EARTH · MISSION GRANT' : value.corner === 'black-hole' ? 'BLACK HOLE · FUEL ESCAPE' : 'WORMHOLE · WARP LINK';
	}

	function restoreFocus(event: KeyboardEvent): void {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		trigger?.focus();
	}

	function readout(value: Space): string {
		if ((value.kind === 'property' || value.kind === 'galaxy') && holding?.status === 'owned') {
			if (holding.mortgaged) return 'MORTGAGED';
			return `${rent} CR RENT`;
		}
		switch (value.kind) {
			case 'property':
			case 'galaxy':
				return `${value.price} CR`;
			case 'card':
				return value.deck === 'anomaly' ? 'EVENT DECK' : 'SIGNAL DECK';
			case 'corner':
				if (value.corner === 'earth') return '+200 CR';
				if (value.corner === 'black-hole') return 'FUEL 50 CR';
				if (value.corner === 'wormhole-alpha') return 'WARP TO 21';
				return 'WARP TO 07';
		}
	}

	function readoutSuffix(value: Space): string {
		if (value.kind === 'galaxy') return ' · GATE';
		if (value.kind === 'corner' && value.corner === 'earth') return ' GRANT';
		return '';
	}
</script>

<article
	class="space-tile"
	class:corner={space.kind === 'corner'}
	class:owned={holding?.status === 'owned'}
	class:mortgaged={holding?.status === 'owned' && holding.mortgaged}
	style={`${layoutStyle};--space-accent: ${space.accent};--construction-duration: ${MOTION.construction * motionScale}ms;--arrival-duration: ${MOTION.arrival * motionScale}ms;${owner ? `--owner-livery: ${owner.livery};` : ''}`}
	data-space={space.index}
	data-owner={owner?.id}
	data-enhanced={enhanced ? 'true' : 'false'}
	aria-label={`Sector ${space.index}: ${space.name}${owner ? ` · owned by ${owner.name}` : ''}`}
>
	<div class="sector-ribbon">
		<span class="orbital-index">{String(space.index).padStart(2, '0')}</span>
		<span class="sector-icon"><CelestialIcon {space} /></span>
		{#if owner && holding?.status === 'owned'}
			<span class="owner-marker" title={`Owned by ${owner.name}`} aria-label={`Owner ${owner.name}`}></span>
		{/if}
	</div>
	<div class="tile-body">
		<div class="tile-copy">
			<h3>{space.name}</h3>
			<span class="tile-readout" aria-label={`${readout(space)}${readoutSuffix(space)}`}>
				{readout(space)}<span class="readout-suffix">{readoutSuffix(space)}</span>
			</span>
		</div>
		<div class="token-dock" role="group" aria-label="Ship docking bay">
			{#each Array.from({ length: 4 }, (_, index) => index) as slot (slot)}<span class="dock-slot" aria-hidden="true"></span>{/each}
		</div>
	</div>
	{#if holding?.status === 'owned' && holding.kind === 'property'}
		<div class="structure-layer">
			<StructureIcon tier={holding.tier} {constructing} />
		</div>
	{/if}
	{#each effects as effect (effect.key)}
		{#if effect.space === space.index && (!enhanced || effect.kind === 'construction')}
			<span class={`space-effect ${effect.kind}`} aria-hidden="true" style={`--effect-duration: ${effectDuration(effect.kind, motionScale, effect.durationMs)}ms;`}></span>
		{/if}
	{/each}
	{#if arrivalSpace === space.index}
		{#key arrivalKey}
			<span class="arrival-ring" aria-hidden="true"></span>
		{/key}
	{/if}
	<Popover>
		<PopoverTrigger
			bind:ref={trigger}
			class="tile-inspector-trigger"
			data-inspector-trigger={space.index}
			aria-label={`Inspect sector ${space.index}: ${space.name}`}
		>
			<span class="sr-only">Inspect {space.name}</span>
		</PopoverTrigger>
		<PopoverContent
			class={`property-inspector${owner ? ' inspector-owned' : ''}`}
			style={`--space-accent: ${space.accent};--owner-livery: ${owner?.livery ?? 'var(--border-strong)'};`}
			data-inspector-content={space.index}
			data-inspector-kind={space.kind}
			data-inspector-livery={owner?.id ?? 'unclaimed'}
			side="top"
			align="center"
			collisionPadding={10}
			onkeydown={restoreFocus}
		>
			<div class="inspector-sector-ribbon">
				<span class="inspector-index">{String(space.index).padStart(2, '0')}</span>
				<span class="inspector-kicker">{kindLabel(space)}</span>
				<span class="inspector-owner-chip" data-inspector-owner-livery={owner?.id ?? 'unclaimed'}>{owner?.name ?? 'UNCLAIMED'}</span>
			</div>
			<div class="inspector-heading">
				<h3>{space.name}</h3>
				<PopoverClose class="inspector-close" aria-label="Close sector inspector"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg></PopoverClose>
			</div>
			<div class="inspector-grid">
				<span>OWNER</span><strong data-inspector-owner={owner?.id ?? 'unclaimed'}>{owner?.name ?? 'UNCLAIMED'}</strong>
				{#if holding?.status === 'owned'}
					<span>STATUS</span><strong>{holding.mortgaged ? 'MORTGAGED' : 'ACTIVE'}</strong>
				{/if}
				{#if space.kind === 'property' || space.kind === 'galaxy'}
					<span>ACQUISITION</span><strong>{space.price} CR</strong>
					<span>LIVE RENT</span><strong data-inspector-rent>{holding?.status === 'owned' ? `${rent} CR` : 'UNCLAIMED'}</strong>
				{/if}
				{#if holding?.status === 'owned' && holding.kind === 'property'}
					<span>STRUCTURE</span><strong>TIER {holding.tier + 1} / 5</strong>
				{/if}
				{#if space.kind === 'card'}
					<span>DRAW</span><strong>ONE {space.deck.toUpperCase()} CARD</strong>
				{/if}
				{#if space.kind === 'corner'}
					<span>OPERATION</span><strong>{space.corner === 'earth' ? '+200 CR ON ARRIVAL' : space.corner === 'black-hole' ? '50 CR FUEL ESCAPE' : 'PAIRED PORTAL WARP'}</strong>
				{/if}
			</div>
			{#if rentRows.length > 0}
				<div class="rent-progression" data-inspector-rent-table data-inspector-active-tier={rentRows.find((row) => row.active)?.label ?? 'none'}>
					<div class="inspector-section-title"><span>RENT PROGRESSION</span><b>{rentEscalationLabel(round)}</b></div>
					<table class="rent-table" aria-label={`${space.name} rent progression`}>
						<thead><tr><th scope="col">CONFIG</th><th scope="col">{space.kind === 'property' ? 'BASE' : 'RENT'}</th>{#if space.kind === 'property'}<th scope="col">SYSTEM ×2</th>{/if}</tr></thead>
						<tbody>{#each rentRows as row (row.label)}<tr class:active={row.active} data-active={row.active ? 'true' : 'false'}><th scope="row">{row.label}</th><td>{row.value} CR</td>{#if space.kind === 'property'}<td>{row.systemValue} CR</td>{/if}</tr>{/each}</tbody>
					</table>
				</div>
			{/if}
			<div class="inspector-values">
				<span>SYSTEM BONUS</span><strong data-inspector-bonus>{bonus}</strong>
				{#if assetValues.upgrade !== null}<span>NEXT UPGRADE</span><strong data-inspector-upgrade>{assetValues.upgrade} CR</strong>{/if}
				{#if assetValues.sale !== null}<span>SALE REFUND / TIER</span><strong>{assetValues.sale} CR</strong>{/if}
				{#if assetValues.mortgage !== null}<span>MORTGAGE VALUE</span><strong data-inspector-mortgage>+{assetValues.mortgage} CR</strong>{/if}
			</div>
			<p class="inspector-hint">CLICK OR PRESS ESC TO RETURN TO THE STAR CHART</p>
		</PopoverContent>
	</Popover>
</article>

<style>
	.space-tile {
		position: relative;
		grid-column: var(--desktop-col);
		grid-row: var(--desktop-row);
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		border-radius: 4px;
		background: linear-gradient(145deg, var(--surface-elevated), var(--card) 72%);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 8%), 0 3px 8px rgb(0 0 0 / 35%);
		transform-style: preserve-3d;
	}
	:global(.tile-inspector-trigger) { position: absolute; inset: 0; z-index: 3; min-width: 44px; min-height: 44px; padding: 0; border: 0; border-radius: inherit; background: transparent; cursor: pointer; }
	:global(.tile-inspector-trigger:focus-visible) { outline: 2px solid var(--signal-ion); outline-offset: -3px; }
	:global(.tile-inspector-trigger .sr-only) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
	:global(.property-inspector) { width: min(300px, calc(100vw - 20px)); max-height: calc(100dvh - 20px); overflow-y: auto; padding: 14px; border-color: var(--border-strong); border-top: 3px solid var(--owner-livery); background: linear-gradient(155deg, var(--surface-elevated), var(--popover)); box-shadow: 0 18px 55px rgb(0 0 0 / 65%); }
	:global(.inspector-sector-ribbon) { display: flex; align-items: center; gap: 8px; min-height: 42px; margin: -14px -14px 12px; padding: 5px 10px; border-bottom: 1px solid color-mix(in srgb, var(--space-accent) 55%, var(--border)); border-left: 4px solid var(--owner-livery); background: color-mix(in srgb, var(--space-accent) 16%, var(--card)); }
	:global(.inspector-owner-chip) { min-width: 0; max-width: 42%; margin-left: auto; overflow-wrap: anywhere; padding: 4px 6px; border: 1px solid var(--owner-livery); border-radius: 3px; background: var(--owner-livery); color: var(--background); font-family: var(--font-mono); font-size: 8px; text-align: right; white-space: normal; }
	:global(.inspector-heading) { display: flex; align-items: center; gap: 10px; }
	:global(.inspector-index) { display: grid; width: 34px; height: 34px; place-items: center; border: 1px solid var(--space-accent, var(--signal-ion)); color: var(--signal-ion); font-family: var(--font-mono); font-size: 13px; }
	:global(.inspector-kicker) { display: block; color: var(--signal-ion); font-family: var(--font-mono); font-size: 8px; letter-spacing: .1em; }
	:global(.inspector-heading h3) { margin: 0; font-size: 17px; line-height: 1; }
	:global(.inspector-close) { display: grid; width: 44px; height: 44px; margin-left: auto; place-items: center; border: 0; background: transparent; color: var(--muted-foreground); cursor: pointer; }
	:global(.inspector-close svg) { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.5; }
	:global(.inspector-grid) { display: grid; grid-template-columns: auto 1fr; gap: 8px 12px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--border); font-family: var(--font-mono); font-size: 9px; }
	:global(.inspector-grid span) { color: var(--micro-foreground); }
	:global(.inspector-grid strong) { color: var(--foreground); font-weight: 400; text-align: right; }
	:global(.rent-progression) { margin-top: 14px; }
	:global(.inspector-section-title) { display: flex; justify-content: space-between; gap: 8px; color: var(--signal-ion); font-family: var(--font-mono); font-size: 8px; letter-spacing: .08em; }
	:global(.inspector-section-title b) { color: var(--micro-foreground); font-weight: 400; letter-spacing: 0; }
	:global(.rent-table) { margin-top: 7px; border: 1px solid var(--border); }
	:global(.rent-table) { width: 100%; border-collapse: collapse; font-family: var(--font-mono); font-size: 9px; }
	:global(.rent-table tr) { border-bottom: 1px solid var(--border); }
	:global(.rent-table tr:last-child) { border-bottom: 0; }
	:global(.rent-table th), :global(.rent-table td) { padding: 5px 7px; text-align: left; font-weight: 400; }
	:global(.rent-table thead) { color: var(--micro-foreground); font-size: 8px; }
	:global(.rent-table tbody th) { color: var(--muted-foreground); }
	:global(.rent-table td) { color: var(--signal-mint); text-align: right; }
	:global(.rent-table tr.active) { background: color-mix(in srgb, var(--space-accent) 18%, transparent); box-shadow: inset 3px 0 0 var(--space-accent); }
	:global(.rent-table tr.active th), :global(.rent-table tr.active td) { color: var(--signal-ion); font-weight: 700; }
	:global(.inspector-values) { display: grid; grid-template-columns: auto 1fr; gap: 7px 10px; margin-top: 12px; font-family: var(--font-mono); font-size: 8px; }
	:global(.inspector-values > span) { color: var(--micro-foreground); }
	:global(.inspector-values > strong) { color: var(--foreground); font-weight: 400; text-align: right; }
	:global(.inspector-hint) { margin: 14px 0 0; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; line-height: 1.4; }
	.space-tile.owned { border-color: var(--owner-livery); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--owner-livery) 45%, transparent), 0 3px 8px rgb(0 0 0 / 35%); }
	.space-tile.mortgaged { background: repeating-linear-gradient(135deg, var(--surface-elevated) 0 7px, var(--card) 7px 14px); }
	.sector-ribbon { display: flex; align-items: center; justify-content: space-between; height: 17px; padding: 0 5px; border-bottom: 1px solid color-mix(in srgb, var(--space-accent) 45%, var(--border)); background: color-mix(in srgb, var(--space-accent) 12%, var(--card)); color: var(--space-accent); }
	.orbital-index, .tile-readout { font-family: var(--font-mono); font-variant-numeric: tabular-nums; letter-spacing: .08em; }
	.orbital-index { font-size: 10px; font-weight: 700; }
	.sector-icon { width: 17px; height: 17px; }
	.owner-marker { width: 7px; height: 7px; margin-left: 3px; border: 1px solid var(--owner-livery); border-radius: 50%; background: var(--owner-livery); box-shadow: 0 0 5px var(--owner-livery); }
	.tile-body { display: flex; flex-direction: column; gap: 3px; height: calc(100% - 17px); padding: 5px 6px 4px; }
	.tile-copy { min-width: 0; }
	h3 { margin: 0; overflow-wrap: normal; word-break: normal; font-size: clamp(10px, 1vw, 14px); font-weight: 600; line-height: 1.05; letter-spacing: .01em; }
	.tile-readout { display: block; margin-top: 3px; color: var(--muted-foreground); font-size: 10px; line-height: 1.1; white-space: normal; overflow-wrap: normal; }
	.owned .tile-readout { color: var(--owner-livery); }
	.token-dock { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: repeat(2, minmax(0, 1fr)); gap: 1px; height: 40px; min-height: 32px; margin-top: auto; padding: 2px; border: 1px solid var(--border); border-radius: 3px; background: rgb(3 8 17 / 65%); }
	.dock-slot { min-width: 0; min-height: 0; border: 1px solid rgb(42 56 82 / 65%); border-radius: 2px; background: rgb(17 27 47 / 45%); }
	.structure-layer { position: absolute; right: 5px; bottom: 47px; left: 5px; height: 20px; pointer-events: none; }
	.space-effect, .arrival-ring { position: absolute; inset: 3px; pointer-events: none; border-radius: 3px; }
	.space-effect.warp, .space-effect.warp-exit { border: 2px solid var(--signal-violet); box-shadow: inset 0 0 18px var(--signal-violet), 0 0 14px var(--signal-ion); }
	.space-effect.warp { animation: portal-flare var(--effect-duration, 750ms) ease-out; }
	.space-effect.warp-exit { border-color: var(--signal-ion); animation: warp-exit-flare var(--effect-duration, 180ms) ease-out; }
	.space-effect.capture { border: 2px solid var(--signal-crimson); box-shadow: inset 0 0 20px var(--signal-crimson); animation: capture-flare var(--effect-duration, 700ms) ease-out; }
	.space-effect.earth { border: 2px solid var(--signal-mint); box-shadow: inset 0 0 18px var(--signal-mint); animation: earth-flare var(--effect-duration, 600ms) ease-out; }
	.space-effect.construction { border: 1px solid var(--signal-amber); animation: construction-flare var(--construction-duration, 550ms) ease-out; }
	.arrival-ring { border: 1px solid var(--signal-ion); animation: arrival-pulse var(--arrival-duration, 180ms) ease-out; }
	@keyframes portal-flare { 0% { opacity: 0; transform: rotateY(70deg) scale(.7); } 35% { opacity: 1; transform: rotateY(0) scale(1.04); } 100% { opacity: 0; transform: rotateY(-70deg) scale(1.15); } }
	@keyframes warp-exit-flare { 0% { opacity: 0; transform: rotateY(55deg) scale(.72); } 70% { opacity: 1; transform: rotateY(0) scale(1.08); } 100% { opacity: 0; transform: rotateY(-55deg) scale(1.18); } }
	@keyframes capture-flare { 0% { opacity: 0; transform: rotateX(55deg) scale(1.2); } 40% { opacity: 1; transform: rotateX(0) scale(.85); } 100% { opacity: 0; transform: rotateX(-35deg) scale(.55); } }
	@keyframes earth-flare { 0% { opacity: 0; transform: translateY(5px) scale(.85); } 70% { opacity: 1; transform: translateY(-3px) scale(1.05); } 100% { opacity: 0; transform: translateY(-8px) scale(1.1); } }
	@keyframes construction-flare { 0% { opacity: 0; transform: translateZ(20px) scale(.85); } 45% { opacity: 1; } 100% { opacity: 0; transform: translateZ(0) scale(1.08); } }
	@keyframes arrival-pulse { from { opacity: .9; transform: scale(.82); } to { opacity: 0; transform: scale(1.12); } }
	@media (min-width: 640px) and (max-width: 900px) {
		.tile-body { padding-inline: 3px; }
		h3 { font-size: 12px; overflow-wrap: normal; word-break: normal; }
		.tile-readout { font-size: 11px; overflow-wrap: normal; }
	}
	@media (max-width: 639px) {
		.space-tile { grid-column: var(--mobile-col); grid-row: var(--mobile-row); min-height: 0; overflow: hidden; }
		.sector-ribbon { height: 12px; padding: 0 4px; }
		.orbital-index { font-size: 11px; }
		.sector-icon { width: 12px; height: 12px; }
		.owner-marker { width: 6px; height: 6px; margin-left: 2px; }
		.tile-body { display: block; height: calc(100% - 12px); padding: 1px 2px; }
		.tile-copy { width: calc(100% - 37px); min-width: 0; padding: 0; }
		h3 { overflow: visible; overflow-wrap: normal; word-break: normal; font-size: 12px; line-height: 1; letter-spacing: 0; white-space: normal; }
		.tile-readout { display: block; margin-top: 0; font-size: 10px; line-height: 1; letter-spacing: 0; white-space: normal; overflow-wrap: normal; }
		.readout-suffix { display: inline; font-size: inherit; }
		.token-dock { position: absolute; top: 11px; right: 2px; width: 32px; height: 32px; min-height: 32px; margin: 0; padding: 0; border-color: transparent; background: transparent; }
		.structure-layer { top: 0; right: 3px; bottom: auto; left: auto; width: 44px; height: 12px; overflow: hidden; }
		.structure-layer :global(.structure-icon) { height: 10px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.space-effect, .arrival-ring { animation: none; }
	}
</style>

<script lang="ts">
	import type { FlightFx } from "$lib/choreography";
	import type { Player } from "$lib/engine/types";

	interface Props {
		player: Player;
		position?: number;
		active?: boolean;
		slot?: number;
		testId?: string;
		fx?: FlightFx | null;
	}
	let { player, position, active = false, slot = player.id, testId = `ship-${player.id}`, fx = null }: Props = $props();

	let root: HTMLDivElement;
	let lastFxKey = -1;

	/** Play the staged hop/warp/capture as a real 3D transform (Z-lift + bank + shadow). */
	$effect(() => {
		if (!fx || fx.key === lastFxKey) return;
		lastFxKey = fx.key;
		if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const idle = "drop-shadow(0 2px 3px rgba(0,0,0,.6))";
		const bank = fx.bankDeg ?? 0;
		const frames: Keyframe[] =
			fx.kind === "hop"
				? [
						{ transform: "translate3d(0, 0, 0) scale(1)", filter: idle },
						{
							transform: `translate3d(0, -7px, 26px) scale(1.12) rotate(${bank}deg)`,
							filter: "drop-shadow(0 10px 10px rgba(75,225,255,.45))",
							offset: 0.55,
						},
						{ transform: "translate3d(0, 0, 0) scale(1)", filter: idle },
					]
				: fx.kind === "warp"
					? [
							{ transform: "translate3d(0, 0, 0) scale(1, 1) rotate(0deg)", filter: idle },
							{
								transform: "translate3d(0, 0, 30px) scale(1.5, 0.55) rotate(180deg)",
								filter: "drop-shadow(0 0 12px rgba(143,123,255,.9))",
								offset: 0.5,
							},
							{ transform: "translate3d(0, 0, 40px) scale(0.2, 0.2) rotate(360deg)", filter: "drop-shadow(0 0 16px rgba(143,123,255,.9))" },
						]
					: fx.kind === "warp-arrive"
						? [
								{ transform: "translate3d(0, 0, 40px) scale(0.4)", filter: "drop-shadow(0 0 14px rgba(143,123,255,.9))" },
								{ transform: "translate3d(0, 0, 12px) scale(1.15)", filter: "drop-shadow(0 0 10px rgba(75,225,255,.7))", offset: 0.6 },
								{ transform: "translate3d(0, 0, 0) scale(1)", filter: idle },
							]
						: [
							// capture: spiral inward onto the accretion disk, settling tilted.
							{ transform: "translate3d(0, 0, 0) scale(1) rotate(0deg)", filter: idle },
							{
								transform: "translate3d(0, -4px, 18px) scale(0.72) rotate(-120deg)",
								filter: "drop-shadow(0 6px 12px rgba(255,92,119,.8))",
								offset: 0.6,
							},
							{ transform: "translate3d(0, 0, 8px) scale(0.9) rotate(-8deg)", filter: "drop-shadow(0 4px 8px rgba(255,92,119,.6))" },
						];
			root.animate(frames, { duration: fx.ms, easing: "ease-out", fill: "none" });
	});

	const gridArea = $derived.by(() => {
		const row = Math.floor(slot / 2) + 1;
		const col = (slot % 2) + 1;
		return `${row} / ${col}`;
	});
</script>

<div
	bind:this={root}
	data-testid={testId}
	data-position={position}
	data-trapped={player.inBlackHole}
	data-hull={player.hull}
	class="flex aspect-square w-full max-w-[34px] items-center justify-center rounded-full transition-transform duration-200 ease-out {active
		? 'ring-2 ring-[var(--signal-ion)]'
		: 'ring-1 ring-black/60'}"
	style="grid-area: {gridArea}; background: color-mix(in srgb, {player.color} 22%, #0a101d); box-shadow: 0 2px 6px rgba(0,0,0,.65), inset 0 1px 0 rgba(233,238,251,.25); min-width: 16px; min-height: 16px;"
	title="{player.name} · {player.hull}"
	aria-label="{player.name} ship {player.hull}"
	role="img"
>
	<svg viewBox="0 0 32 32" class="h-[78%] w-[78%]" aria-hidden="true">
		{#if player.hull === "vanguard"}
			<polygon points="16,3 28,27 16,21 4,27" fill={player.color} stroke="#03121a" stroke-width="1.2" />
			<circle cx="16" cy="16" r="3" fill="#e9eefb" />
		{:else if player.hull === "cassini"}
			<ellipse cx="16" cy="11" rx="11" ry="5" fill="none" stroke={player.color} stroke-width="2.2" />
			<line x1="16" y1="11" x2="16" y2="24" stroke={player.color} stroke-width="2" />
			<polygon points="16,24 22,29 10,29" fill={player.color} stroke="#03121a" stroke-width="1" />
		{:else if player.hull === "helios"}
			<rect x="4" y="10" width="4" height="12" rx="1" fill={player.color} />
			<rect x="24" y="10" width="4" height="12" rx="1" fill={player.color} />
			<polygon points="16,4 21,16 16,28 11,16" fill={player.color} stroke="#03121a" stroke-width="1.2" />
		{:else}
			<polygon points="16,3 28,10 28,22 16,29 4,22 4,10" fill={player.color} stroke="#03121a" stroke-width="1.2" />
			<circle cx="16" cy="16" r="4.5" fill="#0a101d" stroke="#e9eefb" stroke-width="1.2" />
		{/if}
		<circle cx="16" cy="27" r="1.6" fill="#4be1ff" opacity="0.9" />
	</svg>
</div>

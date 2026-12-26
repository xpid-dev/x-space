<script lang="ts">
	import { getShipIcon } from "$lib/components/player-meta";

	let {
		id,
		name,
		color,
		icon,
		round,
	}: { id: number; name: string; color: string; icon: string; round: number } = $props();

	let shown = $state(false);
	let leaving = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let exitTimer: ReturnType<typeof setTimeout> | undefined;
	let raf = 0;

	const Icon = $derived(getShipIcon(icon));
	const playerOrdinal = $derived(id + 1);

	// Re-arm the entrance every time the active player changes.
	$effect(() => {
		id;
		shown = false;
		leaving = false;
		clearTimeout(timer);
		clearTimeout(exitTimer);
		cancelAnimationFrame(raf);
		raf = requestAnimationFrame(() => {
			shown = true;
		});
		timer = setTimeout(() => {
			leaving = true;
			exitTimer = setTimeout(() => {
				shown = false;
			}, 320);
		}, 2800);
		return () => {
			clearTimeout(timer);
			clearTimeout(exitTimer);
			cancelAnimationFrame(raf);
		};
	});
</script>

<div class="turn-banner-wrap" data-showing={shown ? "true" : "false"} data-leaving={leaving ? "true" : "false"}>
	<div
		class="turn-banner"
		data-testid="turn-banner"
		role="status"
		aria-live="polite"
		aria-label="Player {playerOrdinal} — {name} — round {round}"
	>
		<span class="turn-banner-dot" style="--banner-color: {color};" aria-hidden="true">
			<Icon size={13} strokeWidth={2.4} />
		</span>
		<div class="turn-banner-text">
			<p class="turn-banner-label">Player {playerOrdinal}</p>
			<p class="turn-banner-name" data-testid="turn-banner-name">{name}'s turn</p>
		</div>
		<span class="turn-banner-round" data-testid="turn-banner-round">Round {round}</span>
	</div>
</div>

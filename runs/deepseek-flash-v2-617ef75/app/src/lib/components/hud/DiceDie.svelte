<script lang="ts">
	import { cn } from "$lib/utils";

	let {
		value,
		testId,
		class: className,
	}: { value: number | null; testId?: string; class?: string } = $props();

	const PIP_LAYOUT: Record<number, readonly number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};

	const pips = $derived(value !== null && value >= 1 && value <= 6 ? PIP_LAYOUT[value] : []);
</script>

<div
	class={cn("die", value === null && "die--empty", className)}
	data-testid={testId}
	data-value={value ?? ""}
	aria-label={value === null ? "Die not rolled" : `Die showing ${value}`}
>
	{#if value === null}
		<span class="die-unknown">?</span>
	{:else}
		<div class="die-grid" aria-hidden="true">
			{#each { length: 9 } as _, cell}
				<span class="die-cell">
					{#if pips.includes(cell)}<span class="die-pip" data-pip={cell}></span>{/if}
				</span>
			{/each}
		</div>
	{/if}
</div>

<style>
	.die {
		position: relative;
		display: grid;
		place-items: center;
		width: clamp(2.2rem, 4.6cqw, 2.75rem);
		height: clamp(2.2rem, 4.6cqw, 2.75rem);
		border-radius: 22%;
		background:
			linear-gradient(145deg, rgba(255, 255, 255, 0.16), transparent 46%),
			linear-gradient(155deg, oklch(0.3 0.04 255), oklch(0.16 0.03 264) 78%);
		border: 1px solid color-mix(in oklab, var(--primary) 38%, var(--border));
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.16),
			inset 0 -6px 12px rgba(0, 0, 0, 0.45),
			0 0 16px rgba(34, 211, 238, 0.15),
			0 4px 10px rgba(0, 0, 0, 0.4);
		color: var(--foreground);
		animation: dice-tumble 300ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.die--empty {
		border-style: dashed;
		opacity: 0.72;
		animation: none;
	}

	.die-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		width: 72%;
		height: 72%;
		place-items: center;
	}

	.die-cell {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
	}

	.die-pip {
		width: 52%;
		aspect-ratio: 1;
		border-radius: 999px;
		background: radial-gradient(circle at 35% 30%, #fff, oklch(0.82 0.14 195) 78%);
		box-shadow: 0 0 6px rgba(34, 211, 238, 0.8);
	}

	.die-unknown {
		font-family: var(--font-mono);
		font-size: 1rem;
		color: var(--muted-foreground);
	}
</style>

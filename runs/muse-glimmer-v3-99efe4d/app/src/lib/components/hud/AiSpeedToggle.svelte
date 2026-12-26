<script lang="ts">
	import type { AiSpeed } from "$lib/view/aiSpeed";
	import { cn } from "$lib/utils";
	import { Gauge, Zap } from "@lucide/svelte";

	interface Props {
		speed: AiSpeed;
		onSpeedChange: (speed: AiSpeed) => void;
		/** Reduced motion: AI steps instantly, so speed is inert. */
		disabled?: boolean;
	}

	let { speed, onSpeedChange, disabled = false }: Props = $props();

	const options: { value: AiSpeed; label: string }[] = [
		{ value: "normal", label: "Normal" },
		{ value: "fast", label: "Fast" },
	];
</script>

<div
	class="flex items-center gap-1 rounded-lg border border-border bg-background p-1"
	role="group"
	aria-label="AI speed"
	data-testid="ai-speed"
	data-mode={speed}
>
	{#each options as option (option.value)}
		<button
			type="button"
			class={cn(
				"flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md px-2 text-[11px] font-semibold whitespace-nowrap transition-colors sm:text-xs",
				speed === option.value
					? "bg-primary text-primary-foreground shadow"
					: "text-muted-foreground hover:text-foreground",
			)}
			aria-pressed={speed === option.value}
			disabled={disabled}
			onclick={() => onSpeedChange(option.value)}
		>
			{#if option.value === "fast"}
				<Zap class="h-3.5 w-3.5 shrink-0" />
			{:else}
				<Gauge class="h-3.5 w-3.5 shrink-0" />
			{/if}
			AI {option.label}
		</button>
	{/each}
</div>

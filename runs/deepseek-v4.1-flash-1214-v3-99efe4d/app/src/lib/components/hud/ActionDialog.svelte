<script lang="ts">
	import type { Snippet } from "svelte";
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from "$lib/components/ui/dialog";

	let {
		open = false,
		eyebrow = "Mission Control",
		title,
		description = undefined,
		accent = "#38bdf8",
		locked = false,
		testId,
		children,
		footer,
	}: {
		open: boolean;
		eyebrow?: string;
		title: string;
		description?: string;
		accent?: string;
		locked?: boolean;
		testId: string;
		children?: Snippet;
		footer?: Snippet;
	} = $props();
</script>

<Dialog {open}>
	<DialogContent
		showClose={false}
		interactOutsideBehavior="ignore"
		escapeKeydownBehavior="ignore"
		preventBodyPointerEvents={!locked}
		trapFocus={!locked}
		overlayClass="action-overlay"
		class="action-dialog max-h-[calc(100dvh-1.5rem)] w-[min(31rem,calc(100vw-1.5rem))] max-w-none gap-3 overflow-y-auto border-white/10 bg-slate-950/95 p-4 text-slate-100 shadow-[0_28px_90px_rgba(2,6,23,0.85)] backdrop-blur-xl sm:gap-4 sm:p-6"
		style={`--dialog-accent: ${accent};`}
		data-testid={testId}
		data-ai-locked={locked ? "true" : "false"}
	>
		<div
			class="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[var(--dialog-accent)] to-transparent opacity-80"
			aria-hidden="true"
		></div>
		<DialogHeader class="space-y-1.5 text-left">
			<p
				class="font-mono text-[0.625rem] uppercase tracking-[0.18em] sm:text-[0.68rem]"
				style={`color: color-mix(in srgb, var(--dialog-accent) 78%, white 10%);`}
			>
				{eyebrow}
			</p>
			<DialogTitle class="text-lg font-bold tracking-tight text-white sm:text-xl">
				{title}
			</DialogTitle>
			{#if description}
				<DialogDescription class="text-xs leading-relaxed text-slate-400 sm:text-sm">
					{description}
				</DialogDescription>
			{/if}
		</DialogHeader>

		{@render children?.()}

		{#if footer}
			<DialogFooter class="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2">
				{@render footer()}
			</DialogFooter>
		{/if}
	</DialogContent>
</Dialog>

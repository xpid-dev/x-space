<script lang="ts">
	import type { Snippet } from "svelte";
	import { Dialog as DialogPrimitive } from "bits-ui";
	import { cn } from "$lib/utils";

	let {
		open,
		title,
		description,
		kicker,
		testId,
		tone = "default",
		dismissible = true,
		ondismiss,
		children,
		footer,
	}: {
		open: boolean;
		title: string;
		description: string;
		kicker?: string;
		testId: string;
		tone?: "default" | "danger" | "victory";
		/** Escape / overlay-click may close the dialog (calling `ondismiss`). */
		dismissible?: boolean;
		ondismiss?: () => void;
		children?: Snippet;
		footer?: Snippet;
	} = $props();

	/**
	 * Shared motion language for every Milestone 2 action dialog: overlay fade
	 * + panel rise on enter, quick collapse on exit. bits-ui keeps the content
	 * mounted until the CSS animations finish (it watches `data-ending-style`
	 * and unmounts when `getAnimations()` settles), so the exit plays in full.
	 * The global reduced-motion rule in app.css collapses every duration to
	 * ~0ms — the instant equivalent is free.
	 *
	 * Built directly on the bits-ui primitives rather than the shadcn-svelte
	 * wrapper: the wrapper hard-codes its own Portal + static overlay, which
	 * would stack a second, un-animated backdrop under this dialog's overlay.
	 *
	 * Centering hazard: Tailwind v4 compiles `-translate-x-1/2` to the native
	 * CSS `translate` property, which COMPOSES with `transform` instead of
	 * being overridden by it. The sm-panel-in/out keyframes therefore animate
	 * only scale/translate DELTAS — centering is applied exactly once, by the
	 * utility classes.
	 */
	function blockDismissal(event: Event): void {
		event.preventDefault();
	}

	function handleOpenChange(next: boolean): void {
		if (!next && dismissible) ondismiss?.();
	}
</script>

<DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
	<DialogPrimitive.Portal>
		<DialogPrimitive.Overlay class="sm-overlay" data-testid="{testId}-overlay" />
		<DialogPrimitive.Content
			class={cn(
				"sm-panel",
				`sm-panel--${tone}`,
				"fixed top-1/2 left-1/2 z-50 grid max-h-[86dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-xl border p-5 sm:p-6",
			)}
			data-testid={testId}
			onEscapeKeydown={dismissible ? undefined : blockDismissal}
			onInteractOutside={dismissible ? undefined : blockDismissal}
		>
			{#if kicker}
				<p class="sm-kicker sm-kicker--{tone}">{kicker}</p>
			{/if}
			<DialogPrimitive.Title class="sm-title" data-testid="{testId}-title">
				{title}
			</DialogPrimitive.Title>
			<DialogPrimitive.Description class="sm-desc">{description}</DialogPrimitive.Description>
			{#if children}
				<div class="sm-body">{@render children()}</div>
			{/if}
			{#if footer}
				<div class="sm-footer">{@render footer()}</div>
			{/if}
		</DialogPrimitive.Content>
	</DialogPrimitive.Portal>
</DialogPrimitive.Root>
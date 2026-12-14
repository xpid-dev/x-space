<script lang="ts">
	import { Dialog as DialogPrimitive } from "bits-ui";
	import { cn } from "$lib/utils";
	import type { Snippet } from "svelte";
	import { playDialogExit, playDialogEnter } from "./dialog-motion";

	/**
	 * Shared shell for every Milestone 2 action dialog (Buy, Upgrade,
	 * Liquidation, Victory): one motion language, one console skin, one
	 * accessibility contract.
	 *
	 * Composed from the raw bits-ui dialog primitives rather than the
	 * `ui/dialog` wrapper because the wrapper bundles its overlay inside
	 * `Content` without exposing a ref — and the overlay fade is half of the
	 * required enter/exit choreography.
	 *
	 * Dialogs are *forced*: Esc and outside-click are swallowed so a pending
	 * decision can never be dismissed without choosing. Exit animations are
	 * awaited before unmount; `prefers-reduced-motion` makes both instant.
	 */
	let {
		open,
		title,
		description,
		tone = "neutral",
		dialog,
		children,
		footer,
		class: className,
	}: {
		open: boolean;
		title: string;
		description?: string;
		tone?: DialogTone;
		/** `data-dialog` hook for E2E assertions. */
		dialog: string;
		children: Snippet;
		footer?: Snippet;
		class?: string;
	} = $props();

	type DialogTone = "neutral" | "danger" | "victory";

	const TONES: Record<DialogTone, { accent: string; glow: string }> = {
		neutral: { accent: "oklch(0.72 0.16 220)", glow: "oklch(0.72 0.16 220 / 0.30)" },
		danger: { accent: "oklch(0.68 0.2 25)", glow: "oklch(0.62 0.22 25 / 0.36)" },
		victory: { accent: "oklch(0.85 0.16 85)", glow: "oklch(0.85 0.16 85 / 0.40)" },
	};

	const skin = $derived(TONES[tone]);

	let mounted = $state(false);
	let exiting = $state(false);
	let contentEl = $state<HTMLElement | null>(null);
	let overlayEl = $state<HTMLElement | null>(null);

	// Enter/exit choreography: `open` latches `mounted` on, plays the exit on
	// the way out, and only unmounts once the exit animations have finished.
	$effect(() => {
		if (open && !mounted) {
			mounted = true;
			return;
		}
		if (!open && mounted) {
			if (exiting) return;
			if (!contentEl || !overlayEl) {
				mounted = false;
				return;
			}
			exiting = true;
			void playDialogExit(contentEl, overlayEl).then(() => {
				exiting = false;
				if (!open) mounted = false;
			});
			return;
		}
		if (open && mounted && !exiting && contentEl && overlayEl) {
			playDialogEnter(contentEl, overlayEl);
		}
	});

	/** Forced dialogs: Esc and outside clicks must never bypass a decision. */
	function swallow(event: Event): void {
		event.preventDefault();
	}
</script>

<DialogPrimitive.Root open={mounted}>
	<DialogPrimitive.Portal>
		<DialogPrimitive.Overlay
			bind:ref={overlayEl}
			class="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs"
			aria-hidden="true"
		/>
		<DialogPrimitive.Content
			bind:ref={contentEl}
			data-dialog={dialog}
			onEscapeKeydown={swallow}
			onInteractOutside={swallow}
			class={cn(
				"fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-3 rounded-2xl border bg-card p-5 text-card-foreground shadow-2xl sm:p-6",
				className,
			)}
			style={`border-color: ${skin.accent}; box-shadow: 0 26px 70px -24px rgb(0 0 0 / 0.95), 0 0 48px -14px ${skin.glow}`}
		>
			<DialogPrimitive.Title class="text-balance text-xl leading-tight font-bold tracking-tight sm:text-2xl">
				{title}
			</DialogPrimitive.Title>
			{#if description}
				<DialogPrimitive.Description class="text-sm text-muted-foreground">
					{description}
				</DialogPrimitive.Description>
			{/if}
			{@render children?.()}
			{#if footer}
				<div class="dialog__footer mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
					{@render footer?.()}
				</div>
			{/if}
		</DialogPrimitive.Content>
	</DialogPrimitive.Portal>
</DialogPrimitive.Root>
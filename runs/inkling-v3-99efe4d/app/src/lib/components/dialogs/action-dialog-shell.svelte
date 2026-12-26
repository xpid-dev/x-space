<script lang="ts">
	import { Dialog, DialogContent, DialogDescription, DialogTitle } from "$lib/components/ui/dialog";
	import type { Snippet } from "svelte";

	/**
	 * Shared shell for the on-landing / liquidation / victory dialogs.
	 * Wraps bits-ui Dialog with the shared motion language (overlay fade +
	 * panel entrance) and a consistent layout: title → description → body.
	 */
	let {
		open,
		title,
		description,
		testid,
		preventDismissal = false,
		onOpenChange,
		children,
	}: {
		open: boolean;
		title: string;
		description?: string;
		testid: string;
		/** When true, Escape / outside interaction cannot close the dialog
		    (used by the forced-choice Liquidation dialog). */
		preventDismissal?: boolean;
		onOpenChange?: (open: boolean) => void;
		children?: Snippet;
	} = $props();
</script>

<Dialog open={open} onOpenChange={(v) => onOpenChange?.(v)}>
	<DialogContent
		class="action-dialog-content dialog-shell"
		data-testid={testid}
		showClose={false}
		{...(preventDismissal
			? { escapeKeydownBehavior: "ignore" as const, interactOutsideBehavior: "ignore" as const }
			: {})}
	>
		<DialogTitle class="dialog-title" id="{testid}-title">{title}</DialogTitle>
		{#if description}
			<DialogDescription class="dialog-subtitle" id="{testid}-description">{description}</DialogDescription>
		{/if}
		{@render children?.()}
	</DialogContent>
</Dialog>

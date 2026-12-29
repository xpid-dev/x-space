<script lang="ts">
	import {
		Content,
		Description,
		Header,
		Overlay,
		Portal,
		Root,
		Title,
	} from "$lib/components/ui/dialog";
	import type { Snippet } from "svelte";
	import { cn } from "$lib/utils";

	/**
	 * Shared shell for every M2 action dialog: one enter/exit motion language
	 * (see styles/economy.css) and an explicit dismissal contract —
	 * `dismissible` dialogs map Escape/outside-click to `onDismiss`; forced
	 * dialogs (Liquidation, Victory) ignore both.
	 */
	let {
		open,
		title,
		description,
		variant = "default",
		dismissible = false,
		onDismiss,
		testId = "action-dialog",
		panelClass,
		children,
	}: {
		open: boolean;
		title: string;
		description?: string;
		variant?: "default" | "danger" | "victory";
		dismissible?: boolean;
		onDismiss?: () => void;
		/** Distinct test id when a second dialog family must stay locatable apart. */
		testId?: string;
		/** Extra panel classes (e.g. deck tinting for the card reveal). */
		panelClass?: string;
		children?: Snippet;
	} = $props();
</script>

<Root
	open={open}
	onOpenChange={(next) => {
		if (!next) onDismiss?.();
	}}
>
	<Portal>
		<Overlay class="dialog-overlay" data-testid="dialog-overlay" />
		<Content
			class={cn("dialog-panel", variant !== "default" && `dialog-panel--${variant}`, panelClass)}
			showClose={false}
			escapeKeydownBehavior={dismissible ? "close" : "ignore"}
			interactOutsideBehavior={dismissible ? "close" : "ignore"}
			data-testid={testId}
		>
			<Header class="text-center">
				<Title class="dialog-title">{title}</Title>
				{#if description}
					<Description class="dialog-description">{description}</Description>
				{/if}
			</Header>
			{@render children?.()}
		</Content>
	</Portal>
</Root>

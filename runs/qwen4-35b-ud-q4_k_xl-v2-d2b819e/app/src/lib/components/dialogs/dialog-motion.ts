/**
 * Shared dialog motion language (Milestone 2+).
 *
 * Every action dialog (Buy, Upgrade, Liquidation, Victory) enters and exits
 * through these two helpers: the overlay fades while the panel materializes
 * with a short rise-and-scale. Driven by the Web Animations API so exit can
 * be awaited before unmount; `prefers-reduced-motion` collapses everything
 * to instant state changes.
 */
import { prefersReducedMotion } from "svelte/motion";

const ENTER_MS = 240;
const EXIT_MS = 170;
/** Fast-out curve: the panel "lands" instead of drifting. */
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
const EASE_IN = "cubic-bezier(0.5, 0, 0.9, 0.4)";

/** Fade the overlay in while the panel rises into place. Fire-and-forget. */
export function playDialogEnter(content: HTMLElement, overlay: HTMLElement): void {
	if (prefersReducedMotion.current) return;
	overlay.animate([{ opacity: 0 }, { opacity: 1 }], {
		duration: ENTER_MS,
		easing: "ease-out",
		fill: "none",
	});
	content.animate(
		[
			{ opacity: 0, transform: "translateY(18px) scale(0.94)" },
			{ opacity: 1, transform: "translateY(0px) scale(1)" },
		],
		{ duration: ENTER_MS, easing: EASE_OUT, fill: "none" },
	);
}

/**
 * Play the exit choreography and resolve when both animations finish (or the
 * elements are cancelled mid-flight). The caller unmounts on resolve.
 */
export function playDialogExit(content: HTMLElement, overlay: HTMLElement): Promise<void> {
	if (prefersReducedMotion.current) return Promise.resolve();
	const overlayAnim = overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
		duration: EXIT_MS,
		easing: "ease-in",
		fill: "forwards",
	});
	const contentAnim = content.animate(
		[
			{ opacity: 1, transform: "translateY(0px) scale(1)" },
			{ opacity: 0, transform: "translateY(10px) scale(0.96)" },
		],
		{ duration: EXIT_MS, easing: EASE_IN, fill: "forwards" },
	);
	return Promise.all([overlayAnim.finished, contentAnim.finished]).then(
		() => undefined,
		() => undefined,
	);
}

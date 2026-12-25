import type { EffectCue } from "./effectPlan";

export function cueFrames(kind: EffectCue["kind"]): Keyframe[] {
	switch (kind) {
		case "wormhole-warp":
			return [
				{ opacity: 0, transform: "scale(0.55) rotate(0deg)" },
				{ opacity: 1, transform: "scale(1.06) rotate(8deg)", offset: 0.28 },
				{ opacity: 0.9, transform: "scale(1.24) rotate(14deg)", offset: 0.55 },
				{ opacity: 0, transform: "scale(1.65) rotate(22deg)" },
			];
		case "black-hole-pull":
			return [
				{ opacity: 0, transform: "scale(1.3) rotate(0deg)" },
				{ opacity: 1, transform: "scale(1.05) rotate(-20deg)", offset: 0.3 },
				{ opacity: 0.85, transform: "scale(0.86) rotate(-45deg)", offset: 0.62 },
				{ opacity: 0, transform: "scale(0.4) rotate(-70deg)" },
			];
		case "earth-flyby":
			return [
				{ opacity: 0, transform: "translate3d(0, 6%, 0) scale(0.72)" },
				{ opacity: 1, transform: "translate3d(0, -12%, 0) scale(1.04)", offset: 0.22 },
				{ opacity: 1, transform: "translate3d(0, -34%, 0) scale(1)", offset: 0.64 },
				{ opacity: 0, transform: "translate3d(0, -62%, 0) scale(0.94)" },
			];
	}
}

/** Tracks a cue overlay to its board tile and cleans up its resize listener. */
export function mountCueAnchor(node: HTMLElement, space: number): () => void {
	const place = () => {
		if (!node.isConnected) return;
		const tile = document.querySelector<HTMLElement>(`[data-tile-index="${space}"]`);
		const rect = tile?.getBoundingClientRect();
		if (!rect || rect.width === 0 || rect.height === 0) return;
		let left = rect.left;
		const badge = node.querySelector<HTMLElement>(".earth-badge");
		if (badge) {
			const halfWidth = (badge.offsetWidth * 1.04) / 2 + 2;
			const center = rect.left + rect.width / 2;
			const safeCenter = Math.min(window.innerWidth - halfWidth, Math.max(halfWidth, center));
			left = safeCenter - rect.width / 2;
		}
		node.style.left = `${left}px`;
		node.style.top = `${rect.top}px`;
		node.style.width = `${rect.width}px`;
		node.style.height = `${rect.height}px`;
	};
	place();
	queueMicrotask(place);
	window.addEventListener("resize", place);
	return () => window.removeEventListener("resize", place);
}

export function startCueAnimation(node: HTMLElement, cue: EffectCue): Animation | null {
	if (typeof node.animate !== "function") return null;
	try {
		return node.animate(cueFrames(cue.kind), {
			duration: cue.durationMs,
			delay: cue.delayMs,
			easing: "ease-out",
			fill: "both",
		});
	} catch {
		return null;
	}
}

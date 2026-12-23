/**
 * AI Pilot profile copy (M6) — labels and one-line strategy tips shared by
 * the Setup screen seat controls and the Help briefing. Pure data; the actual
 * decision thresholds live in `engine/ai.ts` (AI_PROFILE_SPECS).
 */
import type { AiProfile } from "$lib/engine/types";

/** Readable seat-control labels for the two strategy profiles. */
export const AI_PROFILE_LABELS: Readonly<Record<AiProfile, string>> = {
	conservative: "Conservative",
	aggressive: "Aggressive",
};

/** Short tooltips describing each profile's playstyle (Setup + Help). */
export const AI_PROFILE_TIPS: Readonly<Record<AiProfile, string>> = {
	conservative:
		"Hoards a fat credit reserve, only seizes pair-completing planets, and waits for free doubles in the Black Hole.",
	aggressive:
		"Buys almost anything affordable, seizes any rival planet it can pay for, and burns fuel to stay in action.",
};

import { sound } from "$lib/audio/sound.svelte";
import { evaluateAiTrade } from "$lib/engine/ai";
import { ESCAPE_THRUSTER_ID } from "$lib/engine/cards";
import { evaluateTrade, executeTrade, type TradeRejection } from "$lib/engine/trade";
import type { TradeOffer } from "$lib/engine/types";
import { game } from "./game.svelte";

/**
 * Direct Asset Trading view slice (M7): the proposal composer, the pending
 * offer lifecycle (propose → recipient reviews → accept/decline/withdraw),
 * and the deterministic AI evaluation result. The pending offer itself lives
 * on the GameStore (`game.trade`) so turn gating and save/resume stay in one
 * place; this slice owns the presentation state around it.
 *
 * Rules pinned by the engine (trade.ts): un-upgraded estates only, credit-
 * and thruster-bounded, no self-trades, blocked while an auction/debt/prompt
 * owns the screen. AI recipients never open trades — they only evaluate.
 */

/** UI copy per engine rejection (the composer disables illegal inputs anyway). */
const REJECTION_COPY: Record<TradeRejection, string> = {
	"game-over": "The match is over — no trading.",
	"auction-open": "Finish the orbital auction first.",
	"debt-open": "Settle your debt before trading.",
	"self-trade": "You cannot trade with yourself.",
	"unknown-player": "That pilot is no longer in the match.",
	insolvent: "Bankrupt crews cannot trade.",
	"insufficient-credits": "That offer exceeds someone's credits.",
	"insufficient-thrusters": "That offer exceeds someone's Escape Thrusters.",
	"not-owner": "Only owned estates can be offered.",
	"upgraded-space": "Upgraded planets (outposts/starbase) cannot be traded.",
	"duplicate-space": "Each estate can appear in the offer only once.",
	"empty-offer": "The offer is empty — add credits, estates, or thrusters.",
};

/** The AI/human verdict shown after an offer resolves. */
export interface TradeEvaluation {
	readonly accepted: boolean;
	readonly text: string;
}

class TradeStore {
	/** The composer is open (proposer phase). */
	proposing = $state(false);
	/** Chosen recipient seat id. */
	recipientId = $state<string | null>(null);
	/** Draft: credits offered from / to each side. */
	creditsFrom = $state(0);
	creditsTo = $state(0);
	/** Draft: estate indices offered from / to each side. */
	spacesFrom = $state<readonly number[]>([]);
	spacesTo = $state<readonly number[]>([]);
	/** Draft: Escape Thrusters offered from / to each side. */
	thrustersFrom = $state(0);
	thrustersTo = $state(0);
	/** Composer validation copy (illegal draft attempts). */
	composerError = $state<string | null>(null);
	/** Verdict dialog shown after an offer resolves (AI evaluation or decline). */
	evaluation = $state<TradeEvaluation | null>(null);

	/** The active seat may propose only when nothing else owns the screen. */
	get canPropose(): boolean {
		const active = game.active;
		return (
			game.screen === "board" &&
			!!active &&
			active.controller === "human" &&
			!active.bankrupt &&
			!game.gameOver &&
			!game.pendingDebt &&
			game.auction === null &&
			game.decision === null &&
			game.cardReveal === null &&
			game.trade === null &&
			!this.proposing &&
			this.evaluation === null
		);
	}

	openProposal(): void {
		if (!this.canPropose || !game.state) return;
		const first = game.state.players.find((p) => !p.bankrupt && p.id !== game.active?.id);
		this.recipientId = first?.id ?? null;
		this.creditsFrom = 0;
		this.creditsTo = 0;
		this.spacesFrom = [];
		this.spacesTo = [];
		this.thrustersFrom = 0;
		this.thrustersTo = 0;
		this.composerError = null;
		this.proposing = true;
	}

	closeProposal(): void {
		this.proposing = false;
		this.composerError = null;
	}

	setRecipient(id: string): void {
		this.recipientId = id;
		this.spacesTo = [];
		this.creditsTo = 0;
		this.thrustersTo = 0;
		this.composerError = null;
	}

	toggleSpaceFrom(index: number): void {
		this.spacesFrom = this.spacesFrom.includes(index)
			? this.spacesFrom.filter((i) => i !== index)
			: [...this.spacesFrom, index];
		this.composerError = null;
	}

	toggleSpaceTo(index: number): void {
		this.spacesTo = this.spacesTo.includes(index)
			? this.spacesTo.filter((i) => i !== index)
			: [...this.spacesTo, index];
		this.composerError = null;
	}

	setCreditsFrom(amount: number): void {
		this.creditsFrom = Math.max(0, Math.floor(amount));
		this.composerError = null;
	}

	setCreditsTo(amount: number): void {
		this.creditsTo = Math.max(0, Math.floor(amount));
		this.composerError = null;
	}

	setThrustersFrom(count: number): void {
		this.thrustersFrom = Math.max(0, Math.floor(count));
		this.composerError = null;
	}

	setThrustersTo(count: number): void {
		this.thrustersTo = Math.max(0, Math.floor(count));
		this.composerError = null;
	}

	/** True when the draft offers at least one component. */
	get draftIsEmpty(): boolean {
		return (
			this.creditsFrom === 0 &&
			this.creditsTo === 0 &&
			this.spacesFrom.length === 0 &&
			this.spacesTo.length === 0 &&
			this.thrustersFrom === 0 &&
			this.thrustersTo === 0
		);
	}

	/** Send the draft: AI recipients evaluate instantly; humans get a review. */
	submit(): void {
		const state = game.state;
		if (!state || !this.proposing || !this.recipientId) return;
		const offer: TradeOffer = {
			fromId: game.active?.id ?? "",
			toId: this.recipientId,
			creditsFrom: this.creditsFrom,
			creditsTo: this.creditsTo,
			spacesFrom: this.spacesFrom,
			spacesTo: this.spacesTo,
			thrustersFrom: this.thrustersFrom,
			thrustersTo: this.thrustersTo,
		};
		const rejection = evaluateTrade(state, offer);
		if (rejection) {
			this.composerError = REJECTION_COPY[rejection];
			return;
		}
		const recipient = state.players.find((p) => p.id === this.recipientId);
		this.proposing = false;
		if (recipient?.controller === "ai") {
			const profile = recipient.aiProfile;
			const accepted = evaluateAiTrade(state, offer, profile);
			if (accepted) {
				game.commit(executeTrade(state, offer));
				this.evaluation = {
					accepted: true,
					text: `${recipient.name} (AI Pilot) accepts the offer.`,
				};
			} else {
				this.evaluation = {
					accepted: false,
					text: `${recipient.name} (AI Pilot) declines — the offer is lopsided.`,
				};
				sound.play("trade-decline");
			}
			return;
		}
		game.trade = offer; // human recipient reviews it in the Trade dialog
		game.persistNow(); // a mid-dialog reload re-presents the offer
	}

	/** The recipient accepts (re-validated) or declines the pending offer. */
	respond(accept: boolean): void {
		const state = game.state;
		const offer = game.trade;
		if (!state || !offer) return;
		game.trade = null;
		game.persistNow();
		if (accept) {
			try {
				game.commit(executeTrade(state, offer));
				return;
			} catch {
				// State drifted since the proposal (test seams): fall through to decline.
			}
		}
		if (!accept) {
			const from = state.players.find((p) => p.id === offer.fromId);
			this.evaluation = {
				accepted: false,
				text: `${from?.name ?? "The proposer"}'s offer was declined.`,
			};
			sound.play("trade-decline");
		}
	}

	/** The proposer pulls the offer back before the recipient answers. */
	withdraw(): void {
		if (!game.trade) return;
		game.trade = null;
		game.persistNow();
	}

	closeEvaluation(): void {
		this.evaluation = null;
	}
}

export const trade = new TradeStore();

/** Thruster counting helper shared by the composer UI. */
export function thrustersHeldBy(playerId: string): number {
	const player = game.state?.players.find((p) => p.id === playerId);
	return player ? player.heldCards.filter((c) => c === ESCAPE_THRUSTER_ID).length : 0;
}

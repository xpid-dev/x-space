import type { ControllerSession } from "./persistence";
import type { ControllerTransition, TransitionListener } from "./transition";

export type PersistenceListener = (
	transition: ControllerTransition,
	session: ControllerSession,
) => boolean;

interface TransitionHost {
	onTransition: TransitionListener | null;
	onPersist: PersistenceListener | null;
	onPersistRollback: PersistenceListener | null;
}

export interface TransitionRollbackFailure extends Error {
	readonly rollbackError: unknown;
}

export function isTransitionRollbackFailure(error: unknown): error is TransitionRollbackFailure {
	return error instanceof Error && error.name === "TransitionRollbackError";
}

export function runTransition(
	host: TransitionHost,
	transition: ControllerTransition,
	session: ControllerSession,
	previousSession: ControllerSession,
): void {
	let persistenceStarted = false;
	try {
		if (host.onPersist) {
			persistenceStarted = true;
			if (host.onPersist(transition, session) === false) {
				throw new Error("Game persistence failed");
			}
		}
		host.onTransition?.(transition);
	} catch (error) {
		if (persistenceStarted) {
			try {
				if (!host.onPersistRollback) {
					throw new Error("Persistence rollback is unavailable", { cause: error });
				}
				if (host.onPersistRollback(transition, previousSession) === false) {
					throw new Error("Persistence rollback failed", { cause: error });
				}
			} catch (rollbackError) {
				const failure = new Error("Game transition and persistence rollback both failed", {
					cause: error,
				});
				failure.name = "TransitionRollbackError";
				Object.assign(failure, { rollbackError });
				throw failure;
			}
		}
		throw new Error(error instanceof Error ? error.message : String(error), { cause: error });
	}
}

import { createMovementPlan, type MovementPlan } from "./motion";
import type { ControllerTransition } from "./transition";

class MotionController {
	plan = $state<MovementPlan | null>(null);
	id = $state(0);

	handleTransition(transition: ControllerTransition): void {
		if (!transition.previous || transition.action === "start") {
			this.clear();
			return;
		}
		const plan = createMovementPlan(transition);
		this.plan = plan;
		this.id += 1;
	}

	clear(): void {
		this.plan = null;
		this.id += 1;
	}
}

export const motion = new MotionController();

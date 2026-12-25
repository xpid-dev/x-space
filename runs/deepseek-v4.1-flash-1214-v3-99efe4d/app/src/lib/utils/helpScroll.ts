/** Returns the help section whose top has most recently crossed the body header. */
export function currentHelpSection(body: HTMLElement, ids: readonly string[]): string {
	const bodyTop = body.getBoundingClientRect().top;
	let active = ids[0] ?? "";
	for (const id of ids) {
		const target = document.getElementById(`help-${id}`);
		if (!target) continue;
		if (target.getBoundingClientRect().top - bodyTop <= 48) active = id;
	}
	return active;
}

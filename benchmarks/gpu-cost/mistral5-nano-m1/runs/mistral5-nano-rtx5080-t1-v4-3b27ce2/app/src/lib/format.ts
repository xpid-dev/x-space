export function formatCredits(value: number): string {
	return `${value.toLocaleString("en-US")} CR`;
}

export function formatIndex(index: number): string {
	return index.toString().padStart(2, "0");
}

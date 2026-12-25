export type LogTone =
	| "info"
	| "move"
	| "warp"
	| "trap"
	| "credit"
	| "turn"
	| "buy"
	| "rent"
	| "upgrade"
	| "debt"
	| "victory"
	| "card"
	| "takeover"
	| "auction"
	| "trade"
	| "time-limit";

export interface LogEntry {
	id: number;
	text: string;
	tone: LogTone;
}

export interface LogLine {
	text: string;
	tone: LogTone;
}

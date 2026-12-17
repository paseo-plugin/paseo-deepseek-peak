/**
 * DeepSeek peak pricing, plus the route a DeepSeek model reaches DeepSeek through.
 *
 * DeepSeek bills double during 01:00-04:00 and 06:00-10:00 UTC, Monday to Friday
 * (Saturday/Sunday UTC off-peak all day; no holiday calendar) — but only for
 * calls billed by DeepSeek itself.
 * Source: https://api-docs.deepseek.com/quick_start/pricing/ (read 2026-11-27)
 *
 * Oh My Pi (OMP) and other multi-provider agents route by `provider/model` selector:
 * `deepseek/deepseek-v4-pro` is billed by DeepSeek, while
 * `opencode-go/deepseek-v4.1-flash` and `opengateway/deepseek/deepseek-v4.1-flash-eco`
 * are billed by those aggregators, whose price this plugin cannot know. Every route
 * shows DeepSeek's peak/off-peak clock (the user asked for that state in the pill);
 * the classifier records who bills so titles and details can say so honestly.
 */
export const PRICING_URL = "https://api-docs.deepseek.com/quick_start/pricing/";

// peak windows as UTC hours [from, to)
const PEAK_WINDOWS: Array<[number, number]> = [
	[1, 4],
	[6, 10],
];

/**
 * End of the peak window that contains `now`, or null when prices are off-peak right now.
 * Peak is weekdays-only by design: Saturday/Sunday UTC are off-peak all day, and
 * weekday public holidays follow the weekday windows (no holiday calendar).
 */
export function peakEnd(now: Date): Date | null {
	const weekday = now.getUTCDay();
	if (weekday === 0 || weekday === 6) return null;

	const hour = now.getUTCHours();
	const window = PEAK_WINDOWS.find(([from, to]) => hour >= from && hour < to);
	if (!window) return null;

	const end = new Date(now);
	end.setUTCHours(window[1], 0, 0, 0);
	return end;
}

/** Start of the next peak window, looking up to eight days ahead. */
export function nextPeakStart(now: Date): Date | null {
	const hourFloor = Math.ceil(now.getTime() / 3_600_000) * 3_600_000;
	for (let i = 0; i <= 24 * 8; i++) {
		const candidate = new Date(hourFloor + i * 3_600_000);
		if (candidate.getTime() <= now.getTime()) continue;
		if (PEAK_WINDOWS.some(([from]) => from === candidate.getUTCHours()) && peakEnd(candidate)) return candidate;
	}
	return null;
}

export function minutesUntil(target: Date, now: Date): number {
	return Math.max(0, Math.ceil((target.getTime() - now.getTime()) / 60_000));
}

/** `04:00` from a date, in UTC, the way DeepSeek documents its windows. */
export function utcClock(when: Date): string {
	return when.toISOString().slice(11, 16);
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** `Tue 06:00 UTC`: the day and clock of `when` in UTC, for "next peak" lines. */
export function utcWhen(when: Date): string {
	return `${WEEKDAYS[when.getUTCDay()]} ${utcClock(when)} UTC`;
}

/** `Tue 7:00 AM` in the device's time zone, or the UTC clock when Intl is unavailable. */
export function localWhen(when: Date): string {
	try {
		if (typeof Intl === "undefined") return utcWhen(when);
		const text = new Intl.DateTimeFormat(undefined, {
			weekday: "short",
			hour: "numeric",
			minute: "2-digit",
		}).format(when);
		return text.replace(/[\u202f\u00a0]/g, " ");
	} catch {
		return utcWhen(when);
	}
}

/** Compact countdown for pill labels: `38Min`, `1Hr`, `1Hr 5Min`, `2Days 2Hr`. */
export function compactDuration(totalMinutes: number): string {
	const minutes = Math.max(0, Math.round(totalMinutes));
	if (minutes < 60) return `${minutes}Min`;
	const hours = Math.floor(minutes / 60);
	if (hours >= 48) {
		const days = Math.floor(hours / 24);
		const rest = hours % 24;
		return rest > 0 ? `${days}Days ${rest}Hr` : `${days}Days`;
	}
	const rest = minutes % 60;
	return rest > 0 ? `${hours}Hr ${rest}Min` : `${hours}Hr`;
}

/** A span of minutes the way a countdown reads: `38 min`, `1 h 5 min`, `2 d 3 h`. */
export function humanMinutes(totalMinutes: number): string {
	const minutes = Math.max(0, Math.round(totalMinutes));
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	if (hours < 48) return `${hours} h ${minutes % 60} min`;
	return `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

export interface Rates {
	/** USD per 1M tokens: cache-miss input and output. */
	peak: [number, number];
	offPeak: [number, number];
	/** USD per 1M cache-hit input tokens, peak and off-peak (DeepSeek pricing page, 2026-12-17). */
	cacheHit: { peak: number; offPeak: number };
}

// Rate card for the two current models, USD per 1M tokens.
// The pricing page lists only deepseek-flash and deepseek-v4-pro — there are no
// separate DeepSeek-direct prices for aggregator variants such as Fast/Eco.
const RATES: Record<string, Rates> = {
	flash: { peak: [0.3, 1.2], offPeak: [0.15, 0.6], cacheHit: { peak: 0.006, offPeak: 0.003 } },
	pro: { peak: [1.32, 3.96], offPeak: [0.66, 1.98], cacheHit: { peak: 0.044, offPeak: 0.022 } },
};

export type TimeDisplayLike = "utc" | "local" | "both";

/** `Tue 04:00 UTC`, `Tue 4:00 AM`, or both — the one place display times are composed. */
export function formatWhen(when: Date, display: TimeDisplayLike = "both"): string {
	if (display === "utc") return utcWhen(when);
	if (display === "local") return localWhen(when);
	return `${utcWhen(when)} · ${localWhen(when)}`;
}

/** `$1.32`, and `$0.0001` for sub-cent estimates that would otherwise round away. */
export function formatUsd(value: number): string {
	return value >= 0.01 ? `$${value.toFixed(2)}` : `$${value.toFixed(4)}`;
}

export interface PromptEstimate {
	/** Rough input-token count at 4 chars per token. */
	tokens: number;
	/** USD cost of those input tokens at the current direct miss rate. */
	usd: number;
	peak: boolean;
}

/**
 * Rough cost of a draft prompt's input tokens on a DeepSeek-direct route.
 * Input only (output/cache unknown), 4 chars per token — a planning hint, not a bill.
 * Routed routes return null: their aggregator sets the price.
 */
export function estimatePromptCost(prompt: string, route: DeepSeekRoute | null, now: Date): PromptEstimate | null {
	if (!route || route.kind !== "direct" || !route.rates) return null;
	if (prompt.trim().length === 0) return null;
	const tokens = Math.max(1, Math.ceil(prompt.length / 4));
	const peak = peakEnd(now) !== null;
	const inputRate = peak ? route.rates.peak[0] : route.rates.offPeak[0];
	return { tokens, usd: (tokens / 1_000_000) * inputRate, peak };
}

export type DeepSeekFamily = "flash" | "pro";

function familyOf(bareModel: string): DeepSeekFamily | null {
	if (/flash/i.test(bareModel)) return "flash";
	if (/pro/i.test(bareModel)) return "pro";
	return null;
}

/** Rates for a model id such as `deepseek-flash` or `deepseek-v4-pro`; null when unknown. */
export function ratesFor(modelId: string | null): Rates | null {
	if (!modelId) return null;
	const segments = modelId.split("/").filter(Boolean);
	const family = familyOf(segments[segments.length - 1] ?? modelId);
	return family ? RATES[family] : null;
}

/** Known route ids, named the way their own bills name them. Unknown ids read as-is. */
const UPSTREAM_LABELS: Record<string, string> = {
	deepseek: "DeepSeek direct",
	omp: "Oh My Pi",
	opencode: "OpenCode",
	"opencode-go": "OpenCode Go",
	opengateway: "OpenGateway",
	openrouter: "OpenRouter",
	anthropic: "Anthropic",
	openai: "OpenAI",
	"openai-codex": "ChatGPT",
	"github-copilot": "GitHub Copilot",
	google: "Google",
	xai: "xAI",
	"muse-code": "Muse Code",
};

export function upstreamLabel(id: string): string {
	return UPSTREAM_LABELS[id] ?? id;
}

export interface DeepSeekRoute {
	/** `direct` is billed by DeepSeek (peak applies); `routed` is billed by the route (peak may not). */
	kind: "direct" | "routed";
	/** The id that decides the price: `deepseek` when direct, else the aggregator/provider id. */
	upstreamId: string;
	/** Human name of `upstreamId`, e.g. `OpenCode Go`. */
	upstream: string;
	/** The model behind the selector's last `/`: `deepseek-v4.1-flash-eco`. */
	bareModel: string;
	family: DeepSeekFamily | null;
	rates: Rates | null;
	/** The agent runs under Oh My Pi (provider `omp` or an `omp-…` profile). */
	isOmp: boolean;
}

/** Whether `segment` names DeepSeek as a token: `deepseek`, `deepseek-v4-pro`, `my-deepseek-model`. */
function hasDeepSeekToken(segment: string): boolean {
	return /(^|[-_])deepseek([-_]|$)/i.test(segment);
}

/** Oh My Pi itself and the provider profiles Paseo builds on it by name (`omp`, `omp-deepseek`). */
function isOmpProvider(provider: string | null): boolean {
	return provider !== null && /^omp($|-)/i.test(provider.trim());
}

/**
 * Classify the model an agent runs as a DeepSeek route, or null for non-DeepSeek models.
 *
 * Only the selector decides: the first segment of `provider/model` is the route that
 * bills (OMP passes `deepseek/…` through to DeepSeek's own API, but `opencode-go/…`
 * and `opengateway/deepseek/…` to aggregators). The Paseo provider id alone never
 * makes a model DeepSeek — an `omp-deepseek` profile running Claude shows no chip —
 * except the native `deepseek` provider with a bare model id.
 */
export function classifyDeepSeek(provider: string | null, modelId: string | null): DeepSeekRoute | null {
	const trimmedProvider = provider?.trim() ?? "";
	const segments = (modelId?.trim() ?? "").split("/").filter(Boolean);
	const bareModel = segments[segments.length - 1] ?? "";
	const isDeepSeek =
		hasDeepSeekToken(bareModel) ||
		segments.some((segment) => segment.toLowerCase() === "deepseek") ||
		(segments.length === 0 && trimmedProvider.toLowerCase() === "deepseek");
	if (!isDeepSeek) return null;

	let upstreamId: string;
	if (segments.length > 1) {
		upstreamId = segments[0]!.toLowerCase();
	} else if (trimmedProvider && !isOmpProvider(trimmedProvider)) {
		upstreamId = trimmedProvider.toLowerCase();
	} else if (isOmpProvider(trimmedProvider)) {
		upstreamId = "omp";
	} else {
		upstreamId = trimmedProvider.toLowerCase() || "unknown";
	}

	const family = familyOf(bareModel);
	return {
		kind: upstreamId === "deepseek" ? "direct" : "routed",
		upstreamId,
		upstream: upstreamLabel(upstreamId),
		bareModel: bareModel || trimmedProvider,
		family,
		rates: family ? RATES[family] : null,
		isOmp: isOmpProvider(trimmedProvider),
	};
}

export function isDeepSeekModel(provider: string | null, modelId: string | null): boolean {
	return classifyDeepSeek(provider, modelId) !== null;
}

export type ShowModeLike = "peak" | "always" | "off";

export type ChipKind = "direct-peak" | "direct-offpeak" | "routed-peak" | "routed-offpeak";

export interface ChipState {
	visible: true;
	kind: ChipKind;
	route: DeepSeekRoute;
	/** Short pill text (host truncates long pills): `DS Peak Rate`, `DS Off-Peak Rate`. */
	label: string;
	/** Accessibility title: `DeepSeek pricing: Peak Rate - 38Min Remaining`, and the routed equivalent. */
	title: string;
	/** Plain-language state for status surfaces: `Peak ×2 until Tue 04:00 UTC (38 min)`. */
	summary: string;
}

/**
 * The one chip decision every surface shares.
 *
 * Every DeepSeek model shows DeepSeek's peak clock in the pill — red Peak Rate
 * countdown at peak (in `peak` and `always` modes), green Off-Peak Rate countdown
 * off-peak (`always` only) — whether it is billed by DeepSeek directly or by an
 * OMP aggregator route. The kind keeps the route apart so titles/details can name
 * who bills; the label itself is the peak state the user asked to see at a glance.
 * Non-DeepSeek model, or mode `off`: no chip.
 */
export function resolveChip(
	provider: string | null,
	modelId: string | null,
	mode: ShowModeLike,
	now: Date,
): ChipState | null {
	if (mode === "off") return null;
	const route = classifyDeepSeek(provider, modelId);
	if (!route) return null;
	const routed = route.kind === "routed";

	const peakUntil = peakEnd(now);
	if (peakUntil) {
		const fullLabel = `Peak Rate - ${compactDuration(minutesUntil(peakUntil, now))} Remaining`;
		const until = `Peak ×2 until ${formatWhen(peakUntil)} (${humanMinutes(minutesUntil(peakUntil, now))})`;
		return {
			visible: true,
			kind: routed ? "routed-peak" : "direct-peak",
			route,
			label: "DS Peak Rate",
			title: routed ? `DeepSeek via ${route.upstream}: ${fullLabel}` : `DeepSeek pricing: ${fullLabel}`,
			summary: routed ? `DeepSeek via ${route.upstream} — ${until}` : until,
		};
	}

	if (mode !== "always") return null;
	const nextStart = nextPeakStart(now);
	const fullLabel = nextStart ? `Off-Peak Rate - ${compactDuration(minutesUntil(nextStart, now))} Remaining` : "Off-Peak Rate";
	const until = nextStart
		? `Off-peak ½ until ${formatWhen(nextStart)} (${humanMinutes(minutesUntil(nextStart, now))})`
		: "Off-peak ½";
	return {
		visible: true,
		kind: routed ? "routed-offpeak" : "direct-offpeak",
		route,
		label: "DS Off-Peak Rate",
		title: routed ? `DeepSeek via ${route.upstream}: ${fullLabel}` : `DeepSeek pricing: ${fullLabel}`,
		summary: routed ? `DeepSeek via ${route.upstream} — ${until}` : until,
	};
}

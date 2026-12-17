// Route classification and chip decisions, checked against real OMP selectors.
// Run with: npm test   (Node strips the types from ../shared/pricing.ts)
import assert from "node:assert/strict";
import {
	classifyDeepSeek,
	compactDuration,
	estimatePromptCost,
	formatUsd,
	formatWhen,
	humanMinutes,
	isDeepSeekModel,
	nextPeakStart,
	peakEnd,
	ratesFor,
	resolveChip,
} from "../shared/pricing.ts";
import { peakPreferences } from "../shared/settings.ts";

let passed = 0;
function check(name, fn) {
	fn();
	passed += 1;
	console.log(`ok - ${name}`);
}

// A Monday: peak 01:00-04:00 and 06:00-10:00 UTC.
const MON_PEAK = new Date("2026-01-05T02:00:00Z");
const MON_OFFPEAK = new Date("2026-01-05T05:00:00Z");
const SATURDAY = new Date("2026-01-10T02:00:00Z");
const FORMER_HOLIDAY_THURSDAY = new Date("2026-10-01T02:00:00Z"); // Thursday; holidays no longer counted

check("native deepseek provider is direct", () => {
	const route = classifyDeepSeek("deepseek", "deepseek-v4-pro");
	assert.equal(route.kind, "direct");
	assert.equal(route.upstreamId, "deepseek");
	assert.equal(route.family, "pro");
	assert.equal(route.rates.peak[0], 1.32);
	assert.equal(route.isOmp, false);
});

check("OMP selector deepseek/... is direct and marked OMP", () => {
	const route = classifyDeepSeek("omp", "deepseek/deepseek-v4-pro");
	assert.equal(route.kind, "direct");
	assert.equal(route.isOmp, true);
});

check("OMP via OpenCode Go is routed, never direct", () => {
	const route = classifyDeepSeek("omp", "opencode-go/deepseek-v4.1-flash");
	assert.equal(route.kind, "routed");
	assert.equal(route.upstreamId, "opencode-go");
	assert.equal(route.upstream, "OpenCode Go");
	assert.equal(route.bareModel, "deepseek-v4.1-flash");
	assert.equal(route.family, "flash");
	assert.equal(route.isOmp, true);
});

check("OMP via OpenGateway deepseek namespace is routed by its first segment", () => {
	const route = classifyDeepSeek("omp", "opengateway/deepseek/deepseek-v4.1-flash-eco");
	assert.equal(route.kind, "routed");
	assert.equal(route.upstreamId, "opengateway");
	assert.equal(route.bareModel, "deepseek-v4.1-flash-eco");
	assert.equal(route.family, "flash");
});

check("unknown aggregator keeps its id and gets no rate card for chat models", () => {
	const route = classifyDeepSeek("omp", "openrouter/deepseek/deepseek-chat");
	assert.equal(route.kind, "routed");
	assert.equal(route.upstream, "OpenRouter");
	assert.equal(route.family, null);
	assert.equal(route.rates, null);
});

check("OMP profile name mentioning deepseek does not make Claude a DeepSeek model", () => {
	assert.equal(classifyDeepSeek("omp-deepseek", "anthropic/claude-sonnet-5"), null);
	assert.equal(isDeepSeekModel("omp-deepseek", "anthropic/claude-sonnet-5"), false);
});

check("non-DeepSeek OMP models and missing models show nothing", () => {
	assert.equal(classifyDeepSeek("omp", "openai-codex/gpt-5"), null);
	assert.equal(classifyDeepSeek("omp", null), null);
	assert.equal(classifyDeepSeek(null, null), null);
});

check("bare DeepSeek model under OMP is routed via Oh My Pi (route unknown)", () => {
	const route = classifyDeepSeek("omp", "deepseek-v4-pro");
	assert.equal(route.kind, "routed");
	assert.equal(route.upstreamId, "omp");
	assert.equal(route.upstream, "Oh My Pi");
});

check("direct peak chip shows countdown in peak mode", () => {
	const chip = resolveChip("deepseek", "deepseek-v4-pro", "peak", MON_PEAK);
	assert.equal(chip.kind, "direct-peak");
	assert.equal(chip.label, "DS Peak Rate");
	assert.match(chip.title, /^DeepSeek pricing: Peak Rate - 2Hr Remaining$/);
	assert.match(chip.summary, /^Peak ×2 until Mon 04:00 UTC/);
});

check("direct off-peak chip hides in peak mode, shows in always mode", () => {
	assert.equal(resolveChip("deepseek", "deepseek-v4-flash", "peak", MON_OFFPEAK), null);
	const chip = resolveChip("deepseek", "deepseek-v4-flash", "always", MON_OFFPEAK);
	assert.equal(chip.kind, "direct-offpeak");
	assert.equal(chip.label, "DS Off-Peak Rate");
	assert.match(chip.title, /^DeepSeek pricing: Off-Peak Rate - 1Hr Remaining$/);
	assert.match(chip.summary, /Off-peak ½ until Mon 06:00 UTC/);
});

check("routed OMP model shows the peak state in the pill, route in the title", () => {
	const chip = resolveChip("omp", "opencode-go/deepseek-v4.1-flash", "peak", MON_PEAK);
	assert.equal(chip.kind, "routed-peak");
	assert.equal(chip.label, "DS Peak Rate");
	assert.match(chip.title, /^DeepSeek via OpenCode Go: Peak Rate - /);
	assert.match(chip.summary, /^DeepSeek via OpenCode Go — Peak ×2 until Mon 04:00 UTC/);
});

check("routed off-peak follows the same visibility as direct off-peak", () => {
	assert.equal(resolveChip("omp", "opencode-go/deepseek-v4.1-flash", "peak", MON_OFFPEAK), null);
	const chip = resolveChip("omp", "opencode-go/deepseek-v4.1-flash", "always", MON_OFFPEAK);
	assert.equal(chip.kind, "routed-offpeak");
	assert.equal(chip.label, "DS Off-Peak Rate");
	assert.match(chip.title, /^DeepSeek via OpenCode Go: Off-Peak Rate - /);
});

check("off mode hides every chip", () => {
	assert.equal(resolveChip("deepseek", "deepseek-v4-pro", "off", MON_PEAK), null);
	assert.equal(resolveChip("omp", "opencode-go/deepseek-v4.1-flash", "off", MON_PEAK), null);
});

check("weekends are off-peak all day (UTC)", () => {
	assert.equal(peakEnd(SATURDAY), null);
	assert.equal(resolveChip("deepseek", "deepseek-v4-pro", "always", SATURDAY).kind, "direct-offpeak");
});

check("weekday holidays are not counted: Thursday still peaks", () => {
	assert.equal(peakEnd(FORMER_HOLIDAY_THURSDAY).toISOString().slice(11, 16), "04:00");
	assert.equal(resolveChip("deepseek", "deepseek-v4-pro", "peak", FORMER_HOLIDAY_THURSDAY).kind, "direct-peak");
});

check("next peak start skips the midday gap to the second window", () => {
	const next = nextPeakStart(MON_OFFPEAK);
	assert.equal(next.toISOString().slice(11, 16), "06:00");
});

check("compactDuration writes Min/Hr/Days without spaces in units", () => {
	assert.equal(compactDuration(0), "0Min");
	assert.equal(compactDuration(38), "38Min");
	assert.equal(compactDuration(60), "1Hr");
	assert.equal(compactDuration(65), "1Hr 5Min");
	assert.equal(compactDuration(50 * 60), "2Days 2Hr");
	assert.equal(compactDuration(48 * 60), "2Days");
});

check("humanMinutes spans minutes, hours and days", () => {
	assert.equal(humanMinutes(38), "38 min");
	assert.equal(humanMinutes(65), "1 h 5 min");
	assert.equal(humanMinutes(50 * 60), "2 d 2 h");
});

check("ratesFor reads the family from the last selector segment", () => {
	assert.equal(ratesFor("opencode-go/deepseek-v4-pro").peak[1], 3.96);
	assert.equal(ratesFor("opengateway/deepseek/deepseek-v4.1-flash-eco").offPeak[0], 0.15);
	assert.equal(ratesFor("deepseek/deepseek-chat"), null);
	assert.equal(ratesFor(null), null);
});

check("legacy isDeepSeekModel follows the classifier", () => {
	assert.equal(isDeepSeekModel("omp", "opencode-go/deepseek-v4.1-flash"), true);
	assert.equal(isDeepSeekModel("omp", "anthropic/claude-sonnet-5"), false);
});

check("formatWhen honours utc, local and both", () => {
	const end = new Date("2026-01-05T04:00:00Z");
	assert.equal(formatWhen(end, "utc"), "Mon 04:00 UTC");
	assert.doesNotMatch(formatWhen(end, "local"), /UTC/);
	assert.match(formatWhen(end, "both"), /^Mon 04:00 UTC · /);
	assert.match(formatWhen(end), /^Mon 04:00 UTC · /);
});

check("cache-hit rates match the pricing page", () => {
	assert.equal(ratesFor("deepseek-flash").cacheHit.peak, 0.006);
	assert.equal(ratesFor("deepseek-flash").cacheHit.offPeak, 0.003);
	assert.equal(ratesFor("deepseek-v4-pro").cacheHit.peak, 0.044);
	assert.equal(ratesFor("deepseek-v4-pro").cacheHit.offPeak, 0.022);
});

check("prompt estimate is direct-only, input-only and rough", () => {
	const prompt = "a".repeat(400);
	const route = classifyDeepSeek("deepseek", "deepseek-v4-pro");
	const peak = estimatePromptCost(prompt, route, MON_PEAK);
	assert.equal(peak.tokens, 100);
	assert.equal(peak.peak, true);
	assert.ok(Math.abs(peak.usd - 0.000132) < 1e-12);
	const off = estimatePromptCost(prompt, route, MON_OFFPEAK);
	assert.equal(off.peak, false);
	assert.ok(Math.abs(off.usd - 0.000066) < 1e-12);
	assert.equal(estimatePromptCost(prompt, classifyDeepSeek("omp", "opencode-go/deepseek-v4.1-flash"), MON_PEAK), null);
	assert.equal(estimatePromptCost("   ", route, MON_PEAK), null);
	assert.equal(formatUsd(1.32), "$1.32");
	assert.equal(formatUsd(0.000132), "$0.0001");
});

check("settings v1 values migrate to v2 keeping show", () => {
	assert.deepEqual(peakPreferences.migrate({ show: "always" }, 1), { show: "always", timeDisplay: "both" });
	assert.deepEqual(peakPreferences.migrate({ show: "bogus" }, 1), { show: "peak", timeDisplay: "both" });
	assert.deepEqual(peakPreferences.migrate({ show: "off", timeDisplay: "utc" }, 2), { show: "off", timeDisplay: "utc" });
	assert.equal(peakPreferences.schema.parse({ show: "peak" }).timeDisplay, "both");
});

console.log(`\n${passed} checks passed`);

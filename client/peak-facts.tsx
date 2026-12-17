import type { PluginHostProps } from "@getpaseo/plugin/client";
import { useMemo } from "react";
import { Text, View } from "react-native";
import {
	classifyDeepSeek,
	compactDuration,
	estimatePromptCost,
	formatUsd,
	localWhen,
	minutesUntil,
	nextPeakStart,
	peakEnd,
	utcWhen,
	type TimeDisplayLike,
} from "../shared/pricing";

function money(value: number): string {
	return `$${value.toFixed(2)}`;
}

/**
 * The details sheet behind the pill and the draft chip — read-only, one fact once.
 *
 * Hierarchy: the state title carries the countdown (`Peak Rate - 3Hr 57Min
 * Remaining`); the next line is the clock time it flips (local first, per the
 * clock setting); one meta line names the model and who bills it. Below, a
 * single rates card (current row highlighted) and, in drafts, one merged
 * estimate line. No buttons, footnotes, links, or repeated durations.
 */
export function PeakFacts({
	theme,
	provider,
	modelId,
	now,
	timeDisplay = "both",
	promptText = null,
}: {
	theme: PluginHostProps["theme"];
	provider: string | null;
	modelId: string | null;
	now: Date;
	timeDisplay?: TimeDisplayLike;
	/** Draft prompt text for the rough cost estimate; null outside draft composers. */
	promptText?: string | null;
}) {
	const route = classifyDeepSeek(provider, modelId);
	const peakUntil = peakEnd(now);
	const nextStart = peakUntil ? null : nextPeakStart(now);
	const isPeak = peakUntil !== null;

	const tone = isPeak ? theme.colors.statusDanger : theme.colors.statusSuccess;
	const styles = useMemo(
		() => ({
			root: { gap: 14 },
			hero: { flexDirection: "row" as const, alignItems: "flex-start" as const, gap: 10 },
			dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: tone, marginTop: 7 },
			heroText: { flex: 1, gap: 4 },
			title: { color: theme.colors.foreground, fontSize: 20, fontWeight: "700" as const, lineHeight: 25 },
			clock: { color: theme.colors.foreground, fontSize: 14, fontWeight: "500" as const, lineHeight: 19 },
			meta: { color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17 },
			card: {
				gap: 10,
				padding: 14,
				borderRadius: 12,
				borderWidth: 1,
				borderColor: theme.colors.border,
				backgroundColor: theme.colors.surface1,
			},
			heading: {
				color: theme.colors.foregroundMuted,
				fontSize: 11,
				fontWeight: "700" as const,
				letterSpacing: 0.6,
				textTransform: "uppercase" as const,
			},
			rateRow: {
				flexDirection: "row" as const,
				justifyContent: "space-between" as const,
				alignItems: "center" as const,
				gap: 12,
				paddingVertical: 9,
				paddingHorizontal: 11,
				borderRadius: 10,
				borderWidth: 1,
				borderColor: theme.colors.border,
			},
			rateRowNow: { borderColor: tone },
			rateName: { color: theme.colors.foreground, fontSize: 13, fontWeight: "500" as const },
			rateNameNow: { color: theme.colors.foreground, fontSize: 13, fontWeight: "700" as const },
			nowTag: { color: tone, fontSize: 11, fontWeight: "700" as const, textTransform: "uppercase" as const },
			rateValue: { color: theme.colors.foreground, fontSize: 13 },
			rateValueNow: { color: theme.colors.foreground, fontSize: 13, fontWeight: "700" as const },
			body: { color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 18 },
			small: { color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 17 },
		}),
		[theme, tone],
	);

	const title = isPeak && peakUntil
		? `Peak Rate - ${compactDuration(minutesUntil(peakUntil, now))} Remaining`
		: nextStart
			? `Off-Peak Rate - ${compactDuration(minutesUntil(nextStart, now))} Remaining`
			: "Off-Peak Rate";

	const changeAt = peakUntil ?? nextStart;
	const clockText = !changeAt
		? "Half price right now."
		: timeDisplay === "utc"
			? `${isPeak ? "Ends" : "Peak starts"} ${utcWhen(changeAt)} Time`
			: timeDisplay === "local"
				? `${isPeak ? "Ends" : "Peak starts"} ${localWhen(changeAt)} Local Time`
				: `${isPeak ? "Ends" : "Peak starts"} ${localWhen(changeAt)} Local Time - ${utcWhen(changeAt)} Time`;

	const metaLine = route
		? `${route.bareModel} · Billed by ${route.kind === "direct" ? "DeepSeek" : route.upstream}`
		: (modelId ?? "Unknown model");

	const estimate = promptText ? estimatePromptCost(promptText, route, now) : null;
	const rates = route?.rates ?? null;
	const rateRows = rates
		? [
				{ name: "Off-peak", values: rates.offPeak, current: !isPeak },
				{ name: "Peak", values: rates.peak, current: isPeak },
			]
		: [];

	return (
		<View style={styles.root}>
			<View style={styles.hero}>
				<View style={styles.dot} />
				<View style={styles.heroText}>
					<Text style={styles.title}>{title}</Text>
					<Text style={styles.clock}>{clockText}</Text>
					<Text style={styles.meta}>{metaLine}</Text>
				</View>
			</View>

			{rates ? (
				<View style={styles.card}>
					<Text style={styles.heading}>USD per 1M tokens · input miss / output</Text>
					{rateRows.map((rate) => (
						<View key={rate.name} style={[styles.rateRow, rate.current ? styles.rateRowNow : undefined]}>
							<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
								<Text style={rate.current ? styles.rateNameNow : styles.rateName}>{rate.name}</Text>
								{rate.current ? <Text style={styles.nowTag}>now</Text> : null}
							</View>
							<Text style={rate.current ? styles.rateValueNow : styles.rateValue}>
								{money(rate.values[0])} / {money(rate.values[1])}
							</Text>
						</View>
					))}
					<Text style={styles.small}>
						Cache-hit input: peak ${rates.cacheHit.peak.toFixed(3)} · off-peak ${rates.cacheHit.offPeak.toFixed(3)} per 1M
					</Text>
				</View>
			) : (
				<Text style={styles.body}>No DeepSeek rate card for this model.</Text>
			)}

			{estimate ? (
				<View style={styles.card}>
					<Text style={styles.heading}>This draft</Text>
					<Text style={styles.body}>
						~{estimate.tokens} input tokens ≈ {formatUsd(estimate.usd)} at the {estimate.peak ? "peak" : "off-peak"} miss rate
						(rough, input only).
					</Text>
				</View>
			) : null}
		</View>
	);
}

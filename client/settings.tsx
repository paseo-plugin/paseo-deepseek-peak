import type { AgentRef, PluginHostProps, PluginSurfaceProps } from "@getpaseo/plugin/client";
import { useAgent, useAgents, useSettings } from "@getpaseo/plugin/client";
import {
	ExternalLink,
	SettingsCard,
	SettingsSection,
	SettingsSelect,
	TextInput,
} from "@getpaseo/plugin/client/ui";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
	PRICING_URL,
	classifyDeepSeek,
	compactDuration,
	formatWhen,
	humanMinutes,
	minutesUntil,
	nextPeakStart,
	peakEnd,
	resolveChip,
} from "../shared/pricing";
import { type ShowMode, type TimeDisplay, peakPreferences } from "../shared/settings";
import { useNow } from "./now";

const OPTIONS: Array<{ value: ShowMode; title: string; description: string; example: string }> = [
	{
		value: "peak",
		title: "Only when DeepSeek bills double",
		description:
			"Red pill while DeepSeek's clock is at peak, on direct and aggregator routes alike. When off-peak, no pill — absent means cheap on the DeepSeek clock.",
		example: "DS Peak Rate",
	},
	{
		value: "always",
		title: "Always, red or green",
		description: "Shows off-peak too, with when the next peak starts. Best if you like seeing the state at a glance.",
		example: "DS Off-Peak Rate",
	},
	{
		value: "off",
		title: "Never",
		description: "No pill and no draft chip, on any route.",
		example: "—",
	},
];

const TIME_OPTIONS: Array<{ label: string; value: TimeDisplay }> = [
	{ label: "UTC and my local time", value: "both" },
	{ label: "UTC only", value: "utc" },
	{ label: "My local time only", value: "local" },
];

/** One live DeepSeek agent in the settings overview; renders nothing for other models. */
function AgentRouteRow({
	agentRef,
	mode,
	now,
	theme,
}: {
	agentRef: AgentRef;
	mode: ShowMode;
	now: Date;
	theme: PluginHostProps["theme"];
}) {
	const agent = useAgent(agentRef);
	if (!agent) return null;
	const route = classifyDeepSeek(agent.provider, agent.model);
	if (!route) return null;
	const chip = resolveChip(agent.provider, agent.model, mode, now);
	const stateLabel = chip?.label ?? (peakEnd(now) ? "DS Peak Rate" : "DS Off-Peak Rate");
	const tone =
		chip?.kind === "direct-peak" || chip?.kind === "routed-peak"
			? theme.colors.statusDanger
			: chip?.kind === "direct-offpeak" || chip?.kind === "routed-offpeak"
				? theme.colors.statusSuccess
				: theme.colors.accent;
	return (
		<View
			style={{
				flexDirection: "row",
				justifyContent: "space-between",
				alignItems: "flex-start",
				gap: 12,
				paddingVertical: 6,
			}}
		>
			<View style={{ flex: 1, gap: 1 }}>
				<Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>{agent.title ?? "Untitled agent"}</Text>
				<Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{agent.model ?? route.bareModel}</Text>
			</View>
			<Text style={{ color: tone, fontSize: 12, fontWeight: "600", textAlign: "right" }}>{stateLabel}</Text>
		</View>
	);
}

const ROUTES: Array<{ title: string; selector: string; description: string }> = [
	{
		title: "DeepSeek direct — red/green pill",
		selector: "deepseek/deepseek-v4-pro",
		description: "Billed by DeepSeek itself, so the peak clock applies exactly.",
	},
	{
		title: "Via OpenCode Go in Oh My Pi — peak/off-peak pill",
		selector: "opencode-go/deepseek-v4.1-flash",
		description: "Billed by OpenCode Go. The pill shows DeepSeek's peak clock; OpenCode Go sets the actual price.",
	},
	{
		title: "Via OpenGateway — peak/off-peak pill",
		selector: "opengateway/deepseek/deepseek-v4.1-flash-eco",
		description: "Billed by OpenGateway. The pill shows DeepSeek's peak clock.",
	},
	{
		title: "Any other aggregator — peak/off-peak pill",
		selector: "openrouter/deepseek/…",
		description: "Pill shows DeepSeek's peak clock; the route is named in the details.",
	},
];

export function PeakSettings({ theme }: PluginSurfaceProps) {
	const settings = useSettings(peakPreferences);
	const mode: ShowMode = settings.status === "ready" ? settings.values.show : "peak";
	const timeDisplay: TimeDisplay = settings.status === "ready" ? settings.values.timeDisplay : "both";
	const [selector, setSelector] = useState("");
	const agentRefs = useAgents();
	const now = useNow();
	const peakUntil = peakEnd(now);
	const nextStart = peakUntil ? null : nextPeakStart(now);
	const ready = settings.status === "ready" && !settings.saving;

	const styles = useMemo(
		() => ({
			body: { color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 19 },
			error: { color: theme.colors.statusDanger, fontSize: 13, lineHeight: 18 },
			statusRow: { flexDirection: "row" as const, alignItems: "flex-start" as const, gap: 10 },
			statusDot: {
				width: 10,
				height: 10,
				borderRadius: 5,
				marginTop: 5,
				backgroundColor: peakUntil ? theme.colors.statusDanger : theme.colors.statusSuccess,
			},
			statusTitle: { color: theme.colors.foreground, fontSize: 15, fontWeight: "600" as const },
			statusDetail: { color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 18, marginTop: 2 },
			metaRow: {
				flexDirection: "row" as const,
				justifyContent: "space-between" as const,
				alignItems: "flex-start" as const,
				gap: 16,
				marginTop: 10,
			},
			metaLabel: { color: theme.colors.foregroundMuted, fontSize: 13 },
			metaValue: {
				color: theme.colors.foreground,
				fontSize: 13,
				fontWeight: "500" as const,
				textAlign: "right" as const,
				flexShrink: 1,
			},
			option: {
				flexDirection: "row" as const,
				alignItems: "flex-start" as const,
				gap: 10,
				padding: 12,
				borderRadius: 10,
				borderWidth: 1,
				borderColor: theme.colors.border,
			},
			optionSelected: { borderColor: theme.colors.accent },
			optionPressed: { opacity: 0.7 },
			optionDisabled: { opacity: 0.5 },
			radio: {
				width: 18,
				height: 18,
				borderRadius: 9,
				borderWidth: 2,
				borderColor: theme.colors.border,
				marginTop: 2,
				alignItems: "center" as const,
				justifyContent: "center" as const,
			},
			radioSelected: { borderColor: theme.colors.accent },
			radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.accent },
			optionText: { flex: 1, gap: 3 },
			optionTitle: { color: theme.colors.foreground, fontSize: 14, fontWeight: "600" as const },
			optionDesc: { color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 18 },
			optionExample: { color: theme.colors.foregroundMuted, fontSize: 12, fontWeight: "600" as const },
			routes: { gap: 12 },
			routeTitle: { color: theme.colors.foreground, fontSize: 13, fontWeight: "600" as const },
			routeSelector: { color: theme.colors.foregroundMuted, fontSize: 12 },
			routeDesc: { color: theme.colors.foregroundMuted, fontSize: 13, lineHeight: 18, marginTop: 2 },
		}),
		[theme, peakUntil],
	);

	const statusTitle = peakUntil
		? `Peak Rate - ${compactDuration(minutesUntil(peakUntil, now))} Remaining`
		: nextStart
			? `Off-Peak Rate - ${compactDuration(minutesUntil(nextStart, now))} Remaining`
			: "Off-Peak Rate";
	const statusDetail = peakUntil
		? `Until ${formatWhen(peakUntil, timeDisplay)} (${humanMinutes(minutesUntil(peakUntil, now))} left).`
		: nextStart
			? `Half price now. Peak starts ${formatWhen(nextStart, timeDisplay)} (${humanMinutes(minutesUntil(nextStart, now))}).`
			: "Half price now.";
	const checkedRoute = classifyDeepSeek(null, selector.trim() || null);

	return (
		<>
			<SettingsSection title="Right now" info="DeepSeek direct rates at this moment">
				<SettingsCard>
					<View style={styles.statusRow}>
						<View style={styles.statusDot} />
						<View>
							<Text style={styles.statusTitle}>{statusTitle}</Text>
							<Text style={styles.statusDetail}>{statusDetail}</Text>
						</View>
					</View>
					<View style={styles.metaRow}>
						<Text style={styles.metaLabel}>Peak windows</Text>
						<Text style={styles.metaValue}>01:00–04:00 · 06:00–10:00 UTC, Mon–Fri</Text>
					</View>
					<View style={styles.metaRow}>
						<Text style={styles.metaLabel}>Sat/Sun (UTC)</Text>
						<Text style={styles.metaValue}>Off-peak all day</Text>
					</View>
				</SettingsCard>
			</SettingsSection>

			<SettingsSection title="Show the chip" info="The pill above the composer and the chip in a new draft">
				<View style={{ gap: 8 }}>
					{OPTIONS.map((option) => {
						const selected = option.value === mode;
						return (
							<Pressable
								key={option.value}
								accessibilityRole="radio"
								accessibilityState={{ checked: selected, disabled: !ready }}
								accessibilityLabel={`${option.title}. ${option.description}`}
								disabled={!ready}
								onPress={() => {
									if (settings.status !== "ready") return;
									void settings.save({ ...settings.values, show: option.value }, settings.revision);
								}}
								style={({ pressed }) => [
									styles.option,
									selected ? styles.optionSelected : undefined,
									pressed ? styles.optionPressed : undefined,
									ready ? undefined : styles.optionDisabled,
								]}
							>
								<View style={[styles.radio, selected ? styles.radioSelected : undefined]}>
									{selected ? <View style={styles.radioDot} /> : null}
								</View>
								<View style={styles.optionText}>
									<Text style={styles.optionTitle}>{option.title}</Text>
									<Text style={styles.optionDesc}>{option.description}</Text>
									<Text style={styles.optionExample}>Shows: {option.example}</Text>
								</View>
							</Pressable>
						);
					})}
				</View>
				{settings.status !== "ready" ? <Text style={styles.body}>Loading settings…</Text> : null}
				{settings.saveError ? <Text style={styles.error}>{settings.saveError}</Text> : null}
				<Text style={styles.body}>
					The pill follows DeepSeek's peak clock on every route — direct or through an aggregator such as OpenCode Go
					under Oh My Pi. Tap it for local peak/off-peak times and to see who bills that model; aggregator prices may
					differ from DeepSeek's card.
				</Text>
			</SettingsSection>

			<SettingsSection title="Time format" info="Clock used for window ends in the pill details and above">
				<SettingsCard>
					<SettingsSelect
						label="Clock for window times"
						hint="DeepSeek documents its windows in UTC; local converts to this device's time zone."
						value={timeDisplay}
						options={TIME_OPTIONS}
						disabled={!ready}
						onValueChange={(next) => {
							if (settings.status !== "ready") return;
							void settings.save({ ...settings.values, timeDisplay: next }, settings.revision);
						}}
					/>
				</SettingsCard>
			</SettingsSection>

			<SettingsSection title="DeepSeek agents right now" info="Live on this host; only DeepSeek-model agents are listed">
				<SettingsCard>
					<Text style={styles.body}>Only agents running DeepSeek models appear here.</Text>
					{agentRefs.length === 0 ? (
						<Text style={styles.body}>No agents on this host right now.</Text>
					) : (
						agentRefs.map((ref) => <AgentRouteRow key={ref.id} agentRef={ref} mode={mode} now={now} theme={theme} />)
					)}
				</SettingsCard>
			</SettingsSection>

			<SettingsSection title="Oh My Pi (OMP) routes" info="The pill follows the route in the model selector, not the app">
				<SettingsCard>
					<View style={styles.routes}>
						{ROUTES.map((route) => (
							<View key={route.selector}>
								<Text style={styles.routeTitle}>{route.title}</Text>
								<Text style={styles.routeSelector}>{route.selector}</Text>
								<Text style={styles.routeDesc}>{route.description}</Text>
							</View>
						))}
					</View>
				</SettingsCard>
			</SettingsSection>

			<SettingsSection title="Check a model selector" info="How the pill would treat this exact selector">
				<SettingsCard>
					<Text style={styles.routeTitle}>Model selector</Text>
					<Text style={styles.routeDesc}>The first segment is the route that bills, e.g. opencode-go/deepseek-v4.1-flash.</Text>
					<TextInput
						value={selector}
						placeholder="provider/model"
						placeholderTextColor={theme.colors.foregroundMuted}
						onChangeText={setSelector}
						autoCapitalize="none"
						autoCorrect={false}
						style={{
							marginTop: 8,
							paddingHorizontal: 10,
							paddingVertical: 8,
							borderRadius: 8,
							borderWidth: 1,
							borderColor: theme.colors.border,
							color: theme.colors.foreground,
							fontSize: 13,
						}}
					/>
					<View style={{ marginTop: 10, gap: 2 }}>
						{!selector.trim() ? (
							<Text style={styles.body}>Type a selector to see its route, family and rates.</Text>
						) : !checkedRoute ? (
							<Text style={styles.body}>Not a DeepSeek model — no pill.</Text>
						) : (
							<>
								<Text style={styles.routeTitle}>
									{checkedRoute.kind === "direct"
										? "Direct — red/green peak pill"
										: `Routed via ${checkedRoute.upstream} — peak/off-peak pill`}
								</Text>
								<Text style={styles.routeDesc}>
									Route: {checkedRoute.upstream}
									{checkedRoute.isOmp ? " (Oh My Pi)" : ""} · Family: {checkedRoute.family ?? "—"}
									{checkedRoute.rates
										? ` · Peak $${checkedRoute.rates.peak[0].toFixed(2)} / $${checkedRoute.rates.peak[1].toFixed(2)} per 1M`
										: " · No DeepSeek rate card"}
								</Text>
							</>
						)}
					</View>
				</SettingsCard>
			</SettingsSection>

			<SettingsSection title="Good to know" info="Limits and troubleshooting">
				<Text style={styles.body}>
					No pill? The agent's model is not a DeepSeek model, or the mode above is Never. In a new draft the chip
					follows the model you pick — picking Oh My Pi alone is not enough, because OMP can route any provider. Tap
					the pill to see the exact route a model takes.
				</Text>
				<Text style={styles.body}>
					This plugin only reports the price state. Paseo plugins cannot hold back a send, so there is no confirmation
					before a prompt goes out. It reads no files, opens no network connection and uses no key: only the clock,
					the agent's model selector and this setting.
				</Text>
				<Text style={styles.body}>
					Peak hours are weekdays 01:00–04:00 and 06:00–10:00 UTC; Saturdays and Sundays (UTC) are off-peak all day.
					Weekday public holidays follow the weekday windows — there is no holiday calendar. A change to DeepSeek's
					windows needs a plugin update.
				</Text>
				<ExternalLink href={PRICING_URL}>DeepSeek pricing page</ExternalLink>
			</SettingsSection>
		</>
	);
}

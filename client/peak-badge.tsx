import type { PluginHostProps } from "@getpaseo/plugin/client";
import { useComposer, useSettings } from "@getpaseo/plugin/client";
import { classifyDeepSeek, peakEnd } from "../shared/pricing";
import { Modal, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { resolveChip } from "../shared/pricing";
import { peakPreferences } from "../shared/settings";
import { useNow } from "./now";
import { PeakFacts } from "./peak-facts";

/**
 * Price chip in the draft and New workspace composers, where no agent pill exists yet.
 * Agent composers show the pill above the composer instead.
 *
 * The chip follows the selected model: the provider alone (e.g. Oh My Pi before a
 * model is picked) shows nothing, because OMP routes many providers' models and
 * only the selector says whether this draft bills DeepSeek directly.
 *
 * This component also watches direct-route peak transitions while it is mounted and
 * toasts once per change. It cannot toast for composers that are not mounted, and
 * never fires on first mount.
 */
export function PeakBadge({ theme }: PluginHostProps) {
	const composer = useComposer();
	const settings = useSettings(peakPreferences);
	const toast = useToast();
	const mode = settings.status === "ready" ? settings.values.show : "peak";
	const timeDisplay = settings.status === "ready" ? settings.values.timeDisplay : "both";
	const provider = composer.agent.provider;
	const modelId = composer.agent.model;
	const now = useNow();
	const [open, setOpen] = useState(false);

	const chip = resolveChip(provider, modelId, mode, now);
	// Toast on the underlying DeepSeek-clock state, not chip visibility: in `peak`
	// mode the off-peak chip is hidden, but the transition back is still worth a toast.
	const anyRoute = classifyDeepSeek(provider, modelId);
	const stateKey =
		mode !== "off" && anyRoute ? `${peakEnd(now) ? "peak" : "offpeak"}:${anyRoute.upstreamId}` : "none";
	const previousChipKey = useRef<string | null>(null);

	useEffect(() => {
		const previous = previousChipKey.current;
		previousChipKey.current = stateKey;
		if (previous === null || previous === stateKey) return;
		if (!previous.startsWith("peak") && !previous.startsWith("offpeak")) return;
		if (!stateKey.startsWith("peak") && !stateKey.startsWith("offpeak")) return;
		if (previous.split(":")[0] === stateKey.split(":")[0]) return;
		if (stateKey.startsWith("peak")) {
			toast.show("Peak Rate started — peak ×2 on the DeepSeek clock", { variant: "warning" });
		} else {
			toast.show("Off-Peak Rate started — half rates on the DeepSeek clock", { variant: "success" });
		}
	}, [stateKey, toast]);

	const styles = useMemo(() => {
		const tone =
			chip?.kind === "direct-peak" || chip?.kind === "routed-peak"
				? theme.colors.statusDanger
				: chip?.kind === "direct-offpeak" || chip?.kind === "routed-offpeak"
					? theme.colors.statusSuccess
					: theme.colors.accent;
		return {
			chip: {
				flexDirection: "row" as const,
				alignItems: "center" as const,
				gap: 6,
				minHeight: 28,
				paddingHorizontal: 10,
				paddingVertical: 4,
				borderRadius: 999,
				borderWidth: 1,
				borderColor: tone,
			},
			chipPressed: { opacity: 0.65 },
			dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: tone },
			chipText: { color: tone, fontSize: 12, fontWeight: "600" as const },
			chevron: { color: tone, fontSize: 12, fontWeight: "600" as const },
		};
	}, [theme, chip?.kind]);

	if (composer.context === "agent" || !chip) return null;

	return (
		<>
			<Pressable
				accessibilityRole="button"
				accessibilityLabel={`${chip.title} Open details.`}
				accessibilityHint="Opens DeepSeek pricing details for the selected model"
				onPress={() => setOpen(true)}
				style={({ pressed }) => [styles.chip, pressed ? styles.chipPressed : undefined]}
			>
				<View style={styles.dot} />
				<Text style={styles.chipText}>{chip.label}</Text>
				<Text style={styles.chevron}>›</Text>
			</Pressable>

			<Modal title="DeepSeek pricing" open={open} onOpenChange={setOpen}>
				<Modal.Content>
					<PeakFacts
						theme={theme}
						provider={provider}
						modelId={modelId}
						now={now}
						timeDisplay={timeDisplay}
						promptText={composer.prompt}
					/>
				</Modal.Content>
			</Modal>
		</>
	);
}

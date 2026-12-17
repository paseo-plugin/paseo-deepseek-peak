import type {
	PluginButtonContentProps,
	PluginButtonIconProps,
	PluginButtonRegistration,
	PluginClientContext,
} from "@getpaseo/plugin/client";
import { useSettings } from "@getpaseo/plugin/client";
import { settingsRpc } from "@getpaseo/plugin";
import { View } from "react-native";
import {
	classifyDeepSeek,
	isDeepSeekModel,
	peakEnd,
	resolveChip,
	type ChipKind,
	type ChipState,
	type DeepSeekRoute,
} from "../shared/pricing";
import { peakPreferences, type ShowMode } from "../shared/settings";
import { useNow } from "./now";
import { PeakFacts } from "./peak-facts";

const TICK_MS = 30_000;

/** The subset of the agent snapshot a pill needs. */
interface PillAgent {
	id: string;
	workspaceId?: string | null;
	provider: string;
	model: string | null;
	background?: boolean;
}

interface Pill {
	agentId: string;
	workspaceId: string;
	provider: string;
	model: string | null;
	kindKey: string;
	label: string;
	visible: boolean;
	registration: PluginButtonRegistration;
}

function kindKeyOf(chip: ChipState | null): string {
	return chip ? `${chip.kind}:${chip.route.upstreamId}` : "none";
}

/** Label for a hidden pill, so the registration always carries readable text. */
function fallbackLabel(_route: DeepSeekRoute, now: Date): string {
	return peakEnd(now) ? "DS Peak Rate" : "DS Off-Peak Rate";
}

/** Red at peak, green off-peak — on direct and routed routes alike. */
function iconFor(kind: ChipKind | null) {
	return function PriceDot({ theme }: PluginButtonIconProps) {
		const tone =
			kind === "direct-peak" || kind === "routed-peak"
				? theme.colors.statusDanger
				: kind === "direct-offpeak" || kind === "routed-offpeak"
					? theme.colors.statusSuccess
					: theme.colors.accent;
		return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tone }} />;
	};
}

function detailsFor(provider: string | null, modelId: string | null) {
	return function PeakDetails({ theme }: PluginButtonContentProps) {
		const now = useNow();
		const settings = useSettings(peakPreferences);
		const timeDisplay = settings.status === "ready" ? settings.values.timeDisplay : "both";
		return (
			<PeakFacts theme={theme} provider={provider} modelId={modelId} now={now} timeDisplay={timeDisplay} />
		);
	};
}

/**
 * A pill above the composer of every agent that runs a DeepSeek model.
 * Composer items only reach the composer's overflow sheet on a phone, so the pill
 * carries the price state on every client.
 *
 * Every DeepSeek model shows the peak state in the pill: an Oh My Pi agent on
 * `opencode-go/deepseek-v4.1-flash` shows the same red/green countdown as
 * `deepseek/deepseek-v4-pro`; the route is named in the title and details. See `resolveChip`.
 */
export function contributePeakPills(client: PluginClientContext): () => void {
	const pills = new Map<string, Pill>();
	const lifetime = new AbortController();
	let stopped = false;
	let mode: ShowMode = "peak";

	const build = (agent: PillAgent & { workspaceId: string }, chip: ChipState | null, now: Date): Pill => {
		const route = classifyDeepSeek(agent.provider, agent.model);
		const label = chip?.label ?? (route ? fallbackLabel(route, now) : "");
		const title = chip?.title ?? `DeepSeek pricing: ${label}`;
		return {
			agentId: agent.id,
			workspaceId: agent.workspaceId,
			provider: agent.provider,
			model: agent.model,
			kindKey: kindKeyOf(chip),
			label,
			visible: chip !== null,
			registration: client.addComposerPill({
				id: "peak",
				workspaceId: agent.workspaceId,
				agentId: agent.id,
				button: {
					title,
					icon: iconFor(chip?.kind ?? null),
					label,
					visible: chip !== null,
					behavior: { kind: "popover", Content: detailsFor(agent.provider, agent.model) },
				},
			}),
		};
	};

	/** Update only what changed: the pill track re-renders on every store publish. */
	const present = (pill: Pill, now: Date) => {
		const chip = resolveChip(pill.provider, pill.model, mode, now);
		if (kindKeyOf(chip) !== pill.kindKey) {
			// Tone, route or visibility class changed: rebuild so icon and popover match.
			pill.registration.remove();
			pills.set(pill.agentId, build({ ...pill, id: pill.agentId }, chip, now));
			return;
		}
		const route = chip?.route ?? classifyDeepSeek(pill.provider, pill.model);
		const label = chip?.label ?? (route ? fallbackLabel(route, now) : pill.label);
		const title = chip?.title ?? `DeepSeek pricing: ${label}`;
		const visible = chip !== null;
		if (label === pill.label && visible === pill.visible) return;
		pill.registration.update({ title, label, visible });
		pill.label = label;
		pill.visible = visible;
	};

	const remove = (agentId: string) => {
		pills.get(agentId)?.registration.remove();
		pills.delete(agentId);
	};

	const register = (agent: PillAgent) => {
		if (stopped) return;
		const workspaceId = agent.workspaceId;
		if (!isDeepSeekModel(agent.provider, agent.model) || !workspaceId || agent.background) {
			remove(agent.id);
			return;
		}

		const now = new Date();
		const withWorkspace = { ...agent, workspaceId };
		const current = pills.get(agent.id);
		if (current && current.workspaceId === workspaceId) {
			const modelChanged = current.model !== agent.model || current.provider !== agent.provider;
			current.provider = agent.provider;
			current.model = agent.model;
			if (modelChanged) {
				// New model: replace the popover content (rates/route may differ).
				// A kind change alone is handled by `present` rebuilding the registration.
				current.registration.remove();
				pills.set(agent.id, build(withWorkspace, resolveChip(agent.provider, agent.model, mode, now), now));
				return;
			}
			present(current, now);
			return;
		}
		current?.registration.remove();
		pills.set(agent.id, build(withWorkspace, resolveChip(agent.provider, agent.model, mode, now), now));
	};

	async function readMode(): Promise<ShowMode> {
		try {
			const result = await client.rpc(settingsRpc(peakPreferences.id).read, {});
			if (result.status !== "ready") return "peak";
			const parsed = peakPreferences.schema.safeParse(result.values);
			return parsed.success ? parsed.data.show : "peak";
		} catch {
			return "peak";
		}
	}

	const tick = async () => {
		mode = await readMode();
		if (stopped) return;
		const now = new Date();
		for (const pill of [...pills.values()]) present(pill, now);
	};
	const timer = setInterval(() => void tick(), TICK_MS);

	void client.paseo.agents
		.list({ subscribe: {}, signal: lifetime.signal })
		.then(({ subscription }) => {
			subscription.subscribe({
				snapshot: ({ entries }) => {
					const seen = new Set<string>();
					for (const { agent } of entries) {
						seen.add(agent.id);
						register(agent);
					}
					for (const id of [...pills.keys()]) {
						if (!seen.has(id)) remove(id);
					}
				},
				update: (message) => {
					if (message.type !== "agent_update") return;
					const update = message.payload;
					if (update.kind === "remove") remove(update.agentId);
					else register(update.agent);
				},
			});
			return undefined;
		})
		.catch((error: unknown) => {
			if (!stopped) console.error("DeepSeek peak: agent observation failed", error);
		});

	void tick();

	return () => {
		stopped = true;
		lifetime.abort();
		clearInterval(timer);
		for (const pill of pills.values()) pill.registration.remove();
		pills.clear();
	};
}

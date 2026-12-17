import type { PluginClientContext } from "@getpaseo/plugin/client";
import { PeakBadge } from "./client/peak-badge";
import { contributePeakPills } from "./client/peak-pills";
import { PeakSettings } from "./client/settings";

export default function contribute(client: PluginClientContext) {
	client.addComposerItem({ id: "peak-badge", Component: PeakBadge });
	client.addSettingsScreen({
		id: "settings",
		title: "DeepSeek peak pricing",
		icon: "Gauge",
		Component: PeakSettings,
	});
	return contributePeakPills(client);
}

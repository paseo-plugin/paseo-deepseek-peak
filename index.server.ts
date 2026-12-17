import type { PluginServerContext } from "@getpaseo/plugin/server";
import { peakPreferences } from "./shared/settings";

export default function contribute(server: PluginServerContext) {
	server.registerSettings(peakPreferences);
	return () => {};
}

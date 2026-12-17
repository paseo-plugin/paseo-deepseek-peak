import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** When the composer chip is drawn. The chip never affects sending; Paseo has no submit gate. */
export const peakPreferences = defineSettings({
	id: "deepseek-peak",
	scope: "host",
	version: 2,
	schema: z.object({
		show: z.enum(["peak", "always", "off"]).default("peak"),
		/** Clock shown for window ends: UTC (DeepSeek's own), device local, or both. */
		timeDisplay: z.enum(["both", "utc", "local"]).default("both"),
	}),
	// v1 stored only `show`. Keep it verbatim and default the new field.
	migrate: (values, fromVersion) => {
		if (fromVersion >= 2) return values;
		const base = values !== null && typeof values === "object" ? (values as Record<string, unknown>) : {};
		const show = base.show === "always" || base.show === "off" || base.show === "peak" ? base.show : "peak";
		return { show, timeDisplay: "both" };
	},
});

export type ShowMode = z.output<typeof peakPreferences.schema>["show"];
export type TimeDisplay = z.output<typeof peakPreferences.schema>["timeDisplay"];

import type { AtelierSettingsOwner, AppearanceSnapshot, AppearanceValues } from "../../settings-hub/contracts.js";
import { DEFAULT_CONFIG } from "./config.js";
import type { SidebarPanelSetting } from "./settings-workspace.js";
import type { SidebarStatus } from "./split-pane.js";
import type { AtelierRuntime } from "./state.js";
import type { AtelierConfig, DisplayPatch } from "./types.js";

const appearance = (config: AtelierConfig): AppearanceValues => {
	const { preset, density, segmentLayout, sidebarPanelLayout, showInlineTodos, showInlineDiagnostics } = config;
	return structuredClone({ preset, density, segmentLayout, sidebarPanelLayout, showInlineTodos, showInlineDiagnostics });
};

export function createAtelierSettingsOwner(options: {
	runtime: AtelierRuntime;
	isCurrent(): boolean;
	persistUserDisplayPatch(patch: DisplayPatch): Promise<void>;
	getSidebarPanelSettings(): readonly SidebarPanelSetting[];
	getSidebarStatus(): SidebarStatus;
}): AtelierSettingsOwner {
	const { runtime, isCurrent } = options;
	const requireCurrent = (): void => { if (!isCurrent()) throw new Error("Atelier settings owner is no longer active"); };
	const read = (): AppearanceSnapshot => {
		requireCurrent();
		return structuredClone({ values: appearance(runtime.getConfig()), stored: runtime.getUserDisplayPatch(),
			provenance: runtime.getDisplayProvenance(), panels: options.getSidebarPanelSettings(), sidebar: options.getSidebarStatus(), available: true });
	};
	return {
		isCurrent, read,
		defaults: () => { requireCurrent(); return appearance(DEFAULT_CONFIG); },
		beginPreview() {
			requireCurrent();
			const preview = runtime.beginDisplayPreview();
			let saving = false;
			const current = (): boolean => isCurrent() && preview.isCurrent();
			const requirePreview = (): void => { if (!current()) throw new Error("Appearance preview is no longer active"); };
			return {
				isCurrent: current,
				update(patch) {
					requirePreview();
					if (saving) throw new Error("Appearance save is in progress");
					preview.update(patch);
				},
				async save() {
					requirePreview();
					if (saving) throw new Error("Appearance save is already in progress");
					const patch = preview.getPatch();
					const sidebarAtSave = patch.sidebarPanelLayout ? structuredClone(runtime.getBaseConfig().sidebarPanelLayout) : undefined;
					saving = true;
					try {
						await options.persistUserDisplayPatch(patch);
						requirePreview();
						runtime.applySavedUserDisplayPatch(patch, sidebarAtSave);
						preview.discard();
						return read();
					} catch (error) {
						if (error instanceof SyntaxError) throw new Error("Atelier settings contain invalid JSON; fix the file before saving");
						throw error;
					} finally { saving = false; }
				},
				discard: () => preview.discard(),
			};
		},
	};
}

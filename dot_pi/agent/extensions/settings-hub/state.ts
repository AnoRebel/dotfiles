import { isDeepStrictEqual } from 'node:util';
import { HUB_TABS, type HubTab, type EditableTab, type HubSnapshot, type HubDefaults, type HubEdit } from './contracts.js';
const editable = ['general','appearance','helpers'] as const;
const keys = { general:['quietStartup','collapseChangelog'], appearance:['preset','density','segmentLayout','sidebarPanelLayout','showInlineTodos','showInlineDiagnostics'], helpers:['recap','heads-up','next'] };
export function createHubState(initial:HubSnapshot, defaults:HubDefaults) {
  let values=structuredClone(initial), saved=structuredClone(initial);
  return {
    tab:'general' as HubTab,
    focus:Object.fromEntries(HUB_TABS.map(tab=>[tab,''])) as Record<HubTab,string>,
    query:Object.fromEntries(HUB_TABS.map(tab=>[tab,''])) as Record<HubTab,string>,
    scroll:Object.fromEntries(HUB_TABS.map(tab=>[tab,0])) as Record<HubTab,number>,
    read:():HubSnapshot=>structuredClone(values),
    baseline:():HubSnapshot=>structuredClone(saved),
    change(edit:HubEdit) {
      if (!editable.includes(edit.tab) || Object.keys(edit.patch).some(key=>!keys[edit.tab].includes(key))) throw new Error('Unsupported setting change');
      if (values[edit.tab]===null) throw new Error('Settings owner unavailable');
      values={...values,[edit.tab]:{...values[edit.tab],...structuredClone(edit.patch)}};
    },
    isDirty(tab:HubTab):boolean { return editable.includes(tab as EditableTab) && !isDeepStrictEqual(values[tab as EditableTab],saved[tab as EditableTab]); },
    dirtyTabs():EditableTab[] { return editable.filter(tab=>!isDeepStrictEqual(values[tab],saved[tab])); },
    undo(tab:EditableTab) { values={...values,[tab]:structuredClone(saved[tab])}; },
    restoreDefaults(tab:EditableTab) { if (values[tab]!==null) values={...values,[tab]:structuredClone(defaults[tab])}; },
    markApplied(tab:EditableTab, snapshot:HubSnapshot[EditableTab]) {
      saved={...saved,[tab]:structuredClone(snapshot)}; values={...values,[tab]:structuredClone(snapshot)};
    },
  };
}
export type HubState = ReturnType<typeof createHubState>;

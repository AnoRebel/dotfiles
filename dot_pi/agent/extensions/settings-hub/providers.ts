import { SettingsManager, type ExtensionAPI } from '@earendil-works/pi-coding-agent';
import { stripTerminalSequences } from '@earendil-works/pi-tui';
import { isRequiredSegment, TEMPLATE_NAMES } from '../atelier/src/display.js';
import { ATELIER_SETTINGS_EVENT, HELPER_SETTINGS_EVENT, type GeneralValues, type AtelierSettingsOwner, type HelperSettingsOwner, type OwnerQuery, type HubTab, type HubSnapshot, type AppearanceSnapshot, type HubRow } from './contracts.js';
const message = (errors:ReturnType<SettingsManager['drainErrors']>):string => errors.map(entry=>entry.error instanceof SyntaxError?'Native settings contain invalid JSON':entry.error instanceof Error?entry.error.message:'Native settings could not be saved').join('; ');
const valid = (value:GeneralValues):boolean => [true,false,'header'].includes(value.quietStartup) && typeof value.collapseChangelog==='boolean';
export function createGeneralBackend(manager:SettingsManager) {
  const product=SettingsManager.inMemory({});
  const defaults:GeneralValues={quietStartup:product.getQuietStartup(),collapseChangelog:product.getCollapseChangelog()};
  const load = () => {
    const user=manager.getGlobalSettings(), project=manager.getProjectSettings();
    return { values:{quietStartup:user.quietStartup??defaults.quietStartup,collapseChangelog:user.collapseChangelog??defaults.collapseChangelog},
      effective:{quietStartup:manager.getQuietStartup(),collapseChangelog:manager.getCollapseChangelog()},
      sources:{quietStartup:project.quietStartup!==undefined?'Project':user.quietStartup!==undefined?'User':'Product',collapseChangelog:project.collapseChangelog!==undefined?'Project':user.collapseChangelog!==undefined?'User':'Product'} };
  };
  let committed=load();
  // Parse errors may quote private file contents; the hub never exposes that text.
  const blocked=manager.drainErrors().length?'Native settings could not be read; fix the settings file before saving.':!valid(committed.values)?'Invalid native startup settings':'';
  return {
    read:()=>structuredClone({...committed,defaults,error:blocked||undefined}),
    async save(draft:GeneralValues) {
      if (blocked) throw new Error(blocked);
      if (!draft || !valid(draft) || Object.keys(draft).some(key=>!['quietStartup','collapseChangelog'].includes(key))) throw new Error('Invalid General settings');
      await manager.reload();
      const before = message(manager.drainErrors());
      if (before) throw new Error(before);
      manager.setQuietStartup(draft.quietStartup); manager.setCollapseChangelog(draft.collapseChangelog);
      await manager.flush(); const errors=message(manager.drainErrors());
      if (errors) {
        // Setters update memory before disk; never report that cache as persisted after a failed write.
        await manager.reload();
        const unreadable = message(manager.drainErrors()), persisted = load();
        if (unreadable || !valid(persisted.values)) throw new Error(`${errors}; persisted defaults could not be read. Fix the file and reopen settings.`);
        committed = persisted;
        throw new Error(`${errors}; persisted User defaults: quietStartup=${committed.values.quietStartup}, collapseChangelog=${committed.values.collapseChangelog}. Draft retained for retry.`);
      }
      committed=load(); return this.read();
    },
  };
}

function currentOwner<T extends { isCurrent(): boolean }>(owner: T | undefined, methods: readonly (keyof T)[]): T | undefined {
  try {
    return owner && methods.every(key => typeof owner[key] === 'function') && owner.isCurrent() === true ? owner : undefined;
  } catch { return undefined; }
}

export function discoverSettingsOwners(events: Pick<ExtensionAPI['events'], 'emit'>, sessionId: string) {
  const appearance: OwnerQuery<AtelierSettingsOwner> = { version: 1, sessionId };
  const helpers: OwnerQuery<HelperSettingsOwner> = { version: 1, sessionId };
  events.emit(ATELIER_SETTINGS_EVENT, appearance); events.emit(HELPER_SETTINGS_EVENT, helpers);
  return { appearance: currentOwner(appearance.result, ['isCurrent', 'read', 'defaults', 'beginPreview']),
    helpers: currentOwner(helpers.result, ['isCurrent', 'read', 'apply']) };
}

const NATIVE_HANDOFFS = ['/settings', '/model', '/login', '/logout'];
const EXTENSION_HANDOFFS: Record<string, string> = {
  '/atelier display': 'atelier', '/atelier panels': 'atelier', '/permissions': 'permissions',
  '/helpers': 'helpers', '/recap': 'recap', '/heads-up': 'heads-up', '/next': 'next',
  '/diff': 'diff', '/feedback': 'feedback', '/remote': 'remote',
  '/lens-toggle': 'lens-toggle', '/lens-context-toggle': 'lens-context-toggle',
  '/lens-widget-toggle': 'lens-widget-toggle', '/lens-health': 'lens-health',
};
export function resolveHubHandoff(command: string, commands: readonly { name: string }[]): string | undefined {
  if (NATIVE_HANDOFFS.includes(command)) return command;
  const owner = Object.hasOwn(EXTENSION_HANDOFFS, command) ? EXTENSION_HANDOFFS[command] : undefined;
  return owner && commands.some(entry => entry.name === owner) ? command : undefined;
}

export interface HubRowsOptions {
  tab: HubTab;
  snapshot: HubSnapshot;
  appearance?: AppearanceSnapshot;
  commands: readonly { name: string }[];
  model?: { id: string; provider: string; thinkingLevel: string };
  general?: { sources: Record<keyof GeneralValues, string>; effective: GeneralValues; error?: string };
}
const cleanLabel = (value: string): string => stripTerminalSequences(value).replace(/[\x00-\x1f\x7f-\x9f]/g, ' ').slice(0, 256);

/** Fixed owner-backed controls only; building rows does not read files, apply settings or call a model. */
export function buildHubRows(options: HubRowsOptions): HubRow[] {
  const { tab, snapshot, commands, appearance } = options;
  const group = { general: 'Startup', appearance: 'Display', models: 'Current model', tools: 'Safety', helpers: 'Session opt-ins' }[tab];
  const info = (id: string, label: string, value: string, help: string, scope: HubRow['scope'] = 'Owner', section = group): HubRow =>
    ({ id, label, group: section, scope, kind: 'readonly', value: cleanLabel(value), help });
  const commandLabels: Record<string, string> = {
    '/settings': tab === 'appearance' ? 'Theme' : tab === 'models' ? 'Other model settings' : 'Other core settings',
    '/remote': 'Workspace & remote', '/atelier display': 'Advanced display', '/atelier panels': 'Panel navigation',
    '/model': 'Choose model', '/login': 'Sign in', '/logout': 'Sign out', '/permissions': 'Permissions',
    '/diff': 'Changes', '/feedback': 'Feedback', '/lens-health': 'Diagnostics', '/helpers': 'Helper settings',
    '/recap': 'recap', '/heads-up': 'heads-up', '/next': 'next',
  };
  const handoff = (command: string, help: string, scope: HubRow['scope'] = 'Owner', section = tab === 'helpers' ? 'Owner commands' : 'Owner settings'): HubRow => {
    const allowed = resolveHubHandoff(command, commands);
    return { id: `command:${command}`, label: commandLabels[command] ?? `Prepare ${command}`, group: section, scope, kind: 'handoff', value: allowed ? command : 'Unavailable',
      help: `${help} Closes the hub and prepares an empty editor only; you press Enter.`,
      ...(allowed ? { command: allowed } : { unavailable: 'Command owner is not registered; use its existing settings when available.' }) };
  };
  const unavailable = (owner: string): HubRow => ({ ...info(`unavailable:${owner}`, owner, 'Unavailable', `Enable or restore the existing ${owner} owner; no fallback settings store is created.`), unavailable: `${owner} owner unavailable` });
  if (tab === 'general') {
    const help = 'User defaults for the next startup; this does not replay startup in the current session.';
    return [
      { id: 'quietStartup', label: 'Startup display', group, scope: 'User', kind: 'choice', value: snapshot.general.quietStartup,
        choices: [{ label: 'Full', value: false }, { label: 'Header only', value: 'header' }, { label: 'Quiet', value: true }], help,
        source: options.general?.sources.quietStartup, unavailable: options.general?.error },
      { id: 'collapseChangelog', label: 'Collapse changelog', group, scope: 'User', kind: 'toggle', value: snapshot.general.collapseChangelog,
        help, source: options.general?.sources.collapseChangelog, unavailable: options.general?.error },
      ...(options.general && Object.values(options.general.sources).includes('Project')
        ? [info('project-startup', 'Project precedence', 'Project overrides remain unchanged', 'Save edits User defaults only. The effective startup settings may still come from this Project.')] : []),
      handoff('/settings', 'Other core settings stay in the native settings dialog.'),
      ...(resolveHubHandoff('/remote', commands) ? [handoff('/remote', 'Workspace and remote configuration stays with its existing owner.')] : []),
    ];
  }
  if (tab === 'appearance') {
    const values = snapshot.appearance;
    const rows: HubRow[] = [];
    if (!values || !appearance?.available) rows.push(unavailable('Atelier'));
    else {
      rows.push(
        { id: 'preset', label: 'Display preset', group, scope: 'User', kind: 'choice', value: values.preset,
          choices: TEMPLATE_NAMES.map(value => ({ label: value, value })), help: 'Live appearance preview. Save persists User defaults; Project/Session overrides keep their precedence.', source: appearance.provenance.preset },
        { id: 'density', label: 'Density', group, scope: 'User', kind: 'choice', value: values.density,
          choices: [{ label: 'Comfortable', value: 'comfortable' }, { label: 'Compact', value: 'compact' }], help: 'Live preview only until Save user defaults.', source: appearance.provenance.density },
      );
      for (const entry of values.segmentLayout) rows.push({ id: `segment:${entry.id}`, label: `Footer · ${entry.id}`, group: 'Footer', scope: 'User',
        kind: isRequiredSegment(entry.id) ? 'readonly' : 'toggle', value: entry.visible, reorder: 'segment',
        help: `${isRequiredSegment(entry.id) ? 'Required footer segment; visibility stays enabled.' : 'Preview footer visibility.'} Shift+arrows or Move up/down changes order.`, source: appearance.provenance.visibility[entry.id] });
      const metadata = new Map(appearance.panels.map(panel => [panel.id, panel]));
      const configured = new Set(values.sidebarPanelLayout.map(entry => entry.id));
      const panels = [...values.sidebarPanelLayout, ...appearance.panels.filter(panel => !configured.has(panel.id)).map(panel => ({ id: panel.id, visible: panel.visible }))];
      for (const entry of panels) {
        const panel = metadata.get(entry.id);
        rows.push({ id: `panel:${entry.id}`, label: `Panel · ${cleanLabel(panel?.title ?? entry.id)}`, group: 'Sidebar panels', scope: 'User', kind: 'toggle', value: entry.visible, reorder: 'panel',
          help: `${panel?.available ? 'Preview sidebar placement.' : 'This contribution is currently unavailable; its configured ID and placement are retained.'} Shift+arrows or Move up/down changes order.`, source: appearance.stored.sidebarPanelLayout?.some(saved => saved.id === entry.id) ? 'User layout' : 'Product / owner' });
      }
      rows.push(info('sidebar-width', 'Sidebar width', `${appearance.sidebar.presentation} · owner-managed`,
        'Current Session/controller state, not a User default. Use the existing sidebar resize controls; this hub does not invent width persistence.', 'Session', 'Sidebar panels'));
      for (const [id, label] of [['showInlineTodos', 'TODO inline fallback'], ['showInlineDiagnostics', 'Diagnostics inline fallback']] as const) rows.push({
        id, label, group: 'Inline fallback', scope: 'User', kind: 'toggle', value: values[id],
        help: 'Preview independently of panel visibility. Turning this off hides inline output even when the sidebar is unavailable; Save persists the User choice.' });
    }
    rows.push(handoff('/settings', 'Theme selection stays native because setting a theme name persists immediately.'),
      handoff('/atelier display', 'Existing advanced Atelier display settings remain available.'), handoff('/atelier panels', 'Existing panel navigation and resize controls remain available.'));
    return rows;
  }
  if (tab === 'models') return [
    info('model', 'Current model', options.model?.id ?? 'Unavailable', 'Read-only current model; no provider request is made.'),
    info('provider', 'Provider', options.model?.provider ?? 'Unavailable', 'Authentication remains with the native owner.'),
    info('thinking', 'Thinking', options.model?.thinkingLevel ?? 'Unavailable', 'Use native model/settings controls to change thinking.'),
    handoff('/model', 'Choose a model using the native selector.'), handoff('/settings', 'Other native model settings.'),
    info('credentials', 'Credentials', 'Not displayed', 'No credential values are read, displayed or stored by this hub.', 'Private', 'Authentication'),
    handoff('/login', 'Native authentication; no credentials are copied into this hub.', 'Private', 'Authentication'), handoff('/logout', 'Native authentication management.', 'Private', 'Authentication'),
  ];
  if (tab === 'tools') return [
    info('authority', 'Permissions and tool routing', 'Existing owners remain authoritative', 'The hub cannot silently broaden permissions or replace execution/tool owners.'),
    handoff('/permissions', 'Existing human confirmations and explicit denies remain authoritative.', 'Owner', 'Safety'),
    handoff('/diff', 'Review changes with the existing diff owner.', 'Owner', 'Review'), handoff('/feedback', 'Open feedback through its existing owner.', 'Owner', 'Review'),
    ...['/lens-toggle', '/lens-context-toggle', '/lens-widget-toggle', '/lens-health', '/remote']
      .filter(command => resolveHubHandoff(command, commands)).map(command => handoff(command, 'This control remains with its existing owner.')),
  ];
  const rows: HubRow[] = [];
  if (!snapshot.helpers) rows.push(unavailable('Pringled helpers'));
  else for (const id of ['recap', 'heads-up', 'next'] as const) rows.push({ id: `helper:${id}`, label: `Automatic ${id}`, group, scope: 'Session', kind: 'toggle', value: snapshot.helpers[id],
    help: 'Apply to session explicitly: automatic helpers use extra current-model requests. Manual by default; reset on reload or session replacement. Browsing these settings makes no model calls.' });
  rows.push(handoff('/helpers', 'View or change the existing session-only helper flags.'),
    ...['/recap', '/heads-up', '/next'].map(command => handoff(command, 'One explicit extra current-model request only after you press Enter.')));
  return rows;
}

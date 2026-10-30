import { test, expect } from 'bun:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { agentDir, loadLocal, sdk } from './preload.ts';
const appearance = { preset:'custom',density:'compact',segmentLayout:[{id:'activity',visible:true}],sidebarPanelLayout:[{id:'agent',visible:true}],showInlineTodos:true,showInlineDiagnostics:true };

test('settings hub state keeps per-tab drafts and scopes, undo/default and successful-save boundaries', async () => {
  const { createHubState }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/state.ts`);
  const snapshot = { general:{quietStartup:'header',collapseChangelog:false},appearance,helpers:{recap:false,'heads-up':false,next:false} };
  const state = createHubState(snapshot, snapshot);
  state.change({tab:'appearance',patch:{density:'comfortable'}}); state.tab='helpers'; state.change({tab:'helpers',patch:{next:true}});
  expect(state.read().appearance.density).toBe('comfortable'); expect(state.dirtyTabs()).toEqual(['appearance','helpers']);
  state.markApplied('helpers', {recap:false,'heads-up':false,next:true}); expect(state.dirtyTabs()).toEqual(['appearance']);
  state.undo('appearance'); expect(state.read().appearance.density).toBe('compact'); expect(state.read().helpers.next).toBe(true);
  state.restoreDefaults('helpers'); expect(state.read().helpers.next).toBe(false); expect(state.isDirty('helpers')).toBe(true);
  const copy=state.read(); copy.general.quietStartup=false; expect(state.read().general.quietStartup).toBe('header');
  expect(()=>state.change({tab:'models',patch:{model:'made-up'}})).toThrow();
});

test('settings hub state native General settings stage before Save and retain all three quiet-startup values', async () => {
  const { createGeneralBackend }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/providers.ts`);
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'hub-general-'));
  try {
    const file=path.join(dir,'settings.json'); await fs.writeFile(file,JSON.stringify({quietStartup:'header',unrelated:{keep:true}}));
    const manager=sdk.SettingsManager.create(dir,dir,{projectTrusted:false}); const backend=createGeneralBackend(manager);
    expect(backend.read().values.quietStartup).toBe('header'); const before=await fs.readFile(file,'utf8');
    expect(await fs.readFile(file,'utf8')).toBe(before);
    for(const value of [false,true,'header']) {
      await backend.save({quietStartup:value,collapseChangelog:true});
      const saved=JSON.parse(await fs.readFile(file,'utf8')); expect(saved.quietStartup).toBe(value);expect(saved.unrelated).toEqual({keep:true});
    }
    await expect(backend.save({quietStartup:'bad',collapseChangelog:true})).rejects.toThrow();
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});

test('settings hub state reports trusted project overrides without changing their scope', async () => {
  const { createGeneralBackend }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/providers.ts`);
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'hub-general-project-'));
  try {
    const user=path.join(dir,'user'), project=path.join(dir,'project'); await fs.mkdir(user);await fs.mkdir(path.join(project,'.pi'),{recursive:true});
    await fs.writeFile(path.join(user,'settings.json'),JSON.stringify({quietStartup:'header'}));
    const file=path.join(project,'.pi/settings.json');const bytes=JSON.stringify({quietStartup:false});await fs.writeFile(file,bytes);
    const backend=createGeneralBackend(sdk.SettingsManager.create(project,user,{projectTrusted:true}));
    expect(backend.read().values.quietStartup).toBe('header');expect(backend.read().effective.quietStartup).toBe(false);expect(backend.read().sources.quietStartup).toBe('Project');
    await backend.save({quietStartup:true,collapseChangelog:false});expect(await fs.readFile(file,'utf8')).toBe(bytes);expect(backend.read().effective.quietStartup).toBe(false);
    const untrusted=createGeneralBackend(sdk.SettingsManager.create(project,user,{projectTrusted:false}));expect(untrusted.read().sources.quietStartup).toBe('User');
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});

test('settings hub state native backend refuses malformed files and surfaces errors recorded by flush', async () => {
  const { createGeneralBackend }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/providers.ts`);
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'hub-general-bad-'));
  try {
    const file=path.join(dir,'settings.json');await fs.writeFile(file,'{broken');
    const backend=createGeneralBackend(sdk.SettingsManager.create(dir,dir,{projectTrusted:false}));
    await expect(backend.save({quietStartup:true,collapseChangelog:true})).rejects.toThrow();expect(await fs.readFile(file,'utf8')).toBe('{broken');
    await fs.writeFile(file,'SECRET-DO-NOT-DISPLAY');
    const redacted=createGeneralBackend(sdk.SettingsManager.create(dir,dir,{projectTrusted:false}));
    expect(redacted.read().error).not.toContain('SECRET');
    const manager=sdk.SettingsManager.inMemory({}); const broken=createGeneralBackend(manager);
    manager.flush=async()=>{}; manager.drainErrors=()=>[{scope:'global',error:new Error('disk full')}];
    await expect(broken.save({quietStartup:true,collapseChangelog:true})).rejects.toThrow('disk full');
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
});

test('settings hub state reports partially persisted defaults rather than the optimistic manager cache', async () => {
  const { createGeneralBackend }: any = await loadLocal.import(`${agentDir}/extensions/settings-hub/providers.ts`);
  let bytes = JSON.stringify({ quietStartup: false, collapseChangelog: true, unrelated: 'keep' }), writes = 0;
  const manager = sdk.SettingsManager.fromStorage({ withLock(scope: string, update: (current: string | undefined) => string | undefined) {
    const next = update(scope === 'global' ? bytes : undefined);
    if (scope === 'global' && next !== undefined) { if (++writes === 2) throw new Error('disk full'); bytes = next; }
  } }, { projectTrusted: false });
  const backend = createGeneralBackend(manager); let failure: any;
  try { await backend.save({ quietStartup: true, collapseChangelog: false }); } catch (error) { failure = error; }
  expect(failure).toBeInstanceOf(Error); expect(failure.message).toContain('disk full');
  expect(JSON.parse(bytes)).toEqual({ quietStartup: true, collapseChangelog: true, unrelated: 'keep' });
  expect(backend.read().values).toEqual({ quietStartup: true, collapseChangelog: true });
  expect(failure.message).toContain('quietStartup=true'); expect(failure.message).toContain('collapseChangelog=true');
  await backend.save({ quietStartup: true, collapseChangelog: false });
  expect(backend.read().values).toEqual({ quietStartup: true, collapseChangelog: false }); expect(JSON.parse(bytes).unrelated).toBe('keep');
});

import { mkdtemp, mkdir, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { discoverApps } from '../../../src/core/apps/AppDiscovery.js';
import { AppDiscoveryError } from '../../../src/utils/errors.js';

describe('AppDiscovery', () => {
  let tempRoot: string;

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'dev-auth-fetcher-test-'));
  });

  afterEach(async () => {
    await rm(tempRoot, { recursive: true, force: true });
  });

  it('retourne une liste vide si aucun dossier frontend', async () => {
    await mkdir(join(tempRoot, 'not-an-app'), { recursive: true });
    const apps = await discoverApps(tempRoot);
    expect(apps).toEqual([]);
  });

  it('détecte les applications avec un dossier frontend', async () => {
    await mkdir(join(tempRoot, 'app1', 'frontend'), { recursive: true });
    await mkdir(join(tempRoot, 'app2', 'frontend'), { recursive: true });
    const apps = await discoverApps(tempRoot);
    expect(apps).toHaveLength(2);
    const names = apps.map((a) => a.name).sort();
    expect(names).toEqual(['app1', 'app2']);
    expect(apps[0].envPath).toContain('frontend');
    expect(apps[0].envPath).toContain('.env');
  });

  it("lance AppDiscoveryError si le répertoire n'existe pas", async () => {
    await expect(discoverApps(join(tempRoot, 'nonexistent'))).rejects.toThrow(AppDiscoveryError);
  });

  it('détecte les applications sous entcore (entcore/{application}/frontend)', async () => {
    await mkdir(join(tempRoot, 'entcore', 'app1', 'frontend'), { recursive: true });
    await mkdir(join(tempRoot, 'entcore', 'app2', 'frontend'), { recursive: true });
    const apps = await discoverApps(tempRoot);
    expect(apps).toHaveLength(2);
    const app1 = apps.find((a) => a.id === 'entcore/app1');
    const app2 = apps.find((a) => a.id === 'entcore/app2');
    expect(app1).toBeDefined();
    expect(app2).toBeDefined();
    expect(app1!.name).toBe('app1');
    expect(app1!.envPath).toContain('entcore');
    expect(app1!.envPath).toContain('app1');
    expect(app1!.envPath).toContain('frontend');
    expect(app1!.envPath).toContain('.env');
  });

  it('détecte à la fois les apps à la racine et sous entcore (ids distincts)', async () => {
    await mkdir(join(tempRoot, 'app1', 'frontend'), { recursive: true });
    await mkdir(join(tempRoot, 'entcore', 'app1', 'frontend'), { recursive: true });
    const apps = await discoverApps(tempRoot);
    expect(apps).toHaveLength(2);
    const rootApp = apps.find((a) => a.id === 'app1');
    const entcoreApp = apps.find((a) => a.id === 'entcore/app1');
    expect(rootApp).toBeDefined();
    expect(entcoreApp).toBeDefined();
    expect(rootApp!.name).toBe('app1');
    expect(entcoreApp!.name).toBe('app1');
    expect(rootApp!.path).not.toContain('entcore');
    expect(entcoreApp!.path).toContain('entcore');
  });

  it('détecte une app racine directe avec .env + package.json (sans dossier frontend)', async () => {
    await mkdir(join(tempRoot, 'app1'), { recursive: true });
    await writeFile(join(tempRoot, 'app1', '.env'), '');
    await writeFile(join(tempRoot, 'app1', 'package.json'), '{}');
    const apps = await discoverApps(tempRoot);
    expect(apps).toHaveLength(1);
    expect(apps[0].id).toBe('app1');
    expect(apps[0].envPath).toBe(join(tempRoot, 'app1', '.env'));
  });

  it('ignore le schéma racine direct si un dossier frontend existe (priorité frontend)', async () => {
    await mkdir(join(tempRoot, 'app1', 'frontend'), { recursive: true });
    await writeFile(join(tempRoot, 'app1', '.env'), '');
    await writeFile(join(tempRoot, 'app1', 'package.json'), '{}');
    const apps = await discoverApps(tempRoot);
    expect(apps).toHaveLength(1);
    expect(apps[0].envPath).toContain('frontend');
    expect(apps[0].envPath).toContain('.env');
  });

  it('détecte une app entcore TS via src/main/ts', async () => {
    await mkdir(join(tempRoot, 'entcore', 'app1', 'src', 'main', 'ts'), { recursive: true });
    const apps = await discoverApps(tempRoot);
    expect(apps).toHaveLength(1);
    expect(apps[0].id).toBe('entcore/app1');
    expect(apps[0].name).toBe('app1');
    expect(apps[0].envPath).toBe(join(tempRoot, 'entcore', 'app1', 'src', 'main', 'ts', '.env'));
  });

  it('ignore le schéma entcore TS si un dossier frontend existe (priorité frontend)', async () => {
    await mkdir(join(tempRoot, 'entcore', 'app1', 'frontend'), { recursive: true });
    await mkdir(join(tempRoot, 'entcore', 'app1', 'src', 'main', 'ts'), { recursive: true });
    const apps = await discoverApps(tempRoot);
    expect(apps).toHaveLength(1);
    expect(apps[0].envPath).toContain('frontend');
    expect(apps[0].envPath).toContain('.env');
  });

  it('détecte une app Maven/Angular via src/main/resources/ts (ex: crm), .env à la racine', async () => {
    const tsDir = join(tempRoot, 'crm', 'src', 'main', 'resources', 'ts');
    await mkdir(tsDir, { recursive: true });
    await writeFile(join(tsDir, 'package.json'), '{}');
    const apps = await discoverApps(tempRoot);
    expect(apps).toHaveLength(1);
    expect(apps[0].id).toBe('crm');
    expect(apps[0].name).toBe('crm');
    expect(apps[0].envPath).toBe(join(tempRoot, 'crm', '.env'));
  });

  it('ignore le schéma Maven/Angular si un dossier frontend existe (priorité frontend)', async () => {
    const tsDir = join(tempRoot, 'app1', 'src', 'main', 'resources', 'ts');
    await mkdir(tsDir, { recursive: true });
    await writeFile(join(tsDir, 'package.json'), '{}');
    await mkdir(join(tempRoot, 'app1', 'frontend'), { recursive: true });
    const apps = await discoverApps(tempRoot);
    expect(apps).toHaveLength(1);
    expect(apps[0].envPath).toBe(join(tempRoot, 'app1', 'frontend', '.env'));
  });
});

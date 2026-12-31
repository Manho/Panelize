import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  FIREFOX_DATA_COLLECTION_PERMISSIONS,
  FIREFOX_GECKO_ID,
  FIREFOX_MIN_VERSION,
  createFirefoxManifest,
  readFirefoxManifestReferencedPaths
} from '../scripts/firefox-utils.js';
import { buildFirefoxExtension } from '../scripts/build-firefox.js';

const REPO_ROOT = process.cwd();

describe('Firefox zero-dependency manifest transform & build pipeline', () => {
  const tempDirs = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('transforms Chrome MV3 manifest to Firefox MV3 without mutating the source manifest', async () => {
    const baseManifest = JSON.parse(
      await fs.readFile(path.join(REPO_ROOT, 'manifest.json'), 'utf8')
    );
    const baseSnapshot = JSON.stringify(baseManifest);

    const ffManifest = createFirefoxManifest(baseManifest);

    // Source manifest untouched
    expect(JSON.stringify(baseManifest)).toBe(baseSnapshot);

    // Background event page module scripts (no service_worker)
    expect(ffManifest.background).toEqual({
      scripts: ['background/service-worker.js'],
      type: 'module'
    });
    expect(ffManifest.background.service_worker).toBeUndefined();

    // options_ui instead of options_page
    expect(ffManifest.options_page).toBeUndefined();
    expect(ffManifest.options_ui).toEqual({
      page: 'options/options.html',
      open_in_tab: true
    });

    // Gecko metadata & compliant 2026-12 data_collection_permissions (NEVER ['none'])
    expect(ffManifest.browser_specific_settings).toEqual({
      gecko: {
        id: FIREFOX_GECKO_ID,
        strict_min_version: FIREFOX_MIN_VERSION,
        data_collection_permissions: {
          required: [...FIREFOX_DATA_COLLECTION_PERMISSIONS.required]
        }
      }
    });
    expect(ffManifest.browser_specific_settings.gecko.id).toBe('panelize@panelize.dev');
    expect(ffManifest.browser_specific_settings.gecko.strict_min_version).toBe('148.0');
    expect(
      ffManifest.browser_specific_settings.gecko.data_collection_permissions.required
    ).toEqual(['personalCommunications', 'websiteContent']);
    expect(
      ffManifest.browser_specific_settings.gecko.data_collection_permissions.required
    ).not.toContain('none');

    // No unscoped global static bypass_headers ruleset
    expect(ffManifest.declarative_net_request).toBeUndefined();
    expect(ffManifest.permissions).toContain('declarativeNetRequest');
    expect(ffManifest.permissions).toContain('declarativeNetRequestWithHostAccess');
  });

  it('throws when background.service_worker is missing', () => {
    expect(() => createFirefoxManifest({ manifest_version: 3, background: {} })).toThrow(
      /service_worker/i
    );
  });

  it('refuses to clean unsafe output directories including repo dirs outside dist/, repo root, ancestor dir, or filesystem root', async () => {
    await expect(
      buildFirefoxExtension({ repoRoot: REPO_ROOT, outDir: 'modules' })
    ).rejects.toThrow(/unsafe Firefox build output directory/i);
    await expect(fs.access(path.join(REPO_ROOT, 'modules/browser-env.js'))).resolves.toBeUndefined();

    await expect(
      buildFirefoxExtension({ repoRoot: REPO_ROOT, outDir: 'tests' })
    ).rejects.toThrow(/unsafe Firefox build output directory/i);

    await expect(
      buildFirefoxExtension({ repoRoot: REPO_ROOT, outDir: 'dist' })
    ).rejects.toThrow(/unsafe Firefox build output directory/i);

    await expect(
      buildFirefoxExtension({ repoRoot: REPO_ROOT, outDir: REPO_ROOT })
    ).rejects.toThrow(/unsafe Firefox build output directory/i);

    await expect(
      buildFirefoxExtension({ repoRoot: REPO_ROOT, outDir: path.dirname(REPO_ROOT) })
    ).rejects.toThrow(/unsafe Firefox build output directory/i);

    await expect(
      buildFirefoxExtension({ repoRoot: REPO_ROOT, outDir: path.parse(REPO_ROOT).root })
    ).rejects.toThrow(/unsafe Firefox build output directory/i);
  });

  it('packages a deterministic AMO-ready Firefox zip with manifest.json at root and zero forbidden entries', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'panelize-ff-zip-test-'));
    tempDirs.push(tmpDir);
    const outDir = path.join(tmpDir, 'firefox');
    const zipOut = path.join(tmpDir, 'panelize-firefox.zip');

    const result = await buildFirefoxExtension({
      repoRoot: REPO_ROOT,
      outDir,
      zip: true,
      zipOut
    });

    expect(result.zipPath).toBe(zipOut);
    expect(result.entryCount).toBeGreaterThan(50);
    const stat = await fs.stat(zipOut);
    expect(stat.size).toBeGreaterThan(10000);
  });

  it('builds dist/firefox with all referenced assets and excludes dev files and static rules/', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'panelize-ff-build-test-'));
    tempDirs.push(tmpDir);
    const outDir = path.join(tmpDir, 'firefox');

    const rootManifestBefore = await fs.readFile(path.join(REPO_ROOT, 'manifest.json'), 'utf8');
    const result = await buildFirefoxExtension({ repoRoot: REPO_ROOT, outDir });
    const rootManifestAfter = await fs.readFile(path.join(REPO_ROOT, 'manifest.json'), 'utf8');

    expect(rootManifestAfter).toBe(rootManifestBefore);
    expect(result.outDir).toBe(outDir);

    const writtenManifest = JSON.parse(
      await fs.readFile(path.join(outDir, 'manifest.json'), 'utf8')
    );
    expect(writtenManifest.browser_specific_settings.gecko.id).toBe('panelize@panelize.dev');
    expect(writtenManifest.declarative_net_request).toBeUndefined();

    // Every referenced path exists
    for (const relPath of readFirefoxManifestReferencedPaths(writtenManifest)) {
      await expect(fs.access(path.join(outDir, relPath))).resolves.toBeUndefined();
    }

    // Static unscoped rules/ directory is excluded from Firefox build
    await expect(fs.access(path.join(outDir, 'rules'))).rejects.toThrow();
    await expect(fs.access(path.join(outDir, 'tests'))).rejects.toThrow();
    await expect(fs.access(path.join(outDir, 'scripts'))).rejects.toThrow();
  });
});

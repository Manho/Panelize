import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  FIREFOX_DATA_COLLECTION_PERMISSIONS,
  FIREFOX_GECKO_ID,
  FIREFOX_MIN_VERSION,
  createFirefoxManifest,
  readFirefoxManifestReferencedPaths,
  readFirefoxRequiredPackagePaths
} from '../scripts/firefox-utils.js';
import { buildFirefoxExtension, packageFirefoxZip } from '../scripts/build-firefox.js';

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

    // P2-B: Drop unused `cookies` permission on Firefox while root Chrome manifest keeps it
    expect(baseManifest.permissions).toContain('cookies');
    expect(ffManifest.permissions).not.toContain('cookies');

    // No web_accessible_resources exposure in either Chrome or Firefox manifests
    expect(baseManifest.web_accessible_resources).toBeUndefined();
    expect(ffManifest.web_accessible_resources).toBeUndefined();

    // P2-E: Strip unused GitHub update-checker host origins on Firefox (keep wss://grok.com/*)
    expect(ffManifest.host_permissions).not.toContain('*://api.github.com/*');
    expect(ffManifest.host_permissions).not.toContain('*://raw.githubusercontent.com/*');
    expect(ffManifest.host_permissions).toContain('wss://grok.com/*');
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

  it('packages a cross-platform deterministic AMO-ready Firefox zip with identical SHA-256 across >2s interval', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'panelize-ff-zip-test-'));
    tempDirs.push(tmpDir);
    const outDir1 = path.join(tmpDir, 'firefox-1');
    const outDir2 = path.join(tmpDir, 'firefox-2');
    const zipOut1 = path.join(tmpDir, 'panelize-firefox-1.zip');
    const zipOut2 = path.join(tmpDir, 'panelize-firefox-2.zip');

    const result1 = await buildFirefoxExtension({
      repoRoot: REPO_ROOT,
      outDir: outDir1,
      zip: true,
      zipOut: zipOut1
    });

    // Pause > 2000ms to cross zip's 2-second DOS timestamp granularity
    await new Promise((resolve) => setTimeout(resolve, 2100));

    const result2 = await buildFirefoxExtension({
      repoRoot: REPO_ROOT,
      outDir: outDir2,
      zip: true,
      zipOut: zipOut2
    });

    expect(result1.zipPath).toBe(zipOut1);
    expect(result1.entryCount).toBeGreaterThan(50);
    expect(result2.entryCount).toBe(result1.entryCount);

    const [buf1, buf2] = await Promise.all([fs.readFile(zipOut1), fs.readFile(zipOut2)]);
    const sha1 = crypto.createHash('sha256').update(buf1).digest('hex');
    const sha2 = crypto.createHash('sha256').update(buf2).digest('hex');
    expect(buf1.length).toBeGreaterThan(10000);
    expect(sha2).toBe(sha1);
  }, 15000);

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

    // Every referenced and required extension asset path exists (even with no web_accessible_resources)
    const requiredPaths = readFirefoxRequiredPackagePaths(writtenManifest);
    expect(requiredPaths).toEqual(expect.arrayContaining([
      'multi-panel/multi-panel.html',
      'multi-panel/multi-panel.js',
      'multi-panel/multi-panel.css',
      'data/version-info.json',
      '_locales/en/messages.json'
    ]));
    for (const relPath of requiredPaths) {
      await expect(fs.access(path.join(outDir, relPath))).resolves.toBeUndefined();
    }
    for (const relPath of readFirefoxManifestReferencedPaths(writtenManifest)) {
      await expect(fs.access(path.join(outDir, relPath))).resolves.toBeUndefined();
    }

    // Static unscoped rules/ directory is excluded from Firefox build
    await expect(fs.access(path.join(outDir, 'rules'))).rejects.toThrow();
    await expect(fs.access(path.join(outDir, 'tests'))).rejects.toThrow();
    await expect(fs.access(path.join(outDir, 'scripts'))).rejects.toThrow();
  });

  it('fails Firefox zip validation if multi-panel/multi-panel.html is missing', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'panelize-ff-missing-mp-test-'));
    tempDirs.push(tmpDir);
    const outDir = path.join(tmpDir, 'firefox');
    const zipPath = path.join(tmpDir, 'broken.zip');

    const built = await buildFirefoxExtension({ repoRoot: REPO_ROOT, outDir });
    await fs.rm(path.join(outDir, 'multi-panel/multi-panel.html'));

    await expect(
      packageFirefoxZip({ unpackedDir: outDir, zipPath, manifest: built.manifest })
    ).rejects.toThrow(/missing required files.*multi-panel\/multi-panel\.html/);
  });
});

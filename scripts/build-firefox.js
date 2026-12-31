#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ensureCommandExists,
  normalizeZipEntries,
  PACKAGE_EXCLUDED_PREFIXES,
  PACKAGE_INCLUDE_PATHS
} from './release-utils.js';
import {
  createFirefoxManifest,
  readFirefoxManifestReferencedPaths
} from './firefox-utils.js';

export const DEFAULT_FIREFOX_OUT_DIR = 'dist/firefox';

function parseCliArgs(argv = process.argv.slice(2)) {
  let outDir = DEFAULT_FIREFOX_OUT_DIR;
  let zip = false;
  let zipOut = '';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out-dir' && argv[i + 1]) {
      outDir = argv[++i];
    } else if (arg.startsWith('--out-dir=')) {
      outDir = arg.slice('--out-dir='.length);
    } else if (arg === '--zip') {
      zip = true;
    } else if (arg === '--zip-out' && argv[i + 1]) {
      zipOut = argv[++i];
      zip = true;
    } else if (arg.startsWith('--zip-out=')) {
      zipOut = arg.slice('--zip-out='.length);
      zip = true;
    }
  }

  return { outDir, zip, zipOut };
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export function assertSafeOutputDirectory(absOutDir, repoRoot) {
  const resolvedOutDir = path.resolve(absOutDir);
  const resolvedRepoRoot = path.resolve(repoRoot);
  const resolvedDistDir = path.join(resolvedRepoRoot, 'dist');
  const fsRoot = path.parse(resolvedOutDir).root;
  const homeDir = path.resolve(os.homedir());
  const tmpDir = path.resolve(os.tmpdir());

  if (
    resolvedOutDir === fsRoot ||
    resolvedOutDir === resolvedRepoRoot ||
    resolvedOutDir === resolvedDistDir ||
    resolvedOutDir === homeDir ||
    resolvedOutDir === tmpDir ||
    resolvedRepoRoot.startsWith(`${resolvedOutDir}${path.sep}`)
  ) {
    throw new Error(
      `Refusing to clean unsafe Firefox build output directory: ${resolvedOutDir}`
    );
  }

  // Any target resolving inside the repository MUST live strictly under <repoRoot>/dist/.
  if (
    resolvedOutDir.startsWith(`${resolvedRepoRoot}${path.sep}`) &&
    !resolvedOutDir.startsWith(`${resolvedDistDir}${path.sep}`)
  ) {
    throw new Error(
      `Refusing to clean unsafe Firefox build output directory inside repository outside dist/: ${resolvedOutDir}`
    );
  }
}

async function listSortedRelativeFiles(rootDir, currentDir = rootDir) {
  const entries = await fs.readdir(currentDir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === '.DS_Store' || entry.name.startsWith('._')) {
      continue;
    }
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listSortedRelativeFiles(rootDir, fullPath)));
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, fullPath).split(path.sep).join('/');
      files.push(rel);
    }
  }
  return files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Create a deterministic AMO-ready zip archive from an unpacked Firefox build
 * directory with `manifest.json` at archive root and zero macOS metadata.
 *
 * @param {object} options
 * @param {string} options.unpackedDir
 * @param {string} options.zipPath
 * @param {object} options.manifest
 * @returns {Promise<{ zipPath: string, entryCount: number }>}
 */
export async function packageFirefoxZip({ unpackedDir, zipPath, manifest }) {
  ensureCommandExists('zip');
  ensureCommandExists('unzip');

  const absUnpackedDir = path.resolve(unpackedDir);
  const absZipPath = path.resolve(zipPath);
  await fs.mkdir(path.dirname(absZipPath), { recursive: true });
  await fs.rm(absZipPath, { force: true });

  const sortedFiles = await listSortedRelativeFiles(absUnpackedDir);
  if (!sortedFiles.includes('manifest.json')) {
    throw new Error('Firefox unpacked directory is missing manifest.json');
  }

  // Normalize file modes and mtimes so zip output is cross-platform deterministic
  // (identical SHA-256 across repeated builds past zip's 2-second timestamp granularity).
  const fixedMtime = new Date('2020-01-01T00:00:00Z');
  for (const relPath of sortedFiles) {
    const absPath = path.join(absUnpackedDir, relPath);
    await fs.chmod(absPath, 0o644);
    await fs.utimes(absPath, fixedMtime, fixedMtime);
  }

  execFileSync('zip', ['-q', '-X', '-@', absZipPath], {
    cwd: absUnpackedDir,
    input: `${sortedFiles.join('\n')}\n`,
    env: {
      ...process.env,
      COPYFILE_DISABLE: '1',
      TZ: 'UTC'
    }
  });

  const zipEntries = normalizeZipEntries(
    execFileSync('unzip', ['-Z1', absZipPath], { encoding: 'utf8' })
  );
  const entrySet = new Set(zipEntries);

  const requiredPaths = ['manifest.json', ...readFirefoxManifestReferencedPaths(manifest)];
  const missingPaths = requiredPaths.filter((relPath) => !entrySet.has(relPath));
  if (missingPaths.length > 0) {
    throw new Error(
      `Packaged Firefox zip is missing manifest-referenced files: ${missingPaths.join(', ')}`
    );
  }

  const forbiddenEntries = zipEntries.filter(
    (entry) =>
      entry.includes('.DS_Store') ||
      entry.startsWith('__MACOSX') ||
      entry.split('/').some((seg) => seg.startsWith('._')) ||
      entry === 'rules' ||
      entry.startsWith('rules/') ||
      PACKAGE_EXCLUDED_PREFIXES.some(
        (prefix) => entry === prefix.replace(/\/$/, '') || entry.startsWith(prefix)
      )
  );
  if (forbiddenEntries.length > 0) {
    throw new Error(`Packaged Firefox zip contains forbidden entries: ${forbiddenEntries.join(', ')}`);
  }

  return {
    zipPath: absZipPath,
    entryCount: zipEntries.length
  };
}

/**
 * Build the unpacked Firefox MV3 extension into `outDir` without mutating
 * Chrome's root `manifest.json`. Optionally packages a deterministic `.zip`.
 *
 * @param {object} [options]
 * @param {string} [options.repoRoot]
 * @param {string} [options.outDir]
 * @param {boolean} [options.zip]
 * @param {string} [options.zipOut]
 * @returns {Promise<{ outDir: string, manifest: object, zipPath?: string, entryCount?: number }>}
 */
export async function buildFirefoxExtension({
  repoRoot = process.cwd(),
  outDir = DEFAULT_FIREFOX_OUT_DIR,
  zip = false,
  zipOut = ''
} = {}) {
  const absOutDir = path.resolve(path.isAbsolute(outDir) ? outDir : path.join(repoRoot, outDir));
  assertSafeOutputDirectory(absOutDir, repoRoot);
  const manifestPath = path.join(repoRoot, 'manifest.json');
  const baseManifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
  const firefoxManifest = createFirefoxManifest(baseManifest);

  await fs.rm(absOutDir, { recursive: true, force: true });
  await fs.mkdir(absOutDir, { recursive: true });

  for (const relativePath of PACKAGE_INCLUDE_PATHS) {
    await fs.cp(path.join(repoRoot, relativePath), path.join(absOutDir, relativePath), {
      recursive: true
    });
  }

  for (const excludedPath of PACKAGE_EXCLUDED_PREFIXES) {
    await fs.rm(path.join(absOutDir, excludedPath), {
      recursive: true,
      force: true
    });
  }

  // Remove Chrome-only static unscoped bypass-headers ruleset file from Firefox package
  await fs.rm(path.join(absOutDir, 'rules'), { recursive: true, force: true });

  await fs.writeFile(
    path.join(absOutDir, 'manifest.json'),
    `${JSON.stringify(firefoxManifest, null, 2)}\n`
  );

  const referencedPaths = readFirefoxManifestReferencedPaths(firefoxManifest);
  const missingPaths = [];
  for (const relPath of referencedPaths) {
    if (!(await pathExists(path.join(absOutDir, relPath)))) {
      missingPaths.push(relPath);
    }
  }
  if (missingPaths.length > 0) {
    throw new Error(
      `Firefox build is missing manifest-referenced files: ${missingPaths.join(', ')}`
    );
  }

  const result = {
    outDir: absOutDir,
    manifest: firefoxManifest
  };

  if (zip) {
    const defaultZipPath = path.join(
      repoRoot,
      'dist',
      `panelize-${firefoxManifest.version}-firefox.zip`
    );
    const targetZipPath = zipOut
      ? (path.isAbsolute(zipOut) ? zipOut : path.join(repoRoot, zipOut))
      : defaultZipPath;
    const packaged = await packageFirefoxZip({
      unpackedDir: absOutDir,
      zipPath: targetZipPath,
      manifest: firefoxManifest
    });
    result.zipPath = packaged.zipPath;
    result.entryCount = packaged.entryCount;
  }

  return result;
}

async function main() {
  const { outDir, zip, zipOut } = parseCliArgs();
  const result = await buildFirefoxExtension({ repoRoot: process.cwd(), outDir, zip, zipOut });
  console.log(
    `[build-firefox] Built Firefox MV3 package (${result.manifest.version}, ${result.manifest.browser_specific_settings.gecko.id}) at ${result.outDir}`
  );
  if (result.zipPath) {
    console.log(
      `[build-firefox] Packaged deterministic AMO zip (${result.entryCount} entries) at ${result.zipPath}`
    );
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main().catch((error) => {
    console.error(`[build-firefox] ${error.message}`);
    process.exit(1);
  });
}

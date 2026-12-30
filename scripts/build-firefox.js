#!/usr/bin/env node

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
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

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out-dir' && argv[i + 1]) {
      outDir = argv[++i];
    } else if (arg.startsWith('--out-dir=')) {
      outDir = arg.slice('--out-dir='.length);
    }
  }

  return { outDir };
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

function assertSafeOutputDirectory(absOutDir, repoRoot) {
  const resolvedOutDir = path.resolve(absOutDir);
  const resolvedRepoRoot = path.resolve(repoRoot);
  const fsRoot = path.parse(resolvedOutDir).root;
  const homeDir = path.resolve(os.homedir());
  const tmpDir = path.resolve(os.tmpdir());

  if (
    resolvedOutDir === fsRoot ||
    resolvedOutDir === resolvedRepoRoot ||
    resolvedOutDir === homeDir ||
    resolvedOutDir === tmpDir ||
    resolvedRepoRoot.startsWith(`${resolvedOutDir}${path.sep}`)
  ) {
    throw new Error(
      `Refusing to clean unsafe Firefox build output directory: ${resolvedOutDir}`
    );
  }
}

/**
 * Build the unpacked Firefox MV3 extension into `outDir` without mutating
 * Chrome's root `manifest.json`.
 *
 * @param {object} [options]
 * @param {string} [options.repoRoot]
 * @param {string} [options.outDir]
 * @returns {Promise<{ outDir: string, manifest: object }>}
 */
export async function buildFirefoxExtension({
  repoRoot = process.cwd(),
  outDir = DEFAULT_FIREFOX_OUT_DIR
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

  return {
    outDir: absOutDir,
    manifest: firefoxManifest
  };
}

async function main() {
  const { outDir } = parseCliArgs();
  const result = await buildFirefoxExtension({ repoRoot: process.cwd(), outDir });
  console.log(
    `[build-firefox] Built Firefox MV3 package (${result.manifest.version}, ${result.manifest.browser_specific_settings.gecko.id}) at ${result.outDir}`
  );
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

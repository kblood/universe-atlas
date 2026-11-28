// Read-only provenance check for the sibling Ship Lab source snapshot.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const workspaceRoot = path.dirname(root);
const siblingPath = path.join(workspaceRoot, 'ship-lab');
const errors = [];
const requireValue = (condition, message) => { if (!condition) throw new Error(message); };

function safeProjectSourcePath(value) {
  requireValue(typeof value === 'string' && value.length > 0 && !value.includes('\\')
    && !/[\x00-\x1f?#:]/.test(value) && !path.posix.isAbsolute(value)
    && value.split('/').every(part => part && part !== '.' && part !== '..'),
  `Invalid Ship Lab project source path: ${value}`);
  return value;
}

function git(args) {
  return execFileSync('git', ['-C', siblingPath, ...args], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

function containedFile(base, name) {
  requireValue(typeof name === 'string' && name.length > 0 && !name.includes('\\')
    && !/[\x00-\x1f?#:]/.test(name) && !path.posix.isAbsolute(name), `Invalid manifest path: ${name}`);
  const parts = name.split('/');
  requireValue(parts.every(part => part && part !== '.' && part !== '..'), `Unsafe manifest path: ${name}`);
  const candidate = path.join(base, ...parts);
  const resolved = realpathSync(candidate);
  const relative = path.relative(base, resolved);
  requireValue(relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative),
    `Manifest path escapes its project: ${name}`);
  requireValue(statSync(resolved).isFile(), `Manifest path is not a file: ${name}`);
  return resolved;
}

function hashFile(base, name) {
  const filename = containedFile(base, name);
  const bytes = readFileSync(filename);
  return { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.byteLength };
}

function inventory() {
  const targetStat = lstatSync(siblingPath, { throwIfNoEntry: false });
  requireValue(targetStat?.isDirectory() && !targetStat.isSymbolicLink(), 'Expected a real ship-lab sibling directory.');
  const target = realpathSync(siblingPath);
  requireValue(path.dirname(target) === workspaceRoot && path.basename(target) === 'ship-lab',
    'Ship Lab must remain an immediate workspace sibling.');

  const gitRoot = realpathSync(git(['rev-parse', '--show-toplevel']));
  requireValue(gitRoot === target, 'The sibling is not an independent Git root.');
  const head = git(['rev-parse', 'HEAD']);
  requireValue(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(head), 'Ship Lab has no valid committed HEAD.');
  const branchRecord = git(['branch', '--show-current']);
  const status = git(['status', '--porcelain=v1', '--untracked-files=all']);
  const changedPathCount = status ? status.split(/\r?\n/).filter(Boolean).length : 0;

  const manifestPath = containedFile(target, 'source-snapshot.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  requireValue(manifest?.format === 'ship-lab-source-snapshot' && manifest.schemaVersion === 1,
    'Unsupported Ship Lab source snapshot manifest.');
  requireValue(manifest.source && typeof manifest.source.localPath === 'string'
    && realpathSync(manifest.source.localPath) === root, 'Snapshot source path does not identify this Atlas checkout.');
  requireValue(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(manifest.source.head ?? '')
    && typeof manifest.source.dirty === 'boolean', 'Snapshot source Git metadata is malformed.');
  requireValue(Array.isArray(manifest.files) && manifest.files.length > 0 && manifest.files.length <= 256
    && manifest.copiedFileCount === manifest.files.length, 'Snapshot file count is malformed or exceeds the bound.');

  const seenSourcePaths = new Set(), seenTargetPaths = new Set(), files = [], handoffFiles = [];
  for (const row of manifest.files) {
    requireValue(row && typeof row === 'object' && !Array.isArray(row), 'Malformed source snapshot file row.');
    requireValue(/^[a-f\d]{64}$/i.test(row.sha256 ?? '') && Number.isSafeInteger(row.bytes)
      && row.bytes >= 0 && row.bytes <= 25_000_000, `Invalid snapshot digest or byte length: ${row.path}`);
    requireValue(!seenSourcePaths.has(row.sourcePath) && !seenTargetPaths.has(row.path),
      `Duplicate source or destination path: ${row.path}`);
    seenSourcePaths.add(row.sourcePath); seenTargetPaths.add(row.path);

    try {
      const source = hashFile(root, row.sourcePath), destination = hashFile(target, row.path);
      const sourceMatches = source.sha256 === row.sha256 && source.bytes === row.bytes;
      const destinationMatches = destination.sha256 === row.sha256 && destination.bytes === row.bytes;
      const currentTreesMatch = source.sha256 === destination.sha256 && source.bytes === destination.bytes;
      const state = sourceMatches && destinationMatches ? 'identical'
        : sourceMatches ? 'ship-lab-copy-changed'
          : destinationMatches ? 'atlas-source-changed' : 'both-changed';
      files.push({ path: row.path, status: state, expectedSha256: row.sha256,
        sourceSha256: source.sha256, destinationSha256: destination.sha256 });
      const handoffStatus = currentTreesMatch ? 'already-matching'
        : sourceMatches ? 'ship-lab-only-needs-review'
          : destinationMatches ? 'atlas-only'
            : 'both-changed-needs-review';
      handoffFiles.push({ atlasPath: row.sourcePath, shipLabPath: row.path, status: handoffStatus,
        atlasBaselineSha256: row.sha256, atlasSha256: source.sha256, shipLabSha256: destination.sha256 });
      if (state !== 'identical') errors.push(`${row.path}: ${state}`);
    } catch (error) {
      files.push({ path: row.path, status: 'unavailable', reason: error.message });
      handoffFiles.push({ atlasPath: row.sourcePath, shipLabPath: row.path, status: 'unavailable', reason: error.message });
      errors.push(`${row.path}: ${error.message}`);
    }
  }

  const manifestPaths = new Set(manifest.files.map(row => row.path));
  const projectSourcePath = name => name.startsWith('src/') || name.startsWith('tests/')
    || ['ship-lab.html', 'spaceship-lab.html', 'vite.ship-lab.config.ts'].includes(name);
  const trackedProjectFiles = git(['ls-files', '--cached', '--others', '--exclude-standard', '--',
    'src', 'tests', 'ship-lab.html', 'spaceship-lab.html', 'vite.ship-lab.config.ts'])
    .split(/\r?\n/).filter(name => name && projectSourcePath(name));
  requireValue(trackedProjectFiles.length <= 512, 'Ship Lab project source listing exceeds the 512-file review bound.');
  const unmanifestedSourceFiles = [...new Set(trackedProjectFiles)]
    .map(safeProjectSourcePath)
    .filter(name => !manifestPaths.has(name) && existsSync(path.join(target, ...name.split('/')))).sort();
  for (const name of unmanifestedSourceFiles) errors.push(`Unmanifested Ship Lab project source: ${name}`);
  const unmanifestedSourceComparisons = unmanifestedSourceFiles.map(name => {
    try {
      const shipLab = hashFile(target, name);
      if (!existsSync(path.join(root, ...name.split('/'))) ) {
        return { path: name, status: 'ship-lab-only-unmanifested', atlasSha256: null, shipLabSha256: shipLab.sha256 };
      }
      const atlas = hashFile(root, name);
      return { path: name,
        status: atlas.sha256 === shipLab.sha256 && atlas.bytes === shipLab.bytes
          ? 'both-identical-unmanifested' : 'both-different-unmanifested',
        atlasSha256: atlas.sha256, shipLabSha256: shipLab.sha256 };
    } catch (error) {
      return { path: name, status: 'unavailable', reason: error.message, atlasSha256: null, shipLabSha256: null };
    }
  });

  const handoffCounts = {};
  for (const file of handoffFiles) handoffCounts[file.status] = (handoffCounts[file.status] ?? 0) + 1;
  const actionable = handoffFiles.filter(file => file.status === 'ship-lab-only-needs-review' || file.status === 'both-changed-needs-review');

  return {
    ok: errors.length === 0,
    scope: 'Read-only verification of this sibling Ship Lab snapshot against its Atlas source manifest; it does not establish canonical ownership, Atlas integration, deployment or remote availability.',
    atlasRoot: root,
    atlasHeadAtCapture: manifest.source.head,
    atlasDirtyAtCapture: manifest.source.dirty,
    atlasChangedPathCountAtCapture: manifest.source.dirtyEntryCount ?? null,
    shipLabRoot: target,
    independentGitRoot: gitRoot === target,
    shipLabHead: head,
    shipLabBranch: branchRecord || null,
    shipLabWorkingTree: { status: changedPathCount === 0 ? 'clean' : 'dirty', changedPathCount },
    currentAtlasShipLabHandoff: {
      scope: 'Compares manifest-declared files and separately lists project source files found outside the extraction manifest. Unmanifested comparisons show only whether current same-path files exist and match across the two trees; they have no recorded baseline and do not establish source authority. ship-lab-only-needs-review means Atlas still matches the recorded extraction for that file; review ownership, dependencies and project fit before transferring. Both-changed files also require manual review. This report never copies files.',
      status: handoffFiles.some(file => file.status === 'unavailable') ? 'incomplete'
        : actionable.length || unmanifestedSourceFiles.length ? 'review-required' : 'no-transfer-candidates',
      comparedFileCount: handoffFiles.length,
      byStatus: Object.fromEntries(Object.entries(handoffCounts).sort(([a], [b]) => a.localeCompare(b))),
      candidates: actionable,
      unmanifestedSourceFiles,
      unmanifestedSourceComparisons,
    },
    copiedFiles: { total: files.length, identical: files.filter(file => file.status === 'identical').length,
      mismatched: files.filter(file => file.status !== 'identical').length, files },
    errors,
  };
}

let report;
try {
  requireValue(process.argv.length === 2, 'Usage: node scripts/verify-ship-lab-snapshot.mjs');
  report = inventory();
} catch (error) {
  report = { ok: false, scope: 'Read-only Ship Lab snapshot provenance verification.', errors: [error.message] };
}
console.log(JSON.stringify(report, null, 2));
if (!report.ok) process.exitCode = 1;

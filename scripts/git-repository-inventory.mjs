// Read-only Git history and worktree inventory for comparing lab checkouts.
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';

const fail = message => { throw new Error(message); };

function git(root, ...args) {
  return execFileSync('git', ['--no-optional-locks', '-C', root, ...args], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trimEnd();
}

function lines(value) {
  return value ? value.split(/\r?\n/) : [];
}

function resolveHead(root) {
  try {
    return git(root, 'rev-parse', '--verify', 'HEAD');
  } catch (error) {
    if (error.status !== 128) throw error;
    const branch = git(root, 'symbolic-ref', '--quiet', 'HEAD');
    if (!branch.startsWith('refs/heads/')) throw error;
    try {
      git(root, 'show-ref', '--verify', '--quiet', branch);
    } catch (refError) {
      // Only a missing branch ref means HEAD is unborn; malformed refs still fail.
      if (refError.status === 1) return null;
      throw refError;
    }
    throw error;
  }
}

function isSecretQueryKey(value) {
  let key = value;
  try {
    key = decodeURIComponent(value.replaceAll('+', ' '));
  } catch {
    // Keep malformed keys opaque; the conservative name check still applies.
  }
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  return /token$|secret$|password$|passwd$|credentials?$|signature$/.test(normalized)
    || /^(?:api)?key$|^auth(?:orization)?$|^sig$/.test(normalized);
}

function redactRemoteUrl(value) {
  return value
    .replace(/([a-z][a-z\d+.-]*:\/\/)[^/@\s]+@/gi, '$1[REDACTED]@')
    .replace(/^([^/@\s:]+)@(?=[^/\s:]+:)/, '[REDACTED]@')
    .replace(/([?&])([^=&#]+)=([^&#]*)/g, (match, separator, key) => (
      isSecretQueryKey(key) ? `${separator}${key}=[REDACTED]` : match
    ));
}

function redactRemotes(value) {
  return lines(value).map(line => {
    const match = line.match(/^(\S+)\s+(.+?)\s+\((fetch|push)\)$/);
    if (!match) return '[REMOTE ENTRY REDACTED: unrecognized git remote format]';
    return `${match[1]}\t${redactRemoteUrl(match[2])} (${match[3]})`;
  });
}

function parseWorktrees(value) {
  return value.split(/\r?\n\r?\n/).filter(Boolean).map(block => {
    const entry = { path: '', head: null, branch: null, detached: false, locked: false, prunable: false };
    for (const line of lines(block)) {
      if (line.startsWith('worktree ')) entry.path = line.slice('worktree '.length);
      else if (line.startsWith('HEAD ')) entry.head = line.slice('HEAD '.length);
      else if (line.startsWith('branch ')) entry.branch = line.slice('branch '.length);
      else if (line === 'detached') entry.detached = true;
      else if (line === 'locked' || line.startsWith('locked ')) entry.locked = true;
      else if (line === 'prunable' || line.startsWith('prunable ')) entry.prunable = true;
    }
    return entry;
  }).filter(entry => entry.path);
}

function worktreeInventory(entry) {
  if (!existsSync(entry.path)) return { ...entry, available: false, error: 'Worktree path is missing' };
  try {
    const gitDir = git(entry.path, 'rev-parse', '--git-dir');
    return {
      ...entry,
      available: true,
      gitDir: path.resolve(entry.path, gitDir),
      head: resolveHead(entry.path),
      status: lines(git(entry.path, 'status', '--porcelain=v1', '-uall')),
      unstagedDiffStat: lines(git(entry.path, 'diff', '--stat')),
      stagedDiffStat: lines(git(entry.path, 'diff', '--cached', '--stat')),
      untrackedFiles: lines(git(entry.path, 'ls-files', '--others', '--exclude-standard')),
      ignoredDirectories: lines(git(entry.path, 'ls-files', '--others', '--ignored', '--exclude-standard', '--directory')),
    };
  } catch (error) {
    return { ...entry, available: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function inventory(input, requestedCommits = []) {
  if (typeof input !== 'string' || !input.trim()) fail('Repository path is required');
  const root = realpathSync(input);
  if (!statSync(root).isDirectory()) fail('Repository path must be a directory');

  const topLevel = realpathSync(git(root, 'rev-parse', '--show-toplevel'));
  const commonDir = git(root, 'rev-parse', '--git-common-dir');
  const absoluteCommonDir = path.resolve(root, commonDir);
  const worktreeList = git(topLevel, 'worktree', 'list', '--porcelain');

  return {
    schema: 'git-repository-inventory-2',
    readOnly: true,
    root: topLevel,
    gitCommonDir: absoluteCommonDir,
    head: resolveHead(topLevel),
    shallow: git(topLevel, 'rev-parse', '--is-shallow-repository') === 'true',
    remotes: redactRemotes(git(topLevel, 'remote', '-v')),
    refs: lines(git(topLevel, 'for-each-ref', '--format=%(refname) %(objectname)')),
    worktrees: lines(worktreeList),
    worktreeInventories: parseWorktrees(worktreeList).map(worktreeInventory),
    status: lines(git(topLevel, 'status', '--porcelain=v1', '-uall')),
    stashes: lines(git(topLevel, 'stash', 'list')),
    reflog: lines(git(topLevel, 'reflog', 'show', '--all', '--date=iso-strict', '-30')),
    recentHistory: lines(git(topLevel, 'log', '--all', '--decorate', '--oneline', '-50')),
    unstagedDiffStat: lines(git(topLevel, 'diff', '--stat')),
    stagedDiffStat: lines(git(topLevel, 'diff', '--cached', '--stat')),
    untrackedFiles: lines(git(topLevel, 'ls-files', '--others', '--exclude-standard')),
    ignoredDirectories: lines(git(topLevel, 'ls-files', '--others', '--ignored', '--exclude-standard', '--directory')),
    ignoredInventoryNote: 'Ignored paths are collapsed at directory boundaries; inspect relevant source and asset directories separately before reconciliation.',
    commitChecks: requestedCommits.map(requested => {
      try {
        const commit = git(topLevel, 'rev-parse', '--verify', '--end-of-options', `${requested}^{commit}`);
        return { requested, present: true, commit };
      } catch {
        return { requested, present: false, commit: null };
      }
    }),
  };
}

function parseArgs(args) {
  if (args.length < 2 || args[0] !== '--root') fail('Usage: node git-repository-inventory.mjs --root <repository-path> [--check-commit <hex>]...');
  const requestedCommits = [];
  for (let index = 2; index < args.length; index++) {
    if (args[index] !== '--check-commit' || !args[index + 1]) {
      fail('Usage: node git-repository-inventory.mjs --root <repository-path> [--check-commit <hex>]...');
    }
    const requested = args[++index];
    if (!/^[\da-f]{4,64}$/i.test(requested)) fail(`Invalid commit object name: ${requested}`);
    requestedCommits.push(requested);
  }
  return { root: args[1], requestedCommits };
}

try {
  const { root, requestedCommits } = parseArgs(process.argv.slice(2));
  const result = inventory(root, requestedCommits);
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.log(JSON.stringify({ ok: false, error: error.message }, null, 2));
  process.exitCode = 1;
}


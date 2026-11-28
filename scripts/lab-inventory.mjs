// Read-only source wiring inventory. Never imports Vite config or contacts links.
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
const read = name => readFileSync(path.join(root, name), 'utf8');
const requireValue = (condition, message) => { if (!condition) throw new Error(message); };
function relativePath(value) {
  requireValue(typeof value === 'string' && value.length > 0 && !value.includes('\\') && !/[\x00-\x1f?#:]/.test(value), `Invalid repository path: ${value}`);
  requireValue(!path.posix.isAbsolute(value) && value.split('/').every(part => part && part !== '.' && part !== '..'), `Unsafe repository path: ${value}`);
  return value;
}
function localFile(name, boundary = root) {
  const filename = path.join(root, relativePath(name)), resolved = realpathSync(filename);
  const relative = path.relative(boundary, resolved);
  requireValue(relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative), `Path escapes required repository directory: ${name}`);
  requireValue(statSync(resolved).isFile(), `Not a local file: ${name}`);
  return filename;
}
function localSourceGitRoot(filename) {
  try {
    const result = execFileSync('git', ['-C', path.dirname(filename), 'rev-parse', '--show-toplevel'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return result ? realpathSync(result) : null;
  } catch { return null; }
}
function localGitlinks() {
  try {
    const output = execFileSync('git', ['-C', root, 'ls-files', '--stage', '-z'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const paths = [];
    for (const entry of output.split('\0')) {
      if (!entry) continue;
      const tab = entry.indexOf('\t');
      if (tab < 0) throw new Error('Malformed Git index entry');
      if (entry.slice(0, tab).split(' ')[0] === '160000') paths.push(entry.slice(tab + 1).replaceAll('\\', '/'));
    }
    return { status: 'available', paths };
  } catch {
    return { status: 'unavailable', paths: [] };
  }
}
function localWorktreeStatus(worktreePath) {
  try {
    const output = execFileSync('git', ['-C', worktreePath, 'status', '--porcelain=v1', '--untracked-files=all'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const changedPathCount = output ? output.split(/\r?\n/).filter(Boolean).length : 0;
    return { workingTreeStatus: changedPathCount === 0 ? 'clean' : 'dirty', changedPathCount };
  } catch { return { workingTreeStatus: 'unavailable', changedPathCount: null }; }
}
function localGitWorktrees(gitRoot) {
  const output = execFileSync('git', ['-C', gitRoot, 'worktree', 'list', '--porcelain'],
    { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  requireValue(output.length > 0, `Git returned no worktree records for ${gitRoot}`);
  return output.split(/\r?\n\s*\r?\n/).map(block => {
    const record = { path: null, head: null, branch: null, detached: false, locked: false, prunable: false };
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('worktree ')) record.path = path.resolve(line.slice('worktree '.length));
      else if (line.startsWith('HEAD ')) record.head = line.slice('HEAD '.length);
      else if (line.startsWith('branch refs/heads/')) record.branch = line.slice('branch refs/heads/'.length);
      else if (line === 'detached') record.detached = true;
      else if (line === 'locked' || line.startsWith('locked ')) record.locked = true;
      else if (line === 'prunable' || line.startsWith('prunable ')) record.prunable = true;
    }
    requireValue(record.path, `Malformed Git worktree record for ${gitRoot}`);
    requireValue(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(record.head ?? ''),
      `Malformed Git worktree HEAD for ${record.path}`);
    Object.assign(record, localWorktreeStatus(record.path));
    return record;
  });
}
function normalizedRepositoryIdentity(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  let host, repositoryPath;
  const scp = /^(?:[^@/]+@)?([^:/]+):(.+)$/.exec(value.trim());
  if (scp && !/^[a-z][\w+.-]*:\/\//i.test(value.trim())) {
    host = scp[1]; repositoryPath = scp[2];
  } else {
    try {
      const url = new URL(value.trim());
      if (!['https:', 'http:', 'ssh:', 'git:'].includes(url.protocol)) return null;
      host = url.hostname; repositoryPath = url.pathname;
    } catch { return null; }
  }
  const normalizedPath = repositoryPath.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
  if (!host || normalizedPath.split('/').length < 2 || normalizedPath.split('/').some(part => !part || part === '.' || part === '..')) return null;
  return `${host.toLowerCase()}/${normalizedPath}`.toLowerCase();
}
function matchingWorkspaceSiblingCheckout(entry) {
  const expectedRemote = normalizedRepositoryIdentity(entry.href);
  if (!expectedRemote) return null;
  const url = new URL(entry.href), repository = path.posix.basename(url.pathname.replace(/\/+$/g, '')).replace(/\.git$/i, '');
  if (!repository || repository === '.' || repository === '..' || /[\\/:]/.test(repository)) return null;
  const workspaceRoot = path.dirname(root), candidate = path.join(workspaceRoot, repository);
  try {
    const resolvedCandidate = realpathSync(candidate);
    if (path.dirname(resolvedCandidate) !== workspaceRoot || path.basename(resolvedCandidate) !== repository) return null;
    const gitRoot = realpathSync(execFileSync('git', ['-C', resolvedCandidate, 'rev-parse', '--show-toplevel'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
    if (gitRoot !== resolvedCandidate) return null;
    const remote = execFileSync('git', ['-C', gitRoot, 'remote', 'get-url', 'origin'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (normalizedRepositoryIdentity(remote) !== expectedRemote) return null;
    const worktrees = localGitWorktrees(gitRoot);
    return { title: entry.title, href: entry.href, gitRoot, matchedOrigin: true,
      worktreeCount: worktrees.length, worktrees };
  } catch { return null; }
}
const STANDALONE_WORKSPACE_SIBLINGS = Object.freeze([
  { title: 'Ship Lab', directory: 'ship-lab', atlasCardTitles: ['Ship Lab', 'SpaceshipLab'],
    snapshotVerifier: 'scripts/verify-ship-lab-snapshot.mjs' },
]);
function inspectShipLabSourceSnapshot(verifier) {
  try {
    const filename = localFile(verifier);
    const run = spawnSync(process.execPath, [filename], { cwd: root, encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
    if (run.error || typeof run.stdout !== 'string' || !run.stdout.trim()) return { status: 'unavailable' };
    const report = JSON.parse(run.stdout), files = report?.copiedFiles?.files;
    if (!Array.isArray(files) || !report.copiedFiles || !Number.isSafeInteger(report.copiedFiles.total)
      || report.copiedFiles.total !== files.length) return { status: 'unavailable' };
    const byStatus = {};
    for (const file of files) {
      if (!file || typeof file.status !== 'string') return { status: 'unavailable' };
      byStatus[file.status] = (byStatus[file.status] ?? 0) + 1;
    }
    const identical = files.filter(file => file.status === 'identical').length;
    const differences = files.filter(file => file.status !== 'identical')
      .map(({ path, status }) => ({ path, status }));
    const handoff = report.currentAtlasShipLabHandoff;
    const handoffStatuses = new Set(['already-matching', 'ship-lab-only-needs-review', 'atlas-only', 'both-changed-needs-review', 'unavailable']);
    if (!handoff || !['incomplete', 'review-required', 'no-transfer-candidates'].includes(handoff.status)
      || !Number.isSafeInteger(handoff.comparedFileCount) || handoff.comparedFileCount !== files.length
      || !handoff.byStatus || typeof handoff.byStatus !== 'object' || Array.isArray(handoff.byStatus)
      || !Array.isArray(handoff.candidates) || handoff.candidates.length > files.length
      || !Array.isArray(handoff.unmanifestedSourceFiles) || handoff.unmanifestedSourceFiles.length > 512
      || !Array.isArray(handoff.unmanifestedSourceComparisons)
      || handoff.unmanifestedSourceComparisons.length !== handoff.unmanifestedSourceFiles.length) return { status: 'unavailable' };
    const handoffCounts = Object.entries(handoff.byStatus);
    if (handoffCounts.some(([status, count]) => !handoffStatuses.has(status) || !Number.isSafeInteger(count) || count < 0)
      || handoffCounts.reduce((sum, [, count]) => sum + count, 0) !== handoff.comparedFileCount) return { status: 'unavailable' };
    const candidates = handoff.candidates.map(file => {
      if (!file || !['ship-lab-only-needs-review', 'both-changed-needs-review'].includes(file.status)) throw new Error('Invalid Ship Lab handoff candidate status');
      const atlasPath = relativePath(file.atlasPath), shipLabPath = relativePath(file.shipLabPath);
      if (![file.atlasBaselineSha256, file.atlasSha256, file.shipLabSha256].every(hash => typeof hash === 'string' && /^[a-f\d]{64}$/i.test(hash))) {
        throw new Error('Invalid Ship Lab handoff candidate digest');
      }
      return { atlasPath, shipLabPath, status: file.status, atlasBaselineSha256: file.atlasBaselineSha256,
        atlasSha256: file.atlasSha256, shipLabSha256: file.shipLabSha256 };
    });
    const unmanifestedSourceFiles = handoff.unmanifestedSourceFiles.map(relativePath);
    const unmanifestedSourceComparisons = handoff.unmanifestedSourceComparisons.map(file => {
      const statuses = new Set(['ship-lab-only-unmanifested', 'both-identical-unmanifested', 'both-different-unmanifested', 'unavailable']);
      if (!file || !statuses.has(file.status)) throw new Error('Invalid unmanifested Ship Lab source comparison status');
      const filePath = relativePath(file.path);
      if (!unmanifestedSourceFiles.includes(filePath)) throw new Error('Unmanifested Ship Lab comparison path is not listed');
      const atlasSha256 = file.atlasSha256 === null ? null : file.atlasSha256;
      const shipLabSha256 = file.shipLabSha256 === null ? null : file.shipLabSha256;
      if ([atlasSha256, shipLabSha256].some(hash => hash !== null && (typeof hash !== 'string' || !/^[a-f\d]{64}$/i.test(hash)))) {
        throw new Error('Invalid unmanifested Ship Lab source comparison digest');
      }
      if (file.status === 'unavailable') return { path: filePath, status: file.status };
      if (file.status === 'ship-lab-only-unmanifested' && (atlasSha256 !== null || shipLabSha256 === null)) {
        throw new Error('Invalid one-sided unmanifested Ship Lab comparison');
      }
      if (['both-identical-unmanifested', 'both-different-unmanifested'].includes(file.status)
        && (atlasSha256 === null || shipLabSha256 === null)) throw new Error('Incomplete unmanifested Ship Lab comparison digests');
      if (file.status === 'both-identical-unmanifested' && atlasSha256 !== shipLabSha256) {
        throw new Error('Identical unmanifested Ship Lab comparison has different digests');
      }
      if (file.status === 'both-different-unmanifested' && atlasSha256 === shipLabSha256) {
        throw new Error('Different unmanifested Ship Lab comparison has identical digests');
      }
      return { path: filePath, status: file.status, atlasSha256, shipLabSha256 };
    });
    return {
      status: report.ok === true && identical === files.length ? 'matches-recorded-snapshot' : 'diverged-from-recorded-snapshot',
      copiedFiles: { total: files.length, identical, mismatched: files.length - identical },
      byStatus: Object.fromEntries(Object.entries(byStatus).sort(([a], [b]) => a.localeCompare(b))),
      differences,
      currentHandoff: { status: handoff.status, comparedFileCount: handoff.comparedFileCount,
        byStatus: Object.fromEntries(handoffCounts.sort(([a], [b]) => a.localeCompare(b))), candidates,
        unmanifestedSourceFiles, unmanifestedSourceComparisons },
    };
  } catch { return { status: 'unavailable' }; }
}
function inspectStandaloneWorkspaceSibling(project, rows) {
  const workspaceRoot = path.dirname(root), candidate = path.join(workspaceRoot, project.directory);
  const atlasDeliveryEntries = rows.filter(row => project.atlasCardTitles.includes(row.title))
    .map(({ title, deliveryKind, localSourcePath, repositoryBoundary }) => ({ title, deliveryKind, localSourcePath, repositoryBoundary }));
  const base = { title: project.title, siblingPath: `../${project.directory}`, atlasDeliveryEntries,
    sourceSnapshot: { status: 'unavailable' } };
  try {
    const resolvedCandidate = realpathSync(candidate);
    if (path.dirname(resolvedCandidate) !== workspaceRoot || path.basename(resolvedCandidate) !== project.directory) {
      return { ...base, status: 'not-immediate-sibling', gitRoot: null, originConfigured: null, worktreeCount: 0, worktrees: [] };
    }
    const gitRoot = realpathSync(execFileSync('git', ['-C', resolvedCandidate, 'rev-parse', '--show-toplevel'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
    if (gitRoot !== resolvedCandidate) {
      return { ...base, status: 'not-independent-git-root', gitRoot, originConfigured: null, worktreeCount: 0, worktrees: [] };
    }
    let originConfigured = false;
    try {
      originConfigured = !!execFileSync('git', ['-C', gitRoot, 'remote', 'get-url', 'origin'],
        { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch { /* A missing origin is reported as metadata, not an inventory error. */ }
    const worktrees = localGitWorktrees(gitRoot);
    return { ...base, status: 'resolved-independent-git-root', gitRoot, originConfigured,
      sourceSnapshot: inspectShipLabSourceSnapshot(project.snapshotVerifier),
      worktreeCount: worktrees.length, worktrees };
  } catch (error) {
    return { ...base, status: error?.code === 'ENOENT' ? 'missing' : 'unavailable', gitRoot: null,
      originConfigured: null, worktreeCount: 0, worktrees: [] };
  }
}
function viteInputs(text) {
  // Deliberately narrow grammar: literal entries plus the existing guide list.
  // New config expressions require an explicit parser update, never evaluation.
  const markers = [...text.matchAll(/\brollupOptions\s*:\s*\{\s*input\s*:\s*\{/g)];
  requireValue(markers.length === 1, 'Unsupported Vite structure: expected one bounded rollupOptions.input object');
  const rest = text.slice(markers[0].index + markers[0][0].length);
  const end = /\r?\n      \},\s*\r?\n      output\s*:/.exec(rest);
  requireValue(end && end.index < 65536, 'Unsupported Vite input-map boundary');
  let body = rest.slice(0, end.index).trim();
  const keys = new Set(), inputs = new Set();
  const add = (key, value) => {
    relativePath(value);
    requireValue(!keys.has(key) && !inputs.has(value), `Duplicate Vite input key/path: ${key} / ${value}`);
    keys.add(key); inputs.add(value);
  };
  while (body) {
    const literal = /^(?:([A-Za-z_$][\w$]*)|'([^'\\]+)'|"([^"\\]+)")\s*:\s*(?:'([^'\\\r\n]+)'|"([^"\\\r\n]+)")\s*(,|$)/.exec(body);
    if (literal) {
      add(literal[1] ?? literal[2] ?? literal[3], literal[4] ?? literal[5]);
      body = body.slice(literal[0].length).trim(); continue;
    }
    const guide = /^\.\.\.Object\.fromEntries\(\[([^\]]*)\]\s*\.map\(chapter\s*=>\s*\[`guide-\$\{chapter\}`,\s*`guide\/\$\{chapter\}\.html`\]\)\)\s*(,|$)/.exec(body);
    requireValue(guide, `Unsupported Vite input-map expression near: ${body.slice(0, 100)}`);
    let chapters = guide[1].trim(), count = 0;
    while (chapters) {
      const item = /^(?:'([a-z][a-z0-9-]*)'|"([a-z][a-z0-9-]*)")\s*(,|$)/.exec(chapters);
      requireValue(item, 'Unsupported Vite guide chapter literal list');
      const chapter = item[1] ?? item[2]; add(`guide-${chapter}`, `guide/${chapter}.html`);
      chapters = chapters.slice(item[0].length).trim(); count++;
    }
    requireValue(count > 0, 'Empty Vite guide chapter list');
    body = body.slice(guide[0].length).trim();
  }
  requireValue(inputs.size > 0, 'Empty Vite input map');
  return inputs;
}
function decode(text) {
  return text.replace(/&([^;\s]+);/g, (_match, entity) => {
    const named = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
    if (Object.hasOwn(named, entity)) return named[entity];
    const match = /^#(\d+)$/.exec(entity) ?? /^#x([\da-f]+)$/i.exec(entity);
    requireValue(match, `Unsupported HTML entity: &${entity};`);
    const value = Number.parseInt(match[1], entity[1]?.toLowerCase() === 'x' ? 16 : 10);
    requireValue(value > 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff), 'Invalid HTML character reference');
    return String.fromCodePoint(value);
  });
}
const textContent = html => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
function attributes(source) {
  const result = Object.create(null);
  let rest = source.trim().replace(/\/$/, '').trim();
  while (rest) {
    const match = /^([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?\s*/.exec(rest);
    requireValue(match, `Unsupported HTML attributes: ${rest.slice(0, 80)}`);
    const name = match[1].toLowerCase();
    requireValue(!Object.hasOwn(result, name), `Duplicate HTML attribute: ${name}`);
    result[name] = decode(match[2] ?? match[3] ?? ''); rest = rest.slice(match[0].length);
  }
  return result;
}
function cardsFrom(html) {
  const clean = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '');
  const cards = [], ids = new Map(), sectionIds = new Set();
  for (const tag of clean.matchAll(/<[a-z][\w-]*\b([^<>]*?)>/gi)) {
    const id = attributes(tag[1]).id; if (id) ids.set(id, (ids.get(id) ?? 0) + 1);
  }
  let allCards = 0;
  for (const anchor of clean.matchAll(/<a\b([^>]*)>/gi)) if ((attributes(anchor[1]).class ?? '').split(/\s+/).includes('card')) allCards++;
  for (const section of clean.matchAll(/<section\b([^>]*)>([\s\S]*?)<\/section\s*>/gi)) {
    const category = attributes(section[1]).id, headings = [...section[2].matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)];
    requireValue(category && !sectionIds.has(category), `Missing or duplicate Lab Center section id: ${category}`);
    sectionIds.add(category);
    for (const anchor of section[2].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
      const attrs = attributes(anchor[1]); if (!(attrs.class ?? '').split(/\s+/).includes('card')) continue;
      const titles = [...anchor[2].matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi)];
      requireValue(category && headings.length === 1 && textContent(headings[0][1]), 'Card has missing/ambiguous section or category');
      requireValue(titles.length === 1 && textContent(titles[0][1]), 'Card has missing/ambiguous title');
      const title = textContent(titles[0][1]);
      requireValue(typeof attrs.href === 'string' && attrs.href.trim(), `Missing card href: ${textContent(titles[0][1])}`);
      const declaredCardOwner = attrs['data-repo-owner'] ?? null;
      requireValue(declaredCardOwner === null || /^[a-z][a-z\d-]*$/.test(declaredCardOwner),
        `Invalid declared card owner label: ${declaredCardOwner}`);
      requireValue(declaredCardOwner !== null, `Missing declared card owner label: ${title}`);
      cards.push({ section: textContent(headings[0][1]), category, title, href: attrs.href, declaredCardOwner });
    }
  }
  requireValue(cards.length > 0 && cards.length === allCards, 'Missing cards or unsupported card/section markup');
  const categoryNavs = [...clean.matchAll(/<nav\b([^>]*)>([\s\S]*?)<\/nav\s*>/gi)]
    .filter(nav => (attributes(nav[1]).class ?? '').split(/\s+/).includes('on-this-page'));
  requireValue(categoryNavs.length === 1, 'Expected one Lab Center category navigation');
  const navigation = [], targets = new Set();
  for (const anchor of categoryNavs[0][2].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const attrs = attributes(anchor[1]), href = attrs.href;
    requireValue(typeof href === 'string' && /^#[A-Za-z][\w-]*$/.test(href), `Invalid Lab Center category link: ${href}`);
    const target = href.slice(1);
    requireValue(sectionIds.has(target) && ids.get(target) === 1, `Category link does not target one unique section: ${href}`);
    requireValue(!targets.has(target), `Duplicate Lab Center category link: ${href}`);
    targets.add(target);
    navigation.push({ href, label: textContent(anchor[2]) });
  }
  requireValue(targets.size === sectionIds.size && [...sectionIds].every(id => targets.has(id)), 'Lab Center category navigation must link every section exactly once');
  return { cards, ids, navigation };
}
function receiptPaths(receipt) {
  requireValue(receipt && receipt.schema === 'creature-kit-lab-1' && Array.isArray(receipt.files) && receipt.files.length > 0, 'Malformed creature-kit LAB.json receipt');
  const paths = new Map();
  for (const row of receipt.files) {
    requireValue(row && typeof row === 'object' && !Array.isArray(row) && typeof row.path === 'string' && typeof row.sha256 === 'string' && /^[a-f\d]{64}$/i.test(row.sha256), 'Malformed creature-kit receipt file row');
    const name = relativePath(row.path); requireValue(!paths.has(name), `Duplicate receipt path: ${name}`); paths.set(name, row.sha256.toLowerCase());
  }
  requireValue(typeof receipt.entry === 'string' && paths.has(relativePath(receipt.entry)), 'Malformed creature-kit receipt entry');
  return paths;
}
function verifyReceiptFiles(receipt) {
  const boundary = path.join(root, 'public', 'animal-lab'), files = [];
  for (const [name, expectedSha256] of receipt) {
    try {
      const filename = localFile(`public/animal-lab/${name}`, boundary);
      // Match creature-kit-lab.mjs: Vite artifacts are receipted after CRLF-to-LF normalization.
      const normalizedText = readFileSync(filename, 'utf8').replace(/\r+\n/g, '\n');
      const actualSha256 = createHash('sha256').update(normalizedText).digest('hex');
      files.push({ path: name, status: actualSha256 === expectedSha256 ? 'verified' : 'mismatch', expectedSha256, actualSha256 });
    } catch (error) { files.push({ path: name, status: 'unavailable', expectedSha256, reason: error.message }); }
  }
  const verifiedFiles = files.filter(file => file.status === 'verified').length;
  const mismatchedFiles = files.filter(file => file.status === 'mismatch').length;
  const unavailableFiles = files.filter(file => file.status === 'unavailable').length;
  return { status: mismatchedFiles ? 'mismatch' : unavailableFiles ? 'incomplete' : 'verified', totalFiles: files.length,
    verifiedFiles, mismatchedFiles, unavailableFiles, files };
}
function inspectCreatureKitSource(sourcePath, expectedCommit) {
  const normalizedCommit = typeof expectedCommit === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(expectedCommit)
    ? expectedCommit.toLowerCase() : null;
  if (!sourcePath) return { status: 'not-configured', expectedVendoredCommit: normalizedCommit };
  const declaredPath = path.resolve(sourcePath);
  let resolvedPath;
  try { resolvedPath = realpathSync(declaredPath); }
  catch (error) {
    return { status: error?.code === 'ENOENT' ? 'missing' : 'unavailable', path: declaredPath,
      expectedVendoredCommit: normalizedCommit };
  }
  if (!statSync(resolvedPath).isDirectory()) return { status: 'not-a-directory', path: resolvedPath,
    expectedVendoredCommit: normalizedCommit };
  let gitRoot;
  try {
    gitRoot = realpathSync(execFileSync('git', ['-C', resolvedPath, 'rev-parse', '--show-toplevel'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
  } catch {
    return { status: 'not-a-git-checkout', path: resolvedPath, expectedVendoredCommit: normalizedCommit };
  }
  if (gitRoot !== resolvedPath) return { status: 'not-git-root', path: resolvedPath, gitRoot,
    expectedVendoredCommit: normalizedCommit };
  let head;
  try {
    head = execFileSync('git', ['-C', gitRoot, 'rev-parse', '--verify', 'HEAD'],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().toLowerCase();
  } catch {
    return { status: 'unborn-or-unavailable-head', path: gitRoot, expectedVendoredCommit: normalizedCommit,
      ...localWorktreeStatus(gitRoot) };
  }
  const worktree = localWorktreeStatus(gitRoot), headMatchesVendoredCommit = normalizedCommit !== null && head === normalizedCommit;
  const status = normalizedCommit === null ? 'vendored-commit-unavailable'
    : headMatchesVendoredCommit ? worktree.workingTreeStatus === 'clean' ? 'matches-vendored-commit' : 'matches-vendored-commit-dirty'
      : 'commit-differs';
  return { status, path: gitRoot, head, expectedVendoredCommit: normalizedCommit, headMatchesVendoredCommit,
    ...worktree };
}
function parseArgs(args) {
  let summary = false, brief = false, creatureKitSource = null;
  for (let index = 0; index < args.length; index++) {
    if (args[index] === '--summary' && !summary && !brief) summary = true;
    else if (args[index] === '--brief' && !brief && !summary) brief = true;
    else if (args[index] === '--creature-kit-source' && creatureKitSource === null && args[index + 1]
      && !args[index + 1].startsWith('--')) creatureKitSource = path.resolve(args[++index]);
    else throw new Error('Usage: node scripts/lab-inventory.mjs [--summary|--brief] [--creature-kit-source <directory>]');
  }
  return { summary, brief, creatureKitSource };
}
function inventory(creatureKitSourcePath = null) {
  const { cards, ids, navigation } = cardsFrom(read('lab-center.html')), inputs = viteInputs(read('vite.config.ts'));
  const receipt = receiptPaths(JSON.parse(read('vendor/creature-kit/LAB.json'))), receiptVerification = verifyReceiptFiles(receipt), errors = [], gitlinks = localGitlinks();
  let vendoredKitCommit = null;
  try { vendoredKitCommit = JSON.parse(read('vendor/creature-kit/VENDOR.json'))?.kit?.commit ?? null; } catch { /* Older fixture inventories may not include vendor metadata. */ }
  const creatureKitSource = inspectCreatureKitSource(creatureKitSourcePath, vendoredKitCommit);
  const rows = cards.map(card => {
    const row = { ...card, deliveryKind: 'unsupported', localSourcePath: null,
      localSourceGitRoot: null, localSourceGitRootStatus: 'not-checked', repositoryBoundary: 'unavailable', wiringStatus: 'error' };
    try {
      const href = card.href;
      requireValue(href === href.trim() && !href.includes('\\'), 'Invalid card href whitespace or separator');
      if (/^https?:\/\//i.test(href)) {
        const external = new URL(href); requireValue(['http:', 'https:'].includes(external.protocol), 'Invalid external URL');
        return { ...row, deliveryKind: 'external', localSourceGitRootStatus: 'not-applicable', repositoryBoundary: 'not-applicable', wiringStatus: 'not-checked' };
      }
      requireValue(!/^(?:\/|[a-z][\w+.-]*:)/i.test(href), `Unsupported card href: ${href}`);
      const rawPath = decodeURIComponent(href.split(/[?#]/, 1)[0]).replace(/^\.\//, '').replace(/\/$/, '');
      if (rawPath) relativePath(rawPath); // Reject traversal before URL normalization.
      const url = new URL(href, 'https://inventory.invalid/lab-center.html');
      requireValue(url.origin === 'https://inventory.invalid', 'Unsupported local URL origin');
      let local = decodeURIComponent(url.pathname.slice(1));
      if (local.endsWith('/')) local += 'index.html';
      relativePath(local);
      if (href.includes('#')) {
        row.deliveryKind = 'same-page-fragment'; row.localSourcePath = local;
        requireValue(!url.search, 'Unsupported same-page anchor query');
        const id = decodeURIComponent(url.hash.slice(1));
        requireValue(local === 'lab-center.html' && ids.get(id) === 1, `Same-page anchor mismatch: ${href}`);
        localFile(local); requireValue(inputs.has(local), 'Lab Center is not a configured Vite input');
      } else if (local.startsWith('animal-lab/')) {
        row.deliveryKind = 'receipt-listed-public'; row.localSourcePath = `public/${local}`;
        const query = [...url.searchParams.entries()];
        requireValue(query.length === 0 || (local === 'animal-lab/creature-lab.html'
          && query.length === 1 && query[0][0] === 'mode' && query[0][1] === 'composer'),
        `Unsupported Animal Lab query: ${url.search}`);
        localFile(row.localSourcePath, path.join(root, 'public', 'animal-lab'));
        requireValue(receipt.has(local.slice('animal-lab/'.length)), `No matching Animal Lab receipt path: ${local}`);
      } else {
        row.deliveryKind = 'atlas-vite-input'; row.localSourcePath = local;
        requireValue(!url.search, 'Unsupported local URL query');
        localFile(local); requireValue(inputs.has(local), `Not an exact configured Vite input: ${local}`);
      }
      row.localSourceGitRoot = localSourceGitRoot(path.join(root, row.localSourcePath));
      row.localSourceGitRootStatus = row.localSourceGitRoot ? 'resolved' : 'unavailable';
      if (row.localSourceGitRoot === root) row.repositoryBoundary = 'atlas-checkout';
      else if (row.localSourceGitRoot) {
        const linked = gitlinks.paths.some(link => row.localSourcePath === link || row.localSourcePath.startsWith(`${link}/`));
        row.repositoryBoundary = gitlinks.status === 'unavailable' ? 'nested-git-root-unverified'
          : linked ? 'gitlink-submodule' : 'nested-repository-not-gitlinked';
      }
      row.wiringStatus = 'wired';
    } catch (error) { row.reason = error.message; errors.push(`${card.title}: ${error.message}`); }
    return row;
  });
  const checkoutEntries = new Map();
  for (const row of rows) if (row.localSourceGitRootStatus === 'resolved') {
    const entries = checkoutEntries.get(row.localSourceGitRoot) ?? [];
    entries.push({ title: row.title, declaredCardOwner: row.declaredCardOwner,
      deliveryKind: row.deliveryKind, localSourcePath: row.localSourcePath });
    checkoutEntries.set(row.localSourceGitRoot, entries);
  }
  const countRows = key => Object.fromEntries([...rows.reduce((counts, row) => {
    counts.set(row[key], (counts.get(row[key]) ?? 0) + 1);
    return counts;
  }, new Map())].sort(([a], [b]) => a.localeCompare(b)));
  const declaredCardOwnerCounts = Object.fromEntries([...rows.reduce((counts, row) => {
    if (row.declaredCardOwner !== null) counts.set(row.declaredCardOwner, (counts.get(row.declaredCardOwner) ?? 0) + 1);
    return counts;
  }, new Map())].sort(([a], [b]) => a.localeCompare(b)));
  const observedLabCenterEntryCounts = {
    total: rows.length,
    byDeliveryKind: countRows('deliveryKind'),
    byRepositoryBoundary: countRows('repositoryBoundary'),
    byDeclaredCardOwner: declaredCardOwnerCounts,
    withoutDeclaredCardOwner: rows.filter(row => row.declaredCardOwner === null).length,
  };
  const repositoryTopology = {
    scope: 'Observed checkout containing each local source path and whether the Atlas index records a Git gitlink; this is not canonical lab ownership. Lab Center card owner labels are descriptive metadata and do not prove canonical ownership. An optional Creature Kit source checkout can be compared read-only with its vendored commit and working-tree status when explicitly supplied. Optional external checkout matches are limited to an immediate workspace sibling with an exact normalized origin URL. Configured standalone siblings are reported separately from Lab Center source wiring; Ship Lab also reports current byte-level parity against each manifest-listed Atlas source path and bounded handoff candidates without copying files.',
    creatureKitSource,
    observedLabCenterEntryCounts,
    gitlinkIndexStatus: gitlinks.status,
    gitlinks: gitlinks.paths,
    localCheckoutCount: checkoutEntries.size,
    localCheckouts: [...checkoutEntries].sort(([a], [b]) => a.localeCompare(b)).map(([gitRoot, entries]) => {
      const worktrees = localGitWorktrees(gitRoot);
      return { gitRoot, entryCount: entries.length, entries, worktreeCount: worktrees.length, worktrees };
    }),
    unavailableLocalEntries: rows.filter(row => row.wiringStatus === 'wired' && row.localSourceGitRootStatus === 'unavailable')
      .map(row => row.title),
    externalEntries: rows.filter(row => row.deliveryKind === 'external').map(({ title, href }) => ({ title, href })),
    externalLocalCheckouts: rows.filter(row => row.deliveryKind === 'external')
      .map(matchingWorkspaceSiblingCheckout).filter(Boolean),
    standaloneWorkspaceSiblings: STANDALONE_WORKSPACE_SIBLINGS.map(project => inspectStandaloneWorkspaceSibling(project, rows)),
  };
  const warnings = receiptVerification.status === 'verified' ? [] : [`Creature Kit public files: ${receiptVerification.mismatchedFiles} receipt hash mismatch(es), ${receiptVerification.unavailableFiles} unavailable; see receiptVerification.files.`];
  if (creatureKitSourcePath && !['matches-vendored-commit'].includes(creatureKitSource.status)) {
    warnings.push(`Creature Kit source checkout: ${creatureKitSource.status}; compare its reported HEAD and working-tree state with the vendored receipt before synchronizing.`);
  }
  return { ok: errors.length === 0, scope: 'Read-only local source wiring, declared Lab Center card owner labels, Creature Kit public text receipt hashes normalized from CRLF to LF, optional explicitly supplied Creature Kit source-checkout commit/dirty-state comparison, nearest Git-root lookup, Atlas Gitlink association, exact-origin matches for optional external-project workspace siblings, configured standalone workspace siblings and Ship Lab source-snapshot freshness, current handoff parity for manifest-listed Ship Lab/Atlas files, registered worktree metadata including local HEAD commit IDs, working-tree status and count of non-ignored changed paths; it does not list changed Git status filenames or inspect ignored content. Handoff candidates are review guidance and no files are copied. Standalone sibling reports are separate from Atlas-delivered card paths and do not establish synchronization or canonical ownership. A Git root identifies the checkout containing the source path, not canonical lab ownership. Card owner labels are descriptive metadata, not ownership proof. Receipt hashes identify delivered artifacts against the vendored receipt but do not prove kit ownership. No deployment, runtime or external availability verification.', navigation, repositoryTopology, receiptVerification, rows, errors, warnings };
}
function summary(report) {
  const topology = report.repositoryTopology, boundaries = topology.observedLabCenterEntryCounts.byRepositoryBoundary;
  return {
    ok: report.ok,
    scope: 'Lab Center source paths are mapped to containing Git checkouts and declared card owner labels are counted separately; labels do not prove canonical ownership. Animal Lab text artifacts are compared with the vendored receipt after the producer-defined CRLF-to-LF normalization; mismatch rows include expected and actual SHA-256 values. An explicitly supplied Creature Kit source checkout reports its HEAD comparison and dirty/clean state. Optional external checkout matches are limited to immediate workspace siblings whose normalized origin URL exactly matches the card link. Configured standalone workspace siblings are reported separately from Atlas-delivered card paths. Ship Lab snapshot status compares both trees against the recorded extraction hashes; current handoff status compares only manifest-listed Atlas/Ship Lab bytes, classifies matches, ready fast-forwards, Atlas-only edits and divergent edits, and lists candidate paths with SHA-256 values. No files are copied. This inventory does not establish canonical project ownership, synchronization or remote availability. Worktrees include local HEAD commit IDs. changedPathCount counts non-ignored Git status paths without listing arbitrary filenames or inspecting ignored content.',
    labCenterEntries: topology.observedLabCenterEntryCounts.total,
    declaredCardOwners: {
      byLabel: topology.observedLabCenterEntryCounts.byDeclaredCardOwner,
      unlabelled: topology.observedLabCenterEntryCounts.withoutDeclaredCardOwner,
    },
    sourceLocations: {
      atlasCheckout: boundaries['atlas-checkout'] ?? 0,
      gitlinkSubmodules: boundaries['gitlink-submodule'] ?? 0,
      nestedRepositoriesNotGitlinked: boundaries['nested-repository-not-gitlinked'] ?? 0,
      nestedGitRootsUnverified: boundaries['nested-git-root-unverified'] ?? 0,
      external: topology.observedLabCenterEntryCounts.byDeliveryKind.external ?? 0,
      localEntriesWithoutGitRoot: topology.unavailableLocalEntries.length,
    },
    atlasGitlinks: { status: topology.gitlinkIndexStatus, count: topology.gitlinks.length, paths: topology.gitlinks },
    creatureKitSource: topology.creatureKitSource,
    receiptVerification: {
      status: report.receiptVerification.status, totalFiles: report.receiptVerification.totalFiles,
      verifiedFiles: report.receiptVerification.verifiedFiles, mismatchedFiles: report.receiptVerification.mismatchedFiles,
      unavailableFiles: report.receiptVerification.unavailableFiles,
      mismatchedPaths: report.receiptVerification.files.filter(file => file.status === 'mismatch').map(file => file.path),
      mismatches: report.receiptVerification.files.filter(file => file.status === 'mismatch')
        .map(({ path, expectedSha256, actualSha256 }) => ({ path, expectedSha256, actualSha256 })),
      unavailablePaths: report.receiptVerification.files.filter(file => file.status === 'unavailable').map(file => file.path),
    },
    localCheckouts: topology.localCheckouts.map(({ gitRoot, entryCount, entries, worktreeCount, worktrees }) => ({
      path: gitRoot, labCenterEntryCount: entryCount,
      entries: entries.map(({ title, declaredCardOwner, deliveryKind, localSourcePath }) => ({
        title, declaredCardOwner, deliveryKind, localSourcePath,
      })),
      worktreeCount,
      worktrees: worktrees.map(({ path, head, branch, detached, locked, prunable, workingTreeStatus, changedPathCount }) => ({
        path, head, branch, detached, locked, prunable, workingTreeStatus, changedPathCount,
      })),
    })),
    externalEntries: topology.externalEntries,
    externalLocalCheckouts: topology.externalLocalCheckouts.map(({ title, href, gitRoot, matchedOrigin, worktreeCount, worktrees }) => ({
      title, href, path: gitRoot, matchedOrigin, worktreeCount,
      worktrees: worktrees.map(({ path, head, branch, detached, locked, prunable, workingTreeStatus, changedPathCount }) => ({
        path, head, branch, detached, locked, prunable, workingTreeStatus, changedPathCount,
      })),
    })),
    standaloneWorkspaceSiblings: topology.standaloneWorkspaceSiblings,
    standaloneWorkspaceSiblings: topology.standaloneWorkspaceSiblings.map(({ title, siblingPath, atlasDeliveryEntries,
      status, gitRoot, originConfigured, sourceSnapshot, worktreeCount, worktrees }) => ({ title, siblingPath, atlasDeliveryEntries,
      status, path: gitRoot, originConfigured, worktreeCount,
      sourceSnapshot,
      worktrees: worktrees.map(({ path, head, branch, detached, locked, prunable, workingTreeStatus, changedPathCount }) => ({
        path, head, branch, detached, locked, prunable, workingTreeStatus, changedPathCount,
      })),
    })),
    errors: report.errors,
    warnings: report.warnings,
  };
}
function brief(report) {
  const topology = report.repositoryTopology, boundaries = topology.observedLabCenterEntryCounts.byRepositoryBoundary;
  const worktreeFields = ({ path, head, branch, workingTreeStatus, changedPathCount, locked, prunable }) => ({
    path, head, branch, workingTreeStatus, changedPathCount, locked, prunable,
  });
  return {
    ok: report.ok,
    labCenterEntries: topology.observedLabCenterEntryCounts.total,
    declaredCardOwners: topology.observedLabCenterEntryCounts.byDeclaredCardOwner,
    sourceLocations: {
      atlasCheckout: boundaries['atlas-checkout'] ?? 0,
      gitlinkSubmodules: boundaries['gitlink-submodule'] ?? 0,
      nestedRepositoriesNotGitlinked: boundaries['nested-repository-not-gitlinked'] ?? 0,
      nestedGitRootsUnverified: boundaries['nested-git-root-unverified'] ?? 0,
      external: topology.observedLabCenterEntryCounts.byDeliveryKind.external ?? 0,
      localEntriesWithoutGitRoot: topology.unavailableLocalEntries.length,
    },
    atlasGitlinks: { status: topology.gitlinkIndexStatus, count: topology.gitlinks.length },
    receiptVerification: {
      status: report.receiptVerification.status, totalFiles: report.receiptVerification.totalFiles,
      verifiedFiles: report.receiptVerification.verifiedFiles,
      mismatchedFiles: report.receiptVerification.mismatchedFiles,
      unavailableFiles: report.receiptVerification.unavailableFiles,
    },
    atlasCheckouts: topology.localCheckouts.map(({ gitRoot, worktreeCount, worktrees }) => ({
      path: gitRoot, worktreeCount, worktrees: worktrees.map(worktreeFields),
    })),
    externalCheckouts: topology.externalLocalCheckouts.map(({ title, href, gitRoot, matchedOrigin, worktreeCount, worktrees }) => ({
      title, href, path: gitRoot, matchedOrigin, worktreeCount, worktrees: worktrees.map(worktreeFields),
    })),
    standaloneSiblings: topology.standaloneWorkspaceSiblings.map(({ title, siblingPath, status, gitRoot,
      originConfigured, atlasDeliveryEntries, sourceSnapshot, worktreeCount, worktrees }) => ({
      title, siblingPath, status, path: gitRoot, originConfigured,
      atlasDeliveryCount: atlasDeliveryEntries.length,
      sourceSnapshot: sourceSnapshot.status === 'unavailable' ? { status: 'unavailable' } : {
        status: sourceSnapshot.status, copiedFiles: sourceSnapshot.copiedFiles,
        currentHandoff: {
          status: sourceSnapshot.currentHandoff.status,
          comparedFileCount: sourceSnapshot.currentHandoff.comparedFileCount,
          byStatus: sourceSnapshot.currentHandoff.byStatus,
          candidateCount: sourceSnapshot.currentHandoff.candidates.length,
          unmanifestedSourceFileCount: sourceSnapshot.currentHandoff.unmanifestedSourceFiles.length,
        },
      },
      worktreeCount, worktrees: worktrees.map(worktreeFields),
    })),
    errors: report.errors,
    warnings: report.warnings,
  };
}
try {
  const args = parseArgs(process.argv.slice(2)), result = inventory(args.creatureKitSource),
    output = args.brief ? brief(result) : args.summary ? summary(result) : result;
  console.log(JSON.stringify(output, null, 2)); if (!result.ok) process.exitCode = 1;
} catch (error) {
  console.log(JSON.stringify({ ok: false, rows: [], errors: [error.message] }, null, 2)); process.exitCode = 1;
}

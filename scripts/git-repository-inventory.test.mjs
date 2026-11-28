import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('./git-repository-inventory.mjs', import.meta.url));

function git(root, ...args) {
  return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

test('Git repository inventory reports local history and dirty paths without changing the checkout', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'atlas-git-inventory-'));
  try {
    git(root, 'init', '-b', 'main');
    git(root, 'config', 'user.name', 'Inventory Test');
    git(root, 'config', 'user.email', 'inventory@example.invalid');
    writeFileSync(path.join(root, '.gitignore'), 'generated/\n');
    writeFileSync(path.join(root, 'tracked.txt'), 'initial\n');
    git(root, 'add', '.gitignore', 'tracked.txt');
    git(root, 'commit', '-m', 'fixture');
    git(root, 'remote', 'add', 'origin', 'https://inventory-user:inventory-password@example.invalid/org/repo.git?access_token=query-secret&X-Amz-Security-Token=cloud-secret&view=compact');
    git(root, 'remote', 'add', 'lan', 'git@lan.example:org/repo.git');
    const commit = git(root, 'rev-parse', 'HEAD');
    writeFileSync(path.join(root, 'tracked.txt'), 'edited\n');
    writeFileSync(path.join(root, 'untracked.txt'), 'local work\n');
    mkdirSync(path.join(root, 'generated'));
    writeFileSync(path.join(root, 'generated', 'review.glb'), 'ignored\n');

    const before = git(root, 'status', '--porcelain=v1', '-uall');
    const raw = execFileSync(process.execPath, [script, '--root', root,
      '--check-commit', commit.slice(0, 12), '--check-commit', 'f'.repeat(commit.length)], { encoding: 'utf8' });
    const report = JSON.parse(raw);
    const after = git(root, 'status', '--porcelain=v1', '-uall');

    assert.equal(report.schema, 'git-repository-inventory-2');
    assert.equal(report.readOnly, true);
    assert.equal(report.root, root);
    assert.equal(report.shallow, false);
    assert.equal(report.refs.some(ref => ref.startsWith('refs/heads/main ')), true);
    assert.ok(report.remotes.includes('origin\thttps://[REDACTED]@example.invalid/org/repo.git?access_token=[REDACTED]&X-Amz-Security-Token=[REDACTED]&view=compact (fetch)'));
    assert.ok(report.remotes.includes('lan\t[REDACTED]@lan.example:org/repo.git (push)'));
    assert.equal(report.remotes.some(remote => /inventory-user|inventory-password|query-secret|cloud-secret/.test(remote)), false);
    assert.equal(report.status.some(row => row.includes('tracked.txt')), true);
    assert.equal(report.untrackedFiles.includes('untracked.txt'), true);
    assert.equal(report.ignoredDirectories.includes('generated/'), true);
    assert.deepEqual(report.commitChecks, [
      { requested: commit.slice(0, 12), present: true, commit },
      { requested: 'f'.repeat(commit.length), present: false, commit: null },
    ]);
    assert.equal(after, before);
    assert.equal(readFileSync(path.join(root, 'tracked.txt'), 'utf8'), 'edited\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Git repository inventory reports dirty files in linked worktrees with spaces in their paths', () => {
  const parent = mkdtempSync(path.join(os.tmpdir(), 'atlas-git-inventory-worktrees-'));
  const root = path.join(parent, 'primary repository');
  const linked = path.join(parent, 'linked checkout with spaces');
  mkdirSync(root);
  try {
    git(root, 'init', '-b', 'main');
    git(root, 'config', 'user.name', 'Inventory Test');
    git(root, 'config', 'user.email', 'inventory@example.invalid');
    writeFileSync(path.join(root, '.gitignore'), 'generated/\n');
    writeFileSync(path.join(root, 'tracked.txt'), 'initial\n');
    git(root, 'add', '.gitignore', 'tracked.txt');
    git(root, 'commit', '-m', 'fixture');
    git(root, 'worktree', 'add', '-b', 'm5/colony-2', linked, 'HEAD');
    writeFileSync(path.join(linked, 'tracked.txt'), 'linked checkout edit\n');
    writeFileSync(path.join(linked, 'linked-only.txt'), 'uncommitted branch work\n');
    mkdirSync(path.join(linked, 'generated'));
    writeFileSync(path.join(linked, 'generated', 'review.glb'), 'ignored source output\n');

    const beforePrimary = git(root, 'status', '--porcelain=v1', '-uall');
    const beforeLinked = git(linked, 'status', '--porcelain=v1', '-uall');
    const raw = execFileSync(process.execPath, [script, '--root', root], { encoding: 'utf8' });
    const report = JSON.parse(raw);
    const worktree = report.worktreeInventories.find(entry => path.resolve(entry.path).toLowerCase() === path.resolve(linked).toLowerCase());
    const afterPrimary = git(root, 'status', '--porcelain=v1', '-uall');
    const afterLinked = git(linked, 'status', '--porcelain=v1', '-uall');

    assert.equal(report.schema, 'git-repository-inventory-2');
    assert.equal(report.gitCommonDir, path.join(root, '.git'));
    assert.equal(report.worktreeInventories.length, 2);
    assert.ok(worktree, 'the linked worktree path is preserved, including spaces');
    assert.equal(worktree.available, true);
    assert.equal(worktree.branch, 'refs/heads/m5/colony-2');
    assert.equal(worktree.head, git(linked, 'rev-parse', 'HEAD'));
    assert.notEqual(worktree.gitDir, report.gitCommonDir, 'the linked worktree uses its own gitdir under the common repository');
    assert.ok(worktree.status.some(row => row.includes('tracked.txt')));
    assert.ok(worktree.untrackedFiles.includes('linked-only.txt'));
    assert.ok(worktree.ignoredDirectories.includes('generated/'));
    assert.deepEqual(report.status, [], 'the primary checkout status remains separate');
    assert.deepEqual(report.worktreeInventories.find(entry => path.resolve(entry.path).toLowerCase() === path.resolve(root).toLowerCase()).status, []);
    assert.equal(afterPrimary, beforePrimary);
    assert.equal(afterLinked, beforeLinked);
    assert.equal(readFileSync(path.join(linked, 'tracked.txt'), 'utf8'), 'linked checkout edit\n');
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

test('Git repository inventory preserves staged, untracked and ignored evidence before the first commit', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'atlas-git-inventory-unborn-'));
  try {
    git(root, 'init', '-b', 'main');
    writeFileSync(path.join(root, '.gitignore'), 'generated/\n');
    writeFileSync(path.join(root, 'staged.ts'), 'export const seed = 1;\n');
    git(root, 'add', '.gitignore', 'staged.ts');
    writeFileSync(path.join(root, 'staged.ts'), 'export const seed = 2;\n');
    writeFileSync(path.join(root, 'untracked.ts'), 'export const local = true;\n');
    mkdirSync(path.join(root, 'generated'));
    writeFileSync(path.join(root, 'generated', 'review.glb'), 'ignored output\n');

    const beforeStatus = git(root, 'status', '--porcelain=v1', '-uall');
    const beforeHead = readFileSync(path.join(root, '.git', 'HEAD'));
    const beforeIndex = readFileSync(path.join(root, '.git', 'index'));
    const report = JSON.parse(execFileSync(process.execPath, [script, '--root', root], { encoding: 'utf8' }));

    assert.equal(report.schema, 'git-repository-inventory-2');
    assert.equal(report.readOnly, true);
    assert.equal(report.head, null);
    assert.deepEqual(report.recentHistory, []);
    assert.equal(report.worktreeInventories.length, 1);
    const worktree = report.worktreeInventories[0];
    assert.equal(worktree.available, true);
    assert.equal(worktree.head, null);
    assert.equal(worktree.branch, 'refs/heads/main');
    for (const inventory of [report, worktree]) {
      assert.ok(inventory.status.some(row => row.includes('staged.ts')));
      assert.ok(inventory.stagedDiffStat.some(row => row.includes('staged.ts')));
      assert.ok(inventory.unstagedDiffStat.some(row => row.includes('staged.ts')));
      assert.ok(inventory.untrackedFiles.includes('untracked.ts'));
      assert.ok(inventory.ignoredDirectories.includes('generated/'));
    }
    assert.deepEqual(readFileSync(path.join(root, '.git', 'HEAD')), beforeHead);
    assert.deepEqual(readFileSync(path.join(root, '.git', 'index')), beforeIndex);
    assert.equal(git(root, 'status', '--porcelain=v1', '-uall'), beforeStatus);
    assert.equal(readFileSync(path.join(root, 'staged.ts'), 'utf8'), 'export const seed = 2;\n');
    assert.equal(readFileSync(path.join(root, 'untracked.ts'), 'utf8'), 'export const local = true;\n');
    assert.equal(readFileSync(path.join(root, 'generated', 'review.glb'), 'utf8'), 'ignored output\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Git repository inventory retains other branch history when the current branch is unborn', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'atlas-git-inventory-orphan-'));
  try {
    git(root, 'init', '-b', 'main');
    git(root, 'config', 'user.name', 'Inventory Test');
    git(root, 'config', 'user.email', 'inventory@example.invalid');
    writeFileSync(path.join(root, 'source.ts'), 'export const seed = 1;\n');
    git(root, 'add', 'source.ts');
    git(root, 'commit', '-m', 'retained history');
    const commit = git(root, 'rev-parse', 'HEAD');
    git(root, 'symbolic-ref', 'HEAD', 'refs/heads/orphan');
    const beforeStatus = git(root, 'status', '--porcelain=v1', '-uall');
    const beforeHead = readFileSync(path.join(root, '.git', 'HEAD'));
    const beforeIndex = readFileSync(path.join(root, '.git', 'index'));

    const report = JSON.parse(execFileSync(process.execPath, [script, '--root', root], { encoding: 'utf8' }));

    assert.equal(report.head, null);
    assert.equal(report.worktreeInventories[0].available, true);
    assert.equal(report.worktreeInventories[0].head, null);
    assert.equal(report.worktreeInventories[0].branch, 'refs/heads/orphan');
    assert.ok(report.refs.includes(`refs/heads/main ${commit}`));
    assert.ok(report.recentHistory.some(row => row.endsWith('retained history')));
    assert.deepEqual(readFileSync(path.join(root, '.git', 'HEAD')), beforeHead);
    assert.deepEqual(readFileSync(path.join(root, '.git', 'index')), beforeIndex);
    assert.equal(git(root, 'status', '--porcelain=v1', '-uall'), beforeStatus);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('Git repository inventory does not treat a corrupt branch ref as an unborn HEAD', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'atlas-git-inventory-corrupt-'));
  try {
    git(root, 'init', '-b', 'main');
    const refPath = path.join(root, '.git', 'refs', 'heads', 'main');
    writeFileSync(refPath, 'invalid ref\n');
    assert.throws(() => execFileSync(process.execPath, [script, '--root', root], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }), error => {
      assert.equal(error.status, 1);
      assert.equal(JSON.parse(error.stdout).ok, false);
      return true;
    });
    assert.equal(readFileSync(refPath, 'utf8'), 'invalid ref\n');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});


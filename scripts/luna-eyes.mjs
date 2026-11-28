#!/usr/bin/env node
// "Eyes" for visual review: ask GPT Luna 6 (Codex CLI, model gpt-6-luna) whether
// rendered images look right. Read-only: no tools, no repo access, images only.
//
//   node scripts/luna-eyes.mjs --prompt "Does this eye read as a cat eye?" a.png b.png
//   node scripts/luna-eyes.mjs --prompt-file q.txt --out verdict.txt sheet.png
//
// Prints the model's answer on stdout. Exit 2 = Luna unavailable/failed (callers
// must say the visual check was NOT done, never invent a verdict).
// Only send generated review renders: AGENTS.md forbids uploading private assets.
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const MODEL = process.env.LUNA_MODEL || 'gpt-6-luna';
const args = process.argv.slice(2);
const operandOptions = new Set(['--prompt', '--prompt-file', '--out']);
function usage(message) {
  if (message) console.error(`luna-eyes: ${message}`);
  console.error('usage: luna-eyes.mjs --prompt "<question>" [--out file] image.png [more.png]');
  process.exit(64);
}
let prompt = '', out = '';
const imageOperands = [];
const promptActions = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  const need = () => {
    const value = args[i + 1];
    if (value === undefined || !value.trim() || operandOptions.has(value)) usage(`${a} needs a non-empty value`);
    i++;
    return value;
  };
  if (a === '--prompt' || a === '--prompt-file') promptActions.push({ option: a, value: need() });
  else if (a === '--out') out = need();
  else imageOperands.push(a);
}
const promptFiles = [];
for (const { option, value } of promptActions) {
  if (option === '--prompt') prompt = value;
  else {
    const promptFile = resolve(value);
    promptFiles.push(promptFile);
    prompt = readFileSync(promptFile, 'utf8');
  }
}
const images = imageOperands.map((image) => resolve(image));
if (!prompt || !images.length) {
  usage();
}
for (const f of images) if (!existsSync(f)) { console.error(`missing image: ${f}`); process.exit(64); }

const dir = mkdtempSync(join(tmpdir(), 'luna-eyes-'));
const lastMsg = out ? resolve(out) : join(dir, 'last.txt');
const tempRoot = resolve(tmpdir()), ownedDir = resolve(dir);
const outputRelative = out ? relative(ownedDir, lastMsg) : undefined;
const preserveOwnedOutput = outputRelative !== undefined && outputRelative !== '..' &&
  !outputRelative.startsWith(`..${sep}`) && !isAbsolute(outputRelative);
if (dirname(ownedDir) === tempRoot && basename(ownedDir).startsWith('luna-eyes-') && !preserveOwnedOutput) {
  process.once('exit', () => {
    try { rmSync(ownedDir, { recursive: true, force: true }); }
    catch { /* Best-effort cleanup must not change the invocation's exit status. */ }
  });
}
if (out) {
  const inputs = [...images, ...promptFiles];
  const pathKey = (file) => process.platform === 'win32' ? file.toLowerCase() : file;
  const outputStat = existsSync(lastMsg) ? statSync(lastMsg) : null;
  for (const input of inputs) {
    const inputStat = outputStat ? statSync(input) : null;
    if (pathKey(lastMsg) === pathKey(input) ||
        (outputStat && outputStat.dev === inputStat.dev && outputStat.ino === inputStat.ino)) {
      console.error(`luna-eyes: output must not overwrite an input: ${lastMsg}`);
      process.exit(64);
    }
  }
  // An explicit output belongs to this invocation; remove any prior verdict
  // before discovery/execution so callers cannot mistake it for a fresh one.
  rmSync(lastMsg, { force: true });
}
const framing = 'You are a demanding visual reviewer. Look ONLY at the attached image(s); do not run commands or read files. ' +
  'Answer concretely about what you can actually see (shapes, proportions, colours, artefacts), say what looks wrong, ' +
  'and say "cannot tell" where the image is too small or unclear. Do not praise by default.\n\n';
let command = 'codex';
const commandArgs = ['exec', '-m', MODEL, '-s', 'read-only', '--skip-git-repo-check',
  '--ephemeral', '-o', lastMsg, ...images.flatMap((f) => ['-i', f]), '-'];
if (process.platform === 'win32') {
  try {
    const located = spawnSync('where.exe', ['codex.cmd'], { encoding: 'utf8', shell: false, timeout: 10000 });
    const wrapper = located.stdout?.split(/\r?\n/).find((line) => line.trim())?.trim();
    if (located.error || located.status !== 0 || !wrapper) {
      throw located.error || new Error('Cannot locate codex.cmd');
    }
    const entry = join(dirname(wrapper), 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (!statSync(entry).isFile()) throw new Error(`Codex CLI entry is not a file: ${entry}`);
    command = process.execPath;
    commandArgs.unshift(entry);
  } catch (error) {
    console.error(`luna-eyes: Codex/${MODEL} unavailable: ${error.message}`);
    process.exit(2);
  }
}
const r = spawnSync(command, commandArgs,
  { input: framing + prompt, encoding: 'utf8', shell: false, timeout: 10 * 60 * 1000, maxBuffer: 32 * 1024 * 1024 });
if (r.status !== 0 || !existsSync(lastMsg)) {
  console.error(`luna-eyes: Codex/${MODEL} failed (status ${r.status}): ${(r.stderr || '').slice(-600)}`);
  process.exit(2);
}
const response = readFileSync(lastMsg, 'utf8').trim();
if (!response) {
  console.error(`luna-eyes: Codex/${MODEL} unavailable: empty response`);
  process.exit(2);
}
process.stdout.write(response + '\n');

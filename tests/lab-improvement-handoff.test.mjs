import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const readRepoFile = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('current lab-loop handoff matches the newest changelog pass and names the next candidate', async () => {
  const [handoff, changelog] = await Promise.all([
    readRepoFile('docs/lab-improvement-loop.md'),
    readRepoFile('docs/lab-improvement-changelog.md'),
  ]);
  const currentHeading = handoff.indexOf('## Current handoff');
  assert.notEqual(currentHeading, -1, 'the durable handoff has a current section');
  const currentSection = handoff.slice(currentHeading);
  const currentPassIds = [...currentSection.matchAll(/^- \*\*Latest pass (\d+) -/gm)].map(match => Number(match[1]));
  assert.ok(currentPassIds.length > 0, 'the current handoff has numbered pass records');
  assert.equal(new Set(currentPassIds).size, currentPassIds.length,
    'each pass appears once in the current handoff to prevent duplicate or conflicting status');
  const latestRow = currentSection.match(/^- \*\*Latest pass (\d+) - (.+)$/m);
  assert.ok(latestRow, 'the current section names its latest pass');

  const passIds = [...changelog.matchAll(/^## Pass (\d+) · /gm)].map(match => Number(match[1]));
  assert.ok(passIds.length > 0, 'the changelog contains numbered pass records');
  const newestPass = Math.max(...passIds);
  const firstPass = changelog.match(/^## Pass (\d+) · /m);
  assert.ok(firstPass, 'the changelog begins with a numbered pass record');
  assert.equal(Number(firstPass[1]), newestPass,
    `the newest changelog pass ${newestPass} must be first so the current work is immediately visible`);
  const latestPass = Number(latestRow[1]);
  assert.equal(latestPass, newestPass,
    `handoff pass ${latestPass} must match the newest changelog pass ${newestPass}`);
  assert.equal(passIds.filter(id => id === newestPass).length, 1,
    `changelog pass ${newestPass} must be recorded once`);

  const handoffLine = latestRow[0];
  assert.match(handoffLine, /\*\*Next:\*\* .+\S/,
    'the current handoff names a concrete next candidate');
  const changelogStart = changelog.lastIndexOf(`## Pass ${newestPass} ·`);
  const latestEntry = changelog.slice(changelogStart);
  assert.match(latestEntry, /\nNext: .+\S/,
    'the newest changelog record also names the next candidate');
});

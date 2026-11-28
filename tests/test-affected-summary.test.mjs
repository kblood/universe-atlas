import test from 'node:test';
import assert from 'node:assert/strict';
import {formatAffectedDryRun} from './helpers/test-runner.mjs';

test('affected dry-run summary preserves decisions and bounds path examples', () => {
  const changed = Array.from({length: 100}, (_, index) => `changed/${index}.ts`);
  const selected = Array.from({length: 10}, (_, index) => ({file:`tests/${index}.test.mjs`,reason:'imports changed module'}));
  const outside = Array.from({length: 12}, (_, index) => `outside/${index}.md`);
  const output = formatAffectedDryRun({base:'main',changed,selected,outside,pkg:{full:true,reason:'scripts changed outside scripts.test'}});

  assert.match(output,/Affected-test selection vs main/);
  assert.match(output,/Changed paths: 100/);
  assert.match(output,/package\.json: FULL suite \(scripts changed outside scripts\.test\)/);
  assert.match(output,/Selected tests: 10/);
  assert.match(output,/tests\/0\.test\.mjs: imports changed module/);
  assert.match(output,/… 2 more selected tests/);
  assert.match(output,/Outside import graph: 12/);
  assert.match(output,/outside\/0\.md/);
  assert.match(output,/… 4 more paths/);
  assert.doesNotMatch(output,/changed\/0\.ts|changed\/99\.ts/,'changed paths are counted, not dumped');
});

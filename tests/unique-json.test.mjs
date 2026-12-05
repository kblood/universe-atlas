import test from 'node:test';
import assert from 'node:assert/strict';
import {parseUniqueJson} from '../src/unique-json.ts';
import {parsePlanetComposerDefinition,PLANET_COMPOSER_DEFINITION_MAX_BYTES} from '../src/planet-composer.ts';

test('parseUniqueJson parses like JSON.parse for well-formed unique-key input', () => {
  const text = '{"a":1,"b":[true,null,"x",{"c":2.5}],"d":{"e":"\u0041"}}';
  assert.deepEqual(parseUniqueJson(text), JSON.parse(text));
});

test('parseUniqueJson rejects duplicate keys, including after escape decoding', () => {
  assert.throws(() => parseUniqueJson('{"a":1,"a":2}'), /duplicate JSON object key/);
  assert.throws(() => parseUniqueJson('{"a":1,"\u0061":2}'), /duplicate JSON object key/);
  assert.throws(() => parseUniqueJson('{"o":{"k":1,"k":2}}'), /duplicate JSON object key/);
});

test('parseUniqueJson bounds nesting depth and the shared node budget', () => {
  assert.throws(() => parseUniqueJson('['.repeat(40) + ']'.repeat(40)), /nesting exceeds/);
  assert.throws(() => parseUniqueJson('[1,2,3,4]', 32, {remaining: 2}), /node budget/);
  assert.throws(() => parseUniqueJson(1), TypeError);
});

test('planet Composer definitions reject oversize and duplicate-key JSON before validation', () => {
  assert.throws(() => parsePlanetComposerDefinition('x'.repeat(PLANET_COMPOSER_DEFINITION_MAX_BYTES + 1)), /no larger than/);
  assert.throws(() => parsePlanetComposerDefinition('{"schema":"a","schema":"b"}'), /duplicate JSON object key/);
});

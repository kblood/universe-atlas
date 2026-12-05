import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCreatureGenome } from '../src/planet-v1/creature-model.ts';
import { PLANET_COMPOSER_DEFINITION_MAX_BYTES, planetComposerDefinition, parsePlanetComposerDefinition, serializePlanetComposerDefinition } from '../src/planet-composer.ts';

test('Planet Composer definition text rejects duplicate keys after JSON escape decoding', () => {
  const source = serializePlanetComposerDefinition(planetComposerDefinition(generateCreatureGenome('PLANET-COMPOSER-UNIQUE-JSON', 'browser')));
  assert.deepEqual(parsePlanetComposerDefinition(source), JSON.parse(source), 'valid canonical definitions retain their existing object shape');

  const duplicateSchema = source.replace('"schema":', '"schema":"planet-composer-definition-1","schema":');
  assert.throws(() => parsePlanetComposerDefinition(duplicateSchema), /duplicate JSON object key/,
    'repeated schema fields are rejected before the object can silently select one value');

  const escapedDuplicateSchema = source.replace('"schema":', '"schema":"planet-composer-definition-1","sche\\u006da":"forged"');
  assert.throws(() => parsePlanetComposerDefinition(escapedDuplicateSchema), /duplicate JSON object key/,
    'escaped aliases of schema are rejected as the same JSON key');
});

test('Planet Composer text definitions reject oversized UTF-8 before parsing', () => {
  assert.throws(() => parsePlanetComposerDefinition(' '.repeat(PLANET_COMPOSER_DEFINITION_MAX_BYTES + 1)), /no larger than 1048576 bytes/,
    'oversized ASCII input is rejected at the documented byte limit');
  assert.throws(() => parsePlanetComposerDefinition('é'.repeat(Math.floor(PLANET_COMPOSER_DEFINITION_MAX_BYTES / 2) + 1)), /no larger than 1048576 bytes/,
    'the limit counts UTF-8 bytes rather than JavaScript UTF-16 code units');
});

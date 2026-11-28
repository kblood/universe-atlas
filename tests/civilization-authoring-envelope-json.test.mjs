import test from 'node:test';
import assert from 'node:assert/strict';
import { CIVILIZATION_AUTHORING_ENVELOPE_VERSION, parseCivilizationAuthoringEnvelopeJson } from '../src/civilization-authoring-envelope.ts';

const digest = '0'.repeat(64);
const address = 'G001/C2128,0,1/0/planet/0';
const field = { pointer: '/id', source: 'authored-policy', rationale: 'Synthetic local contract fixture.', evidenceIds: [] };
const artifact = (fixture, system = false) => ({
  fixture,
  sha256: digest,
  allRequiredFieldsAuthored: true,
  allAuthoredFieldsHaveProvenance: true,
  fields: [field],
  ...(system ? { id: 'lab-system', bodyPrefix: 'lab' } : {}),
});
const envelope = () => ({
  version: CIVILIZATION_AUTHORING_ENVELOPE_VERSION,
  fidelity: 'authored-scenario',
  policy: { id: 'fixture-policy', version: '1', rationale: 'Exercise a local authoring envelope.' },
  binding: {
    universeSeed: 'CIV-ENVELOPE-FIXTURE', bodyAddress: address, domainId: 'atlas-timeline-domain',
    labBody: 'lab:planet', originNs: '0', fromYear: 0, untilYear: 20,
    labSystem: 'lab-system', sourceFixture: 'system.json', sourceBody: 'source:planet',
  },
  evidence: [{
    id: 'atlas-point-sample', exporterVersion: 'atlas-civilization-environment-evidence-1',
    bodyAddress: address, universeSeed: 'CIV-ENVELOPE-FIXTURE', artifactPath: 'evidence.json', sha256: digest,
    coverage: 'sampled-points-and-instants',
  }],
  labInputs: { contract: 'civ-transition-table-1', domain: artifact('domain.json'), systems: [artifact('system.json', true)] },
});

test('Civilization authoring-envelope JSON reviews valid declarations and rejects duplicate decoded keys', () => {
  const value = envelope();
  const source = JSON.stringify(value);
  const reviewed = parseCivilizationAuthoringEnvelopeJson(source);
  assert.equal(reviewed.status, 'authored-inputs-present');
  assert.deepEqual(reviewed.envelope, value);

  const duplicateTopLevel = source.replace('"version":', '"version":"other-version","version":');
  assert.throws(() => parseCivilizationAuthoringEnvelopeJson(duplicateTopLevel), /duplicate JSON object key/);

  const escapedDuplicateBinding = source.replace('"domainId":"atlas-timeline-domain"', '"domainId":"other-domain","dom\\u0061inId":"atlas-timeline-domain"');
  assert.throws(() => parseCivilizationAuthoringEnvelopeJson(escapedDuplicateBinding), /duplicate JSON object key/);
});

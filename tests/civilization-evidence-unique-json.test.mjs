import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CIVILIZATION_AUTHORING_ENVELOPE_VERSION} from '../src/civilization-authoring-envelope.ts';
import {CIVILIZATION_EVIDENCE_VERIFICATION_VERSION, verifyCivilizationEvidenceArtifacts} from '../scripts/verify-civilization-evidence.mjs';
import {captureCivilizationInputBundle} from '../scripts/verify-civilization-lab-fixtures.mjs';
import {CIVILIZATION_PRIMITIVE_BINDINGS_VERSION, reviewCivilizationFieldBindings} from '../scripts/review-civilization-field-bindings.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const exporterVersion='atlas-civilization-environment-evidence-1';
const bodyAddress='G001/C2128,0,1/0/planet/0';
const envelope=sha256=>({
  version:CIVILIZATION_AUTHORING_ENVELOPE_VERSION,fidelity:'authored-scenario',
  policy:{id:'fixture-policy',version:'1',rationale:'Exercise duplicate-key rejection in exact evidence bytes.'},
  binding:{universeSeed:'CIV-EVIDENCE-FIXTURE',bodyAddress,domainId:'atlas-timeline-domain',labBody:'lab:planet',
    originNs:'0',fromYear:0,untilYear:20,labSystem:'lab-system',sourceFixture:'system.json',sourceBody:'source:planet'},
  evidence:[{id:'atlas-point-sample',exporterVersion,bodyAddress,universeSeed:'CIV-EVIDENCE-FIXTURE',
    artifactPath:'evidence.json',sha256,coverage:'sampled-points-and-instants'}],
  labInputs:{contract:'civ-transition-table-1',domain:{fixture:'domain.json',sha256:'0'.repeat(64),
    allRequiredFieldsAuthored:true,allAuthoredFieldsHaveProvenance:true,
    fields:[{pointer:'/id',source:'authored-policy',rationale:'Fixture',evidenceIds:[]}]},
    systems:[{fixture:'system.json',sha256:'0'.repeat(64),allRequiredFieldsAuthored:true,allAuthoredFieldsHaveProvenance:true,
      fields:[{pointer:'/id',source:'authored-policy',rationale:'Fixture',evidenceIds:[]}],id:'lab-system',bodyPrefix:'lab'}]},
});
const payload={version:exporterVersion,versions:{exporter:exporterVersion},coverage:'sampled-points-and-instants',
  universeSeed:'CIV-EVIDENCE-FIXTURE',bodyAddress,fidelity:'procedural scenario',systemAddress:'G001/C2128,0,1/0',
  sites:[{id:'site-1',direction:[1,0,0]}],samples:[{dateNs:'0',sites:[{siteId:'site-1'}]}]};

async function bindingFixture(root,targetValue,sourceValue){
  const labRoot=join(root,'lab'),atlasRoot=join(root,'atlas');
  await mkdir(join(labRoot,'fixtures','planets'),{recursive:true});
  await mkdir(join(labRoot,'docs'),{recursive:true});
  await mkdir(atlasRoot,{recursive:true});
  const domainBytes=Buffer.from(JSON.stringify({schemaVersion:'civ-domain-stub-1',id:'atlas-timeline-domain',
    systems:[{id:'lab-system',fixture:'system.json',bodyPrefix:'lab'}],routes:[],origins:[],fromYear:0,untilYear:20}));
  const systemBytes=Buffer.from(JSON.stringify({schemaVersion:'civ-planet-stub-1',body:'source:planet',system:'lab-system',
    profile:'temperate',hosting:'habitable',lifecycle:{reportValue:targetValue},partition:{},epochs:{}}));
  const temperateBytes=Buffer.from('{}'),transitionBytes=Buffer.from('synthetic transition table\n');
  const evidenceBytes=Buffer.from(JSON.stringify({...payload,reportedValue:sourceValue}));
  await writeFile(join(labRoot,'domain.json'),domainBytes);
  await writeFile(join(labRoot,'system.json'),systemBytes);
  await writeFile(join(labRoot,'fixtures','planets','temperate.json'),temperateBytes);
  await writeFile(join(labRoot,'docs','transition-table-v1.md'),transitionBytes);
  await writeFile(join(atlasRoot,'evidence.json'),evidenceBytes);
  const pins={temperateSha256:digest(temperateBytes),transitionTableSha256:digest(transitionBytes)};
  const authored=envelope(digest(evidenceBytes));
  authored.labInputs.domain={fixture:'domain.json',sha256:digest(domainBytes),allRequiredFieldsAuthored:true,
    allAuthoredFieldsHaveProvenance:true,fields:[{pointer:'/id',source:'authored-policy',rationale:'Synthetic domain identity.',evidenceIds:[]}]};
  authored.labInputs.systems=[{fixture:'system.json',sha256:digest(systemBytes),allRequiredFieldsAuthored:true,
    allAuthoredFieldsHaveProvenance:true,fields:[{pointer:'/lifecycle/reportValue',source:'atlas-evidence',
      rationale:'Compare one synthetic source-backed value.',evidenceIds:['atlas-point-sample']}],id:'lab-system',bodyPrefix:'lab'}];
  const bundle=await captureCivilizationInputBundle(authored,labRoot,pins);
  const sidecar={version:CIVILIZATION_PRIMITIVE_BINDINGS_VERSION,transportSha256:bundle.transportSha256,
    bindings:[{target:{kind:'system',id:'lab-system',pointer:'/lifecycle/reportValue'},
      source:{evidenceId:'atlas-point-sample',pointer:'/reportedValue'},relation:'same-json-primitive'}]};
  return {labRoot,atlasRoot,pins,bundle,sidecar};
}

test('Civilization evidence rejects duplicate decoded keys before provenance use',async t=>{
  const root=await mkdtemp(join(tmpdir(),'atlas-civilization-evidence-unique-json-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  assert.equal(CIVILIZATION_EVIDENCE_VERIFICATION_VERSION,'atlas-civilization-evidence-verification-3');

  const validBytes=Buffer.from(JSON.stringify(payload));
  await writeFile(join(root,'evidence.json'),validBytes);
  const valid=await verifyCivilizationEvidenceArtifacts(envelope(digest(validBytes)),root);
  assert.equal(valid.evidenceBytesVerified,true,'the ordinary unique-key evidence payload remains accepted');

  const duplicateText=JSON.stringify(payload).replace(
    '"universeSeed":"CIV-EVIDENCE-FIXTURE"',
    '"universeSeed":"OTHER-SEED","\\u0075niverseSeed":"CIV-EVIDENCE-FIXTURE"',
  );
  const duplicateBytes=Buffer.from(duplicateText);
  await writeFile(join(root,'evidence.json'),duplicateBytes);
  const rejected=await verifyCivilizationEvidenceArtifacts(envelope(digest(duplicateBytes)),root);
  assert.equal(rejected.evidence[0].hashStatus,'matched','the exact ambiguous bytes still match their declaration');
  assert.equal(rejected.evidence[0].payloadStatus,'rejected');
  assert.ok(rejected.evidence[0].errors.some(error=>error.stage==='json'&&error.message==='duplicate JSON object key'));
  assert.equal(rejected.evidenceBytesVerified,false,'ambiguous evidence cannot be retained for JSON Pointer review');
});

test('Civilization field binding review compares retained fixture bytes with verified evidence bytes without provider claims',async t=>{
  const root=await mkdtemp(join(tmpdir(),'atlas-civilization-field-bindings-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const fixture=await bindingFixture(join(root,'match'),13,13);
  await writeFile(join(fixture.labRoot,'system.json'),JSON.stringify({schemaVersion:'civ-planet-stub-1',body:'source:planet',
    system:'lab-system',profile:'temperate',hosting:'habitable',lifecycle:{reportValue:999},partition:{},epochs:{}}));
  const matched=await reviewCivilizationFieldBindings(fixture.bundle,fixture.sidecar,{pins:fixture.pins,
    expectedTransportSha256:fixture.bundle.transportSha256,atlasRoot:fixture.atlasRoot});
  assert.equal(matched.bindings[0].status,'matched','the captured fixture value still matches even after its source file changes');
  assert.equal(matched.evidenceBytesVerified,true);
  assert.equal(matched.fieldProvenanceVerified,false);
  assert.equal(matched.completenessVerified,false);
  assert.equal(matched.providerReady,false,'a primitive match is diagnostic evidence, not provider readiness');
  assert.equal(Object.hasOwn(matched.bindings[0],'value'),false,'the report does not expose compared payload values');

  const staleSidecar={...fixture.sidecar,bindings:[{...fixture.sidecar.bindings[0],
    source:{evidenceId:'unknown-evidence',pointer:'/reportedValue'}}]};
  await assert.rejects(reviewCivilizationFieldBindings(fixture.bundle,staleSidecar,{pins:fixture.pins,
    expectedTransportSha256:fixture.bundle.transportSha256,atlasRoot:fixture.atlasRoot}),/exactly match an Atlas-evidence field/);

  await writeFile(join(fixture.atlasRoot,'evidence.json'),JSON.stringify({...payload,reportedValue:99}));
  const unhashedChange=await reviewCivilizationFieldBindings(fixture.bundle,fixture.sidecar,{pins:fixture.pins,
    expectedTransportSha256:fixture.bundle.transportSha256,atlasRoot:fixture.atlasRoot});
  assert.equal(unhashedChange.bindings[0].status,'source-unavailable','changed Atlas evidence is not trusted against the captured SHA-256');
  assert.equal(unhashedChange.evidenceBytesVerified,false);

  const mismatch=await bindingFixture(join(root,'mismatch'),13,14);
  const mismatched=await reviewCivilizationFieldBindings(mismatch.bundle,mismatch.sidecar,{pins:mismatch.pins,
    expectedTransportSha256:mismatch.bundle.transportSha256,atlasRoot:mismatch.atlasRoot});
  assert.equal(mismatched.bindings[0].status,'mismatched','validly hashed evidence with a different primitive is reported distinctly');
  assert.equal(mismatched.evidenceBytesVerified,true);
  assert.equal(mismatched.fieldProvenanceVerified,false);
  assert.equal(mismatched.providerReady,false);
});

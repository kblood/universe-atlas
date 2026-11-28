import { closeSync, existsSync, openSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareFaunaAuthoring } from './fauna-authoring.mjs';
import { prepareTreeAuthoring } from './tree-authoring.mjs';
import { prepareSpaceshipAuthoring } from './spaceship-authoring.mjs';
import { prepareSmallCraftAuthoring } from './small-craft-authoring.mjs';
import { prepareSmallCraftV2Authoring } from './small-craft-v2-authoring.mjs';
import { prepareSpaceshipServiceBayV2 } from './spaceship-service-bay-v2.mjs';
import { prepareSpaceshipServiceBayV2Review } from './spaceship-service-bay-v2-review.mjs';
import { prepareSpaceshipServiceBayV2Candidate004 } from './spaceship-service-bay-v2-candidate-004.mjs';
import { prepareSpaceshipServiceBayV2Candidate005 } from './spaceship-service-bay-v2-candidate-005.mjs';
import { prepareSpaceshipServiceBayV2Candidate006 } from './spaceship-service-bay-v2-candidate-006.mjs';
import { prepareSpaceshipServiceBayV2Review005 } from './spaceship-service-bay-v2-review-005.mjs';
import { prepareSpaceshipServiceBayV2Review006 } from './spaceship-service-bay-v2-review-006.mjs';
import { prepareSpaceshipServiceBayV2Review007 } from './spaceship-service-bay-v2-review-007.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const script = resolve(here, 'blender', 'asset_blender.py');
export const blenderExecutable = process.env.ASSETCTL_BLENDER || 'C:\\Program Files\\Blender Foundation\\Blender 5.1\\blender.exe';

function resultFrom(output) {
  const lines = output.split(/\r?\n/).filter((line) => line.startsWith('ASSETCTL_RESULT='));
  if (!lines.length) return null;
  return JSON.parse(lines.at(-1).slice('ASSETCTL_RESULT='.length));
}

export async function runBlenderOperation(operation, args = [], { timeout = 900000 } = {}) {
  let serviceBayLock;
  if (operation === 'fauna-template') args = (await prepareFaunaAuthoring(args)).args;
  if (operation === 'tree-family') args = (await prepareTreeAuthoring(args)).args;
  if (operation === 'spaceship-kit') args = (await prepareSpaceshipAuthoring(args)).args;
  if (operation === 'small-craft-kit') args = (await prepareSmallCraftAuthoring(args)).args;
  if (operation === 'small-craft-kit-v2') args = (await prepareSmallCraftV2Authoring(args)).args;
  if (operation === 'spaceship-service-bay-v2') {
    const prepared = await prepareSpaceshipServiceBayV2(args);
    args = prepared.args;
    serviceBayLock = prepared.lockPath;
  }
  if (operation === 'spaceship-service-bay-v2-review') {
    const prepared = await prepareSpaceshipServiceBayV2Review(args);
    args = prepared.args;
    serviceBayLock = prepared.lockPath;
  }
  if (operation === 'spaceship-service-bay-v2-candidate-004') {
    const prepared = await prepareSpaceshipServiceBayV2Candidate004(args);
    args = prepared.args;
    serviceBayLock = prepared.lockPath;
  }
  if (operation === 'spaceship-service-bay-v2-candidate-005') {
    const prepared = await prepareSpaceshipServiceBayV2Candidate005(args);
    args = prepared.args;
    serviceBayLock = prepared.lockPath;
  }
  if (operation === 'spaceship-service-bay-v2-candidate-006') {
    const prepared = await prepareSpaceshipServiceBayV2Candidate006(args);
    args = prepared.args;
    serviceBayLock = prepared.lockPath;
  }
  if (operation === 'spaceship-service-bay-v2-review-005') {
    const prepared = await prepareSpaceshipServiceBayV2Review005(args);
    args = prepared.args;
    serviceBayLock = prepared.lockPath;
  }
  if (operation === 'spaceship-service-bay-v2-review-006') {
    const prepared = await prepareSpaceshipServiceBayV2Review006(args);
    args = prepared.args;
    serviceBayLock = prepared.lockPath;
  }
  if (operation === 'spaceship-service-bay-v2-review-007') {
    const prepared = await prepareSpaceshipServiceBayV2Review007(args);
    args = prepared.args;
    serviceBayLock = prepared.lockPath;
  }
  if (!existsSync(blenderExecutable)) throw new Error(`Blender 5.1 was not found at ${blenderExecutable}. Set ASSETCTL_BLENDER to its executable.`);
  // Tree export tangent reductions must be serial: parallel reductions can
  // cross Blender's four-decimal rounding boundary between fresh processes.
  // Review uses a fixed eight CPU threads; geometry/export operations retain
  // their serial reductions. The review recipe independently fixes its seed.
  const deterministicArgs = ['spaceship-service-bay-v2-review', 'spaceship-service-bay-v2-review-005', 'spaceship-service-bay-v2-review-006', 'spaceship-service-bay-v2-review-007'].includes(operation) ? ['--threads', '8']
    : ['tree-family', 'fauna-template', 'spaceship-kit', 'spaceship-service-bay-v2', 'spaceship-service-bay-v2-candidate-004', 'spaceship-service-bay-v2-candidate-005', 'spaceship-service-bay-v2-candidate-006'].includes(operation) ? ['--threads', '1'] : [];
  const securityArgs = ['spaceship-service-bay-v2-review', 'spaceship-service-bay-v2-candidate-004', 'spaceship-service-bay-v2-candidate-005', 'spaceship-service-bay-v2-candidate-006', 'spaceship-service-bay-v2-review-005', 'spaceship-service-bay-v2-review-006', 'spaceship-service-bay-v2-review-007'].includes(operation) ? ['--disable-autoexec'] : [];
  const smallCraftArgs = ['small-craft-kit', 'small-craft-kit-v2'].includes(operation) ? ['--disable-autoexec', '--threads', '1'] : [];
  const commandArgs = ['--background', '--factory-startup', ...securityArgs, ...deterministicArgs, ...smallCraftArgs, '--python', script, '--', '--operation', operation, ...args];
  let lockDescriptor;
  if (serviceBayLock) {
    // Atomic exclusive lease: one v2 candidate process, including other CLI instances.
    lockDescriptor = openSync(serviceBayLock, 'wx');
    try { writeFileSync(lockDescriptor, JSON.stringify({ pid: process.pid, operation }) + '\n'); }
    catch (error) {
      try { closeSync(lockDescriptor); } catch {}
      try { unlinkSync(serviceBayLock); } catch {}
      throw error;
    }
  }
  let primaryError;
  try {
  return await new Promise((resolvePromise, reject) => {
    const child = spawn(blenderExecutable, commandArgs, { cwd: root, shell: false, windowsHide: true });
    let stdout = '';
    let stderr = '';
    const limit = 16 * 1024 * 1024;
    child.stdout.on('data', (chunk) => { stdout = (stdout + chunk).slice(-limit); });
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-limit); });
    const timer = setTimeout(() => child.kill(), timeout);
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      let payload = null;
      try { payload = resultFrom(`${stdout}\n${stderr}`); }
      catch (error) { reject(new Error(`Blender returned invalid machine output: ${error.message}`)); return; }
      if (code === 0 && payload?.ok) resolvePromise(payload);
      else reject(new Error(payload?.error || `Blender exited ${code}: ${(stderr || stdout).trim()}`));
    });
  });
  } catch (error) {
    primaryError = error;
    throw error;
  } finally {
    if (lockDescriptor !== undefined) {
      let cleanupError;
      try { closeSync(lockDescriptor); } catch (error) { cleanupError = error; }
      try { unlinkSync(serviceBayLock); } catch (error) { cleanupError ??= error; }
      if (cleanupError && !primaryError) throw cleanupError;
    }
  }
}

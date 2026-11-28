/** Bounded operational evidence only. No definitions, graphs or skins are retained. */
export const COMPOSER_WORKER_DIAGNOSTICS_VERSION = 'composer-worker-phases-1';
export const COMPOSER_WORKER_DIAGNOSTIC_LIMITS = Object.freeze({jobs: 32, stages: 16, keyCharacters: 512, errorCharacters: 512});
export type ComposerWorkerPhase = 'retry'|'startup'|'source'|'lod'|'built'|'worker-receipt'|'verified'|'main-receive'|'main-receipt'|'complete'|'failure'|'cancelled';
export interface ComposerWorkerProgress {
  key: string; jobId: number; phase: ComposerWorkerPhase;
  /** Main-provider clock since this job began, including startup and receipt verification. */
  elapsedMs: number;
  /** Separate worker clock since it received the job; never subtract across clock origins. */
  workerElapsedMs?: number;
  failedPhase?: ComposerWorkerPhase; error?: string;
  retry?: {failedFrame: number; currentFrame: number};
}
type Stage = Omit<ComposerWorkerProgress, 'key'|'jobId'|'error'|'retry'>;
type Job = {jobId: number; key: string; keyCharacters: number; keyTruncated: boolean; error?: string;
  retry?: {failedFrame: number; currentFrame: number}; stages: Stage[]; droppedStages: number};
const limits = COMPOSER_WORKER_DIAGNOSTIC_LIMITS;
// UTF-16 text plus conservative fixed object/number allowances. This is an
// allocation reservation, not a JS-engine heap measurement. Reserve it up front.
export const COMPOSER_WORKER_DIAGNOSTIC_RESERVE_BYTES = 256 + limits.jobs *
  (512 + (limits.keyCharacters + limits.errorCharacters) * 2 + limits.stages * 128);
function clipped(text: string, limit: number): string {
  if (text.length <= limit) return text;
  // Copy code units: sliced/concatenated strings may otherwise keep the entire
  // original (possibly definition-sized) source key alive in the JS engine.
  let prefixEnd = Math.floor(limit / 2), suffixStart = text.length - Math.floor((limit - 1) / 2);
  const prefixLast = text.charCodeAt(prefixEnd - 1), prefixNext = text.charCodeAt(prefixEnd);
  if (prefixLast >= 0xd800 && prefixLast <= 0xdbff && prefixNext >= 0xdc00 && prefixNext <= 0xdfff) prefixEnd--;
  const suffixFirst = text.charCodeAt(suffixStart), suffixPrevious = text.charCodeAt(suffixStart - 1);
  if (suffixFirst >= 0xdc00 && suffixFirst <= 0xdfff && suffixPrevious >= 0xd800 && suffixPrevious <= 0xdbff) suffixStart++;
  const codes = new Uint16Array(prefixEnd + 1 + text.length - suffixStart);
  for (let i = 0; i < prefixEnd; i++) codes[i] = text.charCodeAt(i);
  codes[prefixEnd] = 0x2026;
  for (let i = suffixStart; i < text.length; i++) codes[prefixEnd + 1 + i - suffixStart] = text.charCodeAt(i);
  return String.fromCharCode(...codes);
}
export class ComposerWorkerDiagnostics {
  private readonly jobs: Job[] = [];
  private disposed = false;
  private droppedJobs = 0;
  readonly record = (event: ComposerWorkerProgress): void => {
    if (this.disposed) return;
    let job = this.jobs.find(row => row.jobId === event.jobId);
    if (!job) {
      if (this.jobs.length === limits.jobs) {this.jobs.shift(); this.droppedJobs++;}
      job = {jobId: event.jobId, key: clipped(event.key, limits.keyCharacters), keyCharacters: event.key.length,
        keyTruncated: event.key.length > limits.keyCharacters, stages: [], droppedStages: 0};
      this.jobs.push(job);
    }
    if (event.error !== undefined) job.error = clipped(event.error, limits.errorCharacters);
    if (event.retry) job.retry = {failedFrame: event.retry.failedFrame, currentFrame: event.retry.currentFrame};
    const stage: Stage = {phase: event.phase, elapsedMs: event.elapsedMs,
      ...(event.workerElapsedMs === undefined ? {} : {workerElapsedMs: event.workerElapsedMs}),
      ...(event.failedPhase === undefined ? {} : {failedPhase: event.failedPhase})};
    if (job.stages.length === limits.stages) {
      job.droppedStages++;
      // Keep the initial phase and the latest/terminal observation on overflow.
      job.stages.splice(1, 1);
    }
    job.stages.push(stage);
  };
  get reservedBytes(): number {return this.disposed ? 0 : COMPOSER_WORKER_DIAGNOSTIC_RESERVE_BYTES;}
  snapshot() {
    const textBytes = this.jobs.reduce((n, j) => n + (j.key.length + (j.error?.length ?? 0)) * 2, 0);
    const stages = this.jobs.reduce((n, j) => n + j.stages.length, 0);
    return {version: COMPOSER_WORKER_DIAGNOSTICS_VERSION, limits, reservedBytes: this.reservedBytes,
      retainedTextBytes: textBytes, retainedJobs: this.jobs.length, retainedStages: stages,
      retainedFieldEstimateBytes: this.disposed ? 0 : 256 + textBytes + this.jobs.length * 512 + stages * 128,
      accounting: 'UTF-16 text and conservative record allowances; not measured JS heap', droppedJobs: this.droppedJobs,
      jobs: this.jobs.map(j => ({...j, ...(j.retry ? {retry: {...j.retry}} : {}), stages: j.stages.map(s => ({...s}))}))};
  }
  dispose(): void {this.jobs.length = 0; this.disposed = true;}
}

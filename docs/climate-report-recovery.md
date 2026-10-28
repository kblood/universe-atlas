# Climate Calibration report recovery

The report generator writes a complete candidate into a
`.climate-calibration-stage-*` directory before it promotes any report files.
Promotion uses `.climate-report-commit.lock` to serialize writers. The lock
contains the committing process ID and a unique token. A normal promotion
failure rolls back; when rollback cannot finish, the command reports the stage
directory and preserves its recovery files.
The selected output path must be an ordinary directory. If its final path is a
file link or directory link, generation stops before creating a stage or
writing report files through that link.
The stage's `.previous` backup path must be an actual directory. If that path is
already a file or directory link, the commit stops before moving prior output;
inspect the stage contents and retain the output before removing or replacing
the unexpected path.

A machine shutdown or forced process termination during promotion can leave a
lock and a mixed set of output files. The next report run fails closed when it
finds that lock. Do not remove it or rerun the generator until you have checked
the current output.

## Check the report output

Run the read-only verifier against the report directory:

```powershell
node scripts/verify-climate-report-artifacts.mjs test-results/climate-calibration
```

Pass another directory if the report was written elsewhere. A successful check
means `artifact-manifest.json`, `report.json`, `report.txt`, the contact sheet
and every PNG listed by that report agree byte-for-byte as one internally
consistent artifact set. Manifest and commit filenames use an ASCII naming
contract and must remain unique without regard to case, so output destinations
stay unambiguous on Windows and case-sensitive filesystems. The committer
rejects case-only aliases before it acquires the lock or moves any files. The
verifier does not prove that a producer emitted every scientifically expected
image, and it does not rerun or validate the climate science.

If the lock exists, inspect its PID and command line before taking any action:

```powershell
$lockOwner = Get-Content -LiteralPath test-results/climate-calibration/.climate-report-commit.lock
$ownerPid = [int]($lockOwner -split ':', 2)[0]
Get-CimInstance Win32_Process -Filter "ProcessId = $ownerPid" |
  Select-Object ProcessId, CommandLine
```

If that process is still running, leave the lock and output alone and let the
commit finish. Confirm it has exited before considering removal: the PID can
refer to a different process after reuse.

The committer removes a lock only when its exact PID/token contents still
match. If a recovery action replaced the lock during promotion, the completed
writer leaves the replacement in place. Treat it as recovery metadata: verify
the output and inspect the replacement owner before removing it.

## If verification fails

Copy the entire output directory, including the lock and every
`.climate-calibration-stage-*` folder, before attempting manual recovery. A
stage's `.previous` directory may hold prior output files moved aside during
promotion. The output and backups can contain different parts of two
generations; do not delete, rename or overwrite them based only on timestamps.
Keep the lock in place and reconcile a complete generation using the recorded
artifact hashes. After recovery, run the verifier on the restored output before
removing any stale lock or generating another report.

An abandoned stage without a commit lock can come from a forced termination
during report generation. It does not mean the output is incomplete because
promotion starts only after all candidate files and the artifact manifest are
written. Still check the report output before removing abandoned staging data;
do not infer that a stage is abandoned from its age alone.

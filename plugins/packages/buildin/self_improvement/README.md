# Reclusive Self-Improvement

Independent ToolPkg, not tied to Characters, Coding Suite, or Memory Base.

The ledger lives in `self_improvement.sqlite` in the package space data
directory. Lessons, gate events, failure signatures, pending applications,
eval cases, and eval runs are separate object collections.

Defaults are observe-first: the master switch is off, blocking is off,
reflection is off, self-tuning is off, and scheduled evals are off. Turning
the master switch on enables capture and prompt or tool gate observation.
Blocking additionally requires the global blocking setting and a lesson or
global block mode. Gate-exempt lesson and package-disable tools are never
blocked by this package.

RSI changes are data only: candidate refinement revisions, bounded threshold
adjustments, evidence, metrics, and rollback records. This package never
modifies code, permissions, or safety settings.

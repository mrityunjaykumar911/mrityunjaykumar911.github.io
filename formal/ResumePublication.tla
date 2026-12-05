-------------------------- MODULE ResumePublication --------------------------
EXTENDS TLC

VARIABLES mode, request, content, robots, tests, build, deployment, overlay

\* overlay: whether the git-ignored src/data/resume.local.yaml exists. The
\* environment decides this, not the site, so it is chosen in Init and never
\* constrained: a developer machine has one, CI does not.
vars == <<mode, request, content, robots, tests, build, deployment, overlay>>

TypeOK ==
  /\ mode \in {"dev", "prod"}
  /\ request \in {"root", "detail", "preview"}
  /\ content \in {"base", "publicDetail", "localDetail"}
  /\ robots \in {"index", "noindex"}
  /\ tests \in {"pending", "passed", "failed"}
  /\ build \in {"absent", "ready"}
  /\ deployment \in {"absent", "live"}
  /\ overlay \in BOOLEAN

Init ==
  /\ mode = "dev"
  /\ request = "root"
  /\ content = "base"
  /\ robots = "index"
  /\ tests = "pending"
  /\ build = "absent"
  /\ deployment = "absent"
  /\ overlay \in BOOLEAN

OpenRoot ==
  /\ request' = "root"
  /\ content' = "base"
  /\ robots' = "index"
  /\ UNCHANGED <<overlay, mode, tests, build, deployment>>

OpenDetail ==
  /\ request' = "detail"
  /\ content' = "publicDetail"
  /\ robots' = "index"
  /\ UNCHANGED <<overlay, mode, tests, build, deployment>>

\* The overlay guard, mirroring src/data/resume.ts:
\*   const overlay = import.meta.env.DEV && localOverlay ? localOverlay : publicOverlay;
\* The model cannot prove the code has this guard. scripts/check-local-overlay.mjs
\* is the executable refinement: a production build with a canary overlay must
\* not leak it, and the same build with `import.meta.env.DEV &&` deleted must.
OverlayGuard(m) == m = "dev"

OpenPreview ==
  /\ request' = "preview"
  /\ content' = IF OverlayGuard(mode) /\ overlay THEN "localDetail" ELSE "publicDetail"
  /\ robots' = "noindex"
  /\ UNCHANGED <<overlay, mode, tests, build, deployment>>

EnterProduction ==
  /\ mode' = "prod"
  /\ request' = "root"
  /\ content' = "base"
  /\ robots' = "index"
  /\ UNCHANGED <<overlay, tests, build, deployment>>

ReturnToDevelopment ==
  /\ mode' = "dev"
  /\ request' = "root"
  /\ content' = "base"
  /\ robots' = "index"
  /\ UNCHANGED <<overlay, tests, build, deployment>>

PassTests ==
  /\ tests' = "passed"
  /\ UNCHANGED <<overlay, mode, request, content, robots, build, deployment>>

FailTests ==
  /\ tests' = "failed"
  /\ build' = "absent"
  /\ deployment' = "absent"
  /\ UNCHANGED <<overlay, mode, request, content, robots>>

BuildSite ==
  /\ tests = "passed"
  /\ build' = "ready"
  /\ UNCHANGED <<overlay, mode, request, content, robots, tests, deployment>>

DeploySite ==
  /\ tests = "passed"
  /\ build = "ready"
  /\ deployment' = "live"
  /\ UNCHANGED <<overlay, mode, request, content, robots, tests, build>>

SafeNext ==
  \/ OpenRoot
  \/ OpenDetail
  \/ OpenPreview
  \/ EnterProduction
  \/ ReturnToDevelopment
  \/ PassTests
  \/ FailTests
  \/ BuildSite
  \/ DeploySite

SafeSpec == Init /\ [][SafeNext]_vars

NoPrivateInProduction == mode = "prod" => content # "localDetail"
CanonicalRoutesAreIndexable == request \in {"root", "detail"} => robots = "index"
PreviewIsNoIndex == request = "preview" => robots = "noindex"
BuildRequiresValidation == build = "ready" => tests = "passed"
DeployRequiresValidatedBuild ==
  deployment = "live" => (tests = "passed" /\ build = "ready")

Safety ==
  /\ TypeOK
  /\ NoPrivateInProduction
  /\ CanonicalRoutesAreIndexable
  /\ PreviewIsNoIndex
  /\ BuildRequiresValidation
  /\ DeployRequiresValidatedBuild

\* Mutant: the one-token fault `import.meta.env.DEV &&` deleted. Unlike a
\* mutant that writes localDetail directly, this is a realistic code change,
\* and the executable refinement check applies the same edit to resume.ts.
UnguardedPreview ==
  /\ request' = "preview"
  /\ content' = IF overlay THEN "localDetail" ELSE "publicDetail"
  /\ robots' = "noindex"
  /\ UNCHANGED <<overlay, mode, tests, build, deployment>>

IndexPreview ==
  /\ request' = "preview"
  /\ content' = "publicDetail"
  /\ robots' = "index"
  /\ UNCHANGED <<overlay, mode, tests, build, deployment>>

DeployWithoutValidation ==
  /\ deployment' = "live"
  /\ UNCHANGED <<overlay, mode, request, content, robots, tests, build>>

PrivateLeakSpec == Init /\ [][SafeNext \/ UnguardedPreview]_vars
IndexedPreviewSpec == Init /\ [][SafeNext \/ IndexPreview]_vars
UncheckedDeploySpec == Init /\ [][SafeNext \/ DeployWithoutValidation]_vars

=============================================================================

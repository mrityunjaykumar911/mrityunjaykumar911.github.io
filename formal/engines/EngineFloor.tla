---------------------------- MODULE EngineFloor ----------------------------
(***************************************************************************)
(* Does the page keep its layout on the oldest engine we serve, across     *)
(* every toolchain upgrade?                                                *)
(*                                                                         *)
(* A test can only check today's build. The failure this models came from *)
(* the build, not the source: the source said max-width, the minifier      *)
(* (targeting Vite's default) shipped width<=, and a 2022 TV (Chromium 87) *)
(* dropped every such media block. The same minifier also deletes a        *)
(* fallback declaration once its target supports the declaration that     *)
(* overrides it. Both rewrites depend on the bundler's default target,    *)
(* which moves on every upgrade. So the property quantifies over the       *)
(* defaults the toolchain may adopt, and holds only if the target is       *)
(* pinned to the floor.                                                    *)
(*                                                                         *)
(* Uses is not written by hand: scripts/gen-engine-floor-tla.mjs extracts  *)
(* it from src/ with the same scanner that checks dist/ bytes.             *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS
  Floor,      \* Chromium majors the site must lay out correctly on
  Since,      \* [Feature -> Nat]: first Chromium major that parses the feature
  Uses,       \* source usage classes: [f: Feature, ctx: {"essential","exempt"}, guard: Guards]
  Modernize,  \* [SourceForm -> NewerForm]: rewrites a minifier applies when its target allows
  Pinned,     \* TRUE iff the build pins its CSS target to the floor
  Defaults    \* Chromium majors the toolchain's default CSS target may move to

\* "shim": a runtime polyfill that ships with every page (src/scripts/flex-gap-shim.js). Unlike a
\* fallback declaration, no minifier target can elide it, so Rewrite leaves it unchanged.
Guards == {"none", "fallback", "supports", "shim"}

ASSUME /\ Floor # {} /\ Floor \subseteq Nat /\ Defaults \subseteq Nat
       /\ Pinned \in BOOLEAN
       /\ \A u \in Uses : u.f \in DOMAIN Since /\ u.ctx \in {"essential", "exempt"} /\ u.guard \in Guards
       /\ \A f \in DOMAIN Modernize : f \in DOMAIN Since /\ Modernize[f] \in DOMAIN Since

FloorMin == CHOOSE m \in Floor : \A e \in Floor : m <= e

VARIABLES default, phase, shipped, engine
vars == <<default, phase, shipped, engine>>

Target == IF Pinned THEN FloorMin ELSE default

(* What the minifier emits for one source use at target t. *)
Rewrite(u, t) ==
  LET f2 == IF u.f \in DOMAIN Modernize /\ Since[Modernize[u.f]] <= t
              THEN Modernize[u.f] ELSE u.f
      \* fallback elision: once t parses the overriding declaration, the fallback is "dead code"
      g2 == IF u.guard = "fallback" /\ Since[f2] <= t THEN "none" ELSE u.guard
  IN [f |-> f2, ctx |-> u.ctx, guard |-> g2]

TypeOK ==
  /\ default \in Defaults
  /\ phase \in {"source", "built", "loaded"}
  /\ engine \in Floor \cup {0}

Init == /\ default \in Defaults
        /\ phase = "source" /\ shipped = {} /\ engine = 0

(* A toolchain upgrade may move the default target anywhere in Defaults; the
   next release must be rebuilt. *)
Upgrade == /\ default' \in Defaults
           /\ phase' = "source" /\ shipped' = {} /\ engine' = 0

Build == /\ phase = "source"
         /\ shipped' = { Rewrite(u, Target) : u \in Uses }
         /\ phase' = "built"
         /\ UNCHANGED <<default, engine>>

Load(e) == /\ phase \in {"built", "loaded"}
           /\ engine' = e /\ phase' = "loaded"
           /\ UNCHANGED <<default, shipped>>

Next == Upgrade \/ Build \/ \E e \in Floor : Load(e)
Spec == Init /\ [][Next]_vars

(* Layout declarations an engine drops with nothing left in their place. *)
Lost(e) == { s \in shipped : s.ctx = "essential" /\ s.guard = "none" /\ Since[s.f] > e }

NoLayoutLoss == phase = "loaded" => Lost(engine) = {}

(* Reachability witness: must be violated, or NoLayoutLoss holds vacuously. *)
NeverLoads == phase # "loaded"
=============================================================================

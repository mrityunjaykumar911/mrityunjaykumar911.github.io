------------------------------ MODULE PageLoad ------------------------------
(***************************************************************************)
(* The page-load reveal machine that every HTML page runs (src/lib/reveal.ts *)
(* plus the view-transition arrival flag set in Base.astro).                *)
(*                                                                         *)
(* Each reveal target is hidden before first paint, then shown exactly    *)
(* once, either ANIMATED (an IntersectionObserver callback) or INSTANT     *)
(* (on view-transition arrival, or because it was scrolled past unseen).   *)
(*                                                                         *)
(* Hypotheses (H1-H4) are the claims this spec makes about the shipped    *)
(* pages. tests/e2e/page-load-model.spec.ts records an event trace from    *)
(* every built HTML page and asks TLC whether each trace is a behavior of  *)
(* this spec, so a page that violates a hypothesis yields a trace TLC      *)
(* cannot extend (reported as a deadlock at the offending event).          *)
(*                                                                         *)
(*   H1  Nothing is left hidden: when events drain (Settle), no target in  *)
(*       or above the viewport is still hidden.                            *)
(*   H2  Arrival does not replay: after a view-transition arrival, a       *)
(*       target on screen at first render (pagereveal) is shown instantly, *)
(*       never animated.                                                   *)
(*   H3  No forced layout on a normal load: the reveal script reads no     *)
(*       target geometry until the reader scrolls (the PR #32 fix).        *)
(*   H4  Reveals are monotone and once-only: a shown target never hides    *)
(*       again and is never revealed twice.                                *)
(*                                                                         *)
(* NOT modeled: animation timing, stagger delays, IntersectionObserver     *)
(* thresholds. Layout can move targets without a scroll (fonts, images,   *)
(* diagrams), so an observer reveal is allowed for any hidden, observed    *)
(* target; the spec does not claim the observer is precise, only that it   *)
(* never re-animates an arrival target and never runs twice.               *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS
    Targets,   \* the reveal targets on the page, in document order
    Arrived,   \* TRUE when the page was reached through a view transition
    Enabled    \* FALSE when the script opts out (reduced motion, no IntersectionObserver)

VARIABLES
    region,    \* where each target's box is: above, in, below the viewport, or none (zero-size box)
    state,     \* hidden, animated, or instant
    phase,     \* ready (DOMContentLoaded ran), scrolled (the reader has scrolled), settled
    rendered,  \* first render (pagereveal) has happened
    initIn     \* targets on screen at first render

vars == <<region, state, phase, rendered, initIn>>

Regions == {"above", "in", "below", "none"}
States  == {"hidden", "animated", "instant"}
Phases  == {"ready", "scrolled", "settled"}

TypeOK ==
    /\ region \in [Targets -> Regions]
    /\ state  \in [Targets -> States]
    /\ phase  \in Phases
    /\ rendered \in BOOLEAN
    /\ initIn \subseteq Targets

Hidden(t) == state[t] = "hidden"
Live == phase \in {"ready", "scrolled"}

\* Arrival targets are shown by the transition's snapshot and never animated.
ArrivalShown(t) == Arrived /\ rendered /\ t \in initIn

Init(r) ==
    /\ region = r
    /\ initIn = {}
    /\ rendered = FALSE
    /\ state  = [t \in Targets |-> IF Enabled THEN "hidden" ELSE "instant"]
    /\ phase  = "ready"

\* H3: a geometry read of a target is legal only on transition arrival (to find
\* what is on screen) or after the reader has scrolled (to find what was
\* scrolled past). A read is a stutter step: it changes no state.
ReadAllowed == Enabled /\ (Arrived \/ phase = "scrolled")
Read == Live /\ ReadAllowed /\ UNCHANGED vars

\* First render (the pagereveal event). On a view-transition arrival this is
\* the moment the transition snapshot is taken, so what is on screen now is
\* what the reader already sees.
FirstRender(r) ==
    /\ Live /\ ~rendered
    /\ rendered' = TRUE
    /\ region' = r
    /\ initIn' = {t \in Targets : r[t] = "in"}
    /\ UNCHANGED <<state, phase>>

\* H2: on arrival, what is on screen is shown at once, without animation.
ArrivalReveal(t) ==
    /\ Live /\ Enabled /\ ArrivalShown(t) /\ Hidden(t)
    /\ state' = [state EXCEPT ![t] = "instant"]
    /\ UNCHANGED <<region, phase, rendered, initIn>>

\* The observer animates a hidden target once; never an arrival target (H2),
\* and on an arrival nothing animates before the transition's first render.
ObserverReveal(t) ==
    /\ Live /\ Enabled /\ Hidden(t) /\ ~ArrivalShown(t)
    /\ (Arrived => rendered)
    /\ state' = [state EXCEPT ![t] = "animated"]
    /\ UNCHANGED <<region, phase, rendered, initIn>>

\* After a scroll, a target scrolled past unseen is shown at once. The script
\* tests box.bottom > 0, so a zero-size box ("none") counts as scrolled past.
PastReveal(t) ==
    /\ phase = "scrolled" /\ Enabled /\ Hidden(t)
    /\ region[t] \in {"above", "none"}
    /\ state' = [state EXCEPT ![t] = "instant"]
    /\ UNCHANGED <<region, phase, rendered, initIn>>

Scroll(r) ==
    /\ Live
    /\ region' = r
    /\ phase' = "scrolled"
    /\ UNCHANGED <<state, rendered, initIn>>

\* H1: events have drained, and nothing visible or scrolled past is hidden.
Quiet(r) == \A t \in Targets : r[t] \in {"in", "above"} => ~Hidden(t)

Settle(r) ==
    /\ Live /\ Quiet(r)
    /\ region' = r
    /\ phase' = "settled"
    /\ UNCHANGED <<state, rendered, initIn>>

\* Settled is the end of a page load. It is an explicit stutter, so TLC keeps
\* deadlock checking ON: any other state with no successor is a real deadlock.
Done == phase = "settled" /\ UNCHANGED vars

Next ==
    \/ Done
    \/ Read
    \/ \E t \in Targets : ArrivalReveal(t) \/ ObserverReveal(t) \/ PastReveal(t)
    \/ \E r \in [Targets -> Regions] : FirstRender(r) \/ Scroll(r) \/ Settle(r)

\* Design-level model: any starting layout at the top of a page.
InitAny == \E r \in [Targets -> {"in", "below", "none"}] : Init(r)
Spec == InitAny /\ [][Next]_vars

-----------------------------------------------------------------------------
\* Invariants and properties checked on the design model (formal/page/*.cfg).

NoReanimation == \A t \in Targets : ArrivalShown(t) => state[t] # "animated"     \* H2
SettledIsQuiet == phase = "settled" => Quiet(region)                               \* H1
Monotone == [][\A t \in Targets : ~Hidden(t) => state'[t] = state[t]]_vars         \* H4

\* Reachability witness: the design model must be able to settle. The
\* "reach" config expects this to be VIOLATED, proving Settle is not vacuous.
NeverSettles == phase # "settled"
=============================================================================

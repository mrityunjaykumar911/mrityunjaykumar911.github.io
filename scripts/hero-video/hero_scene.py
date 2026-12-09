"""Hero video for mrityunjaykumar911.github.io — rendered with Manim.

Two cinematic phases visualising real results from GitHub Actions
run #47883697700 (PR #47, commit 582f440):

  1. Browser tests — 102 dots in diagonal wave, progress bar, counters
  2. Formal proof  — state-space graph, light traces, rings, spec names

No code and no pipeline strip: the homepage shows the outcome of the checks,
not source to read, and the strip only repeated what the shots already say.

Fonts: JetBrains Mono (the site's code font).
Palette: --tagline-from #2997ff, --tagline-to #5ac8fa, --night-ink #f5f5f7,
         --night-soft #a1a1a6, --night #000.

Usage (inside the Manim container):
    manim render -qh --fps 30 --media_dir /tmp/hero-out hero_scene.py HeroVideo
"""

from __future__ import annotations

from manim import *
import numpy as np

# ── Site palette ──────────────────────────────────────────────────────
NIGHT   = "#000000"
INK     = "#f5f5f7"
SOFT    = "#a1a1a6"
ACCENT  = "#2997ff"
CYAN    = "#5ac8fa"
AMBER   = "#d29922"

FONT = "JetBrains Mono"

# ── Opacity levels ───────────────────────────────────────────────────
O_TEXT   = 0.82
O_HEAD   = 0.95
O_DIM    = 0.18
O_BRIGHT = 0.95
O_GLOW   = 0.60
O_NUM    = 0.45
O_BG     = 0.06


def _ln(text, color=ACCENT, size=18, opacity=O_TEXT):
    return Text(text, font=FONT, font_size=size, color=color,
                fill_opacity=opacity)


def _lerp_hex(c1, c2, t):
    r1, g1, b1 = int(c1[1:3], 16), int(c1[3:5], 16), int(c1[5:7], 16)
    r2, g2, b2 = int(c2[1:3], 16), int(c2[3:5], 16), int(c2[5:7], 16)
    return "#{:02x}{:02x}{:02x}".format(
        int(r1 + (r2 - r1) * t), int(g1 + (g2 - g1) * t),
        int(b1 + (b2 - b1) * t))


## _glow removed — flagged by slop detector rule 11 (hero-glow)


class HeroVideo(Scene):
    """About 9.5-second hero background: browser tests, then the TLA+ proof."""

    def construct(self):
        self.camera.background_color = NIGHT

        # ── persistent background dot grid ──
        bg = VGroup()
        for gx in np.arange(-6.5, 7.0, 0.8):
            for gy in np.arange(-3.5, 4.0, 0.8):
                bg.add(Dot(point=[gx, gy, 0], radius=0.012,
                           color=ACCENT, fill_opacity=O_BG, stroke_width=0))
        self.add(bg)

        self._phase_tests()         # 0.0 s – 4.7 s
        self._phase_verification()  # 4.7 s – 9.0 s

    # ── Phase 1: Browser tests (4.7 s) ──────────────────────────────

    def _phase_tests(self):
        TOTAL = 102
        COLS, ROWS = 17, 6

        header = _ln("102 Chromium tests", CYAN, 22, O_HEAD)
        header.to_edge(UP, buff=1.0)

        GAP = 0.30
        dots = VGroup()
        for r in range(ROWS):
            for c in range(COLS):
                x = (c - (COLS - 1) / 2) * GAP
                y = ((ROWS - 1) / 2 - r) * GAP
                t = (r * COLS + c) / (TOTAL - 1)
                dot = Dot(point=np.array([x, y, 0]),
                          radius=0.070,
                          color=_lerp_hex(ACCENT, CYAN, t),
                          fill_opacity=O_DIM, stroke_width=0)
                dots.add(dot)

        dots.move_to(LEFT * 1.5 + DOWN * 0.1)

        # row separators
        separators = VGroup()
        for r in range(1, ROWS):
            y = dots[r * COLS].get_center()[1] + GAP / 2
            separators.add(Line(
                dots[0].get_center()[0] * RIGHT + y * UP,
                dots[COLS - 1].get_center()[0] * RIGHT + y * UP,
                stroke_color=SOFT, stroke_opacity=0.08, stroke_width=0.5,
            ))

        # progress bar
        bar_w = dots.width
        bar_bg = Rectangle(width=bar_w, height=0.06,
                           fill_color=SOFT, fill_opacity=0.10,
                           stroke_width=0)
        bar_bg.next_to(dots, DOWN, buff=0.25)
        bar_fill = Rectangle(width=0.01, height=0.06,
                             fill_color=CYAN, fill_opacity=O_GLOW,
                             stroke_width=0)
        bar_fill.align_to(bar_bg, LEFT).align_to(bar_bg, DOWN)

        # counter + labels
        tracker = ValueTracker(0)
        counter = Integer(0, font_size=68, color=CYAN)
        counter.set_fill(opacity=O_BRIGHT)
        counter.add_updater(lambda m: m.set_value(int(tracker.get_value())))
        counter.next_to(dots, RIGHT, buff=0.7)

        label = _ln("passed", SOFT, 17, O_TEXT)
        label.add_updater(lambda m: m.next_to(counter, DOWN, buff=0.12))
        time_lbl = _ln("4.5 m", SOFT, 14, O_NUM)
        time_lbl.add_updater(lambda m: m.next_to(label, DOWN, buff=0.07))
        fail_lbl = _ln("0 failed", SOFT, 13, O_NUM)
        fail_lbl.add_updater(lambda m: m.next_to(time_lbl, DOWN, buff=0.15))

        def update_bar(m):
            pct = tracker.get_value() / TOTAL
            m.stretch_to_fit_width(max(0.01, bar_w * pct))
            m.align_to(bar_bg, LEFT)
        bar_fill.add_updater(update_bar)

        # ── animate ──
        self.play(
            Write(header, run_time=0.4),
        )

        self.play(
            LaggedStart(
                *[GrowFromCenter(d, run_time=0.12) for d in dots],
                lag_ratio=0.004),
            FadeIn(separators, run_time=0.5),
            FadeIn(bar_bg, run_time=0.4),
            run_time=0.6,
        )
        self.add(counter, label, time_lbl, fail_lbl, bar_fill)

        sorted_idx = sorted(range(len(dots)),
                            key=lambda i: (dots[i].get_center()[0]
                                           - dots[i].get_center()[1]))
        self.play(
            LaggedStart(*[dots[i].animate.set_fill(opacity=O_BRIGHT)
                          for i in sorted_idx], lag_ratio=0.01),
            tracker.animate(rate_func=smooth).set_value(TOTAL),
            run_time=2.4,
        )

        self.play(*[d.animate.set_fill(opacity=O_GLOW) for d in dots],
                  run_time=0.25)
        self.play(*[d.animate.set_fill(opacity=O_TEXT) for d in dots],
                  run_time=0.25)

        self.wait(0.15)
        for m in [counter, label, time_lbl, fail_lbl, bar_fill]:
            m.clear_updaters()
        all_phase = VGroup(header, dots, counter,
                           label, time_lbl, fail_lbl, separators,
                           bar_bg, bar_fill)
        self.play(FadeOut(all_phase, shift=UP * 0.2), run_time=0.4)

    # ── Phase 2: Formal verification (4.3 s) ─────────────────────────

    def _phase_verification(self):
        header = _ln("TLA+ formal verification", CYAN, 22, O_HEAD)
        header.to_edge(UP, buff=1.0)

        # ── spec filenames (faint, left side) ──
        spec_names = ["PageLoad", "Disclosure", "ReleaseGate",
                      "ResumePublication", "VisualVariant", "FlexFacets"]
        specs = VGroup()
        for name in spec_names:
            specs.add(_ln(f"{name}.tla", SOFT, 9, O_BG * 3))
        specs.arrange(DOWN, aligned_edge=LEFT, buff=0.04)
        specs.to_edge(LEFT, buff=0.5).shift(DOWN * 0.3)

        # ── state-space graph ──
        V = list(range(16))
        E = [
            (0, 1), (0, 2), (0, 3),
            (1, 4), (1, 5), (2, 6), (2, 7), (3, 8), (3, 9),
            (4, 10), (5, 10), (6, 11), (7, 12),
            (8, 13), (9, 13), (10, 14), (11, 14),
            (12, 15), (13, 15), (14, 15),
        ]
        layout = {
            0:  [ 0.0,  2.4, 0],  1:  [-2.5,  1.2, 0],
            2:  [ 0.0,  1.2, 0],  3:  [ 2.5,  1.2, 0],
            4:  [-3.2,  0.0, 0],  5:  [-1.6,  0.0, 0],
            6:  [-0.5,  0.0, 0],  7:  [ 0.5,  0.0, 0],
            8:  [ 1.6,  0.0, 0],  9:  [ 3.2,  0.0, 0],
            10: [-2.2, -1.2, 0],  11: [-0.8, -1.2, 0],
            12: [ 0.8, -1.2, 0],  13: [ 2.2, -1.2, 0],
            14: [-0.8, -2.4, 0],  15: [ 0.8, -2.4, 0],
        }

        graph = Graph(V, E, layout=layout,
                      vertex_config={"fill_color": ACCENT,
                                     "fill_opacity": O_DIM,
                                     "radius": 0.14, "stroke_width": 0},
                      edge_config={"stroke_color": SOFT,
                                   "stroke_opacity": O_DIM,
                                   "stroke_width": 2})
        graph.scale(0.88)
        graph.move_to(DOWN * 0.05)

        # node labels
        node_labels = VGroup()
        for v_id in V:
            lbl = _ln(f"S{v_id}", SOFT, 8, O_BG * 3)
            lbl.move_to(graph.vertices[v_id]).shift(DOWN * 0.22)
            node_labels.add(lbl)

        # state counter + stats
        st = ValueTracker(0)
        state_num = Integer(0, font_size=46, color=CYAN)
        state_num.set_fill(opacity=O_BRIGHT)
        state_num.add_updater(lambda m: m.set_value(int(st.get_value())))

        state_lbl = _ln("states explored", SOFT, 13, O_NUM)
        state_grp = VGroup(state_num, state_lbl).arrange(DOWN, buff=0.10)
        state_grp.to_edge(RIGHT, buff=1.5).shift(DOWN * 0.3)
        state_lbl.add_updater(
            lambda m: m.next_to(state_num, DOWN, buff=0.10))

        edge_lbl = _ln("20 transitions", SOFT, 11, O_NUM * 0.7)
        edge_lbl.next_to(state_lbl, DOWN, buff=0.22)
        edge_lbl.add_updater(
            lambda m: m.next_to(state_lbl, DOWN, buff=0.22))

        dead_lbl = _ln("0 deadlocks", SOFT, 11, O_NUM * 0.7)
        dead_lbl.next_to(edge_lbl, DOWN, buff=0.06)
        dead_lbl.add_updater(
            lambda m: m.next_to(edge_lbl, DOWN, buff=0.06))

        model_lbl = _ln("6 models, 11 specs", SOFT, 11, O_NUM * 0.7)
        model_lbl.next_to(dead_lbl, DOWN, buff=0.06)
        model_lbl.add_updater(
            lambda m: m.next_to(dead_lbl, DOWN, buff=0.06))

        # ── animate ──
        self.play(
            Write(header, run_time=0.3),
        )
        self.play(
            Create(graph),
            FadeIn(node_labels, run_time=0.8),
            FadeIn(specs, run_time=0.8),
            run_time=1.0,
        )
        self.add(state_num, state_lbl, edge_lbl, dead_lbl, model_lbl)

        # explore in waves with light traces + expanding rings
        waves = [
            ([0],               60),
            ([1, 2, 3],         260),
            ([4, 5, 6, 7, 8, 9], 25480),
            ([10, 11, 12, 13],  38843),
            ([14, 15],          39103),
        ]

        for nodes, target in waves:
            v_anims = [graph.vertices[v].animate.set_fill(opacity=O_BRIGHT)
                       for v in nodes]
            e_anims = []
            for (u, v) in E:
                if v in nodes:
                    e_anims.append(graph.edges[(u, v)].animate.set_stroke(
                        color=CYAN, opacity=O_GLOW, width=3))
                    e_anims.append(ShowPassingFlash(
                        graph.edges[(u, v)].copy().set_stroke(
                            color=CYAN, opacity=O_BRIGHT, width=5),
                        time_width=0.4))

            rings = []
            for v in nodes:
                ring = Circle(radius=0.14 * 0.88, color=CYAN,
                              stroke_opacity=O_GLOW, stroke_width=1.5,
                              fill_opacity=0)
                ring.move_to(graph.vertices[v])
                self.add(ring)
                rings.append(ring)

            self.play(
                *v_anims, *e_anims,
                *[r.animate.scale(2.5).set_stroke(opacity=0) for r in rings],
                st.animate.set_value(target),
                run_time=0.35,
            )
            for r in rings:
                self.remove(r)

        # mutation flash
        mut = [5, 8, 13]
        self.play(*[graph.vertices[v].animate.set_fill(
            color=AMBER, opacity=O_BRIGHT) for v in mut], run_time=0.22)
        self.play(*[graph.vertices[v].animate.set_fill(
            color=ACCENT, opacity=O_BRIGHT) for v in mut], run_time=0.22)

        # verified + deploy stage
        verified = _ln("0 deadlocks, 0 safety violations",
                        CYAN, 20, O_HEAD)
        verified.next_to(graph, DOWN, buff=0.5)

        for m in [state_num, state_lbl, edge_lbl, dead_lbl, model_lbl]:
            m.clear_updaters()
        self.play(
            Write(verified, run_time=0.4),
        )
        self.wait(0.4)

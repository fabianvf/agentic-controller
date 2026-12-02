---
marp: true
theme: konveyor
paginate: true
title: The Lightspeed runtime in Konveyor
description: What works, and the minimum we'd like you to take
author: Fabian von Feilitzsch
---

<!-- _class: lead -->

# The Lightspeed runtime in Konveyor

What works, and the minimum we'd like you to take

December 8, 2026

<!--
10 seconds. We are running your DeepAgents runtime inside our migration
harness. It works end to end. Most of what we built to make it work should
be yours, and this is the smallest set we think you need to take.
-->

---

<!-- _class: diagram -->

# The prototype, today

![w:1135](lightspeed-runtime-swap.svg)

Our Go harness still resolves the application from Hub, prepares the repo, verifies the work and pushes. Your runtime does model, tools, skills, MCP and inspection.

Running end to end: https://github.com/konveyor/agentic-controller/pull/345

<!--
45 seconds. The highlighted box is the swap. Our controller creates the
sandbox, the harness launches the runtime. UBI agent-base image with the
pinned runtime, language images inherit it, the standalone binary still
defaults to Goose. The harness keeps push credentials away from the runtime
entirely.
-->

---

<!-- _class: demo -->

# A real run

- Planning: a question answered mid-run, steering consumed while the agent works, plan reviewed and pushed
- Then a hostile tool result, rejected before the next model call and before any viewer saw it

Play `lightspeed-2026-11-18-demo.mp4` (4:16, silent, narrated live)

<!--
Both runs are real AgentRuns recorded Nov 18, frozen at runtime 451818c and
controller 4c036c9. The rejection run reads a fixture file containing a
task-hijacking payload; the classifier rejects it, the pod log shows
"malicious tool result detected", and 205 captured ACP frames contain no
hostile canary. It is a controlled demonstration, not a claim about
classifier accuracy in general. Full provenance lives in the speaker notes
of the November deck.
-->

---

<!-- _class: technical -->

# What we changed in your runtime

31 files against `7cb8d1d`, about 5,300 added lines, roughly 2,200 of them production code.

Sessions that survive across prompts, ACP hosting, cancellation that interrupts blocked work, viewer-side output gating, per-call usage, provider diagnostics.

We would rather not maintain that as a fork.

https://github.com/openshift/lightspeed-agentic-sandbox/compare/7cb8d1dd207a026127d0d37a2f40bd71bd253b82...djzager:lightspeed-agentic-sandbox:feat/reusable-sessions-acp

<!--
30 seconds. This is the honest size, not a small transport patch. The next
slide is the part we think has to be yours.
-->

---

<!-- _class: technical -->

# The minimum we'd like you to take

- **Graph lifetime.** `query()` builds the graph and clients, answers one prompt, then closes them. We need a second prompt in the same session for turn-limit handoff. Today that means extracting your graph-construction internals. A supported `prepare_graph` interface replaces all of it.
- **Provider diagnostics.** 401 vs 429 vs 5xx should reach the caller's termination record, with provider wording and response bodies suppressed. Anything else leaks credentials or request content.
- **Truncation gate.** Raise before tools execute when the provider reports an unfinished response. We hit this in qualification: a run looked successful and produced no plan.
- **Per-call usage.** Totals arrive after the query completes. We need observations as calls complete, for turn limits and live usage.
- **Effort mapping.** The normalized reasoning-effort choice does not reach `output_config.effort` today. Small, we can send a patch.

<!--
60 seconds. The first item is the structural one. Everything we built on
top of it can be consumer-side once it exists. The middle three are things
any consumer of the runtime hits, not Konveyor special-casing: anyone
waiting on a blocked tool await, anyone whose caller needs a failure
reason, anyone reading usage live.
-->

---

<!-- _class: technical -->

# The ACP layer, either way

About 950 lines adapting the runtime to the official `AgentServerACP`. It leans on five private methods in `deepagents-acp` (pinned 0.0.13): `_reset_agent`, `_session_config`, `_persist_session`, `_replay_session`, `_process_tool_call_chunks`.

- Option a: you take the adapter. Lightspeed speaks ACP natively, useful beyond us.
- Option b: `deepagents-acp` promotes those seams to a supported interface, and we maintain the adapter.

Either way, the viewer gate has to survive. Official `_replay_session` unions checkpoint snapshots, and a checkpoint can hold tool content your inspection never approved for display. A rejected result can reach a reconnecting viewer. Ours replays a journal of authorized updates instead.

<!--
45 seconds. If they ask why not use the official server as is: its cancel
flag is only checked while streaming, so it cannot interrupt a blocked tool
or inspection await, and raw graph wiring publishes ToolMessages before
inspection completes. The adapter keeps the official prompt loop and wraps
the graph, it does not fork the protocol.
-->

---

<!-- _class: technical -->

# What this meeting is not asking for

The harness side stays ours: viewer relay, Hub and Git preparation, verification, push, token revocation, handoff orchestration, images, skill delivery.

Monetary budgets are an accepted loss for now. `maxCost` fails closed before the run starts.

The operator is a separate track: per-run image selection, placement and credential delivery, Result publication. We have a brief for it when you want it.

<!--
20 seconds. Keeps the scope of the ask small and explicit.
-->

---

<!-- _class: lead -->

# Next

- Walk the diff together
- Pick the five apart
- Decide where the ACP layer lives
- https://github.com/konveyor/agentic-controller/pull/345 comes out of draft once we agree the split

<!--
Close on the fork being 35 commits behind their main as of this week: we
will rebase before splitting anything up. The frozen prototype is a starting
point, not a take-it-or-leave-it diff.
-->

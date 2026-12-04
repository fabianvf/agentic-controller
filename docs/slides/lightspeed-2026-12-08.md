---
marp: true
theme: konveyor
paginate: true
title: The Lightspeed runtime in Konveyor
description: What works, and where we'd like it to land
author: Fabian von Feilitzsch
---

<!-- _class: lead -->

# The Lightspeed runtime in Konveyor

What works, and where we'd like it to land

December 8, 2026

<!--
10 seconds. We are running your DeepAgents runtime inside our migration
harness. It works end to end. Most of what we built to make it work is
session behavior your shared core already plans for chat, and we'd like to
land it there rather than keep a fork.
-->

---

<!-- _class: diagram -->

# The prototype, today

![w:1000](lightspeed-runtime-swap.svg)

Our Go harness still resolves the application from Hub, prepares the repo, verifies the work and pushes. Your runtime does model, tools, skills, MCP and inspection.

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

<video src="lightspeed-2026-11-18-demo.mp4" controls width="880" style="display:block;margin:0 auto"></video>

<!--
4:16, silent, narrate live. The video file is not in the repo; render the
deck with marp --html next to a local copy of the mp4.

- Planning: a question answered mid-run, steering consumed while the agent
  works, plan reviewed and pushed
- Then a hostile tool result, rejected before the next model call and
  before any viewer saw it
-->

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

# On a small local model

Ian ran the rebased runtime on Dec 3 against llama.cpp, `plan` stage on coolstore.

- gpt-oss-20b: a full run, 25 turns of tool use, plan written, verified, clean exit
- Three different failures (tool-call parse, classifier output limit, context exceeded) all reached us as `-32603 runtime operation failed`
- The classifier's forced tool call never terminated on one model; `json_schema` stopped in ~220 tokens
- Nothing bounded a runaway request, about ten minutes until it was deleted

<!--
45 seconds. One or two runs per configuration, small quantized models, so
this is about failure shapes, not model quality. The existing OpenAI
Gateway needed no changes. Ian's full write-up is on our PR. The last
three bullets feed the asks two slides on.
-->

---

<!-- _class: technical -->

# Where this should land

Your decision 0004 moves the agent into a shared core, and names chat-only capabilities the sandbox must not enable: approval, interactive continuation, tool retries.

Our session work is that set: permission callbacks, a second prompt after a turn limit, steering, cancellation.

So we'd like to consume the core's chat side rather than patch the sandbox, and offer our branch as one implementation of it.

<!--
45 seconds. Batch stays exactly as 0004 specifies, including OLS-4998
step-limit recovery. Recovery and continuation are not competing answers,
0004 already gives batch one and chat the other. The open question is
whether a harness-driven caller like us fits the chat profile or needs a
third one. Timing: landing this before or with the extraction avoids
rebasing it twice.
-->

---

<!-- _class: technical -->

# What we changed

31 files against your current main, +5,379/-251, about 2,200 lines of production code.

Sessions that survive across prompts, ACP hosting, cancellation that interrupts blocked work, viewer-side output gating, usage observations, provider diagnostics.

[openshift/lightspeed-agentic-sandbox main...fabianvf:feat/reusable-sessions-acp](https://github.com/openshift/lightspeed-agentic-sandbox/compare/main...fabianvf:lightspeed-agentic-sandbox:feat/reusable-sessions-acp)

<!--
30 seconds. This is the honest size, not a small transport patch. Rebased
onto their main Dec 2 (4228f78), still merges cleanly onto Dec 3 main.
Unit suite 2,274 tests; a couple of timing tests are flaky on macOS.
-->

---

<!-- _class: technical -->

# The session contract

- **Graph lifetime.** `query()` builds the graph and clients, answers one prompt, then closes them. A supported `prepare_graph` lets a session send a second prompt.
- **Usage observations.** Your per-call collector has the data, but nothing publishes it during the run. We need a live observer plus turn accounting, about 15 lines in our branch.

<!--
45 seconds. This is the structural part. Everything else we built on top
can be consumer-side once it exists, and it is the piece that maps onto
0004's interactive continuation.
-->

---

<!-- _class: technical -->

# What any consumer hits

- **Failure categories.** Status and a category (auth, quota, context, tool-call parse, classifier) in the termination record, not just text
- **Truncation and runaway calls.** Raise when a response is unfinished, and bound a single request
- **Classifier output method.** Configurable, or fall back to `json_schema` after an output-limit rejection
- **Effort mapping.** Normalized effort doesn't reach `output_config.effort`; we can send it

<!--
45 seconds. None of these are Konveyor special-casing. Failure categories:
Ian's three failures were indistinguishable to the caller, and the pod log
already knows failure_type=invalid_response response_issue=output_limit.
Truncation: we also hit a run in qualification that looked successful and
produced no plan.
-->

---

<!-- _class: technical -->

# The ACP layer, either way

About 950 lines adapting the runtime to the official `AgentServerACP`, leaning on five private methods in `deepagents-acp` 0.0.13.

- Option a: you take the adapter. Lightspeed speaks ACP natively, useful beyond us.
- Option b: `deepagents-acp` promotes those seams to a supported interface, and we maintain the adapter.

Either way the viewer gate has to survive: official `_replay_session` replays checkpoints, which can hold tool output inspection never approved for display.

<!--
45 seconds. The five: _reset_agent, _session_config, _persist_session,
_replay_session, _process_tool_call_chunks. If they ask why not use the
official server as is: its cancel flag is only checked while streaming, so
it cannot interrupt a blocked tool or inspection await, and raw graph
wiring publishes ToolMessages before inspection completes. Ours replays a
journal of authorized updates instead.
-->

---

<!-- _class: technical -->

# What this meeting is not asking for

The harness side stays ours: viewer relay, Hub and Git preparation, verification, push, token revocation, handoff orchestration, images, skill delivery.

Monetary budgets are an accepted loss for now. `maxCost` fails closed before the run starts.

The operator is a separate track: per-run image selection, placement and credential delivery, Result publication.

<!--
20 seconds. Keeps the scope of the ask small and explicit. We have a brief
for the operator side when they want it.
-->

---

<!-- _class: technical -->

# Next

- Walk the diff together
- Decide whether we're a chat-profile consumer of the core, or need a third profile
- Pick the consumer-side fixes apart into separate PRs
- Decide where the ACP layer lives

<!--
Close on: the branch is a starting point, not a take-it-or-leave-it diff.
-->

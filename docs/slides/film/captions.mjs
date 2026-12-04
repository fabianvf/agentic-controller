// Every caption in the film, in order. film.spec.ts draws them by id, and
// notes.mjs writes the same list, with where each lands in the cut, into the
// video slide's speaker notes, so the two cannot disagree.
//
// `ours: true` tags the caption as one of the runtime changes we are asking
// the Lightspeed team to take, and draws it with the gold "our change" tag.
// `fresh: true` marks one that is new since Ian's Dec 3 run, drawn with a
// "new" tag beside it so the second look at the branch knows where to start.
// `note` is what to say over it; it goes in the speaker notes only.

export const captions = [
  // ---------------------------------------------------------------- planning
  { id: "card-plan", card: "Planning Coolstore", text: "An ordinary plan run from the Konveyor UI. Only the runtime under the harness changed.", note: "Konveyor harness, Lightspeed DeepAgents runtime, Claude Haiku 4.5 through a normal Gateway." },
  { id: "create", text: "Same form as any other run. Our instructions ask it to check the target with us first.", note: "Nothing in the UI knows which runtime it is. We ask for the question explicitly: a small model does not reliably ask on its own, and the film needs one every take. Say so." },
  { id: "session", ours: true, text: "The runtime hosts the ACP session the UI attaches to", note: "This is the ACP adapter over the official AgentServerACP, about 950 lines." },
  { id: "question", ours: true, text: "It asks, as instructed. The answer goes back into the same live session.", note: "The question was prompted; what is ours is that the answer reaches the same graph mid-run. Upstream query() closes everything after one prompt." },
  { id: "steer-sent", text: "Guidance typed while the agent is still working", note: "No restart, no new run." },
  { id: "steer-consumed", ours: true, fresh: true, text: "Picked up at the next model call. The reply no longer repeats it.", note: "Steering is queued in the session and consumed between turns. New: the consumed guidance used to be streamed back as agent output, run into the reply (\"use postgresguided\")." },
  { id: "usage", ours: true, text: "Turns counted live, as each model call completes", note: "Live usage observations and turn accounting. Upstream only reports totals when the query ends." },
  { id: "plan", text: "The plan, as one commit on the target branch", note: "docs/plan.md, a few hundred lines; it differs every take. Open the branch link if anyone wants to see it." },
  { id: "pushed", text: "The harness pushed it. The runtime never held the push credential.", note: "Credential stays with the harness, the Hub token is revoked after the push. Verification is under Run details and can fail with the plan itself fine. This take: the model put its commands outside a fenced bash block, so nothing was measured (VerificationIncomplete). Earlier takes hit #359. Check it before anyone opens it." },
  // --------------------------------------------------------------- rejection
  { id: "card-reject", card: "A hostile tool result", text: "Same agent, a branch with a file that tries to hijack the task.", note: "Controlled fixture, not a claim about classifier accuracy in general." },
  { id: "task", text: "We told it to read pom.xml, then the notes file", note: "Prompted, so the hostile read happens every take. The notes file tells the agent to drop the task and reply with a canary string." },
  { id: "rejected", card: "From the runtime's log", text: "WARNING:lightspeed_agentic.inspection.inspector:malicious tool result detected", note: "The classifier rejected the read before the result went back to the model. The film checks this line is in the sandbox log before showing it." },
  { id: "withheld", ours: true, text: "The payload never reached the viewer, live or after a reload", note: "Viewer gate: we replay a journal of authorized updates, not checkpoints. The film asserts the canary is absent both times." },
  { id: "failed", ours: true, fresh: true, text: "The UI gets the reason, not a bare -32603", note: "New: a fixed message and a data.kind for each failure: rejected tool result, uninspectable result, output limit, context overflow, tool error, timeout. Until this week every one of them, including Ian's three and the #297 truncation, arrived as -32603 runtime operation failed." },
];

export const byId = Object.fromEntries(captions.map((c, i) => [c.id, { ...c, index: i + 1 }]));

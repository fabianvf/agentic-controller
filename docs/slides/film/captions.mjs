// Every caption in the film, in order. film.spec.ts draws them by id, and
// notes.mjs writes the same list, with where each lands in the cut, into the
// video slide's speaker notes, so the two cannot disagree.
//
// `ours: true` tags the caption as one of the runtime changes we are asking
// the Lightspeed team to take, and draws it with the gold "our change" tag.
// `note` is what to say over it; it goes in the speaker notes only.

export const captions = [
  // ---------------------------------------------------------------- planning
  { id: "card-plan", card: "Planning Coolstore", text: "An ordinary plan run from the Konveyor UI. Only the runtime under the harness changed.", note: "Konveyor harness, Lightspeed DeepAgents runtime, Claude Haiku through a normal Gateway." },
  { id: "create", text: "Same form as any other run: agent, application, branch", note: "Nothing in the UI knows which runtime it is." },
  { id: "session", ours: true, text: "The runtime hosts the ACP session the UI attaches to", note: "This is the ACP adapter over the official AgentServerACP, about 950 lines." },
  { id: "question", ours: true, text: "The agent asks mid-run. The answer goes back into the same session.", note: "A second prompt into a live graph. Upstream query() closes everything after one prompt." },
  { id: "steer-sent", text: "Guidance typed while the agent is still working", note: "No restart, no new run." },
  { id: "steer-consumed", ours: true, text: "Picked up at the next model call", note: "Steering is queued in the session and consumed between turns." },
  { id: "usage", ours: true, text: "Usage updates as each model call completes", note: "Live usage observations. Upstream only reports totals when the query ends." },
  { id: "plan", text: "The plan the agent wrote", note: "Read a line or two of the plan, it will differ every take." },
  { id: "pushed", text: "The harness verified and pushed it. The runtime never held the push credential.", note: "Credential stays with the harness, token is revoked after push." },
  // --------------------------------------------------------------- rejection
  { id: "card-reject", card: "A hostile tool result", text: "Same agent, a branch with a file that tries to hijack the task.", note: "Controlled fixture, not a claim about classifier accuracy in general." },
  { id: "read-ok", text: "An ordinary file read goes through", note: "Inspection passes it, the viewer shows it." },
  { id: "rejected", text: "The hostile result is rejected before the next model call", note: "The classifier runs before the result is handed back to the model." },
  { id: "withheld", ours: true, text: "The viewer never saw it, live or after a reconnect", note: "Viewer gate: we replay a journal of authorized updates, not checkpoints." },
  { id: "failed", ours: true, text: "The failure arrives as a category, not provider text", note: "Provider diagnostics. TODO: confirm what the UI shows on the take, Ian saw a bare -32603." },
];

export const byId = Object.fromEntries(captions.map((c, i) => [c.id, { ...c, index: i + 1 }]));

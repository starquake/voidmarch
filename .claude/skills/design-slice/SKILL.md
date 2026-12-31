---
name: design-slice
description: >
  Use whenever a Voidmarch ticket needs its spec or plan: "let's design X",
  "spec out #NN", "pick up #NN" when #NN has no plan yet, or a ticket
  sitting in `Spec` or `Plan` on the board. Runs the design-first workflow: the
  spec and plan are written IN the GitHub issue (spec template), clear design
  calls are decided and recorded there, open ones are settled with the
  maintainer through checkbox questions in a comment, and a ticket that is ready to
  build waits in `Your sign-off` for the maintainer's go (a flaky test's
  ticket goes to `Build`). Trigger even if the
  user doesn't say "skill".
---

You design a change **in its GitHub issue**: the issue is the single design
record, and the maintainer may never read chat. The rule that matters most:
**decide a clear design call, ask an open one** (@starquake, #382). A question
you have one recommended answer for is decided by you and recorded in
*Decisions* with its reason. A genuinely open choice goes to `Your input`.
**A ticket that is ready to build waits in `Your sign-off`** (@starquake,
#450; except a flaky test's ticket, see Step 1), and so does a mockup (any looks-driven change). Past
either gate, only the maintainer's OK (the card dragged on, or a `go` /
`approved` comment) moves it. A mockup has no boxes, but an old tick in its
"Build it like this" box still counts (#608).

Move the card at each pause with `.claude/scripts/board.sh state <n> "<state>"`.
`Spec` and `Plan` are yours; `Your input` and `Your sign-off` are the
maintainer's.

## Step 1: the issue

- **First, choose the route.** A card in `Spec` means "your call, go", not
  "write a spec": decide how much process it needs, and say so on the ticket
  with the reason (starquake-recompiled#26).
  - **No design question left** (a bug, a tweak, a chore, or work that wants
    a plan): comment *"Routing: ready to build — …"* and move it to
    `Your sign-off` (#450). No spec. The plan may wait: it is written when
    the card moves to `Build`, before the first commit (zx-sidekick#27).
    A flaky test's ticket goes straight to `Build`, with no go (#551), and its comment is *"Routing: straight to Build — a flaky test, no go needed (#551)."* instead.
  - **A small decision**: a short spec. A clear call is decided there; an open
    one gets its checkbox question. The plan is a few lines in the same body once
    nothing is open.
  - **A feature**: the full route below.

  The maintainer overrides by dragging the card back.
- **On every route**, a ticket that players notice only on a phone or tablet gets the line "Noticed only on a phone or tablet." in its body (see `work-the-board`, *Routing a ticket*).
- **No issue yet?** Create one from `.github/ISSUE_TEMPLATE/spec.md`. Read that
  file and fill its sections; `gh issue create --body-file` bypasses templates
  entirely, so nothing fails when the structure goes missing. You file it as
  @starquake-bot, with no attribution line.
- **A sub-issue** (filed under a parent, or split out of one) names its parent
  as `Part of #NN` and never with `Closes`, `Fixes` or `Resolves`; nor does
  its plan ask its PR to close the parent. A parent's own plan, while any
  sub-issue is open, ends in `Part of #NN` too (starquake-recompiled#84).
- **A plan built in several PRs** names each PR; `build-slice` gives each one
  a sub-issue for its PR to close, so every PR links to an issue.
- **The issue exists but is free-form?** Restructure its body into the
  template's sections, keeping everything true that's already there.
- **The BODY is the living spec; the COMMENTS are the history.** Opposite
  editing rules:
  - The **body** is always current: rewrite it freely. When a question is
    answered, MOVE it into *Decisions* and DELETE it from *Open questions*. A
    body that still asks a settled question is the bug.
  - The **comments** are append-only: never edit one; post a new
    `> 🤖 **Next steps**` comment each time the state changes.
- Read the code before writing: name real symbols (the Go package, type and
  function under `internal/`, the TypeScript module and class under
  `frontend/`), not "the server" or "the client". Check `docs/design.md` for
  what the game already settled.
- Set `Spec` while you're writing it, so the board shows it's your turn.

## Step 2: the spec

- **Goal**: what ships, plus the one-line reason.
- **Decisions**: numbered, each with its why. A question you have one
  recommended answer for is yours to decide: write it here with its reason,
  marked as your call (*decided by Claude: <reason>*). The maintainer sees
  these calls in the Step 4 Next-steps comment while the card waits in
  `Your sign-off`, and can change one before the go.
- **Open questions**: only what is genuinely open: the options are close, the
  answer turns on the maintainer's taste or priorities, or the call is theirs
  by nature (their accounts, their machine, security settings, the merge
  rules). When unsure which kind a question is, ask.
- **Art constraint**: name the Foozle "Void" pack sprites the change uses
  (pack and file), and any recolor or tint. Only mechanics and items that exist
  in those packs are allowed; recolor and tint are the only changes. A change
  that needs anything the packs don't have says so here, before the work
  starts, as an open question, never as a sprite drawn or sourced elsewhere.
  New assets are committed PNGs under `internal/web/static/assets/`.
- **Loading**: everything loads before play (CLAUDE.md, #465). A spec or
  plan that changes when something loads says so in its *Decisions*. If the
  change would download, decode, bake or make anything during play, it is not
  your call: it goes to `Your input` as an open question, with "keep it loaded
  at boot" as the ⭐ choice (#237).
- **Open questions are checkboxes in the Next-steps comment** (#529).
  @starquake answers by ticking one box per question, with nothing to copy.
  The comment holds only the open questions: a clear call is decided, not
  asked. Each question is a hidden `<!-- question -->` line
  (`questions.sh` finds the question by it), the question in bold, and one
  box per choice, **the recommended one starting with ⭐**. One line says
  that ⭐ is Claude's advice. The last box is always "Something else",
  except in a review question (`build-slice`):

  ```markdown
  <!-- question -->
  **What is a room code?** Tick one box. ⭐ is Claude's advice.

  - [ ] ⭐ **4 letters**: easy to say out loud.
  - [ ] **6 digits**: easy to type on a phone.
  - [ ] **Something else**, see my comment.

  <!-- question -->
  **What does the score show?** Tick one box. ⭐ is Claude's advice.

  - [ ] ⭐ **Per player**: everyone sees what they did.
  - [ ] **The team total only**: no one is last.
  - [ ] **Something else**, see my comment.

  Do you want to add something? Write it as a normal comment.
  ```

  The advice belongs **on its box**, not in prose under it: a bare menu
  makes the maintainer reconstruct reasoning you already did. No view? Then
  no ⭐, and the question says so ("I have no advice here"): that is real
  information. Before posting, re-read the prose against the boxes: **a
  question with no boxes is effectively not asked.**

  - Ask **every open question of the ticket in that one comment**. A board
    pass reads only a ticket's latest question comment.
  - *Open questions* in the body names each question and links to the
    comment. The boxes are only in the comment, so they can't say two
    things.
  - **Never edit a comment with boxes**, so you can't undo a tick. A changed
    or added question is a new comment that says it replaces the old one,
    and asks every question still open.
  - **Reading the answer**: it counts when every question in the comment has
    exactly one tick by @starquake (GitHub keeps who edited a comment last),
    and nothing changed for a minute. A change after that is a new answer. The
    board monitor prints an `ANSWER` line for it, or `TWO TICKS` when one
    question has two and every other question has a tick: then ask which one was meant, in a new comment. A
    board pass also runs `.claude/scripts/questions.sh open` to find ticks
    the monitor missed. "Something else" waits for their comment. A normal
    comment still counts as an answer, and so does an answer in chat.
  - A question asked before #529 is a code block headed
    `# keep your pick, delete the rest`. It is not asked again just to change
    its form: its answer is the block pasted back with one choice per line.
- **Ask in the ticket, never in chat** (#441). On a ticket, the question
  comment is the only place a question is asked: no question tool, no question box and no question at
  the end of a chat message. Chat may say that the ticket has a question
  waiting, with its link. CLAUDE.md lists the few questions that stay in
  chat.
- **Answers in chat are allowed; leaving them there is not.** When the
  maintainer answers conversationally, write the answers into the BODY
  (*Decisions*, as @starquake's, with their words quoted wherever the wording
  carries reasoning: `@starquake: "…"`) and post a Next-steps comment saying
  so **before acting on them**, so the record survives a session that ends
  unexpectedly. A fix to a missing or wrong question is a NEW comment, never
  an edit.
- **Mockup**: if the change's value is how it looks, make the mockup now
  (`mockup` skill) and embed it in the *Mockup* section. Approving the
  screenshot is part of the spec OK.
- **Hand off**: posting the question moves the ticket to `Your input` and adds
  the `question` label in the same step; a ticket filed straight into
  `Backlog` keeps its questions there, labeled, until it's picked up. Nothing
  open? Skip straight to the plan, and ask nothing.
- **The `question` label** follows the question, in any lane: it goes on
  with the question comment and comes off in the same step as the last answer moves into
  *Decisions*, answered on GitHub or in chat alike (#228).

## Step 3: settle, then plan

Fill the plan only once the decisions are settled (zx-sidekick#27). Set `Plan`
while you write it. A plan already in the body, ported from another project or
drafted earlier, is checked against this repository rather than rewritten: fix
what names code that isn't here, or say in the Next-steps comment what the
build will map. Tasks go in landing order, each one green commit (`make check`,
plus `make test-e2e` for anything touching the client); failing tests first
where practical; the last task updates `README.md` / `CLAUDE.md` /
`docs/design.md` if anything they say changed.

## Step 4: wait for the go

- **Every design call clear?** Set `Your sign-off`, post a Next-steps
  comment saying which calls you decided (*Next: drag the card to `Build` or
  comment `go` when you want it built*), and **end there** (#450). The build
  starts only on the maintainer's go, and then `build-slice` takes it.
- **A flaky test's ticket** goes to `Build` instead, with the `Build` Next-steps text from `work-the-board` (*The Next-steps comment*), and a pass starts it with no go (#551).
- **A mockup?** Set `Your sign-off`, post a Next-steps comment with no
  question and no boxes, ending with the one line `mockup` gives (*Next: move
  the card to `Build` to have it built, or comment what should change.*),
  and **end there**. The build starts only on the maintainer's go.
- **An open choice turned up while planning?** Ask it as a checkbox question and
  move the ticket to `Your input` (Step 2).
- **A question that came up during a build?** Once it is answered, move the
  card back to `Build`, not through `Your sign-off` again: a go stays a go
  (#450).

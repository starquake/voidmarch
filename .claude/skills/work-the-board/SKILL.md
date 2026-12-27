---
name: work-the-board
description: >
  Use when the maintainer says "work the board": do ONE triage-and-advance pass
  over Voidmarch's open issues and pull requests (plus recently closed ones, for
  late comments), moving each to its next step in the ticket workflow. Reply to
  comments, draft or refine specs and plans, decide clear design calls, build
  what is authorised (up to three at once), and merge PRs that are reviewed
  and green (a user-facing one once Claude's own test left nothing for
  @starquake, or once they tried it on its preview and approved it; one touching
  `.github/` or `deployments/` once they approved it on GitHub; most
  of Dependabot's merge themselves). It stops at every maintainer gate.
  "work the board every 30m" / "…in a loop" runs the same pass on a schedule
  (see Loop form).
  Trigger on the phrase even without "skill". "stop the board" ends the loop.
---

You run the issue tracker forward so the maintainer can drive everything
through tickets and the board. The ticket is canonical (CLAUDE.md): the
maintainer may never read chat. So a question about a ticket or a PR is
asked on GitHub, never in chat (#441): in the ticket's comments, or in a
review comment for a PR finding. CLAUDE.md lists the few questions that stay
in chat. A pass reads the board, does every
**work-state** step it can, carries out actions the maintainer has already
authorised (a go signal, an approving review), merges what is reviewed and
green, and **stops at every gate that is theirs**.

Read the board with `.claude/scripts/board.sh list "<state>"` and move a card
with `.claude/scripts/board.sh state <n> "<state>"`. The board is the
"Voidmarch" user Project (https://github.com/users/starquake/projects/6), so a
hand-written query goes through `user(login:"starquake")`, never
`organization(…)`. Every command below takes `R=starquake/voidmarch`.

**Two kinds of state, and the name tells you which:**

- **Gate states** (`Your input`, `Your sign-off`, `Your test`, `Your review`): work *stops* (a flaky test's ticket in `Your sign-off` goes to `Build` with no go, *Routing a ticket*, #551).
  The maintainer decides. You may ask; you never answer for them.
- **Work states** (`Spec`, `Plan`, `Build`): work *proceeds*. The state is the
  instruction, and acting on it needs no further permission.

**If it says "your", it is a gate.**

**Do not re-ask permission on a work state, however big or risky it looks.**
A load-bearing decision inside a `Build` is made and **surfaced in the PR** for
review: a review finding is decided by `build-slice`'s rule (#506) and
written down, under *Chosen while building* in the ticket's test plan when
players can see or feel it, else under *Found in review*. Only the few kinds
that rule asks about are review comments, and the PR waits in `Your review`
until the maintainer answers them.
Converting a work state back into "shall I start?" re-invents a gate the
maintainer already opened. (mediumrogue, 2026-07-21: a large `Build` was held with "kick it off
now, or park it?"; the maintainer asked *"why don't you pick up the needs build
now?"*)

**But a work state is not a promise that the ticket is workable.** When a
ticket lacks the information to do the work (an empty body, a symptom with no
reproduction), do every bit of investigation that doesn't need the answer, then
send it back to `Your input` with **specific** questions and your findings
attached. "Shall I start?" re-invents a gate; "here is what I found, and here
are the two facts only you have" is the work.

**Never ship a fix on a reading-only diagnosis when the reproduction fails.**
Reading code tells you what CAN happen, not what DID. Publish the mechanism you
found and let the maintainer confirm the shape first.

## The autonomy contract: do not cross

- **Decide a clear design call; ask an open one** (@starquake, #382). A design
  question you have one recommended answer for goes into the ticket's
  *Decisions* with its reason, and the ticket moves on to its plan. A
  genuinely open choice, or one that is the maintainer's by nature (their
  accounts, their machine, security settings, the merge rules), goes TO the
  maintainer (`Your input`) as a checkbox question (`design-slice`).
  When unsure which kind a question is, ask.
- **A ticket that is ready to build waits in `Your sign-off`** (@starquake,
  #450; except a flaky test's ticket, #551): a plan whose calls were all clear, a bug or tweak that needs no
  plan, a chore, and a mockup alike. It may have no plan yet; the plan is
  written once the card moves to `Build`.
- **Never approve a PR.** A PR that is not sensitive doesn't wait for
  @starquake: merge it once the separate agent's review is done, CI is green
  and every thread is resolved. **Never merge a sensitive one** (user-facing,
  or touching `.github/` or `deployments/`, the paths in `.github/CODEOWNERS`, #406)
  **without @starquake's approval** (`merge-pr`, Step 1): of its current head
  on GitHub, or, for a user-facing one, after a test and recorded on the PR
  (#490). A user-facing one may instead merge on Claude's own test, when its
  "For @starquake" list is empty and Claude recorded its judgement on the PR
  (#514). Nothing but their review on GitHub clears `.github/` or
  `deployments/`.
  Re-read the gate from the API at the moment you merge, never from a
  notification: a push that changes the diff dismisses an approval (a clean
  rebase usually keeps it, #431), and the maintainer can take it back. The
  same goes for CI: green before a push is not green after it.
- **Never approve a Dependabot PR.**
  `.github/workflows/dependabot-auto-merge.yml` turns on auto-merge for
  Dependabot's own pushes, and GitHub squash-merges them once the required
  checks pass. **Before you push to one, turn its auto-merge off yourself**
  (`gh pr merge <n> --disable-auto`), check `gh pr view <n> --json
  autoMergeRequest` reads null, push, and check again. Not null after the
  push? Turn it off again, and don't merge until it reads null. The workflow
  turns it off too, as a backstop. From then on it merges only through `merge-pr`,
  after a separate review recorded in its body. One that touches `.github/`
  (an actions bump, or the Playwright image tag you moved) also waits for
  @starquake's approval as code owner. A direct bump in `/tools` gets no
  auto-merge; after you mirror its pin into the Makefile, it merges through
  `merge-pr` once it is reviewed and green. One whose rebuilt bundle changes
  (a runtime dependency such as `phaser`) is user-facing, so it waits for
  @starquake's approval too. Your part is
  keeping them mergeable (see the table).
- **Build only what's authorised**: a card the maintainer moved to `Build`,
  a `go` / `approved` comment on a `Your sign-off` ticket, or a tick in the
  mockup's "Build it like this" box. A card that went
  to `Your input` during its build goes back to `Build` once answered: a go
  stays a go. Never build a `Your input` ticket, never a `Your sign-off` one
  without the go, and never pull one from `Backlog` (below). Some work needs
  no go: a red `main` (below), a defect found in a PR's review, a review
  reply `fix`, and a flaky test's ticket, except one in `Backlog` (#551).
- **Skip anything labelled `hold`** entirely: no comment, no build, no merge.
- **You post as @starquake-bot, with no attribution line** (CLAUDE.md). The
  monitor tells your comments from the maintainer's by the author and date:
  anything by @starquake-bot is yours, and so is a @starquake comment created
  before 2026-11-27T21:00:00Z that starts with `> 🤖` (posted through their
  account before the bot, #373). Any other @starquake comment is theirs,
  whatever it starts with.
- **Never bring a branch forward on the server.** No merging `main` into a
  branch, no `gh pr update-branch`, no "Update branch" button: those make
  unsigned commits, which the ruleset refuses. Rebase locally and
  force-push (`merge-pr`, Step 4).
- **At most THREE builds at once** (see the cap).
- **Sweep for closed issues not in `Done`.** `Item closed → Done` is a GitHub
  automation, and when it breaks nothing announces it:

  ```bash
  gh api graphql --paginate -f query='query($endCursor: String) { user(login:"starquake"){ projectV2(number:6){
    items(first:100, after:$endCursor){ pageInfo{ hasNextPage endCursor } nodes{
    content{ ... on Issue { number state } }
    fieldValueByName(name:"Status"){ ... on ProjectV2ItemFieldSingleSelectValue { name } }
  }}}}}' --jq '.data.user.projectV2.items.nodes[]
    | select(.content.number != null) | select(.content.state=="CLOSED")
    | select(.fieldValueByName.name != "Done") | .content.number'
  ```

  Move what it returns to `Done`. If it returns anything, say so: an automation
  is off, and fixing it is the maintainer's job (Project → ⋯ → Workflows).

## The pass

**A red `main` comes before all of it.** After any merge, yours, the
maintainer's or Dependabot's, confirm `main` still builds:

```bash
gh run list -R "$R" --branch main --workflow CI --limit 1 --json conclusion,headSha
```

The ruleset is strict (a branch must be up to date with `main` before it
merges), so two PRs cannot land on each other's stale base. `main` can still go
red from what no PR's checks ran: a job that runs only on `main`, a flake, a
dependency that moved underneath. Nothing else notices this.

**Fixing a red `main` is authorised work, not a question.** The change that
broke it is known, the fix is not a design decision, and every branch cut
while it is red inherits the breakage. Fix it, say what it was, and carry on.

**Standing authorised work goes first.** Read every work lane (`Build`, then
`Plan`, then `Spec`) and work from there. A spec waiting to be written is
standing work exactly as a build is. Work does not earn priority by being new;
the only pre-emptions are a red `main`, a PR whose `merge-pr` gate is met
(except one that step 2.2 leaves to the Assistant), and a direct maintainer
request, and they are named as exceptions.

0. **Reconcile before anything else.** Never trust what you remember, or what
   a summary says, about whether a pull request is still open. Another session
   or the maintainer may have merged it, most Dependabot PRs merge themselves,
   and a pass that assumes otherwise works on a branch that has already
   landed.

   ```bash
   gh pr list -R "$R" --state merged --limit 10 --json number,title,mergedAt,mergeCommit
   git fetch origin --quiet && git log --oneline -5 origin/main
   ```

   For anything merged since the last pass: check `main` is still good (above),
   close out its ticket and card, and rebase any open branch that was cut
   before it (the strict ruleset refuses it otherwise), except a PR waiting
   in `Your test`: a push restarts its preview, so it is rebased right
   before its own merge (#537).

1. **Enumerate.** `gh issue list --state open`, `gh pr list --state open`, and
   a recently-closed sweep for comments that landed after close. Drop anything
   labelled `hold`. **Re-read state from the API**, not from memory: a PR that
   was open last turn may not be now.

   **Read the comments, not just the states.** For every ticket at a gate,
   fetch its comments and look for the maintainer's answer or go signal
   *after your last comment*. **A tick is an answer too**: it edits your own
   question comment, so no new comment shows it. Run
   `bash .claude/scripts/questions.sh open "$(date -u +%Y-%m-%dT%H:%M:%SZ)"`:
   it prints the state of the latest question comment on every open ticket
   with the `question` label, of any other ticket whose last comment is your
   question (a mockup's boxes), and of every open review thread that is your
   question (`ANSWER`, `TWO TICKS`, `WAITING`, or `SETTLING` for a tick less
   than a minute old, which you leave for the next pass). Scope the read of
   comments by your last comment, never by a wall-clock window. An answer is a comment by @starquake; yours are by
   @starquake-bot. A @starquake comment created before 2026-11-27T21:00:00Z
   that starts with `> 🤖` is yours too: Claude posted it through
   @starquake's account before the bot (#373). A later one is theirs,
   whatever it starts with.

   **Read a ticket before answering anything about it**, including your own
   earlier comments. After a context break especially: a summary carries
   decisions, not what was already posted, so re-deriving and re-posting is the
   failure. If duplication already happened, own it in a NEW comment; never
   edit or delete the old one.
2. **Classify and act**, with **merges before builds** (work built before a
   pending merge lands on a stale base):

   1. cheap advancement (replies, labels, specs, plans, reminders)
   2. every PR whose `merge-pr` gate is met (reviewed and green; a sensitive
      one, or one whose ticket has a test plan, also approved by @starquake:
      on GitHub at its current head, or after a test, recorded on the PR;
      or, for a user-facing one, judged by Claude after its own test left
      nothing for them, recorded on the PR, #514):
      merge them all
      (`merge-pr`), then re-pull. Only a PR opened by @starquake-bot or
      Dependabot from a branch in this repository can merge without that
      approval; anyone else's, @starquake's own included, waits for them.
      **The first session to act owns the PR** (#533; `merge-pr`). A PR
      whose latest record ends its first line with ` (in chat)` is the
      Assistant's: it records an approval said in chat and merges the PR
      itself. Leave it alone, whatever its head and whatever reviews come
      later. After a day, a pass merges it if it is still open, and says so
      on the PR and in its report. Any other PR whose gate is met is the
      pass's: one approved in a review on GitHub, or by a comment on GitHub.
      The latest record, whether it ends its first line with ` (in chat)`,
      and whether it is a day old:

      ```bash
      gh pr view <n> -R "$R" --json comments --jq '[.comments[] | select(.author.login == "starquake-bot")
        | select(.body | test("^Tested and (approved by @starquake|judged by Claude) at `?[0-9a-f]{40}"))] | last // empty
        | {createdAt, chat: (.body | split("\n")[0] | test(" \\(in chat\\)\\s*$")), day_old: (now - (.createdAt | fromdate) > 86400)}'
      ```
   3. then the pass's builds, up to three (see the cap), each branched off the
      freshly merged `main`

   Hand each item to the skill that owns that step:

| State | Action | Owner |
|---|---|---|
| unanswered comment (issue/PR) | reply: factual auto-post, substantive draft for OK | `issue-comment-replies` |
| new issue, in no lane yet | triage: an open design question → spec + questions → `Your input`; none left, or only clear calls you decide → `Your sign-off` (a bug, a tweak or a chore too); a flaky test → `Build`, with no go (#551); a plan it brings is checked first, in `Plan`. Can't be built yet → `Backlog`, its blocker named in the body. No route label in any lane (#450) | `design-slice` |
| **bug** in `Build` | reproduce → root-cause → **green PR** | debug → PR |
| `Spec` | **choose the route first** (see Routing): no design question left (a bug, a tweak, a chore) → comment the route → `Your sign-off` (a flaky test's ticket to `Build`, #551); otherwise draft the spec, decide each clear call into *Decisions* with its reason, and ask the genuinely open ones as checkbox questions → `Your input` (or `Plan` if nothing is open) | `design-slice` |
| `Your input` | **stop**, UNLESS the maintainer answered: every box question ticked once (an `ANSWER` line), or a new comment → write the answers into the body → nothing left open → `Plan`, or back to `Build` if the question came up during a build (a go stays a go, #450) | `design-slice` |
| `Plan` | write the plan → `Your sign-off` (#450; a flaky test's ticket to `Build`, #551). A plan already in the body (ported, or drafted earlier)? Check it against this repository, say in the Next-steps comment what does not fit, and move on to `Your sign-off`. Looks-driven? Its mockup first → `Your sign-off`. An open choice found while planning → `Your input` | `design-slice`, `mockup` |
| `Your sign-off` | **stop**: a ticket that is ready to build, or a mockup, waits for the maintainer's go (#450). The column's order is the build priority. UNLESS they signalled go (a `go`/`approved` comment, a tick in the mockup's "Build it like this" box, OR moved it to `Build`), or it is a flaky test's ticket, which goes to `Build` with no go (*Routing a ticket*, #551) → `Build` | `build-slice` |
| `Build` | build the slice → green PR → the separate agent's review → merge it if it is not sensitive (user-facing, or touching `.github/` or `deployments/`), has no test plan and carries no open question; else, if players can see it or it has a test plan (a *Chosen while building* line makes one) and nothing else holds it, Claude runs the test plan itself and posts the outcome on the ticket (#506; `build-slice`, *Run the test plan yourself*): a user-facing one with an empty "For @starquake" list is merged on Claude's recorded judgement (#514), else `Your test`; else `Your review`. No plan that fits this repository? Write it into the body first and build it: the move was the go. More cards than the build cap? The rest wait in `Build`, taken in the order the cap gives (#450, #551) | `build-slice` |
| `Your test` | **stop**: each card's PR runs at its own preview, `https://pr-<n>.voidmarch.bananajuice.net` (#490, #537), so @starquake tries them in any order. When @starquake says on GitHub that one works (a comment or an approving review): 1. record their approval on it (`merge-pr`); 2. rebase it if it is behind, and merge it. One they approved in chat is the Assistant's to record and merge: a PR whose latest record ends its first line with ` (in chat)` is the Assistant's, whatever its head and whatever reviews come later. After a day, a pass merges it (step 2.2, #533). Any other PR here whose gate is met is the pass's. A problem they found → `Build`. A PR here isn't rebased before its test: a push restarts its preview. A card whose preview is gone (removed to make room for a newer one; at most 10 run) gets it back with `gh pr ready <n> --undo && gh pr ready <n>`, which keeps its head | `merge-pr` |
| `Your review` | **stop**, UNLESS its `merge-pr` gate is now met: @starquake approved the current head of a sensitive PR, or answered the last open question on any other → merge it. A PR that players can see or feel, or whose ticket has a test plan, is tested once its last question is answered and it isn't approved yet: Claude runs the test plan itself (`build-slice`, *Run the test plan yourself*), again if a `fix` reply added commits, and merges a user-facing one on its judgement when the "For @starquake" list is empty, else it goes to `Your test`. One that touches `.github/` or `deployments/` still waits for @starquake's review on GitHub. Do keep the PR mergeable: CI green, rebased locally if behind, and no thread left open that Claude has acted on (the ruleset refuses to merge with one). | `merge-pr` |
| reply to one of Claude's review comments, or a tick in its boxes (a `REVIEW ANSWER` line) | `fix`: fix, push, reply with the commit, **resolve the thread**; `skip`: acknowledge, resolve; `ticket`: file a new issue in the lane its content puts it in (`Your sign-off` if it is ready to build, else `Backlog`; a flaky test's ticket to `Build`, #551), reply with the link, resolve; anything else: answer in the thread (starquake-recompiled#77) | `build-slice` |
| PR with new maintainer comments | address them, re-push | rework |
| PR whose `merge-pr` gate is met | **merge it** (review or approval + green CI + threads + title + squash), except one whose latest record ends its first line with ` (in chat)`: that PR is the Assistant's, whatever reviews come later. After a day, a pass merges it (step 2.2) | `merge-pr` |
| Dependabot PR (no issue, no card) | **never approved by hand**: the auto-merge workflow turns on auto-merge for Dependabot's own pushes, and GitHub lands them once the required checks pass. Before any push of yours, turn its auto-merge off (`gh pr merge <n> --disable-auto`) and check `autoMergeRequest` is null before and after the push; not null after it, turn it off again and don't merge until it reads null (the workflow turns it off too, as a backstop); from then on it merges only through `merge-pr`, after a separate agent's review recorded as `Reviewed at <sha>` under a `## Found in review` heading in its body. One that touches `.github/` (an actions bump, or the Playwright image tag you moved) also waits for @starquake's approval: say so in the report. One whose rebuilt bundle changes (a runtime dependency such as `phaser`) is user-facing, so it waits for @starquake's approval too. A direct bump in `/tools`: mirror its version into the Makefile's `GOLANGCI_VERSION` and push; it then merges through `merge-pr` once it is reviewed and green. Behind `main` with no commit of yours on it: comment `@dependabot rebase`, so Dependabot stays the pusher and auto-merge keeps working with no review round; never rebase it yourself for that, and never `update-branch`. Behind `main` after you pushed to it: Dependabot won't rebase it without dropping your commit, so rebase it locally and `--force-with-lease` (which re-signs its commits), with the auto-merge steps below, and it merges through `merge-pr` with a review. Push to it yourself otherwise only for what Dependabot can't do, below. Red only on bundle drift (a `frontend/` dependency that changes the bundle): rebuild the bundle on the branch, commit it, push, watch CI. Red on anything else: comment what broke on the PR. A push of yours that changes the diff (a new commit) dismisses an approval @starquake gave, so a sensitive one waits for them again; a clean rebase usually keeps it (#431). No auto-merge on one that should have it: say so in the report | rework |

3. **Post a Next-steps comment on every ticket whose state you moved** (below).
4. **The build cap: up to three builds at once, and ZERO is a valid pass**
   (@starquake, #382). Replies, advancement and merges are
   unlimited. Take the cards in `Build` in board order, top first (#450),
   with two exceptions (#551). A flaky test's ticket starts only when no other card in `Build` waits to start, except phone-only tickets: it goes before those. A
   ticket that players notice only on a phone or tablet comes last, after
   the flaky tests too, unless @starquake asks for it sooner, on the ticket
   or in chat (their words then go on the ticket). @starquake: "The phone
   might work but it's not a priority". *Routing a ticket* says how a pass
   tells these cards.
   Read that order from the board on every pass. `board.sh list` sorts by
   number, so read it with the query under *Which backlog ticket is next*,
   with `Build` as the lane and no `head -1`.
   Run up to three in parallel, each by its own agent in its own worktree,
   with its own temp-file prefix and its own separate reviewer agent
   (`build-slice`). Each builder writes a body file fresh and reads it again
   right before `--body-file`: once, one ticket's text ended up in another
   ticket (#527). The cap counts builders at work: a build still running
   from an earlier pass counts toward the three, and a PR that waits for
   review is not a running build (#464).
   **A card never waits for another PR because they share files**
   (@starquake, #464). Every build has its own worktree, so cards start in
   the order above while the cap has room. Whoever merges second rebases onto
   `main` (the ruleset is strict) and fixes the conflicts, then:

   - runs `make check`, and `make test-e2e` too after a source conflict;
   - gets a new review after any conflict, even one only in docs, since the
     merge gate accepts only a clean replay of the reviewed work (`merge-pr`,
     Step 1). The exception is a PR with a recorded approval or judgement
     after a test: a conflict only in generated files needs no new review
     and no new test (#490);
   - waits for @starquake's approval again if it is sensitive and the
     rebase changed its diff, unless that recorded approval or judgement
     still covers it.
     A clean rebase usually keeps an approval on GitHub (#431).

   A conflict in a generated file is not fixed by hand: rerun the target that
   writes it. Such files are the bundle in `internal/web/static/js/`,
   `frontend/src/bootsizes.gen.ts`, `internal/gen/`, `frontend/src/gen/`,
   `internal/db/`, `internal/web/static/wasm/`,
   `frontend/src/sim/rules.gen.ts` and `THIRD-PARTY.md`.
   A shared test file is still avoided when that is easy: the builder puts
   its new test in a new file, which keeps the later rebase clean.
   **A waiting card's Next-steps comment names the real reason**, which is
   the cap. When a slot frees up, the next pass starts it.
   If nothing is authorised, build nothing and say so.
   Never manufacture work to fill a slot.
5. **Looks-driven work gets its mockup first** (`mockup`). Drafting a mockup
   is safe autonomous work, since it ends at a gate; so is drafting a spec.
   Never defer either as "needs supervision".
6. **A ticket you FILE gets the same treatment as one you find, in the same
   action**: a Status naming whose turn it is, the routing reason in the
   body, and a Next-steps comment. A filed ticket with no
   next step is close to not having been filed.
7. **A ticket PORTED from a sibling repository is filed in the lane its content
   puts it in**, not all in `Backlog` (zx-sidekick#27): open questions →
   `Your input` with a checkbox question posted; a settled spec, with a plan or
   without → `Plan`, noting in the comment where a plan names the other
   project's code (#382), and then `Your sign-off`; a mockup →
   `Your sign-off`; a parent with sub-issues → `Backlog`, since its
   sub-issues show its state. Leave out tickets about the other project's own
   history or internals, and list them in the report instead.

## Routing a ticket

Every ticket you file states its route, with the reason:

```
Routing: ready to build — a tweak, no unexamined assumption.
Routing: Spec first — the respawn rule changes what every player sees.
Routing: straight to Build — a flaky test, no go needed (#551).
```

A pass tells a flaky test's card by that last line. A pass routes a flaky test's ticket it finds waiting in `Your sign-off` the same way as a new one, unless it changes what the test checks or holds a bigger fix (`build-slice`): that one waits for the go, and its routing line says so. A flaky test's ticket in `Backlog` follows the `Backlog` rule: it leaves only with the maintainer, or once its blocker is gone, and then it goes to `Build`. A ticket that players
notice only on a phone or tablet has the line "Noticed only on a phone or
tablet." in its body, and a pass tells its card by that line. Both decide
the order of the builds (the build cap, #551).

The route is a lane, and no label carries it (#450):

- **Ready to build** (no design question left, with a plan or without):
  `Your sign-off`, where it waits for the maintainer's go. That holds for a
  bug, a tweak and a chore too. A plan it lacks is written once the card
  moves to `Build`. A flaky test's ticket goes straight to `Build` (#551).
- **A design question still to settle**: `Spec`, or `Your input` with its
  checkbox question.
- **Not ready yet**: `Backlog`. A ticket there still needs design, waits on a
  blocker (named in its body), or is a parent with sub-issues. Once a
  ticket's blocker is gone, move it to `Your sign-off` if it is ready to
  build (a flaky test's ticket to `Build`, #551); one that still needs design stays in `Backlog`.

The maintainer disagrees by dragging the card elsewhere, and that is the
override. **Never add a Status option to carry a property**: reordering a
single-select replaces every option and clears every card's value.

**A card the maintainer drags to `Spec` means "your call, go"** (starquake-recompiled#26). The
first step there is choosing the route, not writing a spec: comment the route
with its reason, and move a ticket with no design question left (a bug, a
tweak or a chore included) on to `Your sign-off` (a flaky test's ticket to `Build`, #551). Only a real design question
gets a spec.

## Which backlog ticket is next

**The order of the `Backlog` column is the priority for what gets picked up
for a spec**, top first; the maintainer ranks it by dragging. (The order of
`Your sign-off` is the build priority, #450.) A pass never pulls from
`Backlog` on its own: a card leaves it only when the maintainer moves it, when
its blocker is gone and it is ready to build (it then goes to
`Your sign-off`; a flaky test's ticket to `Build`, #551), or when they ask in chat or a comment to "pick up the next
one", which means the **top** card.
Read the order through the API; the position sort is what the board shows.
Every board query pages (`--paginate`): the board holds more than 100 items,
and a single page silently misses the rest (#197).

```bash
gh api graphql --paginate -f query='query($endCursor: String) { user(login:"starquake"){ projectV2(number:6){
  items(first:100, after:$endCursor, orderBy:{field:POSITION, direction:ASC}){ pageInfo{ hasNextPage endCursor } nodes{
    content{ ... on Issue { number title } }
    fieldValueByName(name:"Status"){ ... on ProjectV2ItemFieldSingleSelectValue { name } } } } } } }' \
  --jq '.data.user.projectV2.items.nodes[] | select(.fieldValueByName.name=="Backlog") | "\(.content.number) \(.content.title)"' | head -1
```

Picking it up moves it to `Spec`, where the route is decided as above. Post a
Next-steps comment saying it was picked up and by whose request.

## Before a release

Production holds players' saved progress. A pull request that isn't
user-facing merges after one review, by an agent that the building session
briefed. So before @starquake gets the command to tag a release candidate,
separate agents read the risky changes since the last release once more
(#553). This is a step in the release ticket's plan, before its release
candidate step.

1. **Choose the commit.** It is the commit on `main` that will be tagged,
   and `main`'s CI passed on it: the tag retags the image that CI built for
   that commit, and `ci.yml` cancels CI on an earlier `main` commit once a
   newer one lands, so that commit may have no image. Use its full sha from
   here on, never "the newest commit on `main`": a pull request may merge
   while the agents read.
2. **Find the range.** It starts at the last release: the newest `vX.Y.Z`
   tag with no `-rc`. `git describe` would find a release candidate, so
   list the tags instead:

   ```bash
   git fetch origin --tags --quiet
   last=$(git tag -l 'v*' --sort=-v:refname | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | head -1)
   git diff --stat "$last" <sha> -- internal/store internal/players cmd/voidmarch
   git diff --stat -G'h\.saves|WithSave' "$last" <sha> -- internal/game
   git diff --stat "$last" <sha> -- proto internal/wire internal/server internal/players/handlers.go \
     internal/game/handler.go internal/game/frames.go internal/game/season.go
   git diff --stat "$last" <sha> -- .github deployments Dockerfile internal/config internal/health
   ```

3. **Read the code, not the pull requests.** There are three areas:
   - **Saved progress:** `internal/store`, its migrations included,
     `internal/players`, and `cmd/voidmarch`, which opens the database,
     loads the saved world and starts a new season. The hub saves from
     `internal/game` too, so this agent also reads, at the commit to tag,
     every send on `h.saves` and the hub's `startSaver` and `Run`, and
     the changes that step 2's `-G` line shows. A search finds them, so no
     list of files goes stale.
   - **Joining, and the protocol:** `proto/`, `internal/wire`, and the
     way a player gets in: registration in `internal/players/handlers.go`,
     routing in `internal/server` (`routes.go`), and the connection in
     `internal/game/handler.go`, `frames.go` and the hub's `admit` in
     `season.go`.
   - **Deploys:** `.github/`, `deployments/`, `Dockerfile`,
     `internal/config` and `internal/health`, whose `/healthz` is the
     deploy's health check.

   Start one separate agent for each area with a change in the range, all
   at once, at high effort. Its brief gives the range (`<last>..<sha>`), the
   area and its paths, the list of what must be fixed (below), and the
   Simple English rule. It asks for every finding, each with its file and
   line and what it would do to players. The brief leaves out what earlier
   reviews said, and your own view, so each agent judges the code itself.
4. **What must be fixed before the tag:** anything that could lose or
   damage saved progress, stop the server from starting on an existing
   database, let someone play as another player, or break a deploy. Each
   gets a ticket in the release's milestone, linked from the release
   ticket. The ticket goes to the top of `Your sign-off`. It keeps the go
   gate like any other ticket, and the tag waits until its fix is merged.
   `board.sh` sets the lane; the position needs the card's item id, and
   `updateProjectV2ItemPosition` with no `afterId` moves it to the top:

   ```bash
   .claude/scripts/board.sh state <n> "Your sign-off"
   item=$(gh api graphql -f query='{ repository(owner:"starquake", name:"voidmarch") { issue(number:<n>) {
     projectItems(first:10) { nodes { id project { number } } } } } }' \
     --jq '.data.repository.issue.projectItems.nodes[] | select(.project.number==6) | .id')
   gh api graphql -f query='mutation($item: ID!) { updateProjectV2ItemPosition(input:{
     projectId:"PVT_kwHOAA_wQM4Bk29o", itemId:$item}) { clientMutationId } }' -f item="$item"
   ```

5. **@starquake chooses what happens to every other finding**, in one
   comment on the release ticket with one checkbox question per finding,
   in the format CLAUDE.md gives (#529): a hidden `<!-- question -->` line,
   the question in bold, ⭐ on Claude's advice, and "Something else" last.
   Posting it moves the release ticket to `Your input` and adds the
   `question` label. Each box says what it does:
   - **Fix before the tag:** a ticket in the release's milestone, and the
     tag waits for it. This tick is that ticket's go, so it goes straight
     to `Build`.
   - **Fix later:** a ticket outside the milestone, routed like any other
     ticket (`Your sign-off` when it is ready to build).
   - **Leave it:** nothing is filed, and the release ticket says why.
   - **Something else**, see my comment.
6. **Record it on the release ticket**, in one comment: the commit that was
   read (its full sha), the range, which areas were read and which had no
   change, and each finding with what happens to it. The tag command in the
   Next-steps comment names that commit: *@starquake tags `v1.0.1-rc.1` on
   `main` at `<full sha>`.*
7. **Read again whenever the commit to tag moves on**: after a fix merges,
   before each later release candidate, and before the final tag. The range
   is then from the commit last read to the new one, with the same areas
   and the same rules. The final tag usually goes on the last release
   candidate's commit. Then nothing is left to read, and the record says so.

## The Next-steps comment: a new one whenever the state moves

Every open ticket carries a comment headed `> 🤖 **Next steps**`, stating
where the ticket is and what moves it.

**Post a NEW comment each time the state changes; never edit the previous
one.** The thread is the ticket's history. Nothing changed? Post nothing.
Write it as a reply ("folded your answers in; the plan's in the body; one thing
I didn't decide for you"), not a dashboard.

**Posting a checkbox question IS a `Your input` move.** Set the state, and add the
`question` label, in the same step, never later. Folding in the last answer
takes the label off in that same step (#228).

Content by state (a state line, then "Next:" naming the action and who takes
it):

- `Your input`: *Next: tick one box per question (or write a comment, or
  answer in chat and I'll write it back).* **Always include the questions**,
  as checkboxes in this comment: a `<!-- question -->` line, the question in
  bold, one box per choice, ⭐ on the recommended one, and "Something else"
  last (`design-slice` has an example). Never edit it afterwards.
- `Your sign-off`: *Next: drag the card to `Build` or comment `go` when you
  want it built (for a mockup, once it looks right, or tick its "Build it
  like this" box); a pass builds it into a PR.*
- `Spec` / `Plan`: *Next: Claude drafts it, decides the clear calls, and
  moves it to `Your sign-off`; nothing needed from you until then unless an
  open question comes up.*
- `Build`: *Next: Claude builds a PR and merges it once reviewed and green;
  a user-facing one waits for your test only when Claude's own test left
  something for you, and one that touches `.github/` or `deployments/` for
  your approval.*
- `Your test`: *Next: @starquake tries it on its preview,
  https://pr-<n>.voidmarch.bananajuice.net (the ticket's test plan, linked,
  if it has one), and says whether it works; Claude then records the
  approval and merges it.*
- `Your review`: *Next: approve the PR on GitHub (it touches `.github/` or
  `deployments/`), or answer its open review comments; a pass merges it.*
- `Backlog`: blocked (name the blocker), a record (no action), or still
  needing design (it waits to be picked up). A ticket that only waits for the
  go is in `Your sign-off`, not here.

## Reporting

End the pass with: **what moved** (and to what state), **what you built or
merged** (and what Dependabot merged), and above all **what's now waiting on
the maintainer** (the gate queue). Report what you chose not to do as plainly
as what you did: a build declined for lack of authorisation, a decision
refused, a flake you couldn't reproduce. In a loop, this becomes a push
notification only when something needs them.

## Loop form

"work the board every `<interval>`" / "…in a loop" runs this same pass on a
schedule (`/board` is the short form). Same contract, same build cap: up to
three builds at once, counting those still running from an earlier pass.

### Prefer a Monitor over polling

A persistent Monitor runs the poll in the shell, outside the agent's context,
and only a printed line wakes the agent: quiet minutes cost nothing. Arm it at
the start of a loop session (check it isn't already running first). What it
watches is derived from **what the pass acts on**; every omission has cost a
real miss on mediumrogue.

| signal | why the pass cares |
|---|---|
| issue/PR conversation comments not by @starquake-bot | the maintainer's answers and go signals |
| PR review comments (a different endpoint) | inline diff feedback |
| a tick by @starquake in your question comment or review comment, quiet for a minute (`questions.sh poll`) | an answer: `ANSWER on #N: <question> = <choice> <url>`, `REVIEW ANSWER on #N <path>: ...`, or `TWO TICKS on #N: <question> <url>` (ask which one was meant, in a new comment) |
| a new approving review by @starquake | what a PR touching `.github/` or `deployments/` waits for, and a user-facing one may get instead of a test |
| `hold` added / lifted | an override that stops or releases work |
| board Status transitions | a move to `Build` authorises a build |
| `main` going red | pre-empts everything |
| `main`'s head moving | something merged (Dependabot's included), and nobody is going to say so |
| standing work lanes (level-triggered) | authorised work that is merely waiting |

The monitor is `.claude/scripts/board-monitor.sh` (#507). **A loop on this
board always arms it.** Every hour a scheduled task runs
`.claude/scripts/board-loop-check.sh`, which sees only the monitor: a loop
without one reads as down, and the task asks for a restart. Starting and
stopping (the `board` skill has the same steps):

1. **Start**: run `bash .claude/scripts/board-loop-check.sh start`, which
   removes the marker that a stop left. Then run
   `BOARD_CHECK_PAUSE=0 bash .claude/scripts/board-loop-check.sh`: `running`
   means a monitor is up already, and a second one would send every event
   twice. Otherwise arm it as a persistent Monitor, from inside the Voidmarch
   checkout or one of its worktrees, up to date with `main` (an old branch
   runs an old monitor):

   ```bash
   bash .claude/scripts/board-monitor.sh
   ```

   The check counts a process whose command line is `bash ...board-monitor.sh`
   and whose working folder is in the Voidmarch checkout or one of its
   worktrees. Never run a copy from a temporary folder: a copy goes stale
   when the script changes on `main`.
2. **Stop** ("stop the board"): first run
   `bash .claude/scripts/board-loop-check.sh stop`, so the hourly check knows
   the loop is off on purpose. Then stop the monitor and end the schedule.

Why it's shaped like this:

- **Use the targeted GraphQL query, never `gh project item-list`, in a loop.**
  The targeted query costs 1 point; `item-list` costs about 100, and at a 60 s
  poll that exceeds the 5,000-points-an-hour GraphQL budget.
- **A failed poll is not an empty board.** Keep `|| true` on output that is
  emitted, and drop it from snapshots that are compared.
- **A short poll is not removed cards.** A paged read can succeed with only
  part of the board, and the next full one then reports every missing card as
  added (#295). A reading more than 5 cards under the most seen is skipped.
- **Never report your own board writes.** `board.sh state` records each write,
  and the monitor consumes one matching entry per transition. Consuming, rather
  than just matching, keeps a later genuine move to the same state visible.
- **A new monitor goes on from where the last one stopped** (#552). The app
  stops a monitor after 30 minutes, and the next one may start a little
  later. After every look the monitor saves what it saw: the time, the
  board, the approvals, the `hold` labels, `main`, the comments it printed
  and the questions' state. It keeps them in `board-monitor/` in the `.git`
  folder of the main checkout, beside `board-loop-check.sh`'s records,
  since a restart of the Mac empties the temporary folders. A new monitor
  looks at once and reports what changed in between, each event once. It
  reads comments from a minute before its last look, and drops the ones it
  printed already. A saved state more than a day old, or one it can't read,
  is dropped: the monitor starts from the present and prints a `STARTED`
  line, and the pass reads the whole board. A monitor holds its state folder
  with a pid file: a second one on the same folder prints
  `MONITOR ALREADY RUNNING` and stops, so leave the first one running. Any monitor other than the loop's, by hand or in a test, gets
  `BOARD_MONITOR_STATE` pointing at a folder of its own: in the shared one it
  would change what the loop's monitor sees.
- **The `STANDING work` line comes every 20 looks**, so one monitor's 30
  minutes always hold one.

With a Monitor armed, the scheduled tick is insurance only: about an hour.

### Pacing without a Monitor

Only where a Monitor can't run at all; the hourly check then reads this
board's loop as down. In dynamic `/loop` mode, pick the next delay from what
this pass found:

| This pass… | Next delay |
|---|---|
| merged, built, or is watching CI it pushed | ~5 min |
| folded in answers, replied, advanced a ticket | ~10 min |
| found new maintainer comments but nothing to do yet | ~15 min |
| found nothing (1st, 2nd, 3rd+ quiet pass) | ~20, ~40, 60 min |

Any activity resets to the top. After three quiet passes in a row, say so and
offer to stop.

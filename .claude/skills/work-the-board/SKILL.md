---
name: work-the-board
description: >
  Use when the maintainer says "work the board": do ONE triage-and-advance pass
  over Voidmarch's open issues and pull requests (plus recently closed ones, for
  late comments), moving each to its next step in the ticket workflow. Reply to
  comments, draft or refine specs and plans, decide clear design calls, build
  what is authorised (up to three at once), and merge PRs that are reviewed
  and green (a user-facing one once @starquake tried it on test and approved
  it, one touching `.github/` or `deployments/` once they approved it on
  GitHub; most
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

- **Gate states** (`Your input`, `Your sign-off`, `Your test`, `Your review`): work *stops*.
  The maintainer decides. You may ask; you never answer for them.
- **Work states** (`Spec`, `Plan`, `Build`): work *proceeds*. The state is the
  instruction, and acting on it needs no further permission.

**If it says "your", it is a gate.**

**Do not re-ask permission on a work state, however big or risky it looks.**
A load-bearing decision inside a `Build` is made and **surfaced in the PR** for
review: a judgement call with one recommended answer is decided and listed
under *Found in review*; only a genuinely open one is a review comment, and
the PR waits in `Your review` until the maintainer answers it.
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
  maintainer (`Your input`) with an answer block.
  When unsure which kind a question is, ask.
- **A ticket that is ready to build waits in `Your sign-off`** (@starquake,
  #450): a plan whose calls were all clear, a bug or tweak that needs no
  plan, a chore, and a mockup alike. It may have no plan yet; the plan is
  written once the card moves to `Build`.
- **Never approve a PR.** A PR that is not sensitive doesn't wait for
  @starquake: merge it once the separate agent's review is done, CI is green
  and every thread is resolved. **Never merge a sensitive one** (user-facing,
  or touching `.github/` or `deployments/`, the paths in `.github/CODEOWNERS`, #406)
  **without @starquake's approval** (`merge-pr`, Step 1): of its current head
  on GitHub, or, for a user-facing one, after a test and recorded on the PR
  (#490).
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
  or a `go` / `approved` comment on a `Your sign-off` ticket. A card that went
  to `Your input` during its build goes back to `Build` once answered: a go
  stays a go. Never build a `Your input` ticket, never a `Your sign-off` one
  without the go, and never pull one from `Backlog` (below). Some work needs
  no go: a red `main` (below), a defect found in a PR's review, and a review
  reply `fix`.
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
the only pre-emptions are a red `main`, a PR whose `merge-pr` gate is met,
and a direct maintainer request, and they are named as exceptions.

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
   before it (the strict ruleset refuses it otherwise).

1. **Enumerate.** `gh issue list --state open`, `gh pr list --state open`, and
   a recently-closed sweep for comments that landed after close. Drop anything
   labelled `hold`. **Re-read state from the API**, not from memory: a PR that
   was open last turn may not be now.

   **Read the comments, not just the states.** For every ticket at a gate,
   fetch its comments and look for the maintainer's answer block or go signal
   *after your last comment*. Scope that read by your last comment, never by a
   wall-clock window. An answer is a comment by @starquake; yours are by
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
      on GitHub at its current head, or after a test, recorded on the PR):
      merge them all
      (`merge-pr`), then re-pull. Only a PR opened by @starquake-bot or
      Dependabot from a branch in this repository can merge without that
      approval; anyone else's, @starquake's own included, waits for them
   3. then the pass's builds, up to three (see the cap), each branched off the
      freshly merged `main`

   Hand each item to the skill that owns that step:

| State | Action | Owner |
|---|---|---|
| unanswered comment (issue/PR) | reply: factual auto-post, substantive draft for OK | `issue-comment-replies` |
| new issue, in no lane yet | triage: an open design question → spec + questions → `Your input`; none left, or only clear calls you decide → `Your sign-off` (a bug, a tweak or a chore too); a plan it brings is checked first, in `Plan`. Can't be built yet → `Backlog`, its blocker named in the body. No route label in any lane (#450) | `design-slice` |
| **bug** in `Build` | reproduce → root-cause → **green PR** | debug → PR |
| `Spec` | **choose the route first** (see Routing): no design question left (a bug, a tweak, a chore) → comment the route → `Your sign-off`; otherwise draft the spec, decide each clear call into *Decisions* with its reason, and put the genuinely open ones in an answer block → `Your input` (or `Plan` if nothing is open) | `design-slice` |
| `Your input` | **stop**, UNLESS a new maintainer comment answers the block → write the answers into the body → nothing left open → `Plan`, or back to `Build` if the question came up during a build (a go stays a go, #450) | `design-slice` |
| `Plan` | write the plan → `Your sign-off` (#450). A plan already in the body (ported, or drafted earlier)? Check it against this repository, say in the Next-steps comment what does not fit, and move on to `Your sign-off`. Looks-driven? Its mockup first → `Your sign-off`. An open choice found while planning → `Your input` | `design-slice`, `mockup` |
| `Your sign-off` | **stop**: a ticket that is ready to build, or a mockup, waits for the maintainer's go (#450). The column's order is the build priority. UNLESS they signalled go (a `go`/`approved` comment, OR moved it to `Build`) → `Build` | `build-slice` |
| `Build` | build the slice → green PR → the separate agent's review → merge it if it is not sensitive (user-facing, or touching `.github/` or `deployments/`), has no test plan and carries no open question; else `Your test` if players can see it or it has a test plan (and nothing else holds it), else `Your review`. No plan that fits this repository? Write it into the body first and build it: the move was the go. More cards than the build cap? The rest wait in `Build`, taken in board order, top first (#450) | `build-slice` |
| `Your test` | **stop**: the top card's PR is on test; the rest wait in test order (#490). Keep it so: only the top card's PR has `deploy:test`, and its preview is deployed. When a drag changes the top card, label the new top card's PR first, then take the label off the old one. When @starquake says the top one works: 1. record their approval on it (`merge-pr`); 2. label the next card's PR; 3. take the label off the tested one; 4. rebase it if it is behind, and merge it. A problem they found → `Build`. A PR here isn't rebased before its test | `merge-pr` |
| `Your review` | **stop**, UNLESS its `merge-pr` gate is now met: @starquake approved the current head of a sensitive PR, or answered the last open question on any other → merge it. A user-facing PR whose last question is answered, and which isn't approved yet, goes to `Your test`. Do keep the PR mergeable: CI green, rebased locally if behind, and no thread left open that Claude has acted on (the ruleset refuses to merge with one). | `merge-pr` |
| reply to one of Claude's review comments | `fix`: fix, push, reply with the commit, **resolve the thread**; `skip`: acknowledge, resolve; `ticket`: file a new issue in the lane its content puts it in (`Your sign-off` if it is ready to build, else `Backlog`), reply with the link, resolve; anything else: answer in the thread (starquake-recompiled#77) | `build-slice` |
| PR with new maintainer comments | address them, re-push | rework |
| PR whose `merge-pr` gate is met | **merge it** (review or approval + green CI + threads + title + squash) | `merge-pr` |
| Dependabot PR (no issue, no card) | **never approved by hand**: the auto-merge workflow turns on auto-merge for Dependabot's own pushes, and GitHub lands them once the required checks pass. Before any push of yours, turn its auto-merge off (`gh pr merge <n> --disable-auto`) and check `autoMergeRequest` is null before and after the push; not null after it, turn it off again and don't merge until it reads null (the workflow turns it off too, as a backstop); from then on it merges only through `merge-pr`, after a separate agent's review recorded as `Reviewed at <sha>` under a `## Found in review` heading in its body. One that touches `.github/` (an actions bump, or the Playwright image tag you moved) also waits for @starquake's approval: say so in the report. One whose rebuilt bundle changes (a runtime dependency such as `phaser`) is user-facing, so it waits for @starquake's approval too. A direct bump in `/tools`: mirror its version into the Makefile's `GOLANGCI_VERSION` and push; it then merges through `merge-pr` once it is reviewed and green. Behind `main` with no commit of yours on it: comment `@dependabot rebase`, so Dependabot stays the pusher and auto-merge keeps working with no review round; never rebase it yourself for that, and never `update-branch`. Behind `main` after you pushed to it: Dependabot won't rebase it without dropping your commit, so rebase it locally and `--force-with-lease` (which re-signs its commits), with the auto-merge steps below, and it merges through `merge-pr` with a review. Push to it yourself otherwise only for what Dependabot can't do, below. Red only on bundle drift (a `frontend/` dependency that changes the bundle): rebuild the bundle on the branch, commit it, push, watch CI. Red on anything else: comment what broke on the PR. A push of yours that changes the diff (a new commit) dismisses an approval @starquake gave, so a sensitive one waits for them again; a clean rebase usually keeps it (#431). No auto-merge on one that should have it: say so in the report | rework |

3. **Post a Next-steps comment on every ticket whose state you moved** (below).
4. **The build cap: up to three builds at once, and ZERO is a valid pass**
   (@starquake, #382). Replies, advancement and merges are
   unlimited. Take the cards in `Build` in board order, top first (#450).
   Read that order from the board on every pass. `board.sh list` sorts by
   number, so read it with the query under *Which backlog ticket is next*,
   with `Build` as the lane and no `head -1`.
   Run up to three in parallel, each by its own agent in its own worktree,
   with its own temp-file prefix and its own separate reviewer agent
   (`build-slice`). The cap counts builders at work: a build still running
   from an earlier pass counts toward the three, and a PR that waits for
   review is not a running build (#464).
   **A card never waits for another PR because they share files**
   (@starquake, #464). Every build has its own worktree, so cards start in
   board order while the cap has room. Whoever merges second rebases onto
   `main` (the ruleset is strict) and fixes the conflicts, then:

   - runs `make check`, and `make test-e2e` too after a source conflict;
   - gets a new review after any conflict, even one only in docs, since the
     merge gate accepts only a clean replay of the reviewed work (`merge-pr`,
     Step 1). The exception is a PR with a recorded approval after a test: a
     conflict only in generated files needs no new review and no new test
     (#490);
   - waits for @starquake's approval again if it is sensitive and the
     rebase changed its diff, unless that recorded approval still covers it.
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
   `Your input` with the answer block posted; a settled spec, with a plan or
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
```

The route is a lane, and no label carries it (#450):

- **Ready to build** (no design question left, with a plan or without):
  `Your sign-off`, where it waits for the maintainer's go. That holds for a
  bug, a tweak and a chore too. A plan it lacks is written once the card
  moves to `Build`.
- **A design question still to settle**: `Spec`, or `Your input` with its
  answer block.
- **Not ready yet**: `Backlog`. A ticket there still needs design, waits on a
  blocker (named in its body), or is a parent with sub-issues. Once a
  ticket's blocker is gone, move it to `Your sign-off` if it is ready to
  build; one that still needs design stays in `Backlog`.

The maintainer disagrees by dragging the card elsewhere, and that is the
override. **Never add a Status option to carry a property**: reordering a
single-select replaces every option and clears every card's value.

**A card the maintainer drags to `Spec` means "your call, go"** (starquake-recompiled#26). The
first step there is choosing the route, not writing a spec: comment the route
with its reason, and move a ticket with no design question left (a bug, a
tweak or a chore included) on to `Your sign-off`. Only a real design question
gets a spec.

## Which backlog ticket is next

**The order of the `Backlog` column is the priority for what gets picked up
for a spec**, top first; the maintainer ranks it by dragging. (The order of
`Your sign-off` is the build priority, #450.) A pass never pulls from
`Backlog` on its own: a card leaves it only when the maintainer moves it, when
its blocker is gone and it is ready to build (it then goes to
`Your sign-off`), or when they ask in chat or a comment to "pick up the next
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

## The Next-steps comment: a new one whenever the state moves

Every open ticket carries a comment headed `> 🤖 **Next steps**`, stating
where the ticket is and what moves it.

**Post a NEW comment each time the state changes; never edit the previous
one.** The thread is the ticket's history. Nothing changed? Post nothing.
Write it as a reply ("folded your answers in; the plan's in the body; one thing
I didn't decide for you"), not a dashboard.

**Posting an answer block IS a `Your input` move.** Set the state, and add the
`question` label, in the same step, never later. Folding in the last answer
takes the label off in that same step (#228).

Content by state (a state line, then "Next:" naming the action and who takes
it):

- `Your input`: *Next: paste the answer block back filled in (or answer in
  chat and I'll write it back).* **Always include the block**: fenced, headed
  `# keep your pick, delete the rest`, one line per question with its options
  and a `(rec)`, then `notes =`.
- `Your sign-off`: *Next: drag the card to `Build` or comment `go` when you
  want it built (for a mockup, once it looks right); a pass builds it into a
  PR.*
- `Spec` / `Plan`: *Next: Claude drafts it, decides the clear calls, and
  moves it to `Your sign-off`; nothing needed from you until then unless an
  open question comes up.*
- `Build`: *Next: Claude builds a PR and merges it once reviewed and green;
  a user-facing one waits for your test, and one that touches `.github/` or
  `deployments/` for your approval.*
- `Your test`: *Next: @starquake tries it on test when it is its turn (the
  ticket's test plan, linked, if it has one), and says whether it works;
  Claude then records the approval and merges it.*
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
| a new approving review by @starquake | what a PR touching `.github/` or `deployments/` waits for, and a user-facing one may get instead of a test |
| `hold` added / lifted | an override that stops or releases work |
| board Status transitions | a move to `Build` authorises a build |
| `main` going red | pre-empts everything |
| `main`'s head moving | something merged (Dependabot's included), and nobody is going to say so |
| standing work lanes (level-triggered) | authorised work that is merely waiting |

```bash
# pipefail is LOAD-BEARING: every snapshot ends in `| sort`, and without it a
# failed `gh` returns 0 with no output, so every guard silently passes.
set -o pipefail
R=starquake/voidmarch
since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
SELF="${BOARD_SELF_SET_FILE:-${TMPDIR:-/tmp}/voidmarch-board-selfset}"
# Paged: the board outgrew one page of 100 items, and cards past it went unseen (#197).
GQ='query($endCursor: String) { user(login:"starquake"){ projectV2(number:6){
  items(first:100, after:$endCursor){ pageInfo{ hasNextPage endCursor } nodes{
  content{ ... on Issue { number } }
  fieldValueByName(name:"Status"){ ... on ProjectV2ItemFieldSingleSelectValue { name } }
}}}}}'
# No `|| true` on a snapshot: a failed call must FAIL so the diff is skipped.
snap_board(){ gh api graphql --paginate -f query="$GQ" --jq '.data.user.projectV2.items.nodes[]
  | select(.content.number != null) | "\(.content.number)|\(.fieldValueByName.name // "none")"' 2>/dev/null | sort -n; }
# One line per approval by starquake on an open PR; a re-approval after a push is a new line.
# Filtered on the server: every thread reply adds a COMMENTED review, so a PR's first 100 miss new ones.
AQ='{ repository(owner:"starquake", name:"voidmarch"){ pullRequests(states:OPEN, first:50){ nodes{ number
  reviews(states:[APPROVED], author:"starquake", last:20){ nodes{ submittedAt } } } } } }'
snap_approved(){ gh api graphql -f query="$AQ" --jq '.data.repository.pullRequests.nodes[]
  | .number as $n | .reviews.nodes[] | "\($n)|\(.submittedAt)"' 2>/dev/null | sort; }
snap_hold(){ gh issue list -R $R --state open --label hold --json number -q '.[].number' 2>/dev/null | sort; }
snap_main(){ gh run list -R $R --branch main --workflow CI --limit 1 \
  --json conclusion -q '.[0].conclusion // "none"' 2>/dev/null || echo none; }
# `main` moving means something merged, which is the signal a pass most often
# used to get by being told.
snap_head(){ gh api repos/$R/commits/main --jq '.sha' 2>/dev/null; }

# Guard the initialisation too: a failed first call would start from a lie.
# An empty board is not a failure, so wait only on the call itself. A paged
# read can also come back short without failing (#295): count the cards, start
# from the larger of two reads, and skip any later read well under the most seen.
cards(){ printf '%s\n' "$1" | grep -c '|'; }
until prev_s=$(snap_board) && again=$(snap_board); do sleep 30; done
[ "$(cards "$again")" -gt "$(cards "$prev_s")" ] && prev_s=$again
most=$(cards "$prev_s")
# A failed first read would report every standing approval as new.
until prev_a=$(snap_approved); do sleep 30; done
prev_h=$(snap_hold); prev_main=$(snap_main)
prev_head=$(snap_head); ticks=0
while true; do
  sleep 60
  now=$(date -u +%Y-%m-%dT%H:%M:%SZ)

  # Claude's own: by starquake-bot, or posted through starquake with the robot line before the bot.
  MINE='def mine: .user.login == "starquake-bot" or (.user.login == "starquake"
    and .created_at < "2026-11-27T21:00:00Z" and (.body | startswith("> 🤖")));'
  gh api "repos/$R/issues/comments?since=$since&per_page=30" \
    --jq "$MINE"'.[] | select(mine | not)
          | "COMMENT on #\(.issue_url | split("/") | last): \(.body | gsub("\n"; " ") | .[0:120])"' 2>/dev/null || true
  gh api "repos/$R/pulls/comments?since=$since&per_page=30" \
    --jq "$MINE"'.[] | select(mine | not)
          | "REVIEW COMMENT on #\(.pull_request_url | split("/") | last) \(.path): \(.body | gsub("\n"; " ") | .[0:100])"' 2>/dev/null || true

  # A set that was non-empty and is now empty is an outage until proven otherwise.
  if cur=$(snap_approved) && { [ -n "$cur" ] || [ -z "$prev_a" ]; }; then
    comm -13 <(echo "$prev_a") <(echo "$cur") | grep -E '^[0-9]+\|' | cut -d'|' -f1 | sed 's/^/APPROVED by starquake: PR #/' || true
    prev_a=$cur
  fi
  if cur=$(snap_hold) && { [ -n "$cur" ] || [ -z "$prev_h" ]; }; then
    comm -13 <(echo "$prev_h") <(echo "$cur") | grep -E '^[0-9]+$' | sed 's/^/HOLD ADDED: #/' || true
    comm -23 <(echo "$prev_h") <(echo "$cur") | grep -E '^[0-9]+$' | sed 's/^/HOLD LIFTED: #/' || true
    prev_h=$cur
  fi
  cur=$(snap_main)
  [ "$cur" != "$prev_main" ] && [ "$cur" = "failure" ] && echo "MAIN IS RED: CI failed on main"
  prev_main=$cur

  # An empty result is an outage, not an empty branch, so only act on a real sha.
  if cur=$(snap_head) && [ -n "$cur" ]; then
    [ "$cur" != "$prev_head" ] && echo "MAIN MOVED to ${cur:0:8}: something merged, reconcile and check it builds"
    prev_head=$cur
  fi

  # Board Status, every transition. Moves board.sh made are consumed and skipped.
  if ! cur_s=$(snap_board) || { [ -z "$cur_s" ] && [ -n "$prev_s" ]; }; then since=$now; continue; fi
  if [ "$(cards "$cur_s")" -lt $((most - 5)) ]; then since=$now; continue; fi
  [ "$(cards "$cur_s")" -gt "$most" ] && most=$(cards "$cur_s")
  printf '%s\n' "$cur_s" | while IFS='|' read -r n st; do
    [ -z "$n" ] && continue
    was=$(printf '%s\n' "$prev_s" | awk -F'|' -v k="$n" '$1==k{print $2}')
    [ "$was" = "$st" ] && continue
    if [ -f "$SELF" ] && grep -qxF "$n|$st" "$SELF"; then
      grep -vxF "$n|$st" "$SELF" > "$SELF.tmp" || true; mv "$SELF.tmp" "$SELF"; continue
    fi
    if [ -z "$was" ]; then echo "BOARD: #$n added as '$st'"; else echo "BOARD: #$n moved $was -> $st"; fi
  done
  prev_s=$cur_s

  # Level-triggered heartbeat: edge signals can't see work that is only waiting.
  ticks=$((ticks + 1))
  if [ $((ticks % 30)) -eq 0 ]; then
    waiting=""
    for lane in Build Plan Spec; do
      ids=$(printf '%s\n' "$cur_s" | awk -F'|' -v L="$lane" '$2==L{printf "#%s ", $1}')
      [ -n "$ids" ] && waiting="$waiting$lane: $ids"
    done
    [ -n "$waiting" ] && echo "STANDING work, outranks anything newly arrived — $waiting"
  fi
  since=$now
done
```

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

With a Monitor armed, the scheduled tick is insurance only: about an hour.

### Pacing without a Monitor

In dynamic `/loop` mode, pick the next delay from what this pass found:

| This pass… | Next delay |
|---|---|
| merged, built, or is watching CI it pushed | ~5 min |
| folded in answers, replied, advanced a ticket | ~10 min |
| found new maintainer comments but nothing to do yet | ~15 min |
| found nothing (1st, 2nd, 3rd+ quiet pass) | ~20, ~40, 60 min |

Any activity resets to the top. After three quiet passes in a row, say so and
offer to stop.

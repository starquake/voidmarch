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
through tickets and the board. The ticket is canonical, and a question about
a ticket or a PR is asked on GitHub, never in chat (CLAUDE.md, *How work
lands*, which also lists the few questions that stay in chat). A pass reads
the board, does every **work-state** step it can, carries out actions the
maintainer has already authorised (a go signal, an approving review), merges
what is reviewed and green, and **stops at every gate that is theirs**.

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
maintainer already opened.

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

- **Decide a clear design call; ask an open one** (#382; `design-slice`).
- **A ticket that is ready to build waits in `Your sign-off`** (#450), a
  flaky test's ticket aside (*Routing a ticket*).
- **Never approve a PR, and merge only through `merge-pr`**, whose Step 1
  says which PRs wait for @starquake (a sensitive one: user-facing, or
  touching `.github/` or `deployments/`) and what clears them. A PR that is
  not sensitive doesn't wait for them.
  Re-read the gate from the API at the moment you merge, never from a
  notification: a push that changes the diff dismisses an approval (a clean
  rebase usually keeps it, #431), and the maintainer can take it back. The
  same goes for CI: green before a push is not green after it.
- **Never approve a Dependabot PR.** Your part is keeping them mergeable
  (`merge-pr`, *Dependabot's PRs*).
- **Build only what's authorised**: a card the maintainer moved to `Build`,
  or a `go` / `approved` comment on a `Your sign-off` ticket. A mockup has no
  boxes, but an old tick in an old mockup's "Build it like this" box still counts (#608).
  A card that went
  to `Your input` during its build goes back to `Build` once answered: a go
  stays a go. Never build a `Your input` ticket, never a `Your sign-off` one
  without the go, and never pull one from `Backlog` (below). Some work needs
  no go: a red `main` (below), a defect found in a PR's review, a review
  reply `fix`, and a flaky test's ticket, except one in `Backlog` (#551).
- **Skip anything labelled `hold`** entirely: no comment, no build, no merge.
- **You post as @starquake-bot, with no attribution line.** CLAUDE.md
  (*Claude's account*) says how to tell your comments from the maintainer's.
- **Never bring a branch forward on the server** (CLAUDE.md): rebase locally
  and force-push (`merge-pr`, Step 4).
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
   before it (`merge-pr`, Step 4, which says which ones wait).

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
   question (an old mockup's boxes, #608), and of every open review thread
   that is your question (`ANSWER`, `TWO TICKS`, `WAITING`, or `SETTLING`
   for a tick less than a minute old, which you leave for the next pass).
   Scope the read of
   comments by your last comment, never by a wall-clock window. Which
   comments are yours: CLAUDE.md, *Claude's account*.

   **Read a ticket before answering anything about it**, including your own
   earlier comments. After a context break especially: a summary carries
   decisions, not what was already posted, so re-deriving and re-posting is the
   failure. If duplication already happened, own it in a NEW comment; never
   edit or delete the old one.
2. **Classify and act**, with **merges before builds** (work built before a
   pending merge lands on a stale base):

   1. cheap advancement (replies, labels, specs, plans, reminders)
   2. every PR whose `merge-pr` gate is met: merge them all (`merge-pr`),
      then re-pull. **The first session to act owns the PR** (#533): leave
      one whose latest record ends its first line with ` (in chat)` to the
      Assistant until it is a day old, unless it touches `.github/` or
      `deployments/` (`merge-pr` has the rule and the query).
   3. then the pass's builds, up to three (see the cap), each branched off the
      freshly merged `main`

   Hand each item to the skill that owns that step:

| State | Action | Owner |
|---|---|---|
| unanswered comment (issue/PR) | reply: factual auto-post, substantive draft for OK | `issue-comment-replies` |
| new issue, in no lane yet | triage by *Routing a ticket*: an open design question → spec + questions → `Your input`; none left, or only clear calls you decide → `Your sign-off` (a bug, a tweak or a chore too; a flaky test → `Build`); a plan it brings is checked first, in `Plan`. Can't be built yet → `Backlog`, its blocker named in the body | `design-slice` |
| **bug** in `Build` | reproduce → root-cause → **green PR** | debug → PR |
| `Spec` | **choose the route first** (*Routing a ticket*); with a real design question, draft the spec, decide each clear call into *Decisions* with its reason, and ask the genuinely open ones as checkbox questions → `Your input` (or `Plan` if nothing is open) | `design-slice` |
| `Your input` | **stop**, UNLESS the maintainer answered: every box question ticked once (an `ANSWER` line), or a new comment → write the answers into the body → nothing left open → `Plan`, or back to `Build` if the question came up during a build (a go stays a go, #450) | `design-slice` |
| `Plan` | write the plan → `Your sign-off` (#450; a flaky test's ticket to `Build`). A plan already in the body (ported, or drafted earlier)? Check it against this repository, say in the Next-steps comment what does not fit, and move on to `Your sign-off`. Looks-driven? Its mockup first → `Your sign-off`. An open choice found while planning → `Your input` | `design-slice`, `mockup` |
| `Your sign-off` | **stop**: a ticket that is ready to build, or a mockup, waits for the maintainer's go (#450). The column's order is the build priority. UNLESS they signalled go (a `go`/`approved` comment, OR moved it to `Build`, or an old mockup's tick, #608), or it is a flaky test's ticket (*Routing a ticket*) → `Build` | `build-slice` |
| `Build` | build the slice → green PR → the separate agent's review → test, merge or hand over as `build-slice` *Finish* says. No plan that fits this repository? Write it into the body first and build it: the move was the go. More cards than the build cap? The rest wait in `Build`, taken in the order the cap gives (#450, #551) | `build-slice` |
| `Your test` | **stop**: each card's PR runs at its own preview, `https://pr-<n>.voidmarch.bananajuice.net` (#490, #537), so @starquake tries them in any order. When @starquake says on GitHub that one works (a comment or an approving review): record their approval on it, rebase it if it is behind, and merge it (`merge-pr`; one approved in chat is the Assistant's, step 2.2). A problem they found → `Build`. A PR here isn't rebased before its test: a push restarts its preview. A card whose preview is gone (removed to make room for a newer one; at most 10 run) gets it back with `gh pr ready <n> --undo && gh pr ready <n>`, which keeps its head | `merge-pr` |
| `Your review` | **stop**, UNLESS its `merge-pr` gate is now met: @starquake approved the current head of a sensitive PR, or answered the last open question on any other → merge it, after the test that `build-slice` *Finish* asks for once the last question is answered. Do keep the PR mergeable: CI green, rebased locally if behind, and no thread left open that Claude has acted on (the ruleset refuses to merge with one). | `merge-pr` |
| reply to one of Claude's review comments, or a tick in its boxes (a `REVIEW ANSWER` line) | act on `fix`, `skip` or `ticket` as `build-slice` *Review the whole diff* says, and resolve the thread; anything else: answer in the thread (starquake-recompiled#77) | `build-slice` |
| PR with new maintainer comments | address them, re-push | rework |
| PR whose `merge-pr` gate is met | **merge it** (review or approval + green CI + threads + title + squash), except one that step 2.2 leaves to the Assistant | `merge-pr` |
| a release ticket | the read before a tag, the answers to its findings question, a new read after a fix merges, and closing the milestone after the final release | `release` |
| Dependabot PR (no issue, no card) | **never approved by hand**: keep it mergeable, and merge one that comes to `merge-pr`, as its *Dependabot's PRs* says | `merge-pr` |

3. **Post a Next-steps comment on every ticket whose state you moved** (below).
4. **The build cap: up to three builds at once, and ZERO is a valid pass**
   (@starquake, #382). Replies, advancement and merges are
   unlimited. Take the cards in `Build` in board order, top first (#450),
   with two exceptions (#551). A flaky test's ticket starts only when no other card in `Build` waits to start, except phone-only tickets: it goes before those. A
   ticket that players notice only on a phone or tablet comes last, after
   the flaky tests too, unless @starquake asks for it sooner, on the ticket
   or in chat (their words then go on the ticket). *Routing a ticket* says
   how a pass tells these cards.
   Read that order from the board on every pass. `board.sh list` sorts by
   number, so read it with the query under *Which backlog ticket is next*,
   with `Build` as the lane and no `head -1`.
   Run up to three in parallel, each by its own agent in its own worktree,
   with its own temp-file prefix and its own separate reviewer agent
   (`build-slice`). The board session starts that reviewer, so each builder's
   brief says to stop before the review and report back. Record the step
   `started` when the builder starts, and `review` when the reviewer starts
   ([`waiting.md`](waiting.md), #640). Each builder writes a body file fresh
   and reads it again right before `--body-file` (#527). **Each builder's
   brief names the rules in CLAUDE.md, *Check as much as the change needs,
   and do only what was asked*** (#635). The cap counts builders at work: a
   build still running from an earlier pass counts toward the three, and a PR
   that waits for review is not a running build (#464).
   **A card never waits for another PR because they share files**
   (@starquake, #464): cards start in the order above while the cap has
   room, and whoever merges second rebases (`merge-pr`, Step 4).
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
  as checkboxes in this comment, in the form `design-slice` gives. Never edit
  it afterwards.
- `Your sign-off`: *Next: drag the card to `Build` or comment `go` when you
  want it built; a pass builds it into a PR.* A mockup's comment ends with
  the one line `mockup` gives instead, with no boxes (#608).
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

**Then tell the Assistant session what is new**, at most once a pass, and
before you wait for a build. Record each big step of a build when it happens:
started, in review, merged (#640). Before work that the Assistant could start
too, say on GitHub that you do it. [`waiting.md`](waiting.md) has the rules
(#613).

## Loop form

"work the board every `<interval>`" / "…in a loop" runs this same pass on a
schedule (`/board` is the short form). Same contract, same build cap: up to
three builds at once, counting those still running from an earlier pass.

### Prefer a Monitor over polling

A persistent Monitor runs the poll in the shell, outside the agent's context,
and only a printed line wakes the agent: quiet minutes cost nothing. Arm it at
the start of a loop session (check it isn't already running first). What it
watches is derived from **what the pass acts on**:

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
without one reads as down, and the task asks for a restart. Start: `board`
skill, *Starting a loop session*; stop: `board`, *Stopping* (marker first).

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

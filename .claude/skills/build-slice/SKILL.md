---
name: build-slice
description: >
  Use whenever an authorised Voidmarch ticket gets built: "build #NN", "go ahead
  and implement it", "execute the plan", "resume #NN", a ticket moved to
  `Build` on the board, or a `go` / `approved` comment on a `Your sign-off`
  ticket. Also for bugs and tweaks small enough to need no plan, once they
  have the go. Executes the plan task by task on ONE PR: branch
  `<issue>-<slug>`, failing tests first, `make gate` (and `make test-e2e`
  for the client) green per signed one-line commit (once, on the finished
  work, for a small change), CI watched after every
  push, a separate agent's review, then
  `merge-pr` merges it. When players can see it or its ticket has a test
  plan, Claude first tests it itself, and it moves to `Your test`, to be
  tried on its preview, only when that test left something for @starquake (or it
  has a test plan but isn't user-facing). It moves
  to `Your review` when it touches `.github/` or `deployments/` or carries an
  open question. Trigger even if the user
  doesn't say "skill".
---

You execute an authorised plan from a ticket, task by task, on one PR.
Precondition: the build is authorised. The maintainer moved the card to
`Build`, or gave a `go` / `approved` comment at `Your sign-off`. A mockup
has no boxes, but an old tick in an old mockup's "Build it like this" box still counts
(#608). Every ticket
that is ready to build waits in `Your sign-off` for that go (a flaky test's ticket to `Build`, #551): a plan whose
design calls were all clear, a bug or tweak that needs no plan, a chore
(@starquake, #450). A ticket with an open question (`Your input`), or one in
`Your sign-off` with no go yet, is not authorised: stop, and leave it there
or route it to `design-slice`. A flaky test's ticket needs no go: it goes
straight to `Build` when it is filed, or found waiting in `Your sign-off` (#551).
A card that went to `Your input` during its
build goes back to `Build` once the question is answered: a go stays a go.
Builds run in the board session (#527). In the Assistant session, a go moves
the card to `Build`, with a Next-steps comment, and the board starts it.
Up to three builds run at once, each in its own worktree with its own review
(`work-the-board`, the build cap); cards beyond that wait in `Build`, in
the order the cap gives (#551). A build never waits for another PR because they share files: whoever
merges second rebases and fixes the conflicts (#464). A new test goes in a
new file when that is easy, so the rebase stays clean.

**The go (the card moved to `Build`, or a `go` / `approved` comment) holds
even when the plan does not fit**: missing (a ticket in `Your sign-off` may
have no plan yet, #450), or naming code this repository doesn't have (a ticket
ported from a sibling project). Write the plan into the body before the first
commit, say so in a comment, and build it; don't send it back for sign-off
(zx-sidekick#27). What you would still never do is start a build on a ticket
with no go: it waits in `Your sign-off`. A flaky test's ticket is the
exception (above).

## Setup

- Set the card to `Build` (`.claude/scripts/board.sh state <n> "Build"`).
- Branch from an up-to-date `main`, named `<issue>-<slug>` (e.g.
  `1-single-player-sandbox`). In a worktree, run every `git` command inside it;
  never `git checkout` in the shared checkout while another agent may be
  working there.
- **`frontend/node_modules` is never a symlink to another worktree's**
  (#527). `make check` runs `npm ci`, and `npm ci` empties the folder
  first: through a link, it empties the other worktree's. Run `npm ci` in
  your own worktree. Linking or copying `build/` is fine.
- **Worktrees and helper files in the temporary folder can vanish**, after a
  restart or a nightly cleanup (#527). Push work early. Before you make a
  lost worktree again, run `git worktree prune`.
- Re-verify the plan against the current tree before the first commit: the
  named symbols still exist, and nothing merged since moved the ground. Surface
  drift rather than improvising.
- **Resuming?** The issue's ticked checkboxes plus the branch's commits are
  the progress record. Confirm they agree, and pick up at the first unticked
  task.

## The task loop

1. **Failing test first** where the plan says so (a Go test beside the code,
   `test/integration/`, a TypeScript test under `frontend/`, or a Playwright
   spec in `frontend/e2e/`), and confirm it fails for the right reason. A test
   that can never run (skipped, unreachable) is worse than none: check it
   actually ran.
2. Implement. Keep the art rule (CLAUDE.md): only mechanics and items that
   exist in Foozle's "Void" packs, recolored or tinted at most, as committed
   PNGs under `internal/web/static/assets/`. A change to `frontend/` rebuilds
   the bundle in `internal/web/static/js/` and commits it with the change that
   moved it, since the gate fails on drift.
3. **Gate on the exit code, never on grepped output.** Run it before every
   commit. For a small change, run it once, on the finished work, and again
   only when the work changes or the gate fails (#635):

   ```bash
   if make gate > "$TMPDIR/check.log" 2>&1; then echo "GATE PASS"; else echo "GATE FAIL"; tail -40 "$TMPDIR/check.log"; fi
   ```

   `make gate` runs `make check`: lint, the TypeScript check, lint and tests,
   bundle drift, the build and the Go tests with coverage. For a docs-only
   change (every file in `docs/` or `.claude/`, or a top-folder `.md` other
   than `THIRD-PARTY.md`) it runs only `make test-scripts`, as CI does
   (#619). Anything touching the client
   (`frontend/`, the bundle, `internal/web/`, or what the server sends it) also
   runs `make test-e2e` the same way, since `e2e (chromium)` and
   `e2e (firefox)` are required checks. The tool shell is zsh: never pipe the
   gate into `tail` and read `$?`, since that's the pipe's status.
4. One commit per task. The message is a plain one-line capitalized subject
   saying what: no body, no trailer. Commits are @starquake-bot's, signed with
   its SSH key (the ruleset refuses unsigned ones). Stage explicit paths
   (`git add <path> …`), never `-A` or `.`. Push, then tick the task in the
   issue's *Plan*.
5. **Watch CI to completion in the foreground and read EVERY job**, for the
   commit you just pushed (a stale run shows for a few seconds after a push):

   ```bash
   while gh pr checks <n> --json bucket -q '.[].bucket' | grep -q pending; do sleep 30; done
   gh pr checks <n> --json name,bucket -q '.[] | "\(.bucket)\t\(.name)"'
   ```

   The required ones are `lint`, `build`, `e2e (chromium)`, `e2e (firefox)`
   and `docker`. A subagent is never woken by its own background task, so
   don't background the watch and end. **A flaky test is a bug**: reproduce it,
   root-cause it, and fix the cause. A re-run unblocks a PR; it doesn't end
   the flake. Going straight to `Build` covers only the test (#551). A
   small game fix found while fixing the test stays in the PR: the PR then
   says `User-facing: yes`, and Claude tests it before the merge. A change
   to what the test checks, or a bigger fix, gets its own ticket in
   `Your sign-off`, which waits for the go. Its routing line says so: `Routing: ready to build — changes what <test> checks, so it waits for the go (#551).` (for a bigger fix: `Routing: ready to build — a bigger fix found through <test>, so it waits for the go (#551).`) Waiting for the right state, or reading the player's own state instead of a shared one, is a fix, not a change to what the test checks. The test must still prove the same behavior. Waiting means waiting for the condition the test checks. A longer timeout with no known reason, or retrying an assertion that should already hold, is loosening. No test is removed, skipped, given retries or loosened
   to make it pass.

**Behind `main`?** Rebase locally (`git fetch origin && git rebase origin/main`),
re-run the gate, `git push --force-with-lease` (`merge-pr`, Step 4). Never
merge `main` into the branch and never `gh pr update-branch` (CLAUDE.md), and
linear history refuses a merge commit.

## The PR

Open it early as a draft. **Every PR closes exactly one issue.** A closing
keyword is the only link GitHub shows both ways (the issue's card and
*Development* section show the PR; the PR shows the issue), and `Part of #NN`
alone links nothing (#343).

- **A ticket built in one PR**: the body starts `Closes #NN`, but only if this
  PR completes every task in the ticket's plan. A task left for the maintainer
  (a settings change, a manual step) counts as open: a `Closes` would shut the
  ticket on merge with that task still undone (starquake-recompiled#22).
- **A ticket whose plan has several PRs**: when its build starts, give each PR
  a sub-issue, titled `<topic>: <the PR's name>`, its body naming the parent
  and the PR's tasks (the parent's plan stays the progress record):

  ```bash
  id=$(gh api repos/starquake/voidmarch/issues/<sub> --jq .id)
  gh api -X POST repos/starquake/voidmarch/issues/<parent>/sub_issues -F sub_issue_id="$id"
  ```

  Put each sub-issue in the parent's lane (`board.sh state <sub> "<state>"`),
  never `Backlog`, where a pass would take it for a new ticket. The PR's body
  starts `Closes #<sub>`, then `Part of #<parent>`.
- **A partial PR already merged** can still be linked: adding `Closes #<sub>`
  to its body makes the link but closes nothing, so close the sub-issue by
  hand.

**The body is a guide to reviewing, not a defence**: the separate agent reads
it beside the diff, and @starquake reads it when the PR waits for them (a
sensitive PR, or an open question).

0. **The PR body carries no attribution line** (CLAUDE.md): you open it as
   @starquake-bot, and the author's name says who wrote it.
1. **A `User-facing: yes` or `User-facing: no` line**, on its own at the
   start of the body, with the reason in a few words (#406). `yes` when
   players can see or feel the change; it makes `merge-gate.sh` hold the PR
   for @starquake's approval, or Claude's judgement after its own test, even
   when none of its user-facing paths changed. Never write `no` to get past
   those paths: the script counts them whatever the line says.
2. **A `Test plan:` line** linking to the ticket's `## Test plan`
   (*The test plan*), or saying in a few words why there is none (#435).
3. **`## Where to look`**: the two or three choices the maintainer
   might disagree with, each naming its file. None? Say so in one line.
4. **A PR that adds or grows assets** gives the boot download size before
   and after (#465). Waiting for the download is fine, so there is no
   budget, but the size is on record.
5. **A breaking change gets a `Breaking:` line**, saying in a few words what
   breaks: saved data, the protocol, or both (#506). The release notes list
   the PRs that have one. A PR that breaks nothing leaves it out.
6. `---`, then *Mechanically verified — skip unless curious.* and ONE short
   paragraph: which gates passed and what was checked.
7. **Other work you noticed**, if any, as a short list at the very end
   (#635). Don't build it, and file no ticket until @starquake asks for it. A
   flaky test still gets its ticket.

Comments follow the same rule: the answer goes in the **first line**. The PR
title becomes the squash commit's subject on `main`, so it follows the commit
rule too: one plain capitalized line. Keep mechanical churn (formatting,
renames) in its own commit; the rebuilt bundle is the exception and travels
with the `frontend/` change that moved it.

## The test plan

Write the ticket's test plan, where a hand check makes sense (#435), before
the review, so the reviewer reads it too. It is a `## Test plan` section
after `## Plan` in the ticket body:

- It starts with where to test: the PR's preview,
  `https://pr-<n>.voidmarch.bananajuice.net`, once the PR is ready for
  review (*Finish*).
- Then one box per check: what to do, then what should happen.
- It holds only checks a person can do and the specs can't: real browsers
  and devices (a mouse lock, fullscreen, touch, a scaled display), input,
  and how something looks or sounds. Balance and feel are play-test
  questions, not boxes.
- Its boxes are @starquake's, and they are not plan tasks: they don't
  decide between `Closes` and `Part of`.
- Keep it current when a review changes what to check. A failed check comes
  back as a comment on the PR.
- **A call you decided in review that players can see or feel** gets one
  line at its end, under `### Chosen while building` (#506): what you
  chose, the other option, and where to see it. These lines are not boxes:
  the merge confirms them all. @starquake can change any of them before
  that; build the other option, and test the PR again. Such a line makes a
  test plan, even with no box, so you run the test plan yourself. The line
  goes in the "For @starquake" list, and so makes the PR wait in
  `Your test`, only when it is one of the kinds that list holds (*Run the
  test plan yourself*). If the ticket has no test plan yet, add a
  `## Test plan` section after `## Plan` for it (`merge-pr` looks for that
  heading). Then change the PR body: its `Test plan:` line links to it, and
  its `User-facing:` line says `yes`, since players see or feel the line:

  ```markdown
  ### Chosen while building
  - C opens the squadron screen only while the ship is down. Other option:
    at any time. See it: press C while flying, then while down.
  ```

## One critique of the look

A PR whose value is how it looks or moves (a screen, the HUD, an effect, an
animation) gets one critique round (#639). A bug fix that leaves the look
alone doesn't. Do it when the build is finished, **before the review**
(*Review the whole diff*), so the review reads the fixes too and no review
is wasted.

1. Take pictures of the running game, on a server of your own (*Run the test
   plan yourself* says how). When it moves, take a row of frames a few tenths
   of a second apart, since an agent can't watch a video file.
2. Give a fresh agent, at medium effort at most, the full paths of the
   pictures, the ticket's goal and its approved mockup if it has one, and
   nothing else: not your own opinion, and not the code. Ask it
   to judge like a picky expert, worst point first: too much movement,
   clutter, repeated text, overlap, and what is hard to read in a fight.
3. Fix the worst points once. The approved mockup and @starquake's own words
   win over the critique: drop a point that goes against them, and don't
   list it as weak.
4. Then stop: no second round, not even after a later fix. Write in the PR
   body at once that the round is done, what you fixed and what is still
   weak. What is still weak also goes in the "For @starquake" list (*Run the
   test plan yourself*), so you don't merge the PR on your own test.

This is not the code review, which every PR still gets.

## Review the whole diff

Before the PR is handed over or merged, a **separate reviewer agent** reads
the change as a reviewer would, all of it against `main`, not just the last
commit (starquake-recompiled#74; #374). Brief it with the PR, the ticket (its test plan
included) and what to look at, including the list of what the gates cannot
see (below), never with your own conclusions, so its read isn't anchored
on yours. Pick its effort for the change: low for config and one-liners,
medium for everything else, never higher (#634). It reports; you act on what it finds. **Its report names the full sha of the
head it read** (`git rev-parse HEAD`), and you record that sha. Read the
diff yourself too:

```bash
git fetch origin && git rev-parse HEAD && git diff origin/main...HEAD
```

The gates prove it compiles, lints and passes its tests. They cannot see:

- **Leftovers**: code, names, comments and docs from an earlier iteration, or
  from a design the maintainer changed along the way. A lint catches an unused
  function; it does not catch a comment describing behaviour that is gone.
- **The ticket**: each item in *Decisions*, and the approved mockup, against
  what the code actually does.
- **States and inputs**: what every key, stick and button does in every state
  of the thing built; what a key or button still held does when a screen
  changes under it; what crosses between goroutines, and between the server
  and each client (a player joining, leaving or dropping mid-game).
- **Tests** that assert the decisions, not the current implementation.
- **Loading**: nothing loaded, decoded or made on first use during play
  (CLAUDE.md, #465). A file fetched after the game starts, a sound decoded
  when it first plays, a glow, text or shader made when it is first drawn:
  each belongs at boot.
- **Art**: every sprite, mechanic and item the change adds exists in Foozle's
  "Void" packs, changed by recolor or tint at most, and is named in the
  ticket's *Art constraint*.

**Sort each finding by this rule** (#506).

- **A defect** has one right answer: a bug, leftover code or a stale
  comment, a name from an earlier iteration, a test that does not test what it
  says. **Fix it without asking**, in its own commit. Not sure it is a
  defect? Sort it as a call, below.
- **Ask @starquake only about these**, at most three questions per PR in
  total. Only the first two kinds may go past three:
  - what a later commit can't undo outside the game, such as anything
    public. **A breaking change to the game is fine except in the middle of
    a game** (CLAUDE.md), saved data and the protocol included. Decide those
    yourself and give the PR body a `Breaking:` line (*The PR*), so the
    release notes can name it. The server must still start on an existing
    database;
  - accounts, money, security and the merge rules;
  - a change to something @starquake said in their own words, or to an
    approved mockup. A change to a plan you wrote yourself doesn't count;
  - two options that are both good, where players would notice the
    difference.

  Ask every question of the first two kinds. Then ask the last two kinds,
  most important first, only while the total stays at three or below, and
  decide the rest like any other call.
- **Decide everything else yourself, after two checks:**
  - **Would a player miss it or run into it, and is the fix small and inside
    this ticket?** Then fix it now. Don't leave it and don't file it.
  - **Is it about what a player sees?** Then look at it in the running game
    first, on a server of your own (*Run the test plan yourself*), not only
    in the code (#480).
- **Write each decided call down.** One that players can see or feel goes in
  the ticket's test plan, under *Chosen while building* (*The test plan*).
  Any other goes in the PR's *Found in review*.

Ask by posting a review comment on the line it is about. It says what is
wrong and what you recommend, and **ends with three boxes** (#529), one per
answer, each saying in one concrete line what that answer does for this
finding, the recommended one starting with ⭐ (#267): `fix` names the change
it makes (the alternative, when the recommendation is to keep it as built),
`skip` what stays as built, `ticket` what gets filed for later while the PR
stays as it is. @starquake ticks one, or replies with the word. A bare
"Reply `fix`, `skip` or `ticket`" is unclear, above all when the
recommendation is to keep it as built:

```markdown
<!-- question -->
**What should happen here?** Tick one box, or reply `fix`, `skip` or
`ticket`. ⭐ is Claude's advice.

- [ ] **`fix`:** screens behind the intro are only made inert again, so the
  join screen shows faintly through the intro.
- [ ] ⭐ **`skip`:** they stay hidden until the intro closes.
- [ ] **`ticket`:** this PR stays as it is, and the choice is filed as a new
  ticket.
```

Never edit the comment afterwards, so you can't undo a tick (#529).

Post it with:

```bash
gh api repos/starquake/voidmarch/pulls/<n>/comments \
  -f commit_id="$(git rev-parse HEAD)" -f path=<file> -F line=<line> -f side=RIGHT \
  -f body="$(cat finding.md)"
```

| reply starts with, or the box ticked | Claude |
|---|---|
| `fix` | makes the change the comment's `fix` line names (or as the reply amends), pushes, replies with the commit, and resolves the thread |
| `skip` | leaves it, replies to acknowledge, and resolves the thread |
| `ticket` | files it as a new issue in the lane its content puts it in (`Your sign-off` if it is ready to build, else `Backlog`; a flaky test's ticket to `Build`, #551), replies with the link, and resolves the thread |

Any other reply is a question or an extra comment: answer it in the thread,
and act on it only when it asks for a change. Resolve a thread once it is
acted on and nothing is left to answer; **the ruleset blocks merging while any
conversation is unresolved**, so a thread left open holds the PR. Resolving
takes the thread's node id:

```bash
gh api graphql -f query='{ repository(owner:"starquake", name:"voidmarch") {
  pullRequest(number:<n>) { reviewThreads(first:50) { nodes { id isResolved
    comments(first:1) { nodes { databaseId } } } } } } }'
gh api graphql -f query='mutation { resolveReviewThread(input:{threadId:"<id>"}) { thread { isResolved } } }'
```

Replies arrive through the board monitor, which watches PR review comments,
and a tick arrives as a `REVIEW ANSWER` line once it has not changed for a
minute (`TWO TICKS`: ask which one was meant, in a reply). A
finding with no line to anchor to (something missing) goes on the file's first
changed line, saying so.

The PR body gets a *Found in review* section. It opens with the line
`Reviewed at <full sha>` for the head the separate agent read, then lists
each defect fixed, with its commit; each call you decided that players
can't see or feel, fixed or kept, with its reason; how many are under
*Chosen while building* in the test plan; and how many are waiting as
comments (or that there were none). `merge-pr` merges only that commit or a
rebase of it, so the fixes themselves get reviewed again: have the agent read
the new head and add a new `Reviewed at` line (the last one counts). A PR
with questions still open moves to `Your review`; the maintainer's replies
are part of the review.

## Run the test plan yourself

A ticket with a test plan gets your own run of it after the review, before
the PR is merged or its card moves to `Your test` (#506).
A user-facing PR whose ticket has no test plan gets the same run: check in
the running game that what the ticket asks for is there. This test decides
who merges (#514): with nothing left for @starquake, you do.

- **A check that a spec can do becomes a spec**, in this PR. Do the rest by
  hand on a server of your own, never on test: `PORT=<free port>
  DB_PATH=<scratch file> make server`, in the built-in browser pane or with
  Playwright. Up to three builds run at once, so never use the default port
  or database, and stop the server when you are done. Look at every screenshot you take, not
  only at the page's state. Check each *Chosen while building* line too.
  Any commit made in this step, a spec or a fix, makes a new head: have it
  reviewed (a new `Reviewed at` line).
- **What the hand check looks for**, from what @starquake found in earlier
  tests. When they find a mistake after a PR you merged on your own test,
  write it on its ticket and add a check for it here (#514).
  - Chromium and Firefox both, a normal computer window (1280x720 or
    larger) and a phone in landscape. The specs' 640x360 page hides a lot.
  - What comes after a change of state: go down, respawn and do it again;
    leave fullscreen with Esc; reload; switch squadron.
  - Whether @starquake can do each box on the PR's preview. Development
    keys do nothing there.
  - Whether there is a difference to see, and whether the ticket's reason
    is true in the running game (#480).
  - Which setting changes which sound (#437), and loading over a slow
    connection, on a first visit and a return (#469).
  - Looks: sizes, capitals, margins, alignment and the mouse cursor.
- **A mistake you are certain of is fixed first**: fix it, and run that
  check again. A big change is discussed on the ticket: move the card to
  `Your input` until it is settled.
- **Post the outcome on the ticket in three lists**, with screenshots:
  - **Works:** each box, and whether a spec or a hand check covers it.
  - **For @starquake:** only how something looks, sounds or feels, a
    check that needs a real phone, two good options that players would
    notice, and what is hard to undo after the merge (not a breaking change
    to the game, *Review the whole diff*). What the critique left weak
    (*One critique of the look*) goes here too. A *Chosen while building* line
    goes here only when it is one of these.
    If the list is empty, say so.
  - **Fixed:** what you found and fixed.

  The boxes stay for @starquake to tick, and the outcome is not their
  approval. The screenshots go on the orphan branch `test-screenshots`
  under `<issue>/` (it is never merged or deleted), embedded as
  `https://github.com/starquake/voidmarch/raw/test-screenshots/<issue>/<file>.png`.
  Never on the PR's branch, which would carry them to `main`.
  `test-screenshots` is public, so before a screenshot goes up, crop the
  browser's own bars off and check it shows nothing private: tabs and
  addresses can (#527). Its history is never rewritten without @starquake.
  **A replaced screenshot gets a new file name** (`-v2`, `-v3` and so on),
  and every embed changes to it: GitHub keeps a cached copy for each
  address, so the old picture stays visible under the old name (#526).
- **Then the list decides** (#514):
  - **"For @starquake" is empty, and the PR is user-facing:** record your
    judgement on the PR (`merge-pr`, *Recording Claude's judgement*),
    linking the outcome, and merge it with `merge-pr`. The outcome is on
    the ticket first, so @starquake can look at it after the merge.
  - **It is not empty, or the PR has a test plan but isn't user-facing:**
    the card moves to `Your test` (*Finish*).

  If @starquake says "ask me again", `merge-pr` says what changes.

## Finish

- Docs: update `README.md` / `CLAUDE.md` if anything they say changed, and
  `docs/design.md` if the design it records moved.
- **A mockup in the ticket?** Its image must reach `main` in this PR. Once
  merged, repoint the embed from `/raw/<branch>/` to `/raw/main/`, because
  merging deletes the branch and a branch embed 404s.
- `gh pr ready <n>` and watch CI green. **Never approve.** A PR that
  changes what is in the game's image gets its preview then, and again on
  each push: `https://pr-<n>.voidmarch.bananajuice.net` (#537).
- **Re-read the ticket's plan before handing over.** Every box this PR covers
  is ticked. If any box is still open, including one that's the maintainer's,
  the PR body must say `Part of #NN`, not `Closes #NN`; fix it now.
- **Check the ticket's sub-issues too** before writing `Closes #NN`:
  `gh api repos/starquake/voidmarch/issues/<n>/sub_issues -q '.[] | select(.state=="open") | .number'`.
  Any still open (other than ones this PR closes) means `Part of #NN`
  (starquake-recompiled#84). A PR for a sub-issue says `Closes` only for that
  sub-issue, never for its parent.
- **Then say who is next.** Move the PR's sub-issue with its card, if it has
  one, and post a Next-steps comment that lists any task still open after
  the merge, with whose it is.
  - **Not sensitive, no thread open, no test plan:** merge it now
    (`merge-pr`).
  - **Players can see it, or its ticket has a test plan (a *Chosen while
    building* line makes one), and it touches no `.github/` or
    `deployments/` file and has no question waiting:** run the test plan
    yourself first (*Run the test plan yourself*). Its "For @starquake"
    list is empty and it is user-facing? Record your judgement and merge it
    (`merge-pr`, #514).
    Otherwise move the card to **`Your test`** (#490). *Next: @starquake
    tries it on its preview, https://pr-<n>.voidmarch.bananajuice.net (the
    ticket's test plan, linked, if it has one).* Every PR there has its own
    preview (#537), so there is no order to keep and no label to move. Their
    "works, approved" is the approval: `merge-pr` records it and merges.
  - **It touches `.github/` or `deployments/`, or a question waits:**
    move the card to **`Your review`** (NOT `Your sign-off`, which is the
    pre-build gate). *Next: approve the PR on GitHub (it touches `.github/`
    or `deployments/`), or answer its open review comments.*
    A PR that players can see or feel, or whose ticket has a test plan,
    is tested once its last question is answered and it isn't approved
    yet. Run the test plan yourself (*Run the test plan yourself*), again
    if a `fix` reply added commits: a user-facing one merges on your
    judgement when the "For @starquake" list is empty, else it goes to
    `Your test`. One that
    touches `.github/` or `deployments/` still waits for @starquake's
    approving review on GitHub.

---
name: merge-pr
description: >
  Use whenever a Voidmarch pull request should be merged or landed: "merge
  #NN", "land this PR", "merge the ready PRs", or a board pass finding a PR
  that is reviewed and green, or one that @starquake approved. Runs this
  repo's merge checks: for a PR touching `.github/` or `deployments/`,
  @starquake's approving review of the current head commit (NEVER merge one
  without it); for a user-facing one, that review, their approval after a
  test, or Claude's own test that left nothing for them, recorded on the PR;
  for every PR, the separate reviewer agent's review; then
  green required checks, every review thread resolved, a title that still
  describes the diff, and a local rebase if behind, then squash-merges as
  @starquake-bot. Most Dependabot PRs merge themselves through a workflow.
  Trigger for any merge request even if the user doesn't say "skill".
---

**Claude merges its own PRs once they are reviewed and green** (#373,
decision 8), **except a sensitive PR**: a user-facing one, or one whose diff
touches `.github/` or `deployments/`, the two paths `.github/CODEOWNERS` gives to
@starquake (#406). User-facing (CLAUDE.md) means the paths `merge-gate.sh`
lists in `user_facing`, or a `User-facing: yes` line in the PR body. That one is mergeable only with @starquake's approval
(after a test, as below, or their approving review of its current head
commit), or with Claude's judgement after its own test (#514, below). **A
PR whose ticket has a `## Test plan` waits for one of these too** (#435),
and a *Chosen while building* line under it makes one, even with no box
(#506). Claude's judgement counts there only when the PR is user-facing.
`merge-gate.sh` doesn't read a ticket's body, so check it yourself in Step 1.
A PR that touches `.github/` or `deployments/` needs their approving review
on GitHub, whatever any test says.

**Recording an approval after a test** (#490): when @starquake says a PR
works on its preview and approves it in chat or in a comment on GitHub,
write it on the PR. Read the sha its preview runs from
`https://pr-<n>.voidmarch.bananajuice.net/version` (its short form; #537),
check that it is the PR's head, and write the comment so, with the full sha:

```bash
gh pr comment <n> --body 'Tested and approved by @starquake at <full sha>: "<their words>"'
```

**The first session to act owns the PR** (#533), so no two sessions merge
the same one. A PR whose latest record ends its first line with
` (in chat)` is the Assistant's, unless it touches `.github/` or
`deployments/`. Any other PR whose gate is met is the
board pass's: one approved in a review on GitHub, or by a comment on
GitHub, which the pass records as above.

Said in chat: the Assistant session runs `board.sh waiting` and re-reads the
PR before it records, never trusting its memory or a message
(`work-the-board/waiting.md`, #613). On a PR that only an approving review
on GitHub can clear (it touches `.github/` or `deployments/`), it records
nothing from chat, and the PR is the board pass's. A
record *covers its head* when `merge-gate.sh` prints a `tested:` or
`judged:` line for it, which allows a clean rebase of the tested commit. If
the PR is merged, it does nothing. If its latest record ends its first line
with ` (in chat)`, the PR is already the Assistant's: it records again only
if that record does not cover its head, and merges it. Otherwise, if it has
a record that covers its head, or @starquake has approved its current head
in a review on GitHub, it records nothing and leaves the merge to the pass.
In every other case it records the approval so that the record ends its
first line with ` (in chat)`, and merges the PR right after. Their words
are quoted on one line, so ` (in chat)` stays on the first line:

```bash
gh pr comment <n> --body 'Tested and approved by @starquake at <full sha>: "<their words>" (in chat)'
```

A pass leaves a PR whose latest record ends its first line with
` (in chat)` to the Assistant, whatever its head and whatever reviews come
later, unless it touches `.github/` or `deployments/`. After a day, a pass
merges a PR it left if it is still open, and says so on the PR and in its
report. The latest record, whether it ends its first line with
` (in chat)`, and whether it is a day old:

```bash
gh pr view <n> -R starquake/voidmarch --json comments --jq '[.comments[] | select(.author.login == "starquake-bot")
  | select(.body | test("^Tested and (approved by @starquake|judged by Claude) at `?[0-9a-f]{40}"))] | last // empty
  | {createdAt, chat: (.body | split("\n")[0] | test(" \\(in chat\\)\\s*$")), day_old: (now - (.createdAt | fromdate) > 86400)}'
```

A PR that changes nothing in the game's image has no preview, so nothing in
the game to try: its test is only what the test plan checks elsewhere, on
the PR's head.

Only @starquake-bot's own comments count, unedited or edited by the bot, and
the last one wins. It covers that commit, and a rebase of it whose only other
changes are in generated files (`merge-gate.sh`'s `generated`), conflicts
there included. Any other change after the test sends the PR back to its test.
If @starquake takes the approval back before the merge, label the PR `hold`
and say so on it. **A tick never approves a pull request** (#529): a box
ticked in any comment is an answer to a question, never this approval or an
approving review, since those belong to one commit.

**Recording Claude's judgement after its own test** (#514): a user-facing PR does not
wait for @starquake's test when Claude's own test (`build-slice`, *Run the
test plan yourself*) passed and its "For @starquake" list is empty. Write
the comment only when all of these hold:

- the outcome, with its three lists and screenshots, is on the ticket;
- its "For @starquake" list says it is empty;
- the sha is the head that you tested, and that the separate agent reviewed.

```bash
gh pr comment <n> --body 'Tested and judged by Claude at <full sha>: nothing for @starquake. Outcome: <link to the outcome comment>'
```

It counts like the approval after a test: only @starquake-bot's own comment,
the last record of either kind wins, and it covers that commit and a rebase
that changed only generated files. It never says that @starquake tested the
PR. It counts only on a PR that is sensitive just because players notice it:
never for `.github/` or `deployments/`, and not on a PR that isn't
user-facing. The separate agent's review, green CI and resolved threads are
still needed. The test plan's boxes stay unticked: they are @starquake's.

**When @starquake finds a mistake after such a merge**, write it on the
ticket, and add a check for it to the hand check's list (`build-slice`,
*Run the test plan yourself*), so the next test looks for it. If they say
"ask me again", the old rule is back: every user-facing PR waits for their
test in `Your test`. Write their words on #514 (or a new ticket) at once,
write no more judgement comments from then on, and open a PR that takes the
rule out of `CLAUDE.md`, the skills and `merge-gate.sh`.

Claude works as
@starquake-bot and **never approves a PR**, its own or anyone else's.

**Never run `gh auth switch`, never approve a PR as any account, and never
dismiss a review.** Dependabot's PRs have their own section, *Dependabot's
PRs*, below.

**Anything that becomes permanent at merge is verified AT merge**: a push
that changes the diff dismisses an approval, CI can go stale on a push, and
the title can be outrun by its own diff. Re-read all three at the last
moment.

The ruleset (`.github/rulesets/main.json`) is what the merge must satisfy:
squash only, signed commits, linear history, a code owner's approval when the
diff touches a path in `.github/CODEOWNERS` (a later push that changes the
diff dismisses it) and no other approval, every review thread resolved, the
branch up to date with `main`, and the required checks `lint`, `build`,
`e2e (chromium)`, `e2e (firefox)` and `docker` green.

## Step 1: which gate, and is it met

Re-read everything from the API at merge time, never from a notification.
`.claude/scripts/merge-gate.sh` does it in one read of the PR, and
`make test-scripts` tests it. Run it in a checkout of this repository: its
rebase check fetches into it.

```bash
.claude/scripts/merge-gate.sh <n>
```

It prints `head: <sha>`, a `sensitive:` line for each reason the PR needs
@starquake's approval, a `hold:` line for each reason it must not merge now,
and `verdict: merge` (exit 0) or `verdict: hold` (exit 1). **Write down
`head`**: it is the commit the gate was checked on, and Step 5 merges exactly
that commit. On `verdict: hold`, **STOP** and tell the maintainer what the
`hold:` lines say.

A PR whose ticket has a `## Test plan` counts as sensitive too (#435),
also when it holds only *Chosen while building* lines (#506). The
script can't see that, so read the ticket's body before you trust a
`verdict: merge`: such a PR needs a `tested:`, `judged:` or `approved:`
line. The script prints `judged:` only on a user-facing PR, so one with a
test plan that is not user-facing waits for @starquake's test.

A PR is **sensitive** when its diff touches a path `.github/CODEOWNERS` on
the base branch gives to an owner (a rename counts by both names), when it
changes a user-facing path (tests and test data aside), when its body has a
`User-facing: yes` line, or when GitHub's `reviewDecision` is
`REVIEW_REQUIRED`. **So is every PR not opened
by @starquake-bot or Dependabot from a branch in this repository**: the
repository is public, so anyone can open a PR and write a *Found in review*
into its body. @starquake's own PRs count too, and wait for them. **And
every PR is sensitive while the live ruleset `main` does not require a code
owner's review** (`require_code_owner_review`, in an active ruleset that
targets the default branch, excludes nothing, and that this account can't
bypass), or can't be read: before @starquake applies `.github/rulesets/main.json`, or
after anyone loosens it, nothing on GitHub would stop a sensitive PR this
check missed.

The check **fails closed**: it knows the CODEOWNERS forms `/dir/`, `/name`
(that path and everything under it, as GitHub reads it), and a bare `name/`
or `name` (that name at any depth), and it ignores case. Any other form, a
CODEOWNERS with no patterns, or a failed read prints `CHECK FAILED`, and the
PR counts as sensitive.

**Any PR, sensitive or not, is held** while it is labeled `hold`, while
@starquake's latest review that is not a plain comment requests changes, or
once anyone else has dismissed a review of theirs by hand (a push dismissing a
stale approval doesn't count) until they review again.

**It is also held while its ticket is for a later release** (#646), even when
it is approved and green; @starquake can test and approve it early. The
script compares the milestone of the ticket that the PR closes with the
current one, the lowest `vX.Y.Z` milestone that is still open. The `hold:`
line names both, and goes away once every earlier milestone is closed
(`release`, *After the final release*). The details:

- A ticket with no milestone, or a PR that closes no ticket, isn't held by
  this rule. A milestone whose name isn't a version counts as none.
- A PR that says only `Part of #NN` closes no ticket, so the script doesn't
  hold it: read that ticket's milestone yourself, and hold the PR the same way.
- A sub-issue with no milestone takes its parent's. The script reads no
  further up: when the parent has none either but has a parent of its own, the
  PR is held until the sub-issue or its parent gets a milestone.
- When a PR closes more than one ticket, the latest milestone counts.
- A ticket in another repository, or milestones that can't all be read, hold
  the PR.

**A sensitive PR needs @starquake's approval of `head`** (or after a test,
or Claude's judgement, below): their latest review
that is not a plain comment is `APPROVED`, and for that commit. Replying to a
review thread makes a `COMMENTED` review, which neither gives nor takes away
an approval, so the check skips those. "Merge it" in chat without the
approval means: say that it's missing, and let them approve on GitHub or
explicitly override.

**A PR that is sensitive only because players notice it** (its `sensitive:`
lines name only user-facing paths or the body's `User-facing: yes`) may
instead carry a recorded approval after a test, or Claude's recorded
judgement after its own test. The script then prints
`tested: @starquake tested <sha>, which covers <head>` or
`judged: Claude judged <sha>, which covers <head>`, and still needs the
reviewer agent's review to cover `head`. There too, a rebase may change
generated files. Any other `sensitive:` line (CODEOWNERS, the author, the
ruleset, a failed check) needs the review on GitHub.

**Any other PR's gate is three things**, and no approval:

- **The separate reviewer agent's review covers `head`**, which the script
  checks: *Found in review* records `Reviewed at <full sha>` (`build-slice`,
  *Review the whole diff*; the last such line counts), and `head` is that
  commit or only a rebase of it. A rebase means **the same tree as the
  reviewed work replayed on the new base**: `git merge-tree --write-tree
  --merge-base=<old-base> <new-base> <reviewed>` succeeds with no conflict
  and gives `head`'s tree, where each base is `git merge-base origin/main`
  with that commit. We squash-merge, so only the final tree lands. A merge
  commit on either side holds too. No such line, or new or changed work
  since? Have it reviewed first.
- **CI is green** for `head` (Step 2).
- **Every review thread is resolved** (Step 2b). A review question still
  waiting for @starquake's `fix`, `skip` or `ticket`, as a reply or a ticked
  box, holds the PR.

Then Claude merges it as @starquake-bot (Steps 3 to 5).

## Step 2: CI must be green

```bash
gh pr checks <n>
```

Every check must pass, and it must belong to the PR's current head commit.
Never merge red or pending CI.

## Step 2b: every conversation resolved

The ruleset refuses to merge while a review conversation is unresolved
(starquake-recompiled#74).
A thread still open is a finding or a comment not yet acted on: act on it
first (`build-slice`, *Review the whole diff*), or ask the maintainer.

```bash
gh api graphql -f query='{ repository(owner:"starquake", name:"voidmarch") {
  pullRequest(number:<n>) { reviewThreads(first:50) { nodes { isResolved path line } } } } }' \
  --jq '[.data.repository.pullRequest.reviewThreads.nodes[] | select(.isResolved | not)]'
```

## Step 3: the title still describes the diff

The squash commit takes the PR title as its subject, permanently, so it is a
plain one-line capitalized subject like any commit:

```bash
gh pr view <n> --json title,files -q '.title + "\n" + ([.files[].path] | join("\n"))'
```

If the scope changed since the PR was opened, fix the title with
`gh pr edit <n> --title "…"`.

## Step 4: rebase if behind

The ruleset is strict, so a branch behind `main` does not merge. **Claude
rebases without asking** (#404): after every merge to `main`, each open PR
that is now behind it, one at a time, except one labeled `hold` and one
waiting in `Your test`, whose preview a push would restart (#537); that one
is rebased right before its own merge, after its test. A PR never waits for
another because they share files (#464): whoever merges second rebases and
fixes the conflicts. Before a rebase, look on the PR whether the other
session already does it. If not, say on the PR that you do it now
(`work-the-board/waiting.md`, *Say it before you start*, #613).

A Dependabot PR with no commit of Claude's on it gets a `@dependabot rebase`
comment instead, so Dependabot stays the pusher. One Claude has pushed to
can't go that way (Dependabot refuses, or drops Claude's commit): rebase it
locally like any other, turning its auto-merge off first (*Dependabot's
PRs*, below). Otherwise, if `mergeStateStatus` is `BEHIND`/`DIRTY` or
`mergeable` is `CONFLICTING`, rebase locally:

```bash
gh pr view <n> --json mergeable,mergeStateStatus
git fetch origin --quiet && git checkout <branch> && git rebase origin/main
make gate           # the combined result must be green
git push --force-with-lease
```

- **A clean rebase** has no conflict, and Claude changes no code in it: it
  runs `make gate` locally and leaves E2E to CI.
- **A rebase with a source conflict** also runs `make test-e2e`.
- **After any conflict, even one only in docs**, the PR gets a new review,
  since the merge gate accepts only a clean replay of the reviewed work
  (Step 1). The exception is a PR with a recorded approval or judgement
  after a test: a conflict only in generated files needs no new review and
  no new test (#490).
- **A conflict in a generated file is not fixed by hand**: rerun the target
  that writes it. Such files are the bundle in `internal/web/static/js/`,
  `frontend/src/bootsizes.gen.ts`, `internal/gen/`, `frontend/src/gen/`,
  `internal/db/`, `internal/web/static/wasm/`,
  `frontend/src/sim/rules.gen.ts` and `THIRD-PARTY.md`.

**Never merge `main` into the branch, and never `gh pr update-branch`** (or the
"Update branch" button; CLAUDE.md). Step 1 also holds any branch with a merge
commit until it is reviewed again: the tree check would see a merge's code,
but a linear branch is easier to review, so this is caution. The local rebase
re-signs the commits with the local SSH key.

A force-push re-runs CI, so go back to Step 1 with the new head. A clean
rebase usually keeps the approval: GitHub dismisses one only when a push
changes the PR's diff, and otherwise moves it to the new head, which counts
(#431). Step 1 shows whether it did. When GitHub dismissed it, a sensitive
PR waits for @starquake to approve it again, unless a recorded approval after
a test, or Claude's recorded judgement, still covers the new head; say so in
your report, so they know to approve again.

## Step 5: merge

A Dependabot PR: first check that `autoMergeRequest` is still null
(*Dependabot's PRs*).

```bash
gh pr merge <n> --squash --match-head-commit <head from Step 1>
```

Pass the `head` Step 1 checked, never a fresh read of the PR's head: a fresh
read would merge a commit pushed after the check, which nobody reviewed or
approved.
`--match-head-commit` refuses the merge if the head moved since Step 1. You
merge as @starquake-bot, so the squash commit on `main` is the bot's, signed
by GitHub. The repo deletes merged branches automatically. Then:

- In the board session, and @starquake didn't test the PR? Record the step
  `merged` (`work-the-board/waiting.md`, *The steps of a build*, #640).
- Update the local checkout: `git checkout main && git pull --ff-only`. Do
  this only if no agent is working in the shared checkout; the merge itself is
  server-side and never needs it.
- **Check every issue the merge closed still deserved closing.** Read its
  plan: if any task is unticked (a maintainer step counts), the `Closes` was
  wrong. Reopen it (`gh issue reopen <n>`), move it to the state of whoever
  holds that task, and post a Next-steps comment naming it
  (starquake-recompiled#22).
- **A sub-issue closed?** When it was its parent's last open sub-issue and
  every box in the parent's plan is ticked, close the parent too
  (`gh issue close <parent> --reason completed`); no PR does, since a PR closes
  only its own sub-issue.
- Otherwise the board's `Item closed → Done` workflow moves the card. Check
  that it did (`board.sh get <issue>`); if it didn't, move it and report that
  the workflow is off.
- **Wait for `main`'s own CI and read it.** A green PR does not guarantee a
  green `main`: a job that runs only on `main`, or a flake, can still fail
  there. If `main` is red, fixing it comes before anything else and does not
  need asking about.

  ```bash
  until [ "$(gh run list -R starquake/voidmarch --branch main --workflow CI --limit 1 --json status -q '.[0].status')" = "completed" ]; do sleep 30; done
  gh run list -R starquake/voidmarch --branch main --workflow CI --limit 1 --json conclusion,headSha
  ```

**Merging several:** one at a time, re-checking the next PR after each merge.
Merging one advances `main` and puts every other open PR behind it, which the
strict ruleset refuses: rebase the next one locally (Step 4), wait for its CI,
and go through Step 1 again. A clean rebase usually keeps an approval; a push
that changes the diff needs a new one.

If `gh pr merge` is refused by the permission classifier while Step 1's gate
is met and CI is green, re-read the gate and retry once. If the gate is not
met (a missing approval, a review not done), that's a real stop.

## Dependabot's PRs

They have no issue behind them and no card (`.github/dependabot.yml`), and
**most merge themselves**: `.github/workflows/dependabot-auto-merge.yml`
turns on auto-merge for Dependabot's own pushes, and GitHub squash-merges
each once the required checks pass. Its merge starts no workflows, so the
same workflow then dispatches CI on `main`, which publishes `:edge`, and when
it passes Deploy for development and test. **Never approve one.**

**A board pass keeps them mergeable:**

- **Behind `main` with no commit of Claude's on it:** comment
  `@dependabot rebase`, so Dependabot stays the pusher and auto-merge carries
  on with no review round. Never rebase it yourself for that, and never
  `update-branch`.
- **Behind `main` after Claude pushed to it:** Dependabot won't rebase it
  without dropping that commit, so rebase it locally and `--force-with-lease`
  (which re-signs its commits), with the auto-merge steps below. It merges
  through here, with a review.
- **Claude pushes to one only for what Dependabot can't do:** a `frontend/`
  bump that is red only on bundle drift gets the rebuilt bundle committed
  onto its branch (push, then watch CI), and one that changes
  `THIRD-PARTY.md` gets `make third-party` committed the same way. A bump of
  `@playwright/test` gets the E2E job's image tag (`ci.yml`,
  `mcr.microsoft.com/playwright:v<version>-noble`) moved to the same version
  on its branch: the image carries the browsers that version expects.
- **Red on anything else:** comment what broke on the PR.
- **Before Claude pushes to one, it turns its auto-merge off**
  (`gh pr merge <n> --disable-auto`), checks that `gh pr view <n> --json
  autoMergeRequest` reads null, pushes, and checks again. Not null after the
  push? Turn it off again, and don't merge until it reads null. The workflow
  also turns it off on any push not by Dependabot, as a backstop. Before
  merging one here, check `autoMergeRequest` is still null too; if it isn't,
  turn it off again (`gh pr merge <n> --disable-auto`) and don't merge until
  it reads null.
- **No auto-merge on one that should have it:** say so in the report.

**Which ones merge through here:**

- **One that Claude pushed onto** merges only through here, after a separate
  agent's review recorded in its body.
- **One that touches `.github/`** (the actions bumps, and the Playwright image
  tag) waits for @starquake's approval as code owner (say so in the report),
  and Claude merges it here once they give it, never auto-merge: merged as
  `GITHUB_TOKEN` after `dispatch-after-merge.sh` stopped waiting, it would
  run no CI on `main`. So the workflow leaves auto-merge off for an actions
  bump.
- **One whose rebuilt bundle changes** (a runtime dependency such as
  `phaser`) is user-facing, so it waits for @starquake's approving review of
  its head on GitHub (#406). It has no card and no preview, so it isn't
  tried on test, and Claude's judgement never counts on one.
- **A direct bump in `/tools`** gets no auto-merge: Claude mirrors its
  version into the Makefile's `GOLANGCI_VERSION`, and merges it here once it
  is reviewed and green.

A push of Claude's that changes the diff (a new commit) dismisses an approval
@starquake gave, so a sensitive one waits for them again; a clean rebase
usually keeps it (#431).

**A Dependabot PR that comes here takes Step 1's gate like any other**: a
sensitive one needs @starquake's approval of its head, and any other a
separate agent's review. Nothing in a commit's metadata proves Dependabot
made it (a writer can make a commit with `dependabot[bot]` as author, and
GitHub then signs it as `web-flow`), so its commits earn no shortcut. Record
the review in the PR's body: add a `## Found in review` heading with the
`Reviewed at <full sha>` line under it. Dependabot rewrites its body only
when it pushes a new head, which needs a new review anyway.

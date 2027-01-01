---
name: release
description: >
  Use when a Voidmarch release is planned or cut: the release ticket's
  steps, a release candidate or a final tag (`vX.Y.Z-rc.N`, `vX.Y.Z`),
  "before a release", or the release notes. Before @starquake gets the
  command to tag, separate agents read the risky changes since the last
  release once more, and the tag command names the commit they read.
  Trigger even if the user doesn't say "skill".
---

**A release is planned as a GitHub milestone named after its version**
(`v1.0.0`; CLAUDE.md). One ticket in it holds the release steps (notes, the
tag, the health check). The notes name each breaking change since the last
release, so it goes out between games (#506). The README's Versions section
says which number goes up; when the release is cut, Claude proposes the
level and the milestone is renamed if it changed. Tags and releases are
@starquake's to make (CLAUDE.md, *Deployment*).

## Before a release

Production holds players' saved progress. A pull request that isn't
user-facing merges after one review, by an agent that the building session
briefed. So before @starquake gets the command to tag a release candidate,
separate agents read the risky changes since the last release once more
(#553). This is a step in the release ticket's plan, before its release
candidate step.

1. **Choose the commit.** First, before the first reading, a pull request
   sets `VERSION` to the release's number (`1.1.0`, never with `-rc.N`).
   Then the commit that is read is the one that gets tagged. `promote` in
   `ci.yml` fails on a tag that doesn't match `VERSION` (#583).
   The commit is the one on `main` that will be tagged,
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
   at once, at medium effort (#634). Its brief gives the range (`<last>..<sha>`), the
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
   in the format `design-slice` gives (#529): a hidden `<!-- question -->` line,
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

## After the final release

When the final version (`vX.Y.Z`) is released, Claude closes its milestone
(#646). **This is the last step in the release ticket's plan**, done before
that ticket closes. `merge-pr` holds each pull request for a later release
until then, so a milestone that stays open holds them all. **Never close it
at a release candidate** (@starquake: "wait until v1.2.0 is fully released").
First check that the final tag's Deploy run to production passed, and that
the milestone has no open ticket left except the release ticket. Is there
another one? Ask @starquake on the release ticket which milestone it goes to.
Then:

```bash
n=$(gh api repos/starquake/voidmarch/milestones --jq '.[] | select(.title == "vX.Y.Z") | .number')
gh api -X PATCH "repos/starquake/voidmarch/milestones/$n" -f state=closed
```

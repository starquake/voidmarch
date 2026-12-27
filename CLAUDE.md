# Voidmarch

A drop-in/drop-out, persistent-world, co-op twin-stick space shooter for 1–16
friends, played in the browser. `docs/design.md` is the design: its vision,
mechanics, architecture and milestones. The milestones are the issues on the
board.

- **Server**: Go, stdlib first, in `cmd/voidmarch` and `internal/`. It is the
  authority for the shared world and serves the client embedded from
  `internal/web/static`.
- **Client**: TypeScript and Phaser 4 in `frontend/src`, bundled with esbuild
  into `internal/web/static/js`. The bundle is committed, so `go build` and
  the Docker image need no Node.js. Phaser is a separate vendor module
  (`js/vendor/phaser.js`), and the game bundle imports it as `./vendor/phaser.js`.
  The page loads `js/entry.js` (`frontend/src/entry.ts`), which has no Phaser
  or protobuf in it (the build refuses them): it shows the name screen or the
  loading strip at once, then imports the game bundle, `main.js` (#227).
  Its loading bar counts bytes: `make js` writes every boot file's size into
  `frontend/src/bootsizes.gen.ts` after building `main.js`, and the entry
  streams the game's modules itself before importing them.
- **Game rules live once, in Go** (`internal/sim`, #13 decision 26): plain
  functions and data, unit-tested in Go. The server imports it natively. The
  browser runs its part (its own ship and the projectiles) as WebAssembly:
  `cmd/simwasm` exports `internal/simbridge`, TinyGo builds it into the
  committed `internal/web/static/wasm/sim.wasm` (`make wasm`), and
  `frontend/src/simwasm.ts` mirrors its state for the scenes. The id lists,
  tunables and state layout the TypeScript needs are generated into
  `frontend/src/sim/rules.gen.ts` (`make simgen`, part of `make wasm`).
  `frontend/src/sim/` keeps only what isn't a rule: input mapping, zoom,
  asteroid decor and presentation tunables. The Phaser scenes only read
  input, step the sim and draw it.
- **The way out of TinyGo** is standard Go WebAssembly: the same package
  builds with `GOOS=js GOARCH=wasm` and no code changes, only a bigger
  download. `make test-wasm-fallback` proves it on every check.
  `make test-tinygo` runs the Go sim's own tests compiled by TinyGo.
  `internal/sim/testdata/golden.json` holds the old TypeScript sim's recorded
  results, as regression cases.

## Hard rules

- **Art: only what exists in Foozle's Void packs** (CC0,
  https://foozlecc.itch.io/). Mechanics and items need a sprite in those packs;
  recoloring and tinting are allowed. The PNGs live in
  `internal/web/static/assets/`, with their license in `LICENSE.md` there.
  Things intentionally absent: currency, stations, outposts, base building, a
  player ship explosion. A font isn't a sprite: the game's text, announcements
  included (#254), is Exo 2 and its titles Orbitron (both SIL OFL), self-hosted in
  `internal/web/static/fonts/` (#170); Phaser text takes `UI_FONT` or
  `HEADING_FONT` from `frontend/src/sim/tuning.ts`.
- **Everything loads before play** (#465). Sprites, sounds, music, fonts,
  baked textures and the WebAssembly sim all load at boot. Nothing is
  downloaded, decoded, baked or sent to the GPU during play, and what the game
  would make on first use is made at boot (`frontend/src/scenes/warmup.ts`,
  #471). There is no lazy path and no
  setting for one. The bar is decent phones and desktops: keep everything
  loaded rather than save memory, and never lower asset quality (no mono music).
  Waiting for the download is fine, so there is no boot time budget, but a
  faster boot that loads the same things is welcome. The game may be played
  over a slow, shared link, so a returning player downloads only the files
  that changed: each file's URL carries its own content hash (#470), from the
  import map the server writes into `index.html`. `design-slice` and
  `build-slice` say where this is checked; `docs/design.md` §3 has the rest.
- **Players are friends.** The client is trusted for its own movement and hit
  reports; griefing and cheating are not design concerns.
- **No third-party HTTP framework or ORM.** A dependency needs a reason the
  standard library cannot meet (a WebSocket server, an SQLite driver).
- **ASCII only in `.go` sources.** `make lint-ascii` fails on anything else.
- **Never edit the bundle by hand.** `internal/web/static/js/` is build output
  of `make js`; `make js-check` fails when it is stale. The same goes for
  `frontend/src/bootsizes.gen.ts` (`make js`, also run by `make wasm`), and for
  `internal/web/static/wasm/` and `frontend/src/sim/rules.gen.ts` (`make
  wasm`, checked by `make wasm-check`).
- **Never `kill` a process you didn't start.** Ask first.

## Commands

```bash
make check      # lint, ascii, proto lint/drift, ts check/lint/test, bundle drift, build, Go tests + coverage: before every PR
make test       # fast Go tests (integration tests skip under -short)
make test-e2e   # Playwright, chromium + firefox, against the embedded client
make js         # rebuild the committed bundle after any frontend/ change
make wasm       # rebuild the committed WebAssembly sim and rules.gen.ts after any internal/sim change
make test-tinygo # internal/sim's tests compiled by TinyGo, run under Node's WASI
make proto      # regenerate Go and TypeScript after any proto/ change
make sqlc       # regenerate internal/db after any internal/store/queries or migrations change
make third-party # regenerate THIRD-PARTY.md after any dependency change; make check fails when it is stale
make lint-fix   # golangci-lint --fix and eslint --fix
make server     # the server with the embedded client on :8080
make js-watch   # with make server-dev: edit, reload, no rebuild
make docker     # the image as voidmarch:dev
```

`golangci-lint`, `buf` and `sqlc` are downloaded to `build/bin/` at the
versions pinned in the Makefile (`GOLANGCI_VERSION`, `BUF_VERSION`,
`SQLC_VERSION`); CI reads the same pins, and `tools/go.mod` requires the same
versions so Dependabot sees new releases. TinyGo and Binaryen (its `wasm-opt`) unpack under
`build/_toolchains/`, which `./...` skips, at `TINYGO_VERSION` and
`BINARYEN_VERSION`; CI caches them. `protoc-gen-go` is built from the version `tools/go.mod` requires, and
`protoc-gen-es` comes from npm. `frontend/go.mod` is a stub module so that
`go ... ./...` skips `frontend/node_modules`.

## Multiplayer

- **The protocol is `proto/voidmarch/v1/messages.proto`**: WebSocket at
  `/ws`, binary protobuf, or protobuf JSON in text frames when the page has
  `?wire=json`. The server answers each connection in the format it receives.
  It compresses the frames with `permessage-deflate`, which keeps what it
  learned from earlier messages (#241). A server frame may be a `Batch`, whose
  messages end with the tick's snapshot (#242). `WIRE_LOG=true` logs every
  message, decoded. On a development server, `LAG_MS` and `LAG_JITTER_MS`
  hold every message both ways, to try a slow link (#168).
- **Generated code is committed and never edited**: `internal/gen/` and
  `frontend/src/gen/` come from `make proto`, and `make proto-check` fails when
  they are stale. A Dependabot bump of `google.golang.org/protobuf` or
  `@bufbuild/*` that fails only on proto drift gets `make proto` committed onto
  its branch, like bundle drift. A field number is never reused: mark it
  `reserved`, since an old client still cached would misread it without an
  error. Otherwise a change to `proto/` may remove a field or change its
  meaning: a breaking change is fine except in the middle of a game (#506).
- **Clients are trusted for their own ships** (design §9). `internal/game`'s
  hub relays: it keeps each player's latest state and stamps shots with its
  tick. The client draws others 2 to 5 ticks (100 to 250 ms) in the past,
  following how late snapshots arrive (`frontend/src/net/timeline.ts`, #232),
  flies them on along their velocity for up to 150 ms when snapshots run late
  (`frontend/src/net/interpolation.ts`), and draws their shots on the same
  delayed timeline, so both line up.
- **Enemies are the server's** (`internal/game/enemies.go`): it spawns, steers
  and fires them, and applies the clients' `Hit` reports. Each of the 37
  hexagonal sectors (`internal/sim/sectors.go`, #117) holds a garrison that takes the
  field when a ship comes near (`internal/game/sectors.go`, #99); destroying
  it clears the sector, saved in `cleared_sectors`. The E2E map keeps a
  garrison in D5 that never runs out, for the hunting specs. Each player is
  sent only the enemies near their ship, and every boss
  (`internal/game/interest.go`, `sim.InterestRadius`, #231); `EnemyFired` and
  `EnemyDestroyed` follow the same set. Enemy bullets are
  never streamed: `EnemyFired` carries a seed, and `internal/sim/patterns.go`,
  run in the browser as WebAssembly, expands it identically on every client. Hub tests use `WithSeed` and step the
  hub by hand, so enemy behaviour is deterministic.
- **Snapshots send what rarely changes once** (`internal/game/snapshots.go`,
  #240): ships go by seat number, and a seat's `PlayerInfo` or an enemy's
  `EnemyInfo` comes only when that client doesn't have it, or it changed.
  Positions, velocities and angles are fixed-point `sint32`
  (`internal/wire/fixed.go`). The client keeps the infos in
  `frontend/src/net/snapshots.ts`; hub tests read snapshots through `next`,
  whose client (`internal/game/client_test.go`) does the same.
- **Parts drop and unlock on the server** (`internal/game/pickups.go`, #77):
  a kill rolls `sim.DropFor` and sends `PickupDropped`; a client reports
  flying over it with `Collect`, and the hub grants the part to the
  collector's squadron (`PickupTaken`) and saves the unlocks. The E2E server
  sets `DROP_CHANCE=1` (development only) so every kill drops a part.
- **Bosses sit where the game map puts them** (`internal/world`, embedded JSON
  chosen with `MAP`; `e2e.json` for E2E, with the Frigate near home, the
  Battlecruiser in C4 and the Kla'ed Dreadnought awake from the start, #124).
  The Frigate and the Battlecruiser are enemies with fights of their own
  (`internal/game/frigate.go`, `battlecruiser.go`, #94; the map allows the
  Battlecruiser only in ring 1, the one faction with its art): their health
  and shield go out in `EnemyStatus`, their scaling in `EnemyInfo`.
- **There are no companions** (#433): all 16 seats (`MaxPlayers`) are
  players, and a squadron holds 4 of them. The protocol's companion and
  hangar fields are reserved, and an old client's `Summon` reads as an empty
  message, which the hub ignores.
- **Persistence** (`internal/store`, #76): a SQLite file at `DB_PATH` through
  `modernc.org/sqlite`, pure Go so the build stays cgo-free. Migrations are
  embedded `internal/store/migrations/NNN_*.sql`, applied in order and
  tracked by `PRAGMA user_version`; add a new file, never edit an applied
  one, since a database that ran it won't run it again. A new migration may
  drop or reset saved data, like any breaking change (#506), but the server
  must still start on an existing database. Queries are SQL in
  `internal/store/queries/*.sql`; sqlc generates the typed Go in
  `internal/db` (committed, never edited; `make sqlc-check` fails when it is
  stale). It keeps players (`players.Store`, tokens as SHA-256
  hashes) and the world. Tests open a real temporary database with `testutil.OpenDB`;
  `startServer` and each E2E server get their own file, and E2E sets
  `REGISTER_LIMIT=0`.
- **Squadrons** (`internal/game/squadrons.go`): everyone picks one with
  `ChooseSquadron` (empty starts a new one, Greek-named); the server sends
  `Squadrons` on every change and caps them at 4 players. On joining, the squadron screen (`frontend/src/squadrons.ts`)
  only shows when there's a squadron with room; E2E's first page per spec
  starts its own. Only while the ship is down, C (or the down panel's Squadron
  button on touch) reopens it to switch squadrons (#45); a revive closes it.
- **A hidden tab keeps playing** (#57): browsers stop a hidden tab's
  animation frames, so a worker (`frontend/src/background.ts`) steps the sim
  and sends the ship's state instead, drawing nothing. The hub drops a player
  only after 10 s of silence (`silenceTicks`). Without focus the game keeps
  real time (Phaser's `smoothStep` is off) and goes quiet: one-shot sound
  effects are dropped while the audio is suspended, not queued (#322).
- **E2E gives each Playwright worker a server of its own** (#321):
  `frontend/e2e/global-setup.ts` builds it once, and a worker fixture in
  `frontend/e2e/fixtures.ts` starts it on a free port with its own database
  (`frontend/e2e/server.ts`). Each test's page is a registered player. A
  worker runs its tests one at a time, so a test meets what earlier tests on
  that server left (a cleared sector, a rescued derelict) and the server's own
  timers (a derelict coming back with a notice). Assert on your own state
  (`shotsFired`, `ship`, notices shown, `recordNotices`), never on shared
  counts or on the notice showing now.

## How work lands

**The ticket is canonical.** Every conversation about a piece of work happens
in its GitHub issue. Chat is optional and the maintainer may not read it: an
answer given in chat is written back into the issue body before acting on it,
as @starquake's, with their words quoted where they carry the reason
(`@starquake: "…"`).
**Claude asks its questions about a ticket or a PR on GitHub, never in
chat** (@starquake, #441: "Use the ticket comments."). A ticket's question
goes in its Next-steps comment, and an open review finding goes in a review
comment on its line, both as checkboxes (#529, below). In chat Claude asks
none of them: no question tool, no question box and no "which do you
pick?". A chat message may say that a question is waiting, with its link.
Two kinds of question stay in chat: a reply drafted for approval
(`issue-comment-replies`), which can't go on the thread before it is
approved, and one about the maintainer's own machine or accounts that
belongs to no ticket or PR, such as stopping a process Claude didn't start.

- **A separate reviewer agent reads every PR before Claude hands it over or
  merges it** (@starquake, #374): the whole branch against `main`
  and the ticket, briefed with the code and not with Claude's own
  conclusions, at the effort the change needs. It looks for what the gates
  cannot see (leftovers from earlier iterations, behaviour against the
  ticket, input and state edge cases, the art rule). Claude fixes a defect
  straight away. **Claude asks only about** what a later commit can't undo
  outside the game, such as anything public; accounts, money, security
  and the merge rules; a change to @starquake's own words or an approved
  mockup; and two good options that players would tell apart. That is at
  most three questions per PR in total; only the first two kinds may go
  past three (#506).
  A breaking change to the game, saved data and the protocol included, is
  fine except in the middle of a game (@starquake: "There should be no
  breaking changes when we are in the middle of a game. Which is unlikely to
  be the case."). Claude decides it and merges it like any other PR, with a
  `Breaking:` line in the PR body. Real games run on production, which
  changes only with a release @starquake makes, so the release notes name
  each breaking change and say to release it between games.
  Claude decides the rest: a small fix inside the ticket that a player would
  miss or run into is made now, not left or filed, and a call about what
  players see is checked in the running game first. A decided call that
  players can see or feel goes in the ticket's test plan under *Chosen while
  building*; any other in the PR's *Found in review*. A question is a
  review comment on its line, left
  for the maintainer to answer `fix`, `skip` or `ticket` (`build-slice`): they
  tick one of three boxes, or write the word in a reply. **Each box says what
  that answer does for this finding**, one concrete line each, the
  recommended one marked with ⭐: `fix` names the change it
  makes (the alternative, when the recommendation is to keep it as built),
  `skip` what stays as built, `ticket` what gets filed for later while the PR
  stays as it is. A bare "Reply `fix`, `skip` or `ticket`" is unclear
  (@starquake, #267).
- **Everything lands via a pull request** with an issue behind it, including
  chores and docs. One issue, one deliverable. **Every PR closes exactly one
  issue**, since a closing keyword is the only link GitHub shows both ways
  (#343). A ticket built in one PR is closed by it, but only when the PR
  completes every task in the ticket's plan, maintainer steps included. A
  ticket built in several PRs gets a sub-issue per PR when its build starts,
  in the parent's lane, and each PR closes its own
  (`Closes #<sub>`, then `Part of #NN`). **A parent issue with a sub-issue
  still open is never closed by a PR**, whatever its own plan says, and a
  sub-issue's ticket or PR never mentions closing its parent: they say
  `Part of #NN` (starquake-recompiled#76 closed its #1 with four sub-issues
  still open, starquake-recompiled#84). `merge-pr` closes the parent once its
  last sub-issue closes and every box in its plan is ticked.
- **Dependabot's pull requests are the one exception**: they have no issue
  behind them and no card (`.github/dependabot.yml`), and they merge
  themselves: `.github/workflows/dependabot-auto-merge.yml` turns on
  auto-merge, and GitHub squash-merges each once the required checks pass.
  Its merge starts no workflows, so the same workflow then dispatches CI on
  `main`, which publishes `:edge`, and when it passes Deploy for development
  and test.
  Claude never approves one. It keeps them mergeable: one that fell behind
  `main` with no commit of Claude's on it gets a `@dependabot rebase` comment,
  so Dependabot stays the pusher and auto-merge carries on with no review
  round. Once Claude has pushed to one, Dependabot won't rebase it without
  dropping that commit, so Claude rebases it locally instead (with the steps
  below), and it goes through `merge-pr` with a review. Claude pushes to one
  itself only for what Dependabot can't do: a `frontend/` bump that fails only
  on bundle drift gets the rebuilt bundle committed onto its branch, and one
  that changes `THIRD-PARTY.md` gets `make third-party` committed the same
  way. A bump of `@playwright/test` gets the E2E job's image tag (`ci.yml`,
  `mcr.microsoft.com/playwright:v<version>-noble`) moved to the same version
  on its branch: the image carries the browsers that version expects. A bump
  whose rebuilt bundle changes is user-facing, so it waits for @starquake's
  approving review on GitHub (#406): it has no card, so it isn't tried on
  test. A bump
  that touches `.github/` (the actions bumps, and that image tag) waits for
  @starquake's approval as code owner, and Claude merges it through
  `merge-pr`, not auto-merge: a late approval would merge it as
  `GITHUB_TOKEN` after the workflow stopped waiting, and run no CI on `main`.
  The workflow leaves auto-merge off for an actions bump. **A Dependabot PR
  that Claude pushed onto merges only through `merge-pr`**, after a separate
  review recorded in its body. **Before pushing to one, Claude turns its
  auto-merge off** (`gh pr merge <n> --disable-auto`), checks that
  `autoMergeRequest` is now null, pushes, and checks again. If it isn't null
  after the push, Claude turns it off again, and doesn't merge until it reads
  null. The workflow also turns it off on any push not by Dependabot, as a
  backstop. A direct bump in `/tools` gets no auto-merge: Claude mirrors its
  version into the Makefile's `GOLANGCI_VERSION`, and it merges through
  `merge-pr` once it is reviewed and green.
- **The gate is `make check`** (lint, the TypeScript check, lint and tests,
  bundle drift, the build, the Go tests with coverage), plus `make test-e2e`
  for anything touching the client, on every commit (a clean rebase is the
  exception, below). The ruleset lives as code in
  `.github/rulesets/main.json`: squash only, signed commits, linear history,
  a code owner's approval for a PR that touches a path in `.github/CODEOWNERS`
  (a push that changes the PR's diff needs a new one) and no other approval,
  every review thread resolved, the branch up to date with `main`, and the
  required checks `lint`, `build`, `e2e (chromium)`, `e2e (firefox)` and
  `docker`.
- **Branches and commits**: a branch is `<issue>-<slug>`
  (`1-single-player-sandbox`). A commit is a plain one-line capitalized
  subject with no body and no trailer, made by @starquake-bot and signed with
  its SSH key, staging explicit paths. A branch behind `main` is rebased
  locally and force-pushed: never merge `main` into a branch and never
  `gh pr update-branch`, since a server-side update makes unsigned commits,
  which the ruleset blocks. **Claude rebases without asking** (@starquake,
  #404). After every merge to `main`, Claude rebases each open PR that is now
  behind it, one at a time, except one labeled `hold` and one waiting in
  `Your test`, whose preview a push would restart (#537).
  Dependabot's PRs follow the steps above. A clean rebase has no conflict, and
  Claude changes no code in it: it runs `make check` locally and leaves E2E
  to CI. A rebase with a source conflict also runs `make test-e2e`. A clean
  rebase usually keeps @starquake's approval of a sensitive PR: GitHub
  dismisses an approval only when a push changes the PR's diff, and
  otherwise moves it to the new head, which counts for merging (@starquake,
  #431). `merge-gate.sh` shows whether it did. When GitHub dismissed it, Claude
  says so in its report, so they know to approve again.
- **The board is the handoff baton**: the Status field of the "Voidmarch"
  user Project (https://github.com/users/starquake/projects/6).
  Read and move it with `.claude/scripts/board.sh`.

  ```
  Backlog · Your input · Spec · Plan · Your sign-off · Build · Your test · Your review · Done
  ```

  **If a state says "your", it is the maintainer's gate** and work stops;
  `Spec`, `Plan` and `Build` are Claude's and proceed without re-asking.
  `Your input` (open questions) can interrupt any stage. `Your sign-off` comes
  BEFORE a build: every ticket that is ready to build waits there for the go,
  a mockup included, except a flaky test's ticket (#551). `Your test` comes AFTER the build and its review: a
  reviewed, green PR that players can see or feel, or whose ticket has a test
  plan, waits there for @starquake to try it on its preview (#490, #537). A user-facing
  one waits only when Claude's own test left something for them (#514).
  `Your review` is
  only for a PR that waits for @starquake's approving review on GitHub (one
  that touches `.github/` or `deployments/`), or carries an open question (a
  review question waiting for their reply). Any other PR doesn't wait for
  @starquake: a pass merges it once it is reviewed and green. Cards move both
  ways and stages can be skipped: a bug or tweak goes straight to
  `Your sign-off` (a flaky test to `Build`, #551).

- **Who does what** (#507, #527): the board session runs the loop and all
  builds, and works through GitHub; its chat only reports. @starquake talks
  to the Assistant session. It files tickets, settles their questions, makes
  mockups and runs the test round, but starts no builds (@starquake: "This
  assistant session has builder sessions but they should be part of the
  board session"). The first session to act owns a tested PR (#533): a PR
  whose latest record ends its first line with ` (in chat)` is the
  Assistant's, and any other PR whose gate is met is the board pass's. Work
  goes from one session to the other by a card move or a comment on GitHub,
  not by a chat message. The only exception is the one message the
  Assistant sends the board session: "start the board" (or `/board`) or
  "stop the board".
  The loop's monitor is `.claude/scripts/board-monitor.sh`. Every hour a
  scheduled task in the app (`.claude/scheduled-tasks/voidmarch-board-check/`)
  runs `.claude/scripts/board-loop-check.sh`. When the loop is down, it asks
  the board session to start it, and if that didn't help an hour later, it
  tells the Assistant session once. "Stop the board" leaves a marker, so the
  check leaves a loop that was stopped on purpose alone.

- **New feedback during other work goes in the queue** (#527): the wiki
  page [Feedback-queue](https://github.com/starquake/voidmarch/wiki/Feedback-queue),
  as a checklist item with @starquake's words. Claude says in one line that
  it is queued and goes on with its current work (@starquake: "if I have
  more feedback put it in a queue of things to work out but keep focus on
  what we were working on"). An idea gets a ticket when @starquake picks it
  up or asks for one. A bug in the PR under review is not queued: it is
  fixed in that PR.

- **Rules live in the repository, not in Claude's memory** (#527;
  @starquake: "Things kept in memory should be saved to the repo"). A rule
  or a way of working goes into `CLAUDE.md` or the skill that uses it,
  through a ticket and a PR, so every session follows it and anyone can read
  it. Memory may hold it only until that PR merges; then the note is
  removed. Memory keeps only what doesn't belong in a public repository: how
  @starquake's computer and accounts are set up, private matters, and
  reminders for one-time jobs.

- **The test round runs `Your test`** (#490). A user-facing PR
  is there only when Claude's own test left something for @starquake (#514).
  Each PR there has its own preview,
  `https://pr-<n>.voidmarch.bananajuice.net` (#537), so @starquake can try
  them in any order and no label moves. A PR gets its preview when it is
  ready for review (not a draft) and changes what is in the game's image,
  again on each push, and loses it when it merges or closes; at most 10 run
  at once. When @starquake says one works, Claude records their approval on
  the PR and merges it. The first session to act owns the PR (#533): a PR
  whose latest record ends its first line with ` (in chat)` is the
  Assistant's, which records what they say in chat; any other PR whose gate
  is met is the board pass's. When they find a problem, the card goes back to
  `Build`. A PR waiting for its test isn't rebased, since a push restarts its
  preview: it is rebased right before its merge, after its test.

- **A ticket that is ready to build waits in `Your sign-off`** (@starquake,
  #450: "If the Next step for a ticket is build, move it to Your sign-off.").
  So the column shows what only waits for the go. This holds for a ticket
  filed with no design question left, a plan whose design calls were all
  clear, a bug or tweak that needs no plan, a card dragged to `Spec` that
  needs no spec, and a chore (CI, scripts, docs), but not a flaky test's ticket, which goes to `Build` (#551). Such a ticket may have no
  plan yet: the plan is written when the card moves to `Build`, before the
  first commit. **A go stays a go**: a question that comes up during a build
  sends the card to `Your input`, and once it is answered the card goes back
  to `Build`, not through `Your sign-off` again. A ticket that can't be built
  yet stays in `Backlog` with its blocker named; once the blocker is gone,
  Claude moves it to `Your sign-off` if it is ready to build (a flaky test's ticket to `Build`, #551), and leaves it
  in `Backlog` if it still needs design. Some work needs no go: a red `main`
  is fixed without asking, a defect found in a PR's review is fixed in that
  PR, a review reply `fix` is acted on, and a flaky test's ticket goes
  straight to `Build` when it is filed, or found waiting in `Your sign-off` (#551), unless it changes what the test checks or holds a bigger fix.
- **Claude decides a clear design call and asks an open one** (@starquake,
  #382). A design question Claude has one recommended answer for goes into
  the ticket's _Decisions_ with its reason; Claude then writes the plan, and
  the ticket waits in `Your sign-off` for the go (#450). A genuinely open
  choice, or one that is the maintainer's by nature (their accounts, their
  machine, security settings, the merge rules), goes to `Your input` as a
  checkbox question. A mockup of visual work waits in `Your sign-off` too, for the
  same go. When unsure which kind a question is, ask.
- **Approval** at a gate is the maintainer dragging the card on, a
  `go` / `approved` comment, a tick in a mockup's "Build it like this" box,
  or, at `Your input`, the answered question. Never
  build past `Your input` or `Your sign-off` without it, except a flaky test's ticket (#551). A tick never
  approves a pull request: that stays an approval after a test, or an
  approving review on GitHub, for one commit.
- **A card dragged to `Spec` means "your call"**: first decide whether it needs
  a spec at all, and say so on the ticket. With no design question left it goes
  on to `Your sign-off` (a flaky test's ticket to `Build`, #551); a spec whose questions Claude could all decide goes
  on to `Plan`, and from there to `Your sign-off`.
- **A card dragged to `Build` is the go**, from any lane, even when its plan
  is missing or names another project's code: the plan is written into the
  body before the first commit, and built, with no sign-off round
  (zx-sidekick#27).
- **A board pass runs up to three builds at once** (#382), each in its own
  worktree and each with its own separate review. Tickets that touch the same
  files don't wait for each other: whoever merges second rebases
  (`work-the-board`, #464). Cards beyond three wait in `Build` and are taken
  in board order, top first (#450), except where `work-the-board` says
  otherwise (#551).
- **The order of `Your sign-off` is the build priority; the order of
  `Backlog` is the priority for what gets picked up for a spec** (#450).
  `Backlog` means "not ready yet": a ticket there still needs design, waits on
  a blocker, or is a parent. Nothing leaves `Backlog` without the maintainer,
  except a ready ticket whose blocker is gone (a flaky test's ticket then goes to `Build`, #551); "pick up the next one" means
  its top card.
- **A release is planned as a GitHub milestone named after its version**
  (`v1.0.0`): its tickets are the milestone's, and a ticket in none is
  unplanned. One ticket in it holds the release steps (notes, the tag, the
  health check). The notes name each breaking change since the last release,
  so it goes out between games (#506). The README's Versions section says
  which number goes up; when the release is cut, Claude proposes the level
  and the milestone is renamed if it changed. Before each tag, separate
  agents read the risky changes since the last release (later reads: since
  the last read) once more, and the
  tag command names the commit they read (`work-the-board`, *Before a
  release*, #553). The issues titled
  "Milestone 1" to "Milestone 10" are the design's stages, not releases
  (#279).
- **Claude merges its own PRs**, as @starquake-bot after the `merge-pr`
  checks, once the separate agent's review is done, CI is green and every
  thread is resolved (#373, decision 8). **A user-facing PR, and a PR whose
  ticket has a `## Test plan` (#435), is tested first**: Claude runs the test
  itself (below). **When its "For @starquake" list is empty, Claude merges a
  user-facing PR on its own judgement** (#514; @starquake: "Yes, judge it
  yourself, starting with #492"). It writes a comment on the PR that starts
  `Tested and judged by Claude at <full sha>:` and links the outcome on the
  ticket. **Otherwise the PR needs @starquake's approval after a test** (#490):
  they try it on its preview, and their "works, approved" in chat counts. Claude
  writes it on the PR as a comment that starts
  `Tested and approved by @starquake at <full sha>:`, with their words quoted.
  Either comment covers that commit, and a rebase of it whose only other
  changes are in generated files (`merge-gate.sh` lists them); any other
  change sends the PR back to its test. @starquake's approving review on
  GitHub of the head counts too. A mistake they find after Claude merged on
  its judgement goes on the ticket and becomes a new check for Claude's test.
  "Ask me again" puts the old rule back: Claude writes their words on #514
  (or a new ticket), stops writing judgement comments at once, and opens a
  PR that takes the rule out of `CLAUDE.md`, the skills and `merge-gate.sh`.
  **A PR that touches `.github/` or `deployments/` needs that approving
  review on GitHub** of its current head commit, re-read from the API at the
  moment of merging (#406). `merge-gate.sh` can't see a ticket's test plan,
  so `merge-pr` reads the ticket.
  User-facing means players can see or feel it: the client, the game rules,
  the server's game behavior, the protocol, the art and the fonts, player
  names, game defaults and saved progress.
  `.claude/scripts/merge-gate.sh` lists those paths, and every PR body says
  `User-facing: yes` or `no`, with the reason; a `yes` makes the PR wait even
  when no listed path changes. `.github/` and `deployments/` are the two paths in
  `.github/CODEOWNERS`, so GitHub enforces that approval too: the workflows
  run with the repository's secrets, and `deploy.yml` runs
  `deployments/podman/deploy.sh` on the server. Everything else, `CLAUDE.md`,
  the skills and the Makefile included, merges without
  @starquake once it is reviewed and green. Claude never approves a PR, never
  dismisses a review, and never merges one that waits without its approval.
- **A position in the flow is a Status; a property of a ticket is a label**:
  `hold` (skip entirely), `dependencies` (Dependabot's), and `question`,
  which marks a ticket with an unanswered question, in any
  lane, `Backlog` included (#228). No label says where a ticket goes next:
  the lane already says where it stands (#450).
- **A ticket ported from a sibling repository goes in the lane its content puts
  it in**: open questions to `Your input`, a settled spec to `Plan` (where a
  plan it brings is checked against this repository) and then to
  `Your sign-off`, a mockup to `Your sign-off`, a parent to `Backlog`.
- **The body is the living spec; the comments are append-only history.** When
  a question is answered it moves into _Decisions_ and is deleted from _Open
  questions_. Every state change gets a NEW `> 🤖 **Next steps**` comment;
  never edit an old one.
- **Questions are checkboxes in a comment** (@starquake, #529: "Use
  checkboxes for all questions"). @starquake answers by ticking a box, with
  nothing to copy. Each question is a hidden `<!-- question -->` line, then
  the question in bold, then one box per choice. The recommended choice starts
  with ⭐, and a line says that ⭐ is Claude's advice; a question with no
  advice has no ⭐ and says so. The last box is always
  "**Something else**, see my comment", except in a review question (three
  boxes: `fix`, `skip`, `ticket`) and a mockup's go (two boxes, `mockup`).
  `design-slice` has an example.
  The comment holds only the open questions: a clear call is decided, not
  asked. _Open questions_ in the body names each one and links to the
  comment; the boxes are only in the comment.
  - **The answer** counts when every question in the comment has exactly one
    tick by @starquake (GitHub keeps who edited a comment last), and nothing
    changed for a minute. A change after that is a new answer. Two ticks on
    one question are no answer: Claude asks which one was meant, in a new
    comment. "Something else" waits for @starquake's comment. A normal
    comment, or an answer in chat, still counts too.
  - **Claude never edits a comment with boxes**, so it can't undo a tick. A
    changed question is a new comment that says it replaces the old one,
    and it asks every question still open on the ticket.
  - **Claude finds the ticks** in two ways: the board monitor prints an
    `ANSWER` or `TWO TICKS` line, and a board pass runs
    `.claude/scripts/questions.sh open` for ticks made while the monitor was
    off.
  - Posting a question moves the ticket to `Your input` and adds the
    `question` label in the same step; a ticket filed straight into
    `Backlog` keeps its questions there, labeled, until it's picked up. The
    label comes off in the same step as the last answer moves into
    _Decisions_.
  - A question asked before #529 is a code block headed
    `# keep your pick, delete the rest`. It is not asked again just to change
    its form: its answer is the block pasted back with one choice per line.
- **Visual work gets a mockup approved before the real UI is built**
  (`mockup` skill): a real screenshot of the running game (Playwright, or the
  built-in browser pane on `make server`), a sketch only for UI that doesn't
  exist yet. Mockups are committed under `docs/mockups/`.
- **A ticket gets a test plan where a hand check makes sense** (@starquake,
  #435). That is a `## Test plan` section after `## Plan` in the
  ticket body, with one box per check: what to do, then what should happen.
  @starquake ticks the boxes on the PR's preview. It covers only what a person
  can check and the specs can't: real browsers and devices, input, and how
  something looks or sounds. Balance and feel are play-test questions, so
  they get none. Every PR body links to it, or says in one line why there
  is none. Its boxes are not plan tasks, so they don't decide between
  `Closes` and `Part of`. A review call Claude decided that players can see
  or feel is one line in it, under *Chosen while building*: what Claude
  chose, the other option, and where to see it (#506). The merge confirms
  these lines. Before the PR merges or its card moves to `Your test`,
  Claude runs the test plan itself (@starquake: "I always prefer automated
  tests but if it needs manual tests: you do it."): a check a spec can do
  becomes a spec, and Claude does the rest by hand on a server of its own,
  never on test. The outcome goes on the ticket in three lists (Works, For
  @starquake, Fixed), with screenshots. "For @starquake" holds only how
  something looks, sounds or feels, a check that needs a real phone, two
  good options that players would notice, and what is hard to undo after
  the merge; when it is empty, Claude merges a user-facing PR itself
  (#514). The boxes stay @starquake's to tick (`build-slice`, *Run the
  test plan yourself*).
- **Nothing becomes public without asking**: the board, a release or a tag.

### Claude's account: @starquake-bot

Claude works on GitHub as its own machine account, @starquake-bot (#373): it
files the issues, posts the comments, opens the pull requests, makes the
commits and presses merge. The author's name says who wrote something, so
nothing Claude posts carries an attribution line. Write long bodies to a file
and post them with `--body-file`. The board monitor and `issue-comment-replies`
tell Claude's comments from the maintainer's by the author and the date:
@starquake-bot is Claude, and so is a @starquake comment from before
2026-11-27T21:00:00Z that starts with `> 🤖` (posted through their account
before the bot). Any other @starquake comment is the maintainer's.

**Claude checks its account before it writes to GitHub** (#527):
`gh api user --jq .login` must print `starquake-bot`. If it doesn't, Claude
stops writing and tells @starquake. It never fixes this with
`gh auth switch`. Once, a merge and some comments went out under
@starquake's name.

Claude merges as @starquake-bot, so the squash-merge commit on `main` is the
bot's, signed by GitHub. @starquake owns the process: they set the rules,
and stay accountable for what Claude merges under them. A user-facing pull
request waits for their test when Claude's own test left something for
them. A pull request with a test plan that isn't user-facing always waits
for their test. One that touches `.github/` or `deployments/` waits for
their approval on GitHub, which the board monitor watches for.

The procedure behind each step lives in the skills: `work-the-board` (and its
`/board` alias), `design-slice`, `mockup`, `build-slice`, `merge-pr`,
`issue-comment-replies`.

## Go

Follow the Google Go Style Guide (https://google.github.io/styleguide/go/)
and the module layout for a server project
(https://go.dev/doc/modules/layout). The shape follows
[topbanana](https://github.com/starquake/topbanana):

- `main` only parses flags and calls `app.Run(ctx, getenv, stdout, ln)` or
  another `app` command, printing the error and exiting 1.
- Configuration comes from the environment through `config.Parse(getenv)`,
  with a sentinel `ErrX` per invalid value. An unset `APP_ENV` means
  production.
- `server.New(deps...) http.Handler` builds the mux via `addRoutes` and wraps
  the middleware. Routes use Go 1.22 patterns (`"GET /static/"`).
- Handlers are constructors, `HandleX(deps...) http.Handler`, returning a
  closure. Request and response types are declared inside them.
- The logger is passed explicitly; the request-scoped one comes from
  `handlers.LoggerFromContext`. Log with `logger.XxxContext(ctx, "lowercase
  msg", slog.Any("err", err))`.
- Always handle errors, never shadow `err`, and wrap every returned error:
  `fmt.Errorf("error doing x: %w", err)`. Log-and-return uses one `msg`.
- Every package, type and function has a doc comment (godoclint), kept to what
  a reader needs.

## TypeScript

- `strict` plus `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`;
  ESLint `strictTypeChecked` and `stylisticTypeChecked`. `make ts-check
  ts-lint` must be clean, no `eslint-disable` without a reason on the line.
- Imports inside `frontend/src` carry the `.ts` extension, so Node runs the
  tests without a build. Only erasable syntax: no enums, no namespaces, no
  parameter properties.
- The rules (`internal/sim`) are pure: no clock, no global randomness (pass
  time and seeds in), so every client computes the same bullets.
- Rule tunables live in `internal/sim/tuning.go`; presentation tunables in
  `frontend/src/sim/tuning.ts`. Neither is scattered as literals.

## Testing

Every change comes with tests. Write a test instead of a one-off check script:
a curl or a scripted browser session verifies once and is thrown away; a test
catches the regression forever. The built-in browser pane and screenshots are
for looking, never for assuring behaviour.

- **Go unit tests**, `foo_test.go` beside `foo.go`, in the external package
  (`package foo_test`, dot-importing `foo`); unexported things go through
  `export_test.go`. `t.Parallel()` everywhere, table tests with `tc`, and
  `httptest.NewRequestWithContext(t.Context(), ...)`. Assertions:

  ```go
  if got, want := err.Error(), "error creating question"; !strings.Contains(got, want) {
  	t.Errorf("err.Error() = %q, should contain %q", got, want)
  }
  ```

- **Integration tests** touch real I/O (a running server, a database, the
  embedded files) and skip under `testing.Short()`. Full-stack tests go
  through `startServer` in `test/integration/`. Use real databases (a temporary
  SQLite file), not mocks; keep a fake only where the real thing cannot
  produce the case.
- **TypeScript unit tests**, `foo.test.ts` beside `foo.ts`, with `node:test`
  and `node:assert/strict`. The coverage gate (80% lines, branches and
  functions) covers `src/sim/`, `src/net/` and `src/simwasm.ts`, whose tests
  drive the committed WebAssembly module in Node.
- **E2E**, `frontend/e2e/*.spec.ts`, for what only a browser shows: the
  client boots with no console errors or failed requests, input moves the
  ship. The page publishes read-only state on `window.voidmarch` for the specs
  to inspect. The suite runs 4 workers locally; in CI, 2 for Firefox and 1
  for Chromium, whose software WebGL slows the game down with two
  (`frontend/playwright.config.ts`). `--workers=1` runs one test at a time,
  and `E2E_BASE_URL` points every worker at a server already running, for
  debugging. The specs' helpers have unit tests beside them
  (`frontend/e2e/*.test.ts`, run by `make ts-test`).
- **Coverage**: CI fails the Go total below 80% (`threshold-total` in
  `ci.yml`, which overrides `.testcoverage.yml`). Aim well above it.
- **A flaky test is a bug to file**, not to rerun past. Look for a shared
  cause first: when a combined ticket for flaky tests is open, its build
  hasn't started, and the new test may share its cause, the new test still gets a ticket, which is then closed as a duplicate of the combined one, with its evidence added to that ticket's body (as #550 did).
  Otherwise it gets its own ticket (#551).

## CI required checks

`main` is protected by the ruleset in `.github/rulesets/main.json`, which is
the source of truth. Its required checks are the jobs of `ci.yml`: `lint`,
`build`, `e2e (chromium)`, `e2e (firefox)` and `docker` (which builds and
smoke-tests the image alongside the others). `publish`, which pushes and signs
the image from `main` once they pass, and `promote`, which retags it for a
`v*.*.*` tag, are not required: on a pull request they are skipped. When you add, rename or remove a required job, change the ruleset
file in the same PR and apply it:

```bash
RID=$(gh api repos/starquake/voidmarch/rulesets --jq '.[] | select(.name=="main").id')
gh api -X PUT repos/starquake/voidmarch/rulesets/$RID --input .github/rulesets/main.json
```

A required context that no job produces blocks every PR.

## Deployment

`.github/workflows/deploy.yml` deploys to one VPS, rootless Podman behind
Caddy (`deployments/README.md` has the layout), each environment one step more
stable (#316, #419): development from `main`'s `:edge` on every merge; test
from the same; each pull request's preview at `pr-<n>.voidmarch.bananajuice.net`
from its own build (#537); staging
from a `vX.Y.Z-rc.N` release candidate tag; production from a `vX.Y.Z` tag. A
tag doesn't rebuild: `ci.yml`'s `promote` retags main's signed image. Staging,
production and `:edge` on development and test only run images `ci.yml` signed
on `main`. Tags and releases are the maintainer's to make, numbered as the
README's Versions section says. The tag ruleset `.github/rulesets/tags.json`
lets only a repository admin create, move or delete a `v*` tag, but only once
@starquake has created it on GitHub (their step in #373; until then any writer
can push a `v*` tag, and a `-rc.` one deploys staging). `deploy.yml` deploys
production only for a tag push or a manual run that the repository owner
started, and only in a Deploy run the owner started or re-ran (a dispatched or
re-run CI, a re-run of an old deploy, or a branch named like a tag, could put
an old release back). So @starquake-bot can't deploy production; it can still
run a staging, test or development deploy.

## Comments

Default to none. Well-named identifiers and small functions say *what*; a
comment earns its place only for a non-obvious *why*: a hidden constraint, an
invariant, a workaround. Keep it to one short line. Don't restate the code and
don't reference the current task or caller (`// added for #12`); issue links
that carry the reason are fine (`// see #12`). A why that describes what
another part of the system expects rots silently: rewrite it as a local
reason, or point at the test that pins it (`// invariant pinned by TestX`).

## Writing

**Code uses US spelling** (color, behavior, center, gray, traveled):
identifiers, comments, log messages, UI strings and proto fields
(@starquake, #43). Docs prose is free.

Release notes, README, UI strings, commit messages and PR descriptions are
plain and factual: say what is there, with neutral verbs, and no selling.

**In chat, an issue or pull request number is a link**, never a bare
`#123`, in tables and lists too (#527). GitHub links a number by itself;
chat doesn't (@starquake: "make sure all PR/issue numbers are linked").

### Simple English (#307)

All writing for people uses Simple English, as
https://simple.wikipedia.org/wiki/Wikipedia:How_to_write_Simple_English_pages
describes: chat, issues, comments, pull request descriptions, review comments,
commit subjects, the README and the docs. Short sentences with one idea each,
common words, a short plain explanation the first time a hard word is needed,
active voice, no idioms. Names from the code stay as they are, in backticks.
Old text changes when a change touches it. Agents get this rule in their brief.
To drop the rule, delete this section.

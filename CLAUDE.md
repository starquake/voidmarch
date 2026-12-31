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
make gate       # before every PR: check, or only test-scripts for a docs-only change
make check      # lint, ascii, proto lint/drift, ts check/lint/test, bundle drift, build, Go tests + coverage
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
  sets `DROP_CHANCE=1` (development only) so every kill drops a part. A ship
  going down drops one of its own, a tier lower until its owner's squadron
  brings it back (`internal/game/droppedparts.go`, #413).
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

This section holds what is true for all work. The steps for each kind of
work live in the skills: `work-the-board` (and its `/board` alias),
`design-slice`, `mockup`, `build-slice`, `merge-pr`, `release` and
`issue-comment-replies`. `docs/workflow-history.md` keeps the cases and
@starquake's words behind the rules. `make check` fails when `CLAUDE.md` is
over 35,000 bytes or a skill over 30,000 (`.claude/scripts/rule-sizes.sh`).

**The ticket is canonical.** Every conversation about a piece of work happens
in its GitHub issue. Chat is optional and the maintainer may not read it: an
answer given in chat is written back into the issue body before acting on it,
as @starquake's, with their words quoted where they carry the reason
(`@starquake: "…"`).
**Claude asks its questions about a ticket or a PR on GitHub, never in
chat** (#441). A ticket's question goes in its Next-steps comment, and an
open review finding goes in a review comment on its line, both as
checkboxes (#529, below). In chat Claude asks none of them: no question
tool, no question box and no "which do you pick?". A chat message may say
that a question is waiting, with its link. Two kinds of question stay in
chat: a reply drafted for approval (`issue-comment-replies`), which can't go
on the thread before it is approved, and one about the maintainer's own
machine or accounts that belongs to no ticket or PR, such as stopping a
process Claude didn't start.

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
  a mockup included, except a flaky test's ticket (#551). `Your test` comes
  AFTER the build and its review, for a PR that waits for @starquake's test
  (below). `Your review` is only for a PR that waits for @starquake's
  approving review on GitHub (one that touches `.github/` or
  `deployments/`), or carries an open question (a review question waiting
  for their reply). Cards move both ways and stages can be skipped: a bug or
  tweak goes straight to `Your sign-off` (a flaky test to `Build`, #551).
- **Lanes and gates.** **Claude decides a clear design call and asks an
  open one** (#382), as `design-slice` says. **Approval** at a gate is the
  maintainer dragging the card on, a `go` / `approved` comment, or, at
  `Your input`, the answered question. Never build past `Your input` or
  `Your sign-off` without it, except a flaky test's ticket (#551). A
  mockup has no boxes (#608). **A go stays a go**: a question that
  comes up during a build sends the card to `Your input`, and once it is
  answered the card goes back to `Build`, not through `Your sign-off` again.
  A card dragged to `Build` is the go, from any lane, even when its plan is
  missing (zx-sidekick#27). `work-the-board` has the routes, what needs no
  go, the order of each lane, ported tickets and the build cap of three.
- **A position in the flow is a Status; a property of a ticket is a label**:
  `hold` (skip entirely), `dependencies` (Dependabot's), and `question`,
  which marks a ticket with an unanswered question, in any
  lane, `Backlog` included (#228). No label says where a ticket goes next:
  the lane already says where it stands (#450).
- **The body is the living spec; the comments are append-only history.** When
  a question is answered it moves into _Decisions_ and is deleted from _Open
  questions_. Every state change gets a NEW `> 🤖 **Next steps**` comment;
  never edit an old one. **Questions are checkboxes in a comment** (#529):
  @starquake answers by ticking a box, and Claude never edits a comment with
  boxes, so it can't undo a tick. `design-slice` has the form, when an
  answer counts, and the `question` label.
- **Who does what** (#507, #527): the board session runs the loop and all
  builds, and works through GitHub; its chat only reports. @starquake talks
  to the Assistant session. It files tickets, settles their questions, makes
  mockups and runs the test round, but starts no builds. The first session
  to act owns a tested PR (#533, `merge-pr`). Work goes from one session to
  the other by a card move or a comment on GitHub, not by a chat message.
  Two messages are the exception: the Assistant's "start the board" (or
  `/board`) or "stop the board", and the board session's news of what
  waits. Run `.claude/scripts/board.sh waiting` before you say what waits
  or act on an approval. Before work the other session could start too,
  say on GitHub who does it (`.claude/skills/work-the-board/waiting.md`,
  #613). Every hour a
  scheduled task (`.claude/scheduled-tasks/voidmarch-board-check/`) asks the
  board session to start a loop that is down, and if that didn't help an
  hour later, it tells the Assistant session once. "Stop the board" leaves a
  marker, so it leaves a loop that was stopped on purpose alone.
- **New feedback during other work goes in the queue** (#527): the wiki
  page [Feedback-queue](https://github.com/starquake/voidmarch/wiki/Feedback-queue),
  as a checklist item with @starquake's words. Claude says in one line that
  it is queued and goes on with its current work. An idea gets a ticket when
  @starquake picks it up or asks for one. A bug in the PR under review is not
  queued: it is fixed in that PR.
- **Rules live in the repository, not in Claude's memory** (#527). A rule
  or a way of working goes into `CLAUDE.md` or the skill that uses it,
  through a ticket and a PR, so every session follows it and anyone can read
  it. Memory may hold it only until that PR merges; then the note is
  removed. Memory keeps only what doesn't belong in a public repository: how
  @starquake's computer and accounts are set up, private matters, and
  reminders for one-time jobs.
- **Everything lands via a pull request** with an issue behind it, including
  chores and docs. One issue, one deliverable. **Every PR closes exactly one
  issue** (#343): a ticket built in several PRs gets a sub-issue per PR, and
  **a parent issue with a sub-issue still open is never closed by a PR**
  (`build-slice`, *The PR*). **Dependabot's pull requests are the one
  exception**: no issue and no card, and most merge themselves. Claude never
  approves one (`merge-pr`, *Dependabot's PRs*).
- **The gate is `make gate`**: `make check` (lint, the TypeScript check, lint
  and tests, bundle drift, the build, the Go tests with coverage), or only
  `make test-scripts` for a docs-only change (#619), plus `make test-e2e`
  for anything touching the client, on every commit (a clean rebase is the
  exception: `merge-pr`, Step 4). The ruleset (*CI required checks*) asks
  for squash only, signed commits, linear history, a code owner's approval
  for a PR that touches a path in `.github/CODEOWNERS` (a push that changes
  the PR's diff needs a new one) and no other approval, every review thread
  resolved, the branch up to date with `main`, and the required checks.
- **Branches and commits**: a branch is `<issue>-<slug>`
  (`1-single-player-sandbox`). A commit is a plain one-line capitalized
  subject with no body and no trailer, made by @starquake-bot and signed with
  its SSH key, staging explicit paths. A branch behind `main` is rebased
  locally and force-pushed, and **Claude rebases without asking** (#404):
  never merge `main` into a branch and never `gh pr update-branch`, since a
  server-side update makes unsigned commits, which the ruleset blocks.
  `merge-pr`, Step 4, says which PRs are rebased after a merge and what a
  rebase must pass.
- **A separate reviewer agent reads every PR before Claude hands it over or
  merges it** (#374): the whole branch against `main` and the ticket,
  briefed with the code and not with Claude's own conclusions, at the effort
  the change needs. Claude fixes a defect straight away and decides the
  rest. **Claude asks only about** what a later commit can't undo outside
  the game, such as anything public; accounts, money, security and the merge
  rules; a change to @starquake's own words or an approved mockup; and two
  good options that players would tell apart. That is at most three
  questions per PR in total; only the first two kinds may go past three.
  They are review comments with `fix`, `skip` and `ticket` boxes (#506;
  `build-slice`, *Review the whole diff*).
- **A breaking change to the game**, saved data and the protocol included,
  **is fine except in the middle of a game**. Claude decides it and merges it
  like any other PR, with a `Breaking:` line in the PR body. Real games run
  on production, which changes only with a release @starquake makes, so the
  release notes name each breaking change and say to release it between
  games.
- **Claude merges its own PRs**, as @starquake-bot after the `merge-pr`
  checks, once the separate agent's review is done, CI is green and every
  thread is resolved (#373). It never approves a PR, never dismisses a
  review, and never merges one that waits without its approval. A PR waits
  for @starquake in these cases:
  - **A user-facing PR, and a PR whose ticket has a `## Test plan` (#435),
    is tested first** by Claude itself. When its "For @starquake" list is
    empty, Claude merges a user-facing PR on its own judgement (#514),
    recorded on the PR. Otherwise, or when it isn't user-facing, it waits in `Your test` for @starquake's
    approval after a test (#490), recorded on the PR, or for their approving
    review of the head on GitHub. `merge-pr` has the records, what they
    cover, and what "ask me again" changes.
  - **User-facing** means players can see or feel it: the client, the
    bundle, the game rules, the server's game behavior, the protocol, the
    art and the fonts, player names, game defaults and saved progress.
    `.claude/scripts/merge-gate.sh` lists those paths, and every PR body says
    `User-facing: yes` or `no`, with the reason; a `yes` makes the PR wait
    even when no listed path changes.
  - **A PR that touches `.github/` or `deployments/` needs @starquake's
    approving review on GitHub** of its current head commit (#406). They are
    the two paths in `.github/CODEOWNERS`, so GitHub enforces it too: the
    workflows run with the repository's secrets, and `deploy.yml` runs
    `deployments/podman/deploy.sh` on the server.

  Everything else, `CLAUDE.md`, the skills and the Makefile included, merges
  without @starquake once it is reviewed and green.
- **The test round runs `Your test`** (#490). Each PR there has its own
  preview, `https://pr-<n>.voidmarch.bananajuice.net` (#537), so @starquake
  can try them in any order and no label moves. A PR gets its preview when
  it is ready for review (not a draft) and changes what is in the game's
  image, again on each push, and loses it when it merges or closes; at most
  10 run at once. When @starquake says one works, Claude records their
  approval on the PR and merges it; when they find a problem, the card goes
  back to `Build`. A PR waiting for its test isn't rebased, since a push
  restarts its preview.
- **A ticket gets a test plan where a hand check makes sense** (#435): a
  `## Test plan` section after `## Plan`, only for what a person can check
  and the specs can't. Every PR body links to it, or says in one line why
  there is none. Claude runs it itself before the PR merges or moves to
  `Your test`, and the boxes stay @starquake's to tick (`build-slice`, *The
  test plan* and *Run the test plan yourself*).
- **Visual work gets a mockup approved before the real UI is built**
  (`mockup`), committed under `docs/mockups/`.
- **A release is planned as a GitHub milestone named after its version**
  (`v1.0.0`): its tickets are the milestone's, and a ticket in none is
  unplanned. The issues titled "Milestone 1" to "Milestone 10" are the
  design's stages, not releases (#279). The release steps, and the read of
  the risky changes before each tag (#553), are in the `release` skill.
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
before the bot). Any other @starquake comment is the maintainer's, whatever
it starts with.

**Claude checks its account before it writes to GitHub** (#527):
`gh api user --jq .login` must print `starquake-bot`. If it doesn't, Claude
stops writing and tells @starquake. It never fixes this with
`gh auth switch`.

Claude merges as @starquake-bot, so the squash-merge commit on `main` is the
bot's, signed by GitHub. @starquake owns the process: they set the rules,
and stay accountable for what Claude merges under them.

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

A required context that no job produces blocks every PR. So a docs-only
change (`.github/scripts/docs-only.sh`, #619) skips the steps of these jobs,
never the jobs; `publish` still runs.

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
chat doesn't.

### Simple English (#307)

All writing for people uses Simple English, as
https://simple.wikipedia.org/wiki/Wikipedia:How_to_write_Simple_English_pages
describes: chat, issues, comments, pull request descriptions, review comments,
commit subjects, the README and the docs. Short sentences with one idea each,
common words, a short plain explanation the first time a hard word is needed,
active voice, no idioms. Names from the code stay as they are, in backticks.
Old text changes when a change touches it. Agents get this rule in their brief.
To drop the rule, delete this section.

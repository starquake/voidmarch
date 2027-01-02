# Deployments

Voidmarch runs in four environments on one VPS, `zoot.linuxeverywhere.link`
(Fedora, rootless Podman, Caddy), and each pull request gets a preview there.
Each environment is a Linux user of its own, `voidmarch-<env>`, whose systemd
runs the game as a Quadlet unit on `127.0.0.1:<port>`; Caddy serves the name
over HTTPS and proxies it there. The previews share one user,
`voidmarch-preview`, with a unit each.
`.github/workflows/deploy.yml` deploys. The server side (the users, their
deploy keys, the ports and Caddy's sites) is set up by Ansible in
[linuxeverywhere-infra](https://github.com/starquake/linuxeverywhere-infra)
(`ansible/roles/voidmarch`, `hosts/zoot/README.md`), not here.

| Environment | Address                                         | User                    | Port | Deployed when                                   | Image                                     |
| ----------- | ----------------------------------------------- | ----------------------- | ---- | ----------------------------------------------- | ----------------------------------------- |
| production  | `https://voidmarch.bananajuice.net`             | `voidmarch-production`  | 8120 | CI passes on a `vX.Y.Z` tag                     | the release, e.g. `:1.0.0`                |
| staging     | `https://voidmarch-staging.bananajuice.net`     | `voidmarch-staging`     | 8121 | CI passes on a `vX.Y.Z-rc.N` tag                | the release candidate, e.g. `:1.0.0-rc.1` |
| test        | `https://voidmarch-test.bananajuice.net`        | `voidmarch-test`        | 8123 | CI passes on `main`                             | `:edge`                                   |
| development | `https://voidmarch-development.bananajuice.net` | `voidmarch-development` | 8122 | CI passes on `main`                             | `:edge`                                   |
| preview     | `https://pr-<n>.voidmarch.bananajuice.net`      | `voidmarch-preview`     | 20000 + `<n>` | a PR is ready for review, and each push after | `:pr-<n>`, built from the PR              |

Each environment is one step more stable than the one before (the README's
Versions section). Production, staging and the `:edge` of development and test deploy only
an image that `ci.yml` signed on `main` (cosign, checked in
`.github/scripts/verify-image.sh`). A tag doesn't rebuild: CI's `promote` job
gives the image main built for that commit the version's tags
(`.github/scripts/promote.sh`), once it has checked that signature too (for
tags made after #668). Without it the job fails and no tag moves, so `latest`
stays on the release it had. `latest` and the short tag (`1.0`) only move
forward, and a tag that doesn't match `VERSION` fails there. This holds only
for tags made after #583: a tag's CI runs the `ci.yml` of the tag's own
commit, so `v1.0.0` and `v1.1.0` still have the old `promote`. Never run CI
again on them, or `latest` can move back. In the same way, a re-run of an
old tag's Deploy run uses that tag's own `deploy.sh`, so starting the game
again after a deploy that ends early, and keeping a copy for each version,
cover only tags made after #583. Keeping the oldest copy of each version too
covers only tags made after #668: `v1.2.0` keeps only the newest copy of each
version, `v1.1.0` the 5 newest copies of all, and `v1.0.0` makes no copy. A PR
builds its own image for its preview, unsigned. The previews' user runs code nobody
reviewed yet, so the server caps its slice (1.5 GB, one CPU, 512 tasks) for
all previews together. Development's and test's have the same caps.

## Layout on the server

In each user's home (0700):

| Path                                               | What                                                                                     |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `~/.config/containers/systemd/voidmarch.container` | the Quadlet unit: `deployments/podman/<env>.container` with `Image=` pinned to a digest |
| `~/data/voidmarch/`                                | the database, `voidmarch.db` with its `-wal` and `-shm`, mounted at `/data`             |
| `~/data/backups/`                                  | the database as it was before a deploy, named `<UTC time>-<digest>`: the newest and the oldest copy of each of the 5 newest digests |
| `~/.config/containers/systemd/voidmarch-pr-<n>.container` | preview only: PR `<n>`'s unit, from `deployments/podman/preview.container`      |
| `~/data/pr-<n>/`                                   | preview only: PR `<n>`'s database                                                        |
| `~/.deploy.lock`                                   | taken by each deploy, so two never change the server at once                             |
| `~/voidmarch-deploy/<id>/`                         | a deploy's upload, removed when it ends                                                  |
| `~/.deploy.<random>/`, `~/data/backups/.copy.<random>/` | a deploy's work folder and its copy while it is made; the next deploy removes those a killed one left |

The unit (`deployments/podman/production.container` explains each line) runs
the container `voidmarch` as systemd's `voidmarch.service`:

- On `127.0.0.1:<port>` only, through `pasta` with `--host-lo-to-ns-lo`, so the
  server sees Caddy as 127.0.0.1. `TRUSTED_PROXY_IPS=127.0.0.1/32` then makes
  `REGISTER_LIMIT` count the player's address from Caddy's `X-Forwarded-For`.
  Caddy passes the WebSocket at `/ws` through as it is.
- The image's `nonroot` user (65532) is mapped to the environment's user
  (`UserNS=keep-id`), so `~/data/voidmarch` and the database stay owned by
  `voidmarch-<env>` itself, not a subordinate id. The mount has `:Z` (a label
  only this container can use) and `:U` (the files are handed to the
  container's user, which is the environment's user, on every start).
- A read-only root, no capabilities, no new privileges.
- The image's health check, in JSON form (the image has no shell). An
  unhealthy container is killed and `Restart=always` starts it again.
- `WantedBy=default.target`: with lingering on, the user's systemd starts it
  at boot without a login.

Nothing in it is secret, so there is no env file: every setting is in the
unit. `deploy.sh` adds the lines that say where the server runs to its
`[Container]` section, so the game can show which build runs in the bottom
right (#442). The container files stay the same:

- `DEPLOY_ENV`: `production`, `staging`, `test`, `development` or `preview`.
- `PR_NUMBER`: a preview's pull request.
- `RELEASE_TAG`: the tag staging or production was deployed from,
  `vX.Y.Z-rc.N` or `vX.Y.Z`. `deploy.yml` passes it from the image tag. A
  manual production run deploys `:latest`, which names no tag, so it has
  none, and the game shows `v` and the `VERSION` of the image.

The server gives them in `/version`, beside `version` and `commit`.

## A deploy, step by step

1. The job resolves the image tag to its digest and, except for a preview's
   build, checks CI's signature on it.
2. `.github/scripts/deploy-ssh.sh` logs in as the environment's user with its
   `SSH_KEY` and sends `deployments/podman/deploy.sh` and the environment's
   unit, from the checked-out commit, into `~/voidmarch-deploy/<id>`: the
   tag's for staging and for a production run that a tag starts, `main`'s
   otherwise. The deploy keys are in `authorized_keys` with `restrict`:
   commands only, no terminal or forwarding. The user has no sudo.
3. `deploy.sh` runs there. It refuses to run as any user but
   `voidmarch-<env>`, so a key or secret mixed up between environments
   changes nothing. It takes `~/.deploy.lock`, fills the digest into
   the unit and has the server's own Quadlet check it (`quadlet -dryrun`).
   Then it pulls the image (public on GHCR, no login). Anything failing so
   far leaves the running game as it was.
4. It stops the game and copies `~/data/voidmarch` to
   `~/data/backups/<UTC time>-<digest>/`. The digest is the one of the image
   that ran on the database until now, or `unknown` when the installed unit
   doesn't say (on test, a PR's unit from test's old slot ran on its own
   database, #482). It keeps the newest and the oldest copy of each digest,
   for the 5 digests with the newest copies, and deletes the rest: at most 10
   copies stay. So a few failed deploys of one version never push out the copy
   from the version before it. The good copy also stays when someone goes back
   to a version without putting its copy back (*Rollback*, below), and the next
   deploy makes a newer one with the same digest. It doesn't copy a preview's
   database, or an empty or missing folder. If the copy fails, the deploy stops
   there. If
   `systemctl --user is-active` gives no clear answer, the deploy stops
   before it stops the game: the database may be in use.
5. It makes the data folder, installs the unit, runs
   `systemctl --user daemon-reload`, restarts `voidmarch.service` and waits up
   to three minutes for `http://127.0.0.1:<port>/healthz`. Once the server is
   healthy, a preview's redeploy removes the image it ran before.
6. Back on the runner, the job checks `SERVER_URL/healthz` through Caddy.

If the deploy ends before the restart, it puts the old unit back if the new
one is already in place. So a reboot never starts a version that wasn't
checked, and the next deploy names its copy right. If the deploy stopped the
game, the old version starts again. If putting the old unit back fails, the
game stays stopped. That covers a step that fails, a run that is cancelled
and a lost connection. A preview's new unit stays. A
server that doesn't get healthy after the restart stays as it is.

`make test-scripts` runs `deploy.sh` against stubs (`deploy_test.sh`).

### Previews

Every pull request that is ready for review (not a draft) runs at its own
address, `https://pr-<n>.voidmarch.bananajuice.net` (#537), as long as:

- its branch is in this repository (never a fork's), and it is not
  Dependabot's;
- it changes what is in the game's image: the Dockerfile, `go.mod`,
  `go.sum`, `VERSION`, `THIRD-PARTY.md`, `cmd/` or `internal/` (the client's
  committed bundle included). `.github/scripts/preview-wanted.sh` decides. A
  change to docs, skills or workflows has nothing to try;
- its number is from 100 to 9999, the names the server's Caddy site takes.

The jobs:

- `preview-build` runs when a PR is opened ready, made ready, pushed to or
  reopened. It builds `:pr-<n>` from the PR's tree and holds no SSH key. A
  newer push cancels a build that is still running.
- `preview-deploy` then deploys it with `main`'s scripts, in the GitHub
  environment `preview`, whose deployment gives the PR its "View deployment"
  link. It checks again that the PR is open and not a draft once the image is
  built. `deploy.sh` installs `preview.container` as
  `voidmarch-pr-<n>.container`, on port 20000 + `<n>` (534 on 20534, 1234 on
  21234), with its own database, `~/data/pr-<n>`, which stays through new
  pushes. The first visit, by the health check, gets the name its
  certificate.
- `preview-remove` runs when a PR merges or closes. It stops the preview and
  deletes its unit, database and image, and marks the PR's "View deployment"
  links inactive. A PR without a preview: nothing to do.
- At most 10 previews run. A new one first removes the one deployed longest
  ago (each unit carries a `# Deployed at` line). A redeploy makes no room.
  Its PR keeps its link; its next push deploys it again.
- To deploy a preview again without a push (one removed to make room, or
  one waiting for its test, which isn't pushed to): make the PR a draft and
  ready again, `gh pr ready <n> --undo && gh pr ready <n>`. Its head stays
  the same.
- A PR made a draft again keeps the preview it has; its pushes don't
  deploy until it is ready again.
- One PR's deploys and its removal share a concurrency group, so a removal
  waits for a deploy that is running. A newer job replaces one that is still
  waiting, either way round, so a deploy that finds its PR closed after the
  build removes the preview instead: a close is never undone by a deploy
  that pushed the removal out of the queue. `deploy.sh`'s lock makes all of
  them change the server one at a time.

On the server, linuxeverywhere-infra gives `*.voidmarch.bananajuice.net` one
Caddy site. It takes only `pr-<n>`, works out the port from the name, and
gets each name a certificate on its first visit, but only once the preview
answers on its port. So a new preview needs no change there.

The jobs run on `pull_request_target`, so `main`'s copy of `deploy.yml`,
`deploy-ssh.sh`, `deploy.sh` and `preview.container` runs, never the PR's:
the PR's tree is only the context of the Docker build, in a job without the
SSH key. No text from the PR reaches a shell except through an environment
variable: the number, and in `preview-remove` the branch's name as a query
value. The build reads `main`'s build cache and writes none: GitHub gives
`pull_request_target` a read-only cache. The event needs an Actions policy
(below).

## One-time setup

The server side comes from linuxeverywhere-infra: each environment's user, its
lingering and subordinate ids, `~/data` labelled for containers, the public
half of its deploy key and Caddy's site.

### GitHub environments

`production`, `staging`, `development`, `test` and `preview`, under
Settings, Environments, each limited to deploying from `main` (a
`pull_request_target` run is on `main`). On each:

- Secrets:
  - `SSH_HOST`: `zoot.linuxeverywhere.link`, the same on all five.
  - `SSH_USER`: `voidmarch-<env>`, the environment's own user.
  - `SSH_KEY`: the private half of the key whose public half linuxeverywhere-infra
    puts in that user's `authorized_keys`.
- Variables, except on `preview`:
  - `SERVER_URL`: the environment's address from the table above. The deploy
    checks `SERVER_URL/healthz`.

A new key pair, made on your own machine: the private half goes into the
secret, the public half into linuxeverywhere-infra's
`ansible/roles/voidmarch/defaults/main.yml`, and `zoot.yml` puts it on the
server.

```bash
env=production   # or staging, development, test, preview
ssh-keygen -t ed25519 -N '' -C "voidmarch-$env deploy" -f "voidmarch-$env"
gh secret set SSH_KEY --repo starquake/voidmarch --env "$env" < "voidmarch-$env"
```

### The image on GHCR

CI publishes `ghcr.io/starquake/voidmarch` from `main`. The package is public,
like the repository, so the server and the deploy's checks pull it without
logging in; only `preview-build` logs in, to push its `:pr-<n>` image. If the
package is ever made private, every deploy fails until the server logs in.

### The Actions policy

GitHub blocks `pull_request_target` in public repositories unless an Actions
policy allows it (#423). Under Settings, Actions, Policies, one Active policy:

- Target: the path `.github/workflows/deploy.yml`, and nothing else.
- Restrict events: `pull_request_target`, `workflow_run` and
  `workflow_dispatch`, the three events `deploy.yml` uses. Keep all three
  listed, so the policy never stands between `deploy.yml` and its deploys.
- No actor limit and no lockfile.

A fork's PR still can't deploy: the preview jobs check that the PR's branch
is in this repository, and the event runs `main`'s copy of `deploy.yml`.

## By hand

### Redeploy

Actions, Deploy, Run workflow, then pick an environment. Production deploys
the newest release, `:latest`; development and test deploy `main`'s `:edge`
(any other branch fails). Staging is not offered: the `staging` environment
allows only `main`, which has no release candidate to deploy. To
deploy a release candidate again, re-run its tag's Deploy run (Actions,
Deploy, the run named `staging: vX.Y.Z-rc.N`, Re-run all jobs). GitHub re-runs
a run only within 30 days of it. Each Deploy run is named after what it is
for: `production: vX.Y.Z`, `production: latest` (by hand),
`development and test: main`, `preview: PR <n>`, or `nothing to deploy`. A run
with such a name can still deploy nothing: a preview for a draft, a fork,
Dependabot or a PR that changes nothing in the image, or production started by
anyone but the repository owner. Runs from before #668 are named only `Deploy`,
or after their PR: find a tag's by its time, right after the tag's CI run. A
preview has no manual run: a push to its PR deploys it again, and so does
making it a draft and ready again (Previews, above). A Dependabot merge deploys both this way:
`dependabot-auto-merge.yml` runs `.github/scripts/dispatch-after-merge.sh`,
which dispatches CI on `main` and, once it passes, Deploy for development and
for test.

### A shell as the environment's user

As your own user on the server, with sudo. `machinectl` gives the user's own
systemd, which `sudo -u` doesn't:

```bash
sudo machinectl shell voidmarch-production@
```

The commands below run in that shell.

### Status and logs

```bash
systemctl --user status voidmarch
journalctl --user -u voidmarch -f
podman ps
```

### Season timings

The server logs each step of the season as one `season milestone` line
(#385): a ring's 4th sector cleared, a Dreadnought waking and falling, and
the season won, with the players online and the time since the season's
start and since the step before. After a playtest:

```bash
journalctl --user -u voidmarch | grep 'season milestone'
```

`since_previous` on the first line after a restart counts from the restart,
and that line says `previous=server_start`. A Dreadnought awake again after
the restart logs no wake.

### Restart

```bash
systemctl --user restart voidmarch
```

### A new season

`-new-season` resets the world in the database and needs the server stopped.
The one-off container needs the unit's user mapping and mount:

```bash
systemctl --user stop voidmarch
image="$(sed -n 's/^Image=//p' ~/.config/containers/systemd/voidmarch.container)"
podman run --rm --userns=keep-id:uid=65532,gid=65532 -v ~/data/voidmarch:/data:Z,U "$image" -new-season
systemctl --user start voidmarch
```

### Backup

zoot's restic backup copies `/home`, which holds each environment's
`~/data/voidmarch`. Each deploy also keeps a copy in `~/data/backups/` (see
Rollback, below). For a copy of your own, stop the server so the SQLite file
and its WAL agree, copy, and start it again:

```bash
systemctl --user stop voidmarch
tar czf ~/voidmarch-$(date +%F).tar.gz -C ~/data/voidmarch .
systemctl --user start voidmarch
```

### Rollback

A release whose migration (a change to the database layout) went wrong can go
back to the version before it, with the database from right before the
deploy. Play since that deploy is lost. Migrations only go forward, so the old
version needs its old database: deploy it only after the copy is back.

1. Find the copy. The newest one in `~/data/backups` is from right before the
   last deploy. Its name is `<UTC time>-<digest>`: when the deploy ran, and
   the image that ran on the database before it. A re-run deploy runs the
   `deploy.sh` of the old release's commit, so it makes a copy of its own only
   if that release has this step. That copy is named after the bad version,
   since its unit is still installed.

   ```bash
   ls ~/data/backups
   ```

   If the bad version was deployed more than once, or someone already went back
   without putting a copy back, the newest copy can hold the bad version's
   database. Then take the copy from right before the trouble began:

   - In Actions, Deploy, find the bad version's first run since a copy was last
     put back: `production: vX.Y.Z`, or `staging: vX.Y.Z-rc.N`. A re-run is an
     attempt inside the same run, and a deploy by hand is named
     `production: latest`: look at those too. Runs from before #668 have no
     such name; *Redeploy*, above, says how to find them.
   - Take the copy with the old version's digest that this run made: its time
     is within minutes after the run's start. The time in a copy's name is UTC;
     GitHub shows your local time. Any later copy with that digest can hold the
     bad version's database.

   No copy from that time? Then it is gone: a deploy keeps only the newest and
   the oldest copy of each digest, and deletes those in the middle. Look in
   zoot's restic backup of `/home` first (*Backup*, above). An older copy works
   too, but the play since then is lost with it.

2. Stop the game, move the broken database aside and put the copy in its
   place. Copy the whole folder: the old database file needs its own `-wal`
   and `-shm`, not the new ones. If `~/data/voidmarch.broken` is still there
   from an earlier rollback, delete or rename it first, or `mv` puts the
   folder inside it.

   ```bash
   systemctl --user stop voidmarch
   mv ~/data/voidmarch ~/data/voidmarch.broken
   cp -a ~/data/backups/<name> ~/data/voidmarch
   ```

3. Start the old version on the copy, with a deploy or by hand (step 4). The
   game stays stopped until then.
   - production: as the repository owner, re-run the old release's Deploy run
     (Actions, Deploy, the run named `production: vX.Y.Z`, Re-run all jobs).
     GitHub re-runs a run only within 30 days of it. *Redeploy*, above, says
     how to find an older run. Run workflow deploys `:latest`,
     the newest release, so it can't go back.
   - staging: re-run the old release candidate's Deploy run (Actions,
     Deploy, the run named `staging: vX.Y.Z-rc.N`, Re-run all jobs), within 30
     days of it. Run workflow doesn't offer staging, since the `staging`
     environment allows only `main`.
   - development and test: they deploy only `main`'s `:edge`. Revert the change
     on `main`, or wipe the database (below).

4. By hand, in any environment and at any time: put the old digest, from the
   copy's name, into the installed unit and start it. This doesn't work for a
   copy named `unknown`. The port is the environment's, from the table at the
   top. The next deploy installs its own unit again. On test, a unit left by
   test's old pull request slot (#482) has a `Volume=` line that reads
   `%h/data/preview`; the second `sed` points it back at `%h/data/voidmarch`,
   so the old version starts on the copy. Elsewhere it changes nothing. The
   third `sed` removes the `RELEASE_TAG` of the version that was deployed
   (#442), so the game doesn't show the newer tag: it shows `v` and the old
   image's `VERSION` instead.

   ```bash
   digest=<the 64 characters after the time in the copy's name>
   sed -i "s|^Image=.*|Image=ghcr.io/starquake/voidmarch@sha256:$digest|" ~/.config/containers/systemd/voidmarch.container
   sed -i 's|^Volume=%h/data/preview:|Volume=%h/data/voidmarch:|' ~/.config/containers/systemd/voidmarch.container
   sed -i '/^Environment=RELEASE_TAG=/d' ~/.config/containers/systemd/voidmarch.container
   systemctl --user daemon-reload
   systemctl --user start voidmarch
   curl -fsS http://127.0.0.1:<port>/healthz
   curl -fsS http://127.0.0.1:<port>/version
   ```

   `/version` shows the version that runs now. If `/healthz` fails right
   after the start, wait a few seconds and try again: the game needs a moment
   to open the database.

`~/data/voidmarch.broken` is not used again. Delete it once the old version
runs well.

### Wiping development or test

```bash
systemctl --user stop voidmarch
rm -rf ~/data/voidmarch
```

The next deploy starts it with a fresh database.

### A preview by hand

As `voidmarch-preview` (`sudo machinectl shell voidmarch-preview@`), each
preview is its own unit, `voidmarch-pr-<n>`:

```bash
systemctl --user list-units 'voidmarch-pr-*'
journalctl --user -u voidmarch-pr-<n> -f
```

To remove one, close its PR, or send `deploy.sh` the removal by hand from a
checkout of `main`, with the `preview` environment's key:

```bash
mkdir -p /tmp/upload && cp deployments/podman/deploy.sh /tmp/upload/
SSH_HOST=zoot.linuxeverywhere.link SSH_USER=voidmarch-preview SSH_KEY="$(cat voidmarch-preview)" \
  DEPLOY_ENV=preview DEPLOY_ACTION=remove PR_NUMBER=<n> .github/scripts/deploy-ssh.sh /tmp/upload
```

### A preview that doesn't start after a renamed migration

A preview keeps its database through new pushes. The server runs each
migration (a change to the database layout, in `internal/store/migrations`)
once, by its number. So when a push renames or renumbers a migration that the
preview already ran, often after a rebase onto `main`, the database no longer
fits. The server then refuses it (`the database is from a newer version`, or
`error applying` in the journal), or starts without a change it needs.

Give the preview a new database: close the PR and reopen it. The close
removes the preview with its database, and the reopen deploys it again. Or
remove it by hand (above), then make the PR a draft and ready again:
`gh pr ready <n> --undo && gh pr ready <n>`.

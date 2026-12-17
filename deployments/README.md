# Deployments

Voidmarch runs in four environments on one VPS, `zoot.linuxeverywhere.link`
(Fedora, rootless Podman, Caddy). Each environment is a Linux user of its own,
`voidmarch-<env>`, whose systemd runs the game as a Quadlet unit on
`127.0.0.1:<port>`; Caddy serves the name over HTTPS and proxies it there.
`.github/workflows/deploy.yml` deploys. The server side (the users, their
deploy keys, the ports and Caddy's sites) is set up by Ansible in
[linuxeverywhere-infra](https://github.com/starquake/linuxeverywhere-infra)
(`ansible/roles/voidmarch`, `hosts/zoot/README.md`), not here.

| Environment | Address                                         | User                    | Port | Deployed when                                   | Image                                     |
| ----------- | ----------------------------------------------- | ----------------------- | ---- | ----------------------------------------------- | ----------------------------------------- |
| production  | `https://voidmarch.bananajuice.net`             | `voidmarch-production`  | 8120 | CI passes on a `vX.Y.Z` tag                     | the release, e.g. `:1.0.0`                |
| staging     | `https://voidmarch-staging.bananajuice.net`     | `voidmarch-staging`     | 8121 | CI passes on a `vX.Y.Z-rc.N` tag                | the release candidate, e.g. `:1.0.0-rc.1` |
| test        | `https://voidmarch-test.bananajuice.net`        | `voidmarch-test`        | 8123 | CI passes on `main`, unless a PR holds test; a PR labeled `deploy:test` | `:edge`; `:pr-<n>`, built from the PR     |
| development | `https://voidmarch-development.bananajuice.net` | `voidmarch-development` | 8122 | CI passes on `main`                             | `:edge`                                   |

Each environment is one step more stable than the one before (the README's
Versions section). Production, staging and the `:edge` of development and test deploy only
an image that `ci.yml` signed on `main` (cosign, checked in
`.github/scripts/verify-image.sh`). A tag doesn't rebuild: CI's `promote` job
gives the image main built for that commit the version's tags. A labeled PR
builds its own image for test, unsigned. Test's user runs code nobody reviewed
yet, so the server caps its slice (1.5 GB, one CPU, 512 tasks). Development's
has the same caps.

## Layout on the server

In each user's home (0700):

| Path                                               | What                                                                                     |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `~/.config/containers/systemd/voidmarch.container` | the Quadlet unit: `deployments/podman/<env>.container` with `Image=` pinned to a digest |
| `~/data/voidmarch/`                                | the database, `voidmarch.db` with its `-wal` and `-shm`, mounted at `/data`             |
| `~/data/backups/`                                  | the database as it was before each of the last 5 deploys, named `<UTC time>-<digest>`    |
| `~/data/preview/`                                  | test only: a `deploy:test` PR's database                                                 |
| `~/.pr`                                            | test only: the PR in the slot, while one is                                              |
| `~/.deploy.lock`                                   | taken by each deploy, so two never change the server at once                             |
| `~/voidmarch-deploy/<id>/`                         | a deploy's upload, removed when it ends                                                  |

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
unit.

## A deploy, step by step

1. The job resolves the image tag to its digest and, except for a PR's build,
   checks CI's signature on it.
2. `.github/scripts/deploy-ssh.sh` logs in as the environment's user with its
   `SSH_KEY` and sends `deployments/podman/deploy.sh` and the environment's
   unit, from `main`'s checkout, into `~/voidmarch-deploy/<id>`. The deploy
   keys are in `authorized_keys` with `restrict`: commands only, no terminal
   or forwarding. The user has no sudo.
3. `deploy.sh` runs there. It takes `~/.deploy.lock`, fills the digest into
   the unit and has the server's own Quadlet check it (`quadlet -dryrun`).
   Then it pulls the image (public on GHCR, no login). Anything failing so
   far leaves the running game as it was.
4. It stops the game and copies `~/data/voidmarch` to
   `~/data/backups/<UTC time>-<digest>/`. The digest is the one of the image
   that ran on the database until now, or `unknown` when the installed unit
   doesn't say (on test, a PR's preview runs on its own database). It keeps
   the 5 newest copies and deletes older ones. It doesn't copy a preview's
   database, or an empty or missing folder. If the copy fails, the old version
   starts again (if it was running) and the deploy stops there. If
   `systemctl --user is-active` gives no clear answer, the deploy stops
   before it stops the game: the database may be in use.
5. It makes the data folder, installs the unit, runs
   `systemctl --user daemon-reload`, restarts `voidmarch.service` and waits up
   to three minutes for `http://127.0.0.1:<port>/healthz`. If installing the
   unit or `daemon-reload` fails, the game stays stopped until the next deploy
   or a start by hand.
6. Back on the runner, the job checks `SERVER_URL/healthz` through Caddy.

`make test-scripts` runs `deploy.sh` against stubs (`deploy_test.sh`).

### Test and its previews

Development runs `main` and nothing else. Test is one slot, port 8123 and the
user `voidmarch-test`. A PR labeled `deploy:test` holds it until the label
comes off. While no open PR has the label, test runs `main` (#482). Of two
labeled PRs, the last one deployed runs.

- A merge to `main` installs `test.container`, on `~/data/voidmarch`, and
  removes `~/.pr`, but only while no open PR has `deploy:test`. Otherwise the
  `test-slot` job says which PR holds test, and `deploy-test` is skipped. A
  manual run of Deploy for test is skipped the same way.
- Adding the `deploy:test` label to a PR, and every push to it while it has the
  label, builds `:pr-<n>` and installs `test-preview.container` in the
  same unit's place. It runs on its own database, `~/data/preview`, so a PR's
  migrations never touch `main`'s. Redeploying the same PR keeps that
  database; when the slot goes to another PR, it is emptied first.
- Removing the label, or closing a labeled PR without merging it, gives test
  back to `main` (its current `:edge`, with `main`'s database as it was) once
  no other open PR has the label. A labeled PR that merges needs no step of its
  own: the CI run on `main` that follows deploys test.
- To move test from one PR to the next, add the label to the next PR first,
  then remove it from the old one, so test doesn't go back to `main` in
  between.
- A preview checks the label again once its image is built. If the label came
  off or the PR closed during the build, it doesn't deploy. A labeled PR that
  is reopened deploys again.

The job runs on `pull_request_target`, so `main`'s copy of `deploy.yml`,
`deploy-ssh.sh`, `deploy.sh` and the units runs, never the PR's: the PR's tree
is only the context of the Docker build. Its build reads `main`'s build cache
and writes none: GitHub gives `pull_request_target` a read-only cache. The
event needs an Actions policy (below). `main`'s deploys and the previews queue
separately and are never cancelled halfway; the lock makes them change the
server one at a time.

## One-time setup

The server side comes from linuxeverywhere-infra: each environment's user, its
lingering and subordinate ids, `~/data` labelled for containers, the public
half of its deploy key and Caddy's site.

### GitHub environments

`production`, `staging`, `development` and `test`, under Settings, Environments, each
limited to deploying from `main`. On each:

- Secrets:
  - `SSH_HOST`: `zoot.linuxeverywhere.link`, the same on all four.
  - `SSH_USER`: `voidmarch-<env>`, the environment's own user.
  - `SSH_KEY`: the private half of the key whose public half linuxeverywhere-infra
    puts in that user's `authorized_keys`.
- Variables:
  - `SERVER_URL`: the environment's address from the table above. The deploy
    checks `SERVER_URL/healthz`.

A new key pair, made on your own machine: the private half goes into the
secret, the public half into linuxeverywhere-infra's
`ansible/roles/voidmarch/defaults/main.yml`, and `zoot.yml` puts it on the
server.

```bash
env=production   # or staging, development, test
ssh-keygen -t ed25519 -N '' -C "voidmarch-$env deploy" -f "voidmarch-$env"
gh secret set SSH_KEY --repo starquake/voidmarch --env "$env" < "voidmarch-$env"
```

### The image on GHCR

CI publishes `ghcr.io/starquake/voidmarch` from `main`. The package is public,
like the repository, so the server and the deploy's checks pull it without
logging in; only a PR's job logs in, to push its `:pr-<n>` image. If the
package is ever made private, every deploy fails until the server logs in.

### The Actions policy

GitHub blocks `pull_request_target` in public repositories unless an Actions
policy allows it (#423). Under Settings, Actions, Policies, one Active policy:

- Target: the path `.github/workflows/deploy.yml`, and nothing else.
- Restrict events: `pull_request_target`, `workflow_run` and
  `workflow_dispatch`, the three events `deploy.yml` uses. Keep all three
  listed, so the policy never stands between `deploy.yml` and its deploys.
- No actor limit and no lockfile.

A fork's PR still can't deploy: the preview job checks that the PR's branch is
in this repository, and the event runs `main`'s copy of `deploy.yml`.

### The `deploy:test` label

```bash
gh label create deploy:test --repo starquake/voidmarch --color 0e8a16 --description "Deploy this PR to test"
```

Other labels don't deploy.

## By hand

### Redeploy

Actions, Deploy, Run workflow, then pick an environment. Staging deploys the
release candidate tag picked under "Use workflow from" (a branch fails);
production deploys the newest release, `:latest`; development and test deploy
`main`'s `:edge` (any other branch fails). Test is skipped while a PR holds it.
Taking the PR's label off deploys `main` to test by itself. A Dependabot merge deploys both this way:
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
   the image that ran on the database before it. If the bad version was
   deployed more than once, take the newest copy with the old version's
   digest. A re-run deploy runs the `deploy.sh` of the old release's commit,
   so it makes a copy of its own only if that release has this step. That
   copy is named after the bad version, since its unit is still installed.

   ```bash
   ls ~/data/backups
   ```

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
     (Actions, Deploy, the run for that `vX.Y.Z` tag, Re-run all jobs). GitHub
     re-runs a run only within 30 days of it. Run workflow deploys `:latest`,
     the newest release, so it can't go back.
   - staging: Actions, Deploy, Run workflow, staging, with the old release
     candidate's tag under "Use workflow from".
   - development and test: they deploy only `main`'s `:edge`. Revert the change
     on `main`, or wipe the database (below).

4. By hand, in any environment and at any time: put the old digest, from the
   copy's name, into the installed unit and start it. This doesn't work for a
   copy named `unknown`. The port is the environment's, from the table at the
   top. The next deploy installs its own unit again. On test, while a preview
   holds the slot, the unit's `Volume=` line reads `%h/data/preview`; the
   second `sed` points it back at `%h/data/voidmarch`, so the old version
   starts on the copy. Elsewhere it changes nothing.

   ```bash
   digest=<the 64 characters after the time in the copy's name>
   sed -i "s|^Image=.*|Image=ghcr.io/starquake/voidmarch@sha256:$digest|" ~/.config/containers/systemd/voidmarch.container
   sed -i 's|^Volume=%h/data/preview:|Volume=%h/data/voidmarch:|' ~/.config/containers/systemd/voidmarch.container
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
rm -rf ~/data/voidmarch ~/data/preview ~/.pr
```

The next deploy starts it with a fresh database.

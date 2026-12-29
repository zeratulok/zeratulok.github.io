# Deploying CSIGA to zeratulok.github.io

The game is served at **https://zeratulok.github.io/csiga_project_qwen4_codex/**

## Setup facts

- Target repo: `zeratulok/zeratulok.github.io`, cloned locally at `/home/zeratulok/zeratulok.github.io` (branch `main`).
- The site root is the user's CV; each project lives in its own subfolder. This game goes in the subfolder `csiga_project_qwen4_codex/`.
- `zeratulok/csiga` (old prototype, only index.html) is NOT the deployment target.
- `gh` CLI is authenticated as **zeratulok** (scope `repo`). The second configured account `Sandor-Pinter-zf9_nbcuni` is inactive.

## Important: use HTTPS, not SSH

`~/.ssh/config` maps github.com to key `id_githubNBCUDTC`, which authenticates as the WRONG account (Sandor-Pinter-zf9_nbcuni). The site repo's remote must stay on HTTPS so git uses the `gh` credential helper (gitconfig has `credential.helper = !/usr/bin/gh auth git-credential`) and authenticates as zeratulok.

Check/fix if needed:

    cd /home/zeratulok/zeratulok.github.io
    git remote -v   # must be https://github.com/zeratulok/zeratulok.github.io.git
    git remote set-url origin https://github.com/zeratulok/zeratulok.github.io.git

## Deploy steps

1. Make sure the project work is committed (get its HEAD sha, e.g. `git -C /home/zeratulok/csiga_project_qwen4_codex rev-parse --short HEAD`).
2. Sync the folder (project is the source of truth; `--delete` removes stale files):

       rsync -a --delete --exclude='.git' \
         /home/zeratulok/csiga_project_qwen4_codex/ \
         /home/zeratulok/zeratulok.github.io/csiga_project_qwen4_codex/

3. Commit in the site repo with the established message pattern:

       cd /home/zeratulok/zeratulok.github.io
       git add -A
       git commit -m "Update csiga_project_qwen4_codex to <project-sha>: <short summary>"

4. Push:

       git push origin main

5. Verify the Pages build:

       gh api repos/zeratulok/zeratulok.github.io/pages --jq '.status + " / " + .html_url'
       gh api repos/zeratulok/zeratulok.github.io/pages/builds/latest --jq '.status + " @ " + .commit'
       curl -sI https://zeratulok.github.io/csiga_project_qwen4_codex/index.html | head -1   # expect 200

   Builds usually take under a minute; poll briefly, don't block for long.

## If the push is rejected (non-fast-forward)

Other sessions may deploy to the same repo concurrently. Then:

1. `git fetch origin`
2. `git rebase origin/main`
3. If conflicts appear in `csiga_project_qwen4_codex/`, resolve by taking the local project folder wholesale (it is the newer, tested state):

       git checkout <my-deploy-commit-sha> -- csiga_project_qwen4_codex
       git add -A
       GIT_EDITOR=true git rebase --continue

   (Take-the-folder-wholesale is lossless as long as the file sets match — verify with `diff -r --exclude=.git` between the project and the site folder; expect no output.)
4. `git push origin main`

Never use `git reset --hard` — rebase is the established, non-destructive path.

## Parity check (always run after syncing/rebasing)

    diff -r --exclude=.git /home/zeratulok/csiga_project_qwen4_codex \
      /home/zeratulok/zeratulok.github.io/csiga_project_qwen4_codex && echo FOLDERS_IDENTICAL

## Last known good deploy (2026-12-29)

- Project HEAD: `83be5e6` (clean tree) - bonus mission completion no longer blocks the main mission: completeBonusMission clears activeBonus and hands the slot a fresh main-mission instance; finishMiniGame clears activeBonus for engine missions; carried: dunkirk test cheat (94e8c06), ETA outro frozen road dashes (a52060f)
- Site deploy commit: `fbf2d2f` ("Update csiga_project_qwen4_codex to 83be5e6: ..."), pushed on top of `c879c37`; build `built @ fbf2d2f`, live game.js verified to contain the completeBonusMission fix, site HTTP 200
- A doc-only refresh of this section (DEPLOY.md update) follows immediately after `fbf2d2f`; that doc deploy is the new parity baseline

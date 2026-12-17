#!/usr/bin/env bash
# Finds the builds the push run of language-compiler-binaries.yml already made for this commit, and stages them for
# the release instead of building them again (CI: .github/workflows/language-compiler-binaries.yml, `reuse`):
#
#   scripts/reuse-prebuilt.sh '<targets json: [{"target": "<rust-target>", …}, …]>' <out-dir>
#
# Needs GH_TOKEN (actions: read), GITHUB_REPOSITORY and GITHUB_SHA. It waits for that run to finish (WAIT_MINUTES,
# 60), because a build still in the hosted line there costs the same runner as building it again here, then takes,
# for each target, the run's `addon-<target>` artifact when:
#   - the run is the push run of this commit on main (a pull request's build of another tree never counts);
#   - the artifact is not expired and its zip's sha256 is the digest GitHub recorded when it was uploaded;
#   - it is a complete build of that target: every file of its platform package, each native file the executable
#     format and CPU of the target (scripts/reuse-prebuilt.mjs).
# Anything else is not reused, and the caller builds it. It writes under <out-dir>: `addons/` (the files as the
# build job uploads them, for pack) and `staged/` (each at its repository path, for the release, as
# stage-prebuilt.mjs writes them), and these outputs (to $GITHUB_OUTPUT too): `reused` (the targets taken, a JSON
# array), `verified` (the run finished green, so its install job already installed exactly these files on every
# platform) and `run` (its id, or empty).
set -euo pipefail

targets="${1:?targets json}"
out="$(mkdir -p "${2:?out dir}" && cd "$2" && pwd)"
here="$(cd "$(dirname "$0")" && pwd)"
repo="${GITHUB_REPOSITORY:?}"
sha="${GITHUB_SHA:?}"
workflow=language-compiler-binaries.yml
wait_seconds=$((${WAIT_MINUTES:-60} * 60))
# A push run appears within seconds of the push; a commit that touched nothing it watches has none.
no_run_seconds="${NO_RUN_SECONDS:-120}"
mkdir -p "$out/addons" "$out/staged" "$out/builds"

run=""
verified=false
started=$SECONDS
while :; do
  found="$(gh api "repos/$repo/actions/workflows/$workflow/runs?event=push&branch=main&head_sha=$sha&per_page=20" |
    jq -c --arg sha "$sha" '[.workflow_runs[] | select(.head_sha == $sha and .event == "push")] | max_by(.run_number) // empty | {id, status, conclusion}')"
  elapsed=$((SECONDS - started))
  if [ -z "$found" ]; then
    if [ "$elapsed" -ge "$no_run_seconds" ]; then
      echo "No push run of $workflow for $sha: nothing to reuse."
      break
    fi
    sleep 20
    continue
  fi
  run="$(jq -r .id <<<"$found")"
  if [ "$(jq -r .status <<<"$found")" = completed ]; then
    [ "$(jq -r .conclusion <<<"$found")" = success ] && verified=true
    echo "Push run $run of $sha finished: $(jq -r .conclusion <<<"$found")."
    break
  fi
  if [ "$elapsed" -ge "$wait_seconds" ]; then
    echo "::warning::Push run $run of $sha is still $(jq -r .status <<<"$found") after $((elapsed / 60)) minutes: reusing only what it has uploaded."
    break
  fi
  echo "Push run $run of $sha is $(jq -r .status <<<"$found"): waiting ($((elapsed / 60)) of $((wait_seconds / 60)) minutes)."
  sleep 60
done

reused=()
if [ -n "$run" ]; then
  artifacts="$(gh api "repos/$repo/actions/runs/$run/artifacts?per_page=100")"
  while IFS= read -r target; do
    artifact="$(jq -c --arg name "addon-$target" '[.artifacts[] | select(.name == $name and .expired == false and .digest != null)] | first // empty' <<<"$artifacts")"
    if [ -z "$artifact" ]; then
      echo "$target: run $run uploaded no build of it."
      continue
    fi
    zip="$out/$target.zip"
    gh api "repos/$repo/actions/artifacts/$(jq -r .id <<<"$artifact")/zip" >"$zip"
    actual="sha256:$(sha256sum "$zip" | cut -d' ' -f1)"
    if [ "$actual" != "$(jq -r .digest <<<"$artifact")" ]; then
      echo "::warning::$target: the artifact's checksum is $actual, not the $(jq -r .digest <<<"$artifact") GitHub recorded: building it instead."
      rm -f "$zip"
      continue
    fi
    dir="$out/builds/$target"
    mkdir -p "$dir"
    unzip -q "$zip" -d "$dir"
    rm -f "$zip"
    if ! node "$here/reuse-prebuilt.mjs" check "$target" "$dir"; then
      echo "::warning::$target: the artifact is not a complete build of it: building it instead."
      continue
    fi
    node "$here/stage-prebuilt.mjs" "$dir" "$out/staged"
    cp -R "$dir/." "$out/addons/"
    reused+=("$target")
  done < <(jq -r '.[].target' <<<"$targets")
fi

reused_json="$(if [ "${#reused[@]}" -gt 0 ]; then printf '%s\n' "${reused[@]}" | jq -R . | jq -sc .; else echo '[]'; fi)"
echo "Reused from run ${run:-none}: $reused_json (verified: $verified)"
{
  echo "reused=$reused_json"
  echo "verified=$verified"
  echo "run=$run"
} | tee -a "${GITHUB_OUTPUT:-/dev/null}"

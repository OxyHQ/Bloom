#!/usr/bin/env bash
# Only a non-empty list of documentation paths can narrow the pull request job set.
set -euo pipefail
docs=0
other=0
while IFS= read -r path || [[ -n "$path" ]]; do
  case "$path" in
    docs/*|changes/*|*.md|*.mdx) docs=1 ;;
    *) other=1 ;;
  esac
done
if (( docs && !other )); then
  echo 'families=,build,'
  echo 'android=[]'
else
  echo 'families=,build,tests,android,'
  echo 'android=["legacy","default","predictive"]'
fi

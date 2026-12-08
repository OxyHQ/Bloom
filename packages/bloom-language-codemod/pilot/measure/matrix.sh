#!/bin/zsh
# usage: matrix.sh <port> <tag> <record|replay>   -> extractions for the whole matrix of routes x widths x themes (+ hover states)
M=/Users/nate/Developer/OxyHQ/.android-build/convert-pilot/measure
export PATH=/Users/nate/Developer/OxyHQ/.android-build/bloom-toolchain/node24/bin:$PATH
PORT=$1; TAG=$2; MODE=$3
mkdir -p $M/out
for route in "" explore; do
  for w in 1280 1024 390; do
    for th in light dark; do
      name="$TAG-${route:-home}-$w-$th"
      node $M/extract.mjs "http://localhost:$PORT/$route" "$M/out/$name.json" --width $w --theme $th --har $MODE "$M/out/har-${route:-home}-$w-$th.zip" --shot "$M/out/$name.png" --wait 'For You|Trending|Explore' > /dev/null 2>&1 || echo "FAIL $name"
    done
  done
done
# hover states at 1280 light
for h in "text=Explore" "text=Settings" "[aria-label*=Like i]"; do
  key=$(echo $h | tr -c 'a-zA-Z0-9' '_')
  node $M/extract.mjs "http://localhost:$PORT/" "$M/out/$TAG-hover-$key.json" --width 1280 --hover "$h" --har $MODE "$M/out/har-hover-$key.zip" > /dev/null 2>&1 || echo "FAIL hover $h"
done
echo done $TAG

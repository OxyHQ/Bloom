#!/bin/zsh
# Regenerates results/summary.txt from the extractions in measure/ and measure/out/
export PATH=/Users/nate/Developer/OxyHQ/.android-build/bloom-toolchain/node24/bin:$PATH
M=/Users/nate/Developer/OxyHQ/.android-build/convert-pilot/measure
cd $M
{
echo "## Route A (codemod stage 1, built into the real app), whole page, matrix of routes x widths x themes (+ hover)"
node matrixcmp.mjs a
echo
echo "## Control (my own build of the unconverted original) vs the oracle 4325"
node matrixcmp.mjs c | tail -1
echo
echo "## Per component at 1280 light (original vs ...)"
for r in trends post sidebar; do
  echo "-- $r | A:        $(node compare.mjs o1280.json a1280.json $r)"
  echo "-- $r | baseline hand-written 4320: $(node compare.mjs o1280.json h1280.json $r)"
done
echo "-- trends | B: $(node compare.mjs o1280.json b-trends.json 915,105,1237,360 --dx -915 --dy -108)"
echo "-- post   | B: $(node compare.mjs o1280.json b-post.json 281,101,901,706 --dx -281 --dy -100)"
echo "-- sidebar| B: $(node compare.mjs o1280.json b-sidebar.json 0,0,281,900 --dx -21 --dy 0)"
echo
echo "## bloom migrate (stage 2) over the stage-1 output: lines and files by outcome"
node migstats.mjs | tail -8
echo
echo "## Tailwind -> Bloom table coverage over Mention's static classes"
node classcov.mjs
} > $M/summary.txt 2>&1
cat $M/summary.txt | head -80

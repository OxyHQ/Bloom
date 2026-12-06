#!/bin/zsh
export PATH=/Users/nate/Developer/OxyHQ/.android-build/bloom-toolchain/node24/bin:$PATH NODE_PATH=/Users/nate/Developer/OxyHQ/Bloom/.worktrees/sheet-optical-scope/node_modules
B=/Users/nate/Developer/OxyHQ/.android-build/bloom-toolchain/convert-pilot-target/debug/bloom
cd /Users/nate/Developer/OxyHQ/.android-build/convert-pilot/Harness
$B check 2>&1 | tail -3
$B build web --renderer dom --view Harness/ReproOpacityBackground 2>&1 | tail -1
rm -rf ../dist-Repro; cp -R .bloom/dist/web ../dist-Repro
bun /Users/nate/Developer/OxyHQ/.android-build/dom-web-probe/serve.mjs /Users/nate/Developer/OxyHQ/.android-build/convert-pilot/dist-Repro 4344 > /dev/null 2>&1 &
sleep 1
node /Users/nate/Developer/OxyHQ/.android-build/convert-pilot/measure/probe2.mjs http://localhost:4344/
kill %1

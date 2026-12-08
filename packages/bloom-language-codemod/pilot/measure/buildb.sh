#!/bin/zsh
# usage: buildb.sh  -> builds each generated view of Harness into dist-<View> and serves them on 4341..4343
export PATH=/Users/nate/Developer/OxyHQ/.android-build/bloom-toolchain/node24/bin:$PATH NODE_PATH=/Users/nate/Developer/OxyHQ/Bloom/.worktrees/sheet-optical-scope/node_modules
B=/Users/nate/Developer/OxyHQ/.android-build/bloom-toolchain/convert-pilot-target/debug/bloom
cd /Users/nate/Developer/OxyHQ/.android-build/convert-pilot/Harness
for v in PilotTrends PilotPost PilotSidebar; do
  $B build web --renderer dom --view Harness/$v 2>&1 | grep -E "error|DOM renderer" | head -5
  rm -rf ../dist-$v; cp -R .bloom/dist/web ../dist-$v
done

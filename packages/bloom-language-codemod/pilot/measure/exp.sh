#!/bin/zsh
# usage: exp.sh <mono dir name>  -> expo web build into <mono>/packages/frontend/dist (API through the local CORS proxy, as the oracle)
export PATH=/Users/nate/Developer/OxyHQ/.android-build/bloom-toolchain/node24/bin:$PATH
cd /Users/nate/Developer/OxyHQ/.android-build/convert-pilot/$1/packages/frontend
export CI=1 EXPO_NO_TELEMETRY=1 EXPO_UNSTABLE_METRO_OPTIMIZE_GRAPH=1 EXPO_UNSTABLE_TREE_SHAKING=1 EXPO_NO_GIT_STATUS=1 NODE_OPTIONS=--max-old-space-size=8192
export EXPO_PUBLIC_API_URL=http://localhost:4322
rm -rf dist
node ../../node_modules/expo/bin/cli export --platform web --output-dir dist --clear

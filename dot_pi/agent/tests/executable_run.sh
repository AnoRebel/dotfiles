#!/bin/sh
set -eu
agent_dir=${PI_CODING_AGENT_DIR:-"$HOME/.pi/agent"}
version=$(head -n 1 "$agent_dir/install/current-version")
# Tests run outside Pi's peer-aware loader; use its managed SDK, not a fixed release.
NODE_PATH="$agent_dir/install/releases/$version/node_modules${NODE_PATH:+:$NODE_PATH}"
export NODE_PATH
exec bun test --preload "$agent_dir/tests/preload.ts" \
  "$agent_dir/extensions/permissions" \
  "$agent_dir/extensions/diff-review" \
  "$agent_dir/extensions/clipboard-preview" \
  "$agent_dir/extensions/workers" \
  "$agent_dir/tests" "$@"

#!/usr/bin/env bash
# usage: test/container.sh IMAGE   (needs docker and jq). Makes real EACCES errors in a container and checks the answers.
set -euo pipefail
docker run --rm -i -m 700m -v "$PWD:/w:ro" "$1" bash -s <<'IN'
set -euo pipefail
u() { su node -s /bin/bash -c "cd ~; $*"; }
check() { # expected place, then the command that fails
  local want=$1; shift
  u "$* > ~/log 2>&1" && { echo "worked: $*"; u 'npm -v; cat ~/log; ls -la p p/node_modules'; exit 1; }
  local got; got=$(u "node /w/bin/npm-eacces-why.js --log ~/log --json || true" | node -p 'JSON.parse(require("fs").readFileSync(0)).where')
  echo "$want  $got  <- $*"
  [[ $got == "$want" ]]
}
state() { u "cd ${2:-.}; node /w/bin/npm-eacces-why.js --json || true" | node -p "JSON.parse(require('fs').readFileSync(0)).results.find((r) => r.where === '$1').level"; }

u 'node /w/bin/npm-eacces-why.js || true'
check global npm install -g is-odd
mkdir -p /srv/app; echo '{"name":"a","version":"1.0.0"}' > /srv/app/package.json
check project 'cd /srv/app; npm install is-odd'
u 'mkdir p; cd p; npm init -y; npm install is-odd' > /dev/null
[[ $(state node_modules p) == ok ]]
chown -R root:root /home/node/p/node_modules
check node_modules 'cd p; npm install is-even'
[[ $(state node_modules p) == problem ]]
chown -R root:root /home/node/.npm
[[ $(state cache) == problem ]]
check cache 'mkdir -p q; cd q; npm install is-number'
chown -R node:node /home/node/.npm
[[ $(state cache) == ok ]]
IN
echo "OK $1"

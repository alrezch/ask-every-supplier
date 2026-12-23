#!/bin/zsh
# Breaks each safeguard in its own copy and shows which test notices. All copies run at the same time.
cd "${0:A:h}"; T=$(mktemp -d); D=$PWD; port=54400
try() { local n=$1 f=$2 e=$3 p=$4 d=$T/$1; mkdir -p $d; cp *.mjs *.sql *.csv *.html package.json $d; ln -s $D/node_modules $d/node_modules
  if [[ -n $f ]]; then sed -i '' "$e" $d/$f; cmp -s $f $d/$f && { echo "$n: nothing was changed"; return; }; fi
  (cd $d; TEST_PORT=$p node --test --test-timeout=20000 test.mjs 2>&1 | grep -E '^✖|^ℹ (pass|fail)' | sed 's/ (.*//' | sort -u | sed "s/^/[$n] /"); }
try intact "" "" $((port)) & 
try no-skip-locked queue.mjs 's/for update skip locked/for update/' $((port+10)) &
try no-loan-number queue.mjs "s/id = \$1 and attempt = \$2 and status = 'running'\",/id = \$1 and \$2::int > 0\",/" $((port+20)) &
try no-order-key web.mjs 's/ on conflict (key) do nothing//' $((port+30)) &
wait; rm -rf $T

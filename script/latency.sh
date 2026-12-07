#!/usr/bin/env bash
set -euo pipefail

LEDGER=${LEDGER:?"export LEDGER first"}
IT_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
N=${N:-20}
OUT=${OUT:-latency.csv}
NODES=(http://localhost:8545 http://localhost:8546 http://localhost:8547 http://localhost:8548)
LIVE=()
for n in "${NODES[@]}"; do
  cast block-number --rpc-url "$n" > /dev/null 2>&1 && LIVE+=("$n")
done
echo "measuring on ${#LIVE[@]} live nodes, $N runs → $OUT"
echo "run,latency_ms" > "$OUT"

for ((i=1; i<=N; i++)); do
  before=$(cast call "$LEDGER" "nextId()(uint256)" --rpc-url "${LIVE[0]}")
  t0=$(date +%s%3N)
  cast send "$LEDGER" "createCase(bytes2,bytes32,uint16,uint64)" 0x4445 "$(cast keccak "LAT-$i-$RANDOM")" 1 "$(date +%s)" \
    --private-key "$IT_KEY" --rpc-url "${LIVE[0]}" --legacy --gas-price 0 --async > /dev/null

  for n in "${LIVE[@]}"; do
    until [[ $(cast call "$LEDGER" "nextId()(uint256)" --rpc-url "$n") -gt $before ]]; do sleep 0.05; done
  done
  t1=$(date +%s%3N)
  echo "$i,$((t1 - t0))" >> "$OUT"
  echo "  run $i: $((t1 - t0)) ms"
done

tail -n +2 "$OUT" | cut -d, -f2 | sort -n | awk '
  { a[NR]=$1; s+=$1 }
  END { printf "\nmean %.0f ms | median %d ms | min %d ms | max %d ms\n", s/NR, a[int((NR+1)/2)], a[1], a[NR] }'
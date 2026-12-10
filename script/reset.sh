#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/network"

echo "== Stopping network"
docker compose down

echo "== Wiping chain data (keeping node keys)"
for d in Node-*/data; do
  find "$d" -mindepth 1 -maxdepth 1 ! -name key ! -name key.pub -exec rm -rf {} +
done

echo "== Starting fresh network"
docker compose up -d
until [[ $(cast block-number --rpc-url http://localhost:8545 2>/dev/null || echo 0) -ge 2 ]]; do
  sleep 2; echo "   waiting for blocks..."
done
echo "   blocks are being produced"

echo "== Deploying contract"
cd "$ROOT"
ADDR=$(forge create src/TrafficLedger.sol:TrafficLedger \
  --rpc-url http://localhost:8545 \
  --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
  --legacy --gas-price 0 --broadcast \
  --constructor-args \
    "[0x70997970C51812dc3A010C7d01b50e0d17dc79C8,0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC,0x90F79bf6EB2c4f870365E785982E1f101E93b906]" \
    "[0x4954,0x4445,0x4553]" \
  | grep "Deployed to:" | awk '{print $3}')

echo "export LEDGER=$ADDR" > "$ROOT/.ledger.env"
sed -i "s/^VITE_LEDGER=.*/VITE_LEDGER=$ADDR/" "$ROOT/dashboard/.env"

echo "== Done. Contract at $ADDR"
echo "   Run: source .ledger.env   (in every terminal)"
echo "   Restart the authority listeners and reload the dashboard page."
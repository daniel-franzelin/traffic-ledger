# Traffic Ledger

A permissioned blockchain where EU member states handle cross-border traffic offences together,
without a central authority. Each state runs one validator node.

The state where the offence happened records it on the shared ledger. The state where the vehicle
is registered identifies the keeper. The state that issued the driver's licence applies its own
national law, such as penalty points or a driving ban. The facts are on-chain and the consequences
stay national.

Final project for **Advanced Topics of Distributed Systems**, Reykjavík University, WS 2026.

## Distributed-systems aspects

- **Byzantine fault-tolerant consensus:** Hyperledger Besu with QBFT, 4 validators, 2 s blocks.
  The network keeps going with one node down. Latency was measured with 4 and with 3 nodes
  (`latency_*.csv`).
- **Membership without an admin:** members propose new states, and a state is admitted once a
  majority has voted for it.
- **Case lifecycle as a replicated state machine:** each state may only perform the steps it is
  responsible for. Invalid transitions are rejected on every node.
- **Event-driven national authorities:** each state listens to the events on its own node and
  applies its own penalty policy.

## Structure

| Path | Content |
|---|---|
| `src/TrafficLedger.sol` | Smart contract (Solidity, Foundry) |
| `test/TrafficLedger.t.sol` | Contract tests |
| `network/` | 4-node Besu QBFT network (Docker Compose, genesis, node keys) |
| `script/reset.sh` | Wipe the chain, restart the network, deploy the contract |
| `script/demo.sh` | Five demo scenarios (membership vote, rental car, appeal, keeper drove, misbehaving state) |
| `script/latency.sh` | Transaction latency measurement |
| `authority/` | National authority listeners (TypeScript + viem) |
| `dashboard/` | Read-only live dashboard ([README](dashboard/README.md)) |

## Quick start

Requirements: Docker, Foundry, Node.js ≥ 20.

```bash
forge build && forge test
./script/reset.sh                 # starts the network and deploys the contract
source .ledger.env                # exports LEDGER=<contract address>
./script/demo.sh                  # PAUSE=1 ./script/demo.sh to step through

# optional, in separate terminals
cd authority && npm install && npx tsx authority.ts DE      # or IT / ES
cd dashboard && npm install && npm run dev                  # http://localhost:5173
```

All keys in this repository are well-known development keys for a local test network.

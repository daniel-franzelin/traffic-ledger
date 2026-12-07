# Agent Guide: Live Dashboard for the Traffic Ledger

## Your task

Build a small, read-only web dashboard that visualises a running permissioned blockchain network in which EU member states manage cross-border traffic offences. It will be shown live in a short university presentation (course: Advanced Topics of Distributed Systems), next to a terminal running a demo script. It must look clean, update automatically and make the distributed-systems behaviour visible at a glance.

You do **not** change the smart contract, the network or the existing scripts. You only add a new folder `dashboard/` to the repository.

---

## 1. Project context

- **Idea:** The state where an offence happens records it on a shared ledger. The state where the vehicle is registered identifies the keeper. The state that issued the driver's licence applies its own national law (penalty points, bans). Facts are on-chain, consequences are national. There is no central authority. Every state runs one validator node.
- **Blockchain:** Hyperledger Besu, 4 validator nodes, QBFT consensus (PBFT-style BFT), block time 2 s, chain id `1337`, zero gas price. Runs in Docker Compose under `network/`.
- **Contract:** `src/TrafficLedger.sol` (Solidity, built with Foundry). The compiled ABI is at `out/TrafficLedger.sol/TrafficLedger.json` (field `abi`). Run `forge build` in the repo root if it is missing.
- **Other parts:** `script/demo.sh` plays four scenarios, `script/latency.sh` measures latency, `authority/authority.ts` is a per-state event listener (TypeScript + viem) that applies simplified national penalty policies.

## 2. Repository layout

```
traffic-ledger/
├── src/TrafficLedger.sol          smart contract
├── test/TrafficLedger.t.sol       Foundry tests
├── out/TrafficLedger.sol/TrafficLedger.json   compiled ABI (generated)
├── network/                       Besu network (docker-compose.yml, genesis, node keys)
├── script/demo.sh                 demo scenarios (bash + cast)
├── script/latency.sh              latency measurement
├── authority/authority.ts         national authority listeners (viem)
└── dashboard/                     ← YOU CREATE THIS
```

The environment is Windows with WSL2 (Ubuntu). Docker Desktop publishes the node ports on `localhost`, so a browser on Windows and a dev server inside WSL can both reach them.

## 3. The network

| Node | JSON-RPC URL | Operated by |
|---|---|---|
| node1 | `http://localhost:8545` | admin / deployer |
| node2 | `http://localhost:8546` | Italy (IT) |
| node3 | `http://localhost:8547` | Germany (DE) |
| node4 | `http://localhost:8548` | Spain (ES) |

- CORS is open (`--rpc-http-cors-origins=all`, `--host-allowlist=*`), so the browser can call the nodes directly. No backend is needed.
- Enabled RPC APIs: `ETH, NET, QBFT, WEB3, ADMIN, TXPOOL`. Useful calls: `eth_blockNumber`, `net_peerCount`, `qbft_getValidatorsByBlockNumber("latest")`, `eth_getBlockByNumber`, `eth_getTransactionReceipt`, `eth_getLogs`.
- Nodes are stopped and started during the presentation (`docker compose stop node4`). An unreachable node is a normal state, not an error. Show it, keep polling, recover automatically.
- The contract address changes whenever it is redeployed. Read it from an env variable (`VITE_LEDGER`), never hardcode it.

Known member-state addresses (Foundry/anvil default accounts, used as state identities):

| State | Address |
|---|---|
| IT | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` |
| DE | `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` |
| ES | `0x90F79bf6EB2c4f870365E785982E1f101E93b906` |

The dashboard is **read-only**. It never holds or uses private keys and never sends transactions.

## 4. The contract interface

Always take the ABI from the build output (`out/TrafficLedger.sol/TrafficLedger.json`) instead of hand-writing it, so it stays in sync. Copy it into `dashboard/` with a small script (e.g. `npm run abi`) or import it via a relative path.

### Struct `Case` (returned by `cases(uint256)` as a tuple, in this order)

| # | Field | Type | Meaning |
|---|---|---|---|
| 0 | `offenceState` | `bytes2` | country where the offence happened |
| 1 | `registrationState` | `bytes2` | country of the vehicle registration |
| 2 | `licenceState` | `bytes2` | country of the driver's licence, `0x0000` until known |
| 3 | `plateHash` | `bytes32` | keccak256 of the plate (pseudonymised) |
| 4 | `category` | `uint16` | standardised offence category (1 = minor … 3 = severe) |
| 5 | `offenceTime` | `uint64` | unix seconds |
| 6 | `deadline` | `uint64` | driver nomination deadline, 0 until set |
| 7 | `nominationHash` | `bytes32` | hash of the off-chain nomination document |
| 8 | `status` | `uint8` (enum) | see below |

### Enum `Status` (index → name; must match the contract exactly)

`0 Created, 1 KeeperNotified, 2 DriverNominated, 3 DriverAccepted, 4 DriverRejected, 5 Contested, 6 Revoked, 7 Paid`

Check this order against `enum Status` in `src/TrafficLedger.sol` before relying on it.

### Other read functions

- `nextId() → uint256`: number of cases. Case ids are `0 … nextId-1`.
- `countryOf(address) → bytes2`: country code of a member address, `0x0000` if not a member.
- `admin() → address` may exist. Membership logic is being changed to voting (see 7), so don't depend on it.

### Events (decode with the ABI; names and fields come from it)

| Event | Fields | Emitted by |
|---|---|---|
| `StateRegistered` | `node, country` | membership change |
| `CaseCreated` | `id (indexed), offenceState, registrationState, category` | offence state |
| `KeeperNotified` | `id (indexed), deadline` | registration state |
| `DriverNominated` | `id (indexed), licenceState, nominationHash` | registration state |
| `KeeperIsDriver` | `id, licenceState` | registration state |
| `NominationAccepted` | `id (indexed), licenceState` | licence state |
| `NominationRejected` | `id (indexed), rejectingState` | licence state |
| `CaseContested` | `id` | offence state |
| `ContestResolved` | `id, upheld` | offence state |
| `CasePaid` | `id` | offence state |

Notes:
- `bytes2` values are ASCII country codes: `0x4954` = IT, `0x4445` = DE, `0x4553` = ES. Decode with `hexToString(value, { size: 2 })` from viem.
- The `from` address of a transaction identifies which state acted. Map it via `countryOf` or the table in section 3.
- More events may be added later (e.g. membership voting). Decode with the ABI, render unknown events generically and never crash on them.

### Failed (rejected) transactions

The demo includes a "misbehaving state" scenario: Spain sends a transaction it is not allowed to send (`markPaid` on Italy's case). It is included in a block with receipt `status = 0` and changes nothing. Failed transactions emit **no events**, so to show them you must scan new blocks: for each transaction whose `to` is the ledger address, fetch the receipt, and if `status` is `reverted`, show it as a rejected action. Decode the function name from the input data with `decodeFunctionData` and the sender's country from `from`. Optionally get the revert reason by replaying the call (`eth_call` with the same `from`, `to`, `data` at the block before) and catching the error message (e.g. `not offence state`). This is one of the most important things to show.

## 5. What the dashboard must show

Single page, landscape, readable on a projector (large type, high contrast, no tiny tables). Suggested layout:

1. **Network panel (top):** one card per node (node1–node4, labelled with its state). Each shows: online/offline (clearly coloured *and* labelled), current block number, peer count. Plus a network line: latest block, current validator count (`qbft_getValidatorsByBlockNumber`), and whether blocks are advancing (e.g. "stalled for 12 s" when the head doesn't move; this happens when 2 of 4 nodes are down).
2. **Cases table (main):** one row per case, newest first: id, offence → registration → licence state (as flags or codes), category, current status as a coloured badge with its name, last update time. A row should briefly highlight when its status changes.
3. **Activity feed (side):** chronological stream of decoded events and rejected transactions, e.g. `12:04:31 · IT created case 14 (DE plate, cat. 3)`, `12:04:37 · ES accepted nomination for case 14`, `12:04:52 · ✗ ES tried markPaid on case 13: rejected (not offence state)`. Rejected entries stand out.
4. **National consequences (bottom or side):** per state (IT, DE, ES), the penalty points currently applied to drivers with that state's licence, using the same simplified policy as `authority/authority.ts`. Apply points on `NominationAccepted` / `KeeperIsDriver` for the licence state, reverse them on `ContestResolved(upheld = true)`. Show a short line per applied or reversed penalty. Policy (copy exactly):
   - DE: category ≥ 3 → 2 points + 1 month driving ban, otherwise 1 point
   - ES: category 1/2/3 → 2/4/6 points (deducted from a 12-point licence)
   - IT: category 1/2/3 → 3/5/10 points (deducted from a 20-point licence)
5. **Consistency check (small, but valuable):** read `nextId()` and the latest block hash from every online node and show "all nodes agree" or the difference. This visualises replication.

Read data from any **online** node. If the preferred node is down, fall back to another. For node cards, query each node individually.

## 6. Technical requirements

- **Stack:** Vite + React + TypeScript + viem. Plain CSS or Tailwind. No wallet libraries (wagmi, RainbowKit and the like are not needed), no backend.
- **Data loading:** on start, load all existing cases (`0 … nextId-1`) and past events via `getLogs` from block 0, so the dashboard works when started mid-demo. Then poll every 1 s (new blocks, node status) and update incrementally.
- **Resilience:** every RPC call has a short timeout (~1.5 s) and is wrapped in error handling. An offline node must never block the UI or other nodes' updates.
- **Config:** `dashboard/.env` with `VITE_LEDGER=0x...`. Node URLs in one config file.
- **Start:** `cd dashboard && npm install && npm run dev`. Document this in `dashboard/README.md`, together with how to refresh the ABI after `forge build`.
- **Code quality:** small, readable modules (e.g. `rpc.ts`, `decode.ts`, `policy.ts`, components per panel). No hardcoded case data. The UI language is English.
- **Accessibility:** status is never shown by colour alone. Every badge has its name, offline nodes say "offline".

## 7. Upcoming changes to watch for

The project owner is currently replacing the single `admin` with **membership by majority vote** of the existing states, and will later add a **5th–7th node** and a **stolen-vehicle extension**. Design for this:
- Node list and state list come from config, not assumptions about exactly 4 nodes.
- Members are derived from events (`StateRegistered`, and any new membership events) or `countryOf`, not from a fixed list.
- Statuses and events are decoded from the ABI, so new ones show up without code changes (with a generic fallback label/colour).

## 8. How to test

1. Make sure the network runs: `cd network && docker compose up -d`, then `cast block-number --rpc-url http://localhost:8545` increases.
2. `export LEDGER=<address>` and set the same in `dashboard/.env`.
3. Start the dashboard, then run `./script/demo.sh` in a terminal. All four scenarios should appear live: cases moving through their statuses, events in the feed, points applied and reversed for ES/DE, and the rejected transaction from scenario 4 highlighted.
4. `docker compose -f network/docker-compose.yml stop node4`: node4 card goes offline, blocks keep advancing, the dashboard keeps working. Stop node3 too: blocks stall and the dashboard shows it. Start both again: everything recovers on its own, no page reload needed.
5. Reload the page mid-demo: the full history is reconstructed.

## 9. Acceptance criteria

- [ ] Runs with `npm run dev` from `dashboard/`, using only the env variable and config to find the network.
- [ ] Shows node status, block height, peers and validator count; detects a stalled chain.
- [ ] Shows all cases with live status updates and correct status names.
- [ ] Activity feed with decoded events **and** rejected transactions (with revert reason if possible).
- [ ] National points per state, applied and reversed according to the policy above.
- [ ] Survives nodes going offline and coming back, without reload.
- [ ] Reconstructs history on page load.
- [ ] Never uses private keys or sends transactions.
- [ ] README with setup and start instructions.
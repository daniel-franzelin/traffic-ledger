# Traffic Ledger: live dashboard

A read-only web dashboard for the Besu/QBFT network in this repository. It shows node health,
all cases with their live status, a decoded activity feed (including rejected transactions),
the national consequences per licence state, and whether all nodes hold the same data.

It talks to the nodes' JSON-RPC directly from the browser (CORS is open on the nodes). There is
no backend, no wallet and no private key: the dashboard never sends a transaction.

## Setup and start

Requirements: Node.js ≥ 20.19, the network running (`cd network && docker compose up -d`),
and the contract deployed.

```bash
cd dashboard
npm install
# set the contract address (the same value you export as LEDGER for script/demo.sh)
echo "VITE_LEDGER=0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9" > .env
npm run dev
```

Open <http://localhost:5173> (also works from the Windows browser while Vite runs in WSL).

**After a redeploy**, put the new address into `dashboard/.env`. Vite reloads the page
on its own; if it doesn't, restart `npm run dev`. If the address is wrong, the page says
"No contract found at …".

## Refreshing the ABI after `forge build`

The ABI is never written by hand. `npm run abi` copies it from
`../out/TrafficLedger.sol/TrafficLedger.json` into `src/generated/TrafficLedger.abi.json`, and
reads the names of `enum Status` from `../src/TrafficLedger.sol` into `src/generated/statuses.json`
(the ABI only knows the enum as `uint8`).

```bash
forge build          # in the repository root
cd dashboard
npm run abi          # done automatically by `npm run dev` / `npm run build` too
```

New events, functions and statuses then show up without code changes. Unknown events are shown
generically (`emitted Name(arg=…)`), unknown statuses as a neutral badge with their name.

## Configuration

| What | Where |
|---|---|
| Contract address | `.env` → `VITE_LEDGER` |
| Node list (URL, operator, state) | `src/config.ts` → `NODES` |
| Known member addresses (seed for labelling senders) | `src/config.ts` → `STATES` |
| Country names and flags (all EU states) | `src/countries.ts` → `COUNTRIES` |
| Labels for non-state accounts (the deployer) | `src/config.ts` → `ACCOUNT_LABELS` |
| Poll interval, RPC timeout, stall thresholds | `src/config.ts` |
| National penalty policies | `src/policy.ts` (copied from `authority/authority.ts`) |

**Adding a 5th–7th node** means adding a line to `NODES` (a commented template for France's
node5 is already there). Nothing else is configured: the validator set and quorum come from
`qbft_getValidatorsByBlockNumber`, so the new node shows "not a validator (yet)" until the
existing validators have voted it in, and then counts as a validator by itself. Votes queued with
`qbft_proposeValidatorVote` are shown in the chain card while they are pending
(`qbft_getPendingVotes` on every node). With more than 5 nodes, the chain and replication cards
stack so the node cards keep their width.

**Members** are replayed from the contract's events, not configured: `StateRegistered` in the
contract-creation transaction makes a founding member; `MemberProposed` / `Voted` /
`StateRegistered` in a later transaction is an admission by majority vote. Any future event whose
name looks like add/remove member and carries an address and a country is applied as well.

**Flags** for all 27 EU states are drawn in CSS (`src/countries.ts`); any other code is shown as
plain text.

## What is on the screen

- **Node cards:** online / syncing / offline (colour *and* label), block height, peers and the
  node's validator address (derived from `admin_nodeInfo`). Every node is polled on its own
  loop with a 1.5 s timeout, so a dead node never delays the others.
- **Chain:** best block height and its health:
  - *advancing*
  - *waiting* (no block for 5 s, usually a QBFT round change because the round's proposer is offline)
  - *stalled* (no block for 12 s, or quorum lost)

  It also shows validator count, quorum (⌈2n/3⌉), how many failures the network tolerates, and
  validator votes queued on the nodes.
- **Replication check:** on every in-sync node, reads the block hash and `nextId()` *at the same
  block height* and compares them ("All 4 nodes agree"). Nodes that are catching up are listed
  separately instead of being reported as disagreeing.
- **Cases:** one row per case, newest first: offence → registration → licence state,
  category, status badge, time of last update. A row flashes and shows its previous status
  when it changes.
- **Activity:** every decoded event, with the acting state taken from the transaction's
  sender. Rejected transactions (receipt `status = 0`, no events) are found by scanning every
  block for transactions to the ledger. They are highlighted in red with the function name and
  the revert reason. The reason is found by replaying the call on the state of the previous block. If
  the node has already pruned that state (Besu keeps the last ~512 blocks), it is replayed on the
  current state and marked "replayed on current state".
- **Membership:** the member states (founding, or voted in with their proposal number, and
  "no node yet" for members without a node in `NODES`), and the latest proposals: open ones with
  "x of n votes, needs y", admitted ones with the vote they passed with. The majority rule is
  the contract's: `votes * 2 > memberCount`, so a proposal needs ⌊n/2⌋ + 1 votes. Open proposals
  are measured against today's member count, admitted ones against the count when they passed.
- **Activity** also tells the membership story: the deployment ("Deployer deployed the ledger
  contract with 3 founding member states · no special rights afterwards"), "IT joined as founding
  member", "IT proposed FR as a new member", each vote with its running tally, and
  "FR admitted by majority vote (proposal 0, 2 of 3 votes)".
- **National consequences:** points applied per licence state on `NominationAccepted` /
  `KeeperIsDriver` and reversed on `ContestResolved(upheld = true)`, using the same simplified
  policy as `authority/authority.ts`.

On start the dashboard rebuilds the full history: it reads all cases at the current block and
replays every block from the first ledger event. A reload in the middle of the demo therefore
shows the same picture.

## Testing it

1. `cd network && docker compose up -d`; `cast block-number --rpc-url http://localhost:8545`
   should increase.
2. `export LEDGER=<address>` and set the same address in `dashboard/.env`.
3. `npm run dev`, then run `./script/demo.sh` in another terminal: cases move through their
   statuses, events appear in the feed, ES/DE points are applied (and reversed in scenario 2),
   and the rejected `markPaid` from scenario 4 appears in red with "not offence state".
4. `docker compose -f network/docker-compose.yml stop node4`: node4 turns offline, blocks keep
   coming (perhaps a short "waiting" when node4 was the proposer). The replication check compares
   the remaining 3 nodes.
5. Also stop `node3`: "Stalled", with "only 2 of 4 validators online, a block needs 3".
6. `docker compose -f network/docker-compose.yml start node3 node4`: the nodes come back online
   by themselves. **Note for the live demo:** QBFT's round timer doubles with every failed round
   (4 s, 8 s, 16 s, 32 s, 64 s), so after an outage of ~30 s or more the chain can take a minute
   or longer to produce the next block, even though quorum is back. The dashboard says so while it
   waits. Keep the two-node outage short if you don't want to wait on stage.

## Code layout

```
src/
  config.ts          nodes, known member addresses, timeouts, thresholds
  countries.ts       names and CSS flags of the EU member states
  rpc.ts             viem clients (1.5 s timeout, no retries; batching for history)
  decode.ts          ABI, statuses, event/call decoding, revert reasons, bytes2 → country code
  policy.ts          national penalty policies and their replay over the event history
  network.ts         NetworkMonitor: per-node polling, validators, chain health, consistency
  ledger.ts          LedgerSync: history reconstruction, new blocks, cases, rejected txs
  useDashboard.ts    starts both engines, exposes their snapshots to React
  components/        Header, NetworkPanel, CasesPanel, FeedPanel, MembershipPanel, PenaltiesPanel,
                     StateTag, StatusBadge
scripts/sync-abi.mjs copies the ABI and the Status enum names from the Foundry build
```

The UI uses a light theme by default (better on projectors in lit rooms); the button in the top
right switches to dark. On screens narrower than 1920 px the layout is scaled down as a whole,
and Ctrl + / Ctrl − in the browser fine-tunes it.

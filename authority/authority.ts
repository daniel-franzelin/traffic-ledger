import { createPublicClient, http, hexToString, type Hex } from "viem";
import { readFileSync } from "node:fs";

// ---------- config ----------
const LEDGER = (process.env.LEDGER ?? "") as Hex;
const STATE = (process.argv[2] ?? "").toUpperCase();

const RPC: Record<string, string> = {
  IT: "http://localhost:8546",
  DE: "http://localhost:8547",
  ES: "http://localhost:8548",
};

// Simplified national policies: offence category -> consequence
const POLICY: Record<string, (category: number) => { points: number; note: string }> = {
  DE: (c) => ({ points: c >= 3 ? 2 : 1, note: c >= 3 ? "+ 1 month driving ban" : "" }),
  ES: (c) => ({ points: [0, 2, 4, 6][c] ?? 6, note: "deducted from 12-point licence" }),
  IT: (c) => ({ points: [0, 3, 5, 10][c] ?? 10, note: "deducted from 20-point licence" }),
};

if (!LEDGER || !RPC[STATE]) {
  console.error("usage: LEDGER=0x... npx tsx authority.ts <IT|DE|ES>");
  process.exit(1);
}

// ABI straight from the Foundry build output, so it always matches the contract
const { abi } = JSON.parse(readFileSync("../out/TrafficLedger.sol/TrafficLedger.json", "utf8"));
const client = createPublicClient({ transport: http(RPC[STATE]), pollingInterval: 1000 });

const code = (b: Hex) => hexToString(b, { size: 2 });
const log = (msg: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] [${STATE}] ${msg}`);

// Points this state has applied, per case, so they can be reversed
const applied = new Map<bigint, number>();

async function category(id: bigint): Promise<number> {
  const c = (await client.readContract({ address: LEDGER, abi, functionName: "cases", args: [id] })) as unknown[];
  return Number(c[4]); // 5th field of the Case struct
}

async function applyPenalty(id: bigint) {
  const cat = await category(id);
  const { points, note } = POLICY[STATE](cat);
  applied.set(id, points);
  log(`case ${id}: driver holds a ${STATE} licence → category ${cat} → ${points} points ${note}`);
}

// ---------- event handling ----------
log(`national authority online, listening via ${RPC[STATE]}`);

client.watchContractEvent({
  address: LEDGER,
  abi,
  onLogs: async (logs) => {
    for (const l of logs as any[]) {
      const a = l.args;
      switch (l.eventName) {
        case "CaseCreated":
          if (code(a.registrationState) === STATE)
            log(`case ${a.id}: offence in ${code(a.offenceState)} with ${STATE} plate → looking up keeper in national register`);
          break;
        case "KeeperIsDriver":
        case "NominationAccepted":
          if (code(a.licenceState) === STATE) await applyPenalty(a.id);
          break;
        case "DriverNominated":
          if (code(a.licenceState) === STATE)
            log(`case ${a.id}: we were named as licence state → verifying nomination ${String(a.nominationHash).slice(0, 10)}…`);
          break;
        case "ContestResolved":
          if (a.upheld && applied.has(a.id)) {
            log(`case ${a.id}: appeal upheld abroad → reversing ${applied.get(a.id)} points`);
            applied.delete(a.id);
          }
          break;
      }
    }
  },
});
#!/usr/bin/env bash
set -euo pipefail

LEDGER=${LEDGER:?"export LEDGER=<contract address> first"}
ADMIN_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
IT_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
DE_KEY=0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a
ES_KEY=0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6
IT_ADDR=0x70997970C51812dc3A010C7d01b50e0d17dc79C8
DE_ADDR=0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC
ES_ADDR=0x90F79bf6EB2c4f870365E785982E1f101E93b906

ADMIN_RPC=http://localhost:8545
IT_RPC=http://localhost:8546
DE_RPC=http://localhost:8547
ES_RPC=http://localhost:8548

IT=0x4954; DE=0x4445; ES=0x4553
TX=(--legacy --gas-price 0)
CASE_SIG="cases(uint256)(bytes2,bytes2,bytes2,bytes32,uint16,uint64,uint64,bytes32,uint8)"
# Must match the order of the Status enum in TrafficLedger.sol
STATUS=(Created KeeperNotified DriverNominated DriverAccepted DriverRejected Contested Revoked Paid)

# ---------- helpers ----------
send() {  # send <key> <rpc> <signature> [args...]
  local key=$1 rpc=$2; shift 2
  cast send "$LEDGER" "$@" --private-key "$key" --rpc-url "$rpc" "${TX[@]}" > /dev/null
}

status() {  # status <id> <rpc>
  local s; s=$(cast call "$LEDGER" "$CASE_SIG" "$1" --rpc-url "$2" | tail -1)
  echo "${STATUS[$s]}"
}

step() { echo -e "  \e[1m$1\e[0m"; }
show() { echo "    → case $1 is now: $(status "$1" "$2")  (read via $(basename "$2"))"; }
pause() { [[ "${PAUSE:-0}" == "1" ]] && read -rp "    [enter]" || true; }

new_case() {  # new_case <plate> <category>
  local id; id=$(cast call "$LEDGER" "nextId()(uint256)" --rpc-url "$IT_RPC")
  send "$IT_KEY" "$IT_RPC" "createCase(bytes2,bytes32,uint16,uint64)" "$DE" "$(cast keccak "$1")" "$2" "$(date +%s)"
  echo "$id"
}

# ---------- setup / governance ----------
FR_KEY=0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a
FR_ADDR=0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65
FR=0x4652

echo -e "\n\e[1;34m== Scenario 0: membership by majority vote (no admin) ==\e[0m"
step "Founding members: $(cast call "$LEDGER" "memberCount()(uint256)" --rpc-url "$ADMIN_RPC")"

if [[ $(cast call "$LEDGER" "countryOf(address)(bytes2)" "$FR_ADDR" --rpc-url "$ADMIN_RPC") == "0x0000" ]]; then
  pid=$(cast call "$LEDGER" "nextProposalId()(uint256)" --rpc-url "$IT_RPC")
  send "$IT_KEY" "$IT_RPC" "proposeMember(address,bytes2)" "$FR_ADDR" "$FR"
  step "IT proposes France as proposal $pid (1 of 3 votes)"
  echo "    → France member? $(cast call "$LEDGER" "countryOf(address)(bytes2)" "$FR_ADDR" --rpc-url "$DE_RPC")  (0x0000 = no)"; pause

  send "$DE_KEY" "$DE_RPC" "vote(uint256)" "$pid"
  step "DE votes yes (2 of 3 → majority)"
  echo "    → France member? $(cast call "$LEDGER" "countryOf(address)(bytes2)" "$FR_ADDR" --rpc-url "$ES_RPC")  (0x4652 = FR)"
  step "Members now: $(cast call "$LEDGER" "memberCount()(uint256)" --rpc-url "$ES_RPC")"; pause
else
  step "France already a member"
fi

# ---------- scenario 1 ----------
echo -e "\n\e[1;34m== Scenario 1: rental car (DE plate, caught in IT, Spanish driver) ==\e[0m"
id=$(new_case "M-RENT-$RANDOM" 3)
step "IT records offence as case $id (via node 2)";          show "$id" "$DE_RPC"; pause
send "$DE_KEY" "$DE_RPC" "notifyKeeper(uint256)" "$id"
step "DE notifies keeper: rental company (via node 3)";       show "$id" "$ES_RPC"; pause
send "$DE_KEY" "$DE_RPC" "nominateDriver(uint256,bytes2,bytes32)" "$id" "$ES" "$(cast keccak "rental-contract-$id")"
step "Rental company nominates Spanish driver via DE";        show "$id" "$IT_RPC"; pause
send "$ES_KEY" "$ES_RPC" "acceptNomination(uint256)" "$id"
step "ES accepts and applies its own law (via node 4)";       show "$id" "$DE_RPC"; pause
send "$IT_KEY" "$IT_RPC" "markPaid(uint256)" "$id"
step "IT marks fine as paid";                                 show "$id" "$ES_RPC"; pause

# ---------- scenario 2 ----------
echo -e "\n\e[1;34m== Scenario 2: successful appeal ==\e[0m"
id=$(new_case "M-APP-$RANDOM" 2)
send "$DE_KEY" "$DE_RPC" "notifyKeeper(uint256)" "$id"
send "$DE_KEY" "$DE_RPC" "nominateDriver(uint256,bytes2,bytes32)" "$id" "$ES" "$(cast keccak "nomination-$id")"
send "$ES_KEY" "$ES_RPC" "acceptNomination(uint256)" "$id"
step "Case $id: driver accepted by ES";                       show "$id" "$ES_RPC"; pause
send "$IT_KEY" "$IT_RPC" "contest(uint256)" "$id"
step "Driver appeals in IT";                                  show "$id" "$ES_RPC"; pause
send "$IT_KEY" "$IT_RPC" "resolveContest(uint256,bool)" "$id" true
step "IT upholds the appeal → ES must reverse its penalty";   show "$id" "$ES_RPC"; pause

# ---------- scenario 3 ----------
echo -e "\n\e[1;34m== Scenario 3: private car, keeper drove himself ==\e[0m"
id=$(new_case "M-PRV-$RANDOM" 1)
send "$DE_KEY" "$DE_RPC" "notifyKeeper(uint256)" "$id"
send "$DE_KEY" "$DE_RPC" "keeperIsDriver(uint256,bytes2)" "$id" "$DE"
step "DE declares keeper is driver for case $id";             show "$id" "$IT_RPC"; pause
send "$IT_KEY" "$IT_RPC" "markPaid(uint256)" "$id"
step "IT marks fine as paid";                                 show "$id" "$DE_RPC"; pause

# ---------- scenario 4 ----------
echo -e "\n\e[1;34m== Scenario 4: misbehaving state ==\e[0m"
id=$(new_case "M-ATK-$RANDOM" 1)
send "$DE_KEY" "$DE_RPC" "notifyKeeper(uint256)" "$id"
send "$DE_KEY" "$DE_RPC" "keeperIsDriver(uint256,bytes2)" "$id" "$DE"
step "Case $id is open and unpaid";                           show "$id" "$ES_RPC"
step "ES tries to mark Italy's case $id as paid (forced on-chain)"
out=$(cast send "$LEDGER" "markPaid(uint256)" "$id" --private-key "$ES_KEY" --rpc-url "$ES_RPC" \
      "${TX[@]}" --gas-limit 100000 2>&1 || true)
echo "$out" | grep -E "status|Error" | sed 's/^/    /'
echo "    → case $id is still: $(status "$id" "$IT_RPC")"

echo -e "\n\e[1;32mDone.\e[0m"
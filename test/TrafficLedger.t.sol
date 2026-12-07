// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import {Test} from "forge-std/Test.sol";
import {TrafficLedger} from "../src/TrafficLedger.sol";

contract TrafficLedgerTest is Test {
  TrafficLedger tl;
  address italy;
  address germany;
  address spain;

  function setUp() public {
    italy = makeAddr("italy");
    germany = makeAddr("germany");
    spain = makeAddr("spain");

    address[] memory nodes = new address[](3);
    nodes[0] = italy;
    nodes[1] = germany;
    nodes[2] = spain;

    bytes2[] memory countries = new bytes2[](3);
    countries[0] = "IT";
    countries[1] = "DE";
    countries[2] = "ES";

    tl = new TrafficLedger(nodes, countries);
  }

  // ---------- Membership governance ----------

  function test_foundingMembersRegistered() public view {
    assertEq(tl.countryOf(italy), bytes2("IT"));
    assertEq(tl.countryOf(germany), bytes2("DE"));
    assertEq(tl.countryOf(spain), bytes2("ES"));
    assertEq(tl.memberCount(), 3);
  }

  function test_constructorRejectsMismatchedArrays() public {
    address[] memory nodes = new address[](2);
    bytes2[] memory countries = new bytes2[](1);
    vm.expectRevert("nodes and country codes are not the same length");
    new TrafficLedger(nodes, countries);
  }

  function test_nonMemberCannotPropose() public {
    address stranger = makeAddr("stranger");
    vm.prank(stranger);
    vm.expectRevert("not a member state");
    tl.proposeMember(stranger, "FR");
  }

  function test_proposerAloneIsNotMajority() public {
    address france = makeAddr("france");
    vm.prank(italy);
    tl.proposeMember(france, "FR");

    assertEq(tl.countryOf(france), bytes2(0));   // 1 of 3 votes: not enough
    assertEq(tl.memberCount(), 3);
  }

  function test_majorityAddsMember() public {
    address france = makeAddr("france");
    vm.prank(italy);
    uint256 pid = tl.proposeMember(france, "FR");

    vm.prank(germany);
    tl.vote(pid);                                // 2 of 3 votes: majority

    assertEq(tl.countryOf(france), bytes2("FR"));
    assertEq(tl.memberCount(), 4);
  }

  function test_cannotVoteTwice() public {
    address france = makeAddr("france");
    vm.prank(italy);
    uint256 pid = tl.proposeMember(france, "FR");

    vm.prank(italy);
    vm.expectRevert("already voted");
    tl.vote(pid);
  }

  function test_cannotVoteOnExecutedProposal() public {
    address france = makeAddr("france");
    vm.prank(italy);
    uint256 pid = tl.proposeMember(france, "FR");
    vm.prank(germany);
    tl.vote(pid);

    vm.prank(spain);
    vm.expectRevert("already executed");
    tl.vote(pid);
  }

  function test_cannotProposeExistingMember() public {
    vm.prank(italy);
    vm.expectRevert("already a member");
    tl.proposeMember(germany, "FR");
  }

  function test_cannotVoteOnNonexistentProposal() public {
    vm.prank(italy);
    vm.expectRevert("proposal does not exist");
    tl.vote(42);
  }

  function test_newMemberCanCreateCases() public {
    address france = makeAddr("france");
    vm.prank(italy);
    uint256 pid = tl.proposeMember(france, "FR");
    vm.prank(germany);
    tl.vote(pid);

    vm.prank(france);
    uint256 id = tl.createCase("DE", keccak256("F-123"), 1, 1700000000);
    (bytes2 offence,,,,,,,,) = tl.cases(id);
    assertEq(offence, bytes2("FR"));
  }

  function test_majorityGrowsWithMembers() public {
    // France joins → 4 members → now 3 votes needed
    address france = makeAddr("france");
    vm.prank(italy);
    uint256 pid = tl.proposeMember(france, "FR");
    vm.prank(germany);
    tl.vote(pid);

    address austria = makeAddr("austria");
    vm.prank(italy);
    uint256 pid2 = tl.proposeMember(austria, "AT");
    vm.prank(germany);
    tl.vote(pid2);
    assertEq(tl.countryOf(austria), bytes2(0));  // 2 of 4: not enough

    vm.prank(france);
    tl.vote(pid2);
    assertEq(tl.countryOf(austria), bytes2("AT")); // 3 of 4: majority
  }

  function test_memberCanCreateCase() public {
    vm.prank(italy);
    uint256 id = tl.createCase("DE", keccak256("M-AB-1234"), 1, 1700000000);

    assertEq(id, 0);
    assertEq(tl.nextId(), 1);

    (bytes2 offence, bytes2 registration,,,,,,, TrafficLedger.Status status) = tl.cases(id);
    assertEq(offence, bytes2("IT"));
    assertEq(registration, bytes2("DE"));
    assertEq(uint256(status), uint256(TrafficLedger.Status.Created));
  }

  function test_nonMemberCannotCreateCase() public {
      address stranger = makeAddr("stranger");
      vm.prank(stranger);
      vm.expectRevert("not a member state");
      tl.createCase("DE", keccak256("M-AB-1234"), 1, 1700000000);
  }

  // ---------- notifyKeeper ----------

  function _createCase() internal returns (uint256) {
    vm.prank(italy);
    return tl.createCase("DE", keccak256("M-AB-1234"), 1, 1700000000);
  }

  function test_registrationStateCanNotifyKeeper() public {
    uint256 id = _createCase();

    vm.prank(germany);
    tl.notifyKeeper(id);

    (,,,,,, uint64 deadline,, TrafficLedger.Status status) = tl.cases(id);
    assertEq(uint256(status), uint256(TrafficLedger.Status.KeeperNotified));
    assertEq(deadline, block.timestamp + 14 days);
  }

  function test_offenceStateCannotNotifyKeeper() public {
    uint256 id = _createCase();

    vm.prank(italy);
    vm.expectRevert("not registration state");
    tl.notifyKeeper(id);
  }

  function test_cannotNotifyKeeperTwice() public {
    uint256 id = _createCase();

    vm.prank(germany);
    tl.notifyKeeper(id);

    vm.prank(germany);
    vm.expectRevert("wrong status");
    tl.notifyKeeper(id);
  }

  function test_cannotNotifyNonexistentCase() public {
    vm.prank(germany);
    vm.expectRevert("case does not exist");
    tl.notifyKeeper(42);
  }

  // ---------- nominateDriver / keeperIsDriver ----------

  function _createNotifiedCase() internal returns (uint256 id) {
    id = _createCase();
    vm.prank(germany);
    tl.notifyKeeper(id);
  }

  function test_registrationStateCanNominateDriver() public {
    uint256 id = _createNotifiedCase();
    bytes32 nomHash = keccak256("nomination-document");

    vm.prank(germany);
    tl.nominateDriver(id, "ES", nomHash);

    (,, bytes2 licence,,,,, bytes32 storedHash, TrafficLedger.Status status) = tl.cases(id);
    assertEq(licence, bytes2("ES"));
    assertEq(storedHash, nomHash);
    assertEq(uint256(status), uint256(TrafficLedger.Status.DriverNominated));
  }

  function test_cannotNominateAfterDeadline() public {
    uint256 id = _createNotifiedCase();
    vm.warp(block.timestamp + 15 days);

    vm.prank(germany);
    vm.expectRevert("deadline passed");
    tl.nominateDriver(id, "ES", keccak256("nomination-document"));
  }

  function test_offenceStateCannotNominateDriver() public {
    uint256 id = _createNotifiedCase();

    vm.prank(italy);
    vm.expectRevert("not registration state");
    tl.nominateDriver(id, "ES", keccak256("nomination-document"));
  }

  function test_cannotNominateBeforeKeeperNotified() public {
    uint256 id = _createCase();

    vm.prank(germany);
    vm.expectRevert("wrong status");
    tl.nominateDriver(id, "ES", keccak256("nomination-document"));
  }

  function test_cannotNominateEmptyLicenceState() public {
    uint256 id = _createNotifiedCase();

    vm.prank(germany);
    vm.expectRevert("invalid licence state");
    tl.nominateDriver(id, bytes2(0), keccak256("nomination-document"));
  }

  function test_keeperIsDriver() public {
    uint256 id = _createNotifiedCase();

    vm.prank(germany);
    tl.keeperIsDriver(id, "DE");

    (,, bytes2 licence,,,,,, TrafficLedger.Status status) = tl.cases(id);
    assertEq(licence, bytes2("DE"));
    assertEq(uint256(status), uint256(TrafficLedger.Status.DriverAccepted));
  }

  function test_keeperIsDriverStillPossibleAfterDeadline() public {
    uint256 id = _createNotifiedCase();
    vm.warp(block.timestamp + 15 days);

    vm.prank(germany);
    tl.keeperIsDriver(id, "DE");

    (,,,,,,,, TrafficLedger.Status status) = tl.cases(id);
    assertEq(uint256(status), uint256(TrafficLedger.Status.DriverAccepted));
  }

  function test_offenceStateCannotDeclareKeeperIsDriver() public {
    uint256 id = _createNotifiedCase();

    vm.prank(italy);
    vm.expectRevert("not registration state");
    tl.keeperIsDriver(id, "DE");
  }

  // ---------- acceptNomination / rejectNomination ----------

  function _createNominatedCase() internal returns (uint256 id) {
    id = _createNotifiedCase();
    vm.prank(germany);
    tl.nominateDriver(id, "ES", keccak256("nomination-document"));
  }

  function test_licenceStateCanAcceptNomination() public {
    uint256 id = _createNominatedCase();

    vm.prank(spain);
    tl.acceptNomination(id);

    (,, bytes2 licence,,,,,, TrafficLedger.Status status) = tl.cases(id);
    assertEq(licence, bytes2("ES"));
    assertEq(uint256(status), uint256(TrafficLedger.Status.DriverAccepted));
  }

  function test_otherStateCannotAcceptNomination() public {
    uint256 id = _createNominatedCase();

    vm.prank(germany);
    vm.expectRevert("not licence state");
    tl.acceptNomination(id);
  }

  function test_cannotAcceptWithoutNomination() public {
    uint256 id = _createNotifiedCase();

    vm.prank(spain);
    vm.expectRevert("not licence state");   // licenceState ist noch leer
    tl.acceptNomination(id);
  }

  function test_licenceStateCanRejectNomination() public {
    uint256 id = _createNominatedCase();

    vm.prank(spain);
    tl.rejectNomination(id);

    (,, bytes2 licence,,,,, bytes32 nomHash, TrafficLedger.Status status) = tl.cases(id);
    assertEq(licence, bytes2(0));
    assertEq(nomHash, bytes32(0));
    assertEq(uint256(status), uint256(TrafficLedger.Status.KeeperNotified));
  }

  function test_otherStateCannotRejectNomination() public {
    uint256 id = _createNominatedCase();

    vm.prank(italy);
    vm.expectRevert("not licence state");
    tl.rejectNomination(id);
  }

  function test_canRenominateAfterRejection() public {
    uint256 id = _createNominatedCase();

    vm.prank(spain);
    tl.rejectNomination(id);

    vm.prank(germany);
    tl.nominateDriver(id, "IT", keccak256("second-nomination"));

    (,, bytes2 licence,,,,,, TrafficLedger.Status status) = tl.cases(id);
    assertEq(licence, bytes2("IT"));
    assertEq(uint256(status), uint256(TrafficLedger.Status.DriverNominated));
  }

  function test_keeperLiableAfterRejectionAndDeadline() public {
    uint256 id = _createNominatedCase();

    vm.prank(spain);
    tl.rejectNomination(id);

    vm.warp(block.timestamp + 15 days);

    vm.prank(germany);
    vm.expectRevert("deadline passed");
    tl.nominateDriver(id, "IT", keccak256("too-late"));

    vm.prank(germany);
    tl.keeperIsDriver(id, "DE");

    (,,,,,,,, TrafficLedger.Status status) = tl.cases(id);
    assertEq(uint256(status), uint256(TrafficLedger.Status.DriverAccepted));
  }

  // ---------- contest / resolveContest / markPaid ----------

  function _createAcceptedCase() internal returns (uint256 id) {
    id = _createNominatedCase();
    vm.prank(spain);
    tl.acceptNomination(id);
  }

  function _status(uint256 id) internal view returns (TrafficLedger.Status status) {
    (,,,,,,,, status) = tl.cases(id);
  }

  function test_offenceStateCanContest() public {
    uint256 id = _createAcceptedCase();

    vm.prank(italy);
    tl.contest(id);

    assertEq(uint256(_status(id)), uint256(TrafficLedger.Status.Contested));
  }

  function test_otherStateCannotContest() public {
    uint256 id = _createAcceptedCase();

    vm.prank(spain);
    vm.expectRevert("not offence state");
    tl.contest(id);
  }

  function test_cannotContestBeforeDriverAccepted() public {
    uint256 id = _createNominatedCase();

    vm.prank(italy);
    vm.expectRevert("wrong status");
    tl.contest(id);
  }

  function test_upheldContestRevokesCase() public {
    uint256 id = _createAcceptedCase();

    vm.prank(italy);
    tl.contest(id);
    vm.prank(italy);
    tl.resolveContest(id, true);

    assertEq(uint256(_status(id)), uint256(TrafficLedger.Status.Revoked));
  }

  function test_dismissedContestReturnsToAccepted() public {
    uint256 id = _createAcceptedCase();

    vm.prank(italy);
    tl.contest(id);
    vm.prank(italy);
    tl.resolveContest(id, false);

    assertEq(uint256(_status(id)), uint256(TrafficLedger.Status.DriverAccepted));
  }

  function test_cannotResolveWithoutContest() public {
    uint256 id = _createAcceptedCase();

    vm.prank(italy);
    vm.expectRevert("wrong status");
    tl.resolveContest(id, true);
  }

  function test_offenceStateCanMarkPaid() public {
    uint256 id = _createAcceptedCase();

    vm.prank(italy);
    tl.markPaid(id);

    assertEq(uint256(_status(id)), uint256(TrafficLedger.Status.Paid));
  }

  function test_cannotPayRevokedCase() public {
    uint256 id = _createAcceptedCase();

    vm.prank(italy);
    tl.contest(id);
    vm.prank(italy);
    tl.resolveContest(id, true);

    vm.prank(italy);
    vm.expectRevert("wrong status");
    tl.markPaid(id);
  }

  function test_otherStateCannotMarkPaid() public {
    uint256 id = _createAcceptedCase();

    vm.prank(germany);
    vm.expectRevert("not offence state");
    tl.markPaid(id);
  }

  // ---------- Scenarios ----------

  /// Rental car with German plate, caught in Italy, driven by a Spanish licence holder.
  function test_scenario_rentalCar() public {
    // Italy records the offence
    vm.prank(italy);
    uint256 id = tl.createCase("DE", keccak256("M-RENT-42"), 3, uint64(block.timestamp));

    // Germany identifies the keeper (rental company) and notifies it
    vm.prank(germany);
    tl.notifyKeeper(id);

    // Rental company nominates the Spanish driver via Germany
    vm.warp(block.timestamp + 3 days);
    vm.prank(germany);
    tl.nominateDriver(id, "ES", keccak256("rental-contract-0815"));

    // Spain confirms and applies its own law (off-chain)
    vm.prank(spain);
    tl.acceptNomination(id);

    // Fine is paid in Italy
    vm.prank(italy);
    tl.markPaid(id);

    (bytes2 offence, bytes2 registration, bytes2 licence,,,,,, TrafficLedger.Status status) = tl.cases(id);
    assertEq(offence, bytes2("IT"));
    assertEq(registration, bytes2("DE"));
    assertEq(licence, bytes2("ES"));
    assertEq(uint256(status), uint256(TrafficLedger.Status.Paid));
  }

  /// Same as above, but the driver successfully appeals.
  function test_scenario_successfulAppeal() public {
    uint256 id = _createAcceptedCase();

    vm.prank(italy);
    tl.contest(id);
    vm.prank(italy);
    tl.resolveContest(id, true);

    assertEq(uint256(_status(id)), uint256(TrafficLedger.Status.Revoked));
    // Spain's authority script would now reverse the penalty points
  }

  /// Private car: the keeper drove himself.
  function test_scenario_privateCar() public {
    uint256 id = _createNotifiedCase();

    vm.prank(germany);
    tl.keeperIsDriver(id, "DE");

    vm.prank(italy);
    tl.markPaid(id);

    assertEq(uint256(_status(id)), uint256(TrafficLedger.Status.Paid));
  }
}
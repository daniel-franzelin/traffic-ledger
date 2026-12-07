// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

contract TrafficLedger {
  uint256 public memberCount;
  mapping(address => bytes2) public countryOf;
  mapping(uint256 => Case) public cases;
  mapping(uint256 => Proposal) public proposals;
  mapping(uint256 => mapping(address => bool)) public hasVoted;
  uint256 public nextId;
  uint256 public nextProposalId;

  enum Status {
    Created,
    KeeperNotified,
    DriverNominated,
    DriverAccepted,
    DriverRejected,
    Contested,
    Revoked,
    Paid
  }

  struct Case {
    bytes2 offenceState;
    bytes2 registrationState;
    bytes2 licenceState;      // erst später bekannt
    bytes32 plateHash;
    uint16 category;
    uint64 offenceTime;
    uint64 deadline;          // erst bei notifyKeeper gesetzt
    bytes32 nominationHash;   // erst bei nominateDriver gesetzt
    Status status;
  }

  struct Proposal {
    address node;
    bytes2 country;
    uint256 votes;
    bool executed;
  }

  event MemberProposed(uint256 indexed proposalId, address node, bytes2 country, address porposer);
  event Voted(uint256 indexed proposalId, address voter);
  event StateRegistered(address node, bytes2 country);
  event CaseCreated(uint256 indexed id, bytes2 offenceState, bytes2 registrationState, uint16 category);
  event KeeperNotified(uint256 indexed id, uint64 deadline);
  event DriverNominated(uint256 indexed id, bytes2 licenceState, bytes32 nominationHash);
  event KeeperIsDriver(uint256 indexed id, bytes2 licenceState);
  event NominationAccepted(uint256 indexed id, bytes2 licenceState);
  event NominationRejected(uint256 indexed id, bytes2 rejectingState);
  event CaseContested(uint256 indexed id);
  event ContestResolved(uint256 indexed id, bool upheld);
  event CasePaid(uint256 indexed id);

  modifier onlyMember() {
    require(countryOf[msg.sender] != bytes2(0), "not a member state");
    _;
  }

  modifier caseExists(uint256 id) {
    require(id < nextId, "case does not exist");
    _;
  }

  modifier inStatus(uint256 id, Status expected) {
    require(cases[id].status == expected, "wrong status");
    _;
  }

  modifier onlyRegistrationState(uint256 id) {
    require(countryOf[msg.sender] == cases[id].registrationState, "not registration state");
    _;
  }

  modifier onlyLicenceState(uint256 id) {
    require(countryOf[msg.sender] == cases[id].licenceState, "not licence state");
    _;
  }

  modifier onlyOffenceState(uint256 id) {
    require(countryOf[msg.sender] == cases[id].offenceState, "not offence state");
    _;
  }

  
  constructor(address[] memory nodes, bytes2[] memory countries) {
    require(nodes.length == countries.length, "nodes and country codes are not the same length");
    for (uint256 index = 0; index < nodes.length; index++) {
      _addMember(nodes[index], countries[index]);
    }
  }

  function _addMember(address node, bytes2 country) internal {
    require(country != bytes2(0), "invalid country");
    require(countryOf[node] == bytes2(0), "already a member");
    countryOf[node] = country;
    memberCount++;
    emit StateRegistered(node, country);
  }

  function proposeMember(address node, bytes2 country) external onlyMember returns (uint256 proposalId) {
    // 1. prüfen: country != 0 und node ist noch kein Mitglied
    //    (sonst entstehen Anträge, die nie ausgeführt werden können)
    require(country != bytes2(0), "invalid country");
    require(countryOf[node] == bytes2(0), "already a member");
    // 2. proposalId = nextProposalId++
    proposalId = nextProposalId++;
    // 3. Antrag in proposals[proposalId] speichern (votes = 0, executed = false)
    proposals[proposalId] = Proposal({ node: node, country: country, votes: 0, executed: false });
    // 4. emit MemberProposed(proposalId, node, country, msg.sender)
    emit MemberProposed(proposalId, node, country, msg.sender);
    // 5. _vote(proposalId)   ← Vorschlagender stimmt automatisch zu
    _vote(proposalId);
  }

  function vote(uint256 proposalId) external onlyMember {
    // 1. require: Antrag existiert (proposalId < nextProposalId)
    require(proposalId < nextProposalId, "proposal does not exist");
    // 2. _vote(proposalId)
    _vote(proposalId);
  }

  function _vote(uint256 proposalId) internal {
    Proposal storage p = proposals[proposalId];
    // 1. require: !p.executed                          → "already executed"
    require(!p.executed, "already executed");
    // 2. require: !hasVoted[proposalId][msg.sender]    → "already voted"
    require(!hasVoted[proposalId][msg.sender], "already voted");
    // 3. hasVoted[proposalId][msg.sender] = true; p.votes++
    hasVoted[proposalId][msg.sender] = true; p.votes++;
    // 4. emit Voted(proposalId, msg.sender)
    emit Voted(proposalId, msg.sender);
    // 5. wenn Mehrheit: p.executed = true; _addMember(p.node, p.country)
    if (p.votes > memberCount / 2) {
      p.executed = true;
      _addMember(p.node, p.country);
    }
  }

  function createCase(bytes2 registrationState, bytes32 plateHash, uint16 category, uint64 offenceTime) external onlyMember returns (uint256 id) {
    bytes2 offenceState = countryOf[msg.sender];
    id = nextId++;
    cases[id] = Case({ offenceState: offenceState, registrationState: registrationState,
                       licenceState: bytes2(0), plateHash: plateHash, 
                       category: category, offenceTime: offenceTime,
                       deadline: 0, nominationHash: bytes32(0), status: Status.Created });
    emit CaseCreated(id, offenceState, registrationState, category);
  }

  function notifyKeeper(uint256 id)
    external
    caseExists(id)
    onlyRegistrationState(id)
    inStatus(id, Status.Created)
  {
      uint64 deadline = uint64(block.timestamp + 14 days);
      // 1. Status auf KeeperNotified setzen
      cases[id].status = Status.KeeperNotified;
      // 2. deadline setzen: jetzt + 14 Tage
      cases[id].deadline = deadline;
      // 3. Event auslösen (neues Event KeeperNotified(id, deadline) anlegen)
      emit KeeperNotified(id, deadline);
  }

  function nominateDriver(uint256 id, bytes2 licenceState, bytes32 nominationHash) 
    external
    caseExists(id)
    onlyRegistrationState(id)
    inStatus(id, Status.KeeperNotified)
  {
    Case storage c = cases[id];
    require(c.deadline > block.timestamp, "deadline passed");
    require(licenceState != bytes2(0), "invalid licence state");

    c.licenceState = licenceState;
    c.nominationHash = nominationHash;
    c.status = Status.DriverNominated;

    emit DriverNominated(id, licenceState, nominationHash);
  }

  function keeperIsDriver(uint256 id, bytes2 licenceState) 
    external
    caseExists(id)
    onlyRegistrationState(id)
    inStatus(id, Status.KeeperNotified)
  {
    require(licenceState != bytes2(0));
    
    cases[id].licenceState = licenceState;
    cases[id].status = Status.DriverAccepted;

    emit KeeperIsDriver(id, licenceState);
  }

  function acceptNomination(uint256 id) 
    external
    caseExists(id)
    onlyLicenceState(id)
    inStatus(id, Status.DriverNominated)
  {
    cases[id].status = Status.DriverAccepted;
    emit NominationAccepted(id, cases[id].licenceState);
  }

  function rejectNomination(uint256 id) 
    external
    caseExists(id)
    onlyLicenceState(id)
    inStatus(id, Status.DriverNominated)
  {
    cases[id].status = Status.KeeperNotified;
    cases[id].licenceState = bytes2(0);
    cases[id].nominationHash = bytes32(0);

    emit NominationRejected(id, countryOf[msg.sender]);
  }

  function contest(uint256 id) 
    external
    caseExists(id)
    onlyOffenceState(id)
    inStatus(id, Status.DriverAccepted)
  {
    cases[id].status = Status.Contested;
    emit CaseContested(id);
  }

  
  function resolveContest(uint256 id, bool upheld) 
    external
    caseExists(id)
    onlyOffenceState(id)
    inStatus(id, Status.Contested)
  {
    if (upheld) {
      cases[id].status = Status.Revoked;
    } else {
      cases[id].status = Status.DriverAccepted;
    }
    emit ContestResolved(id, upheld);
  }

  function markPaid(uint256 id) 
    external
    caseExists(id)
    onlyOffenceState(id)
    inStatus(id, Status.DriverAccepted)
  {
    cases[id].status = Status.Paid;

    emit CasePaid(id);
  }

}
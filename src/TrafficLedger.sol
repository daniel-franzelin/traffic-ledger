// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

contract TrafficLedger {
  address public admin;
  mapping(address => bytes2) public countryOf;
  mapping(uint256 => Case) public cases;
  uint256 public nextId;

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

  
  constructor() {
    admin = msg.sender;
  }

  function registerState(address node, bytes2 country) external {
    require(msg.sender == admin, "only admin");
    countryOf[node] = country;
    emit StateRegistered(node, country);
  }

  function createCase(bytes2 registrationState, bytes32 plateHash, uint16 category, uint64 offenceTime) external returns (uint256 id) {
    bytes2 offenceState = countryOf[msg.sender];
    require(offenceState != bytes2(0), "not a member state");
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
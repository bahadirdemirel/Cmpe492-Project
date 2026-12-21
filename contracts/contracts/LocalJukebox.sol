// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

interface IMusicRegistry is IERC20 {
    struct SongInfo { string url; string title; string artist; uint32 durationMs; address uploader; }
    function getSong(uint256 id) external view returns (SongInfo memory);
    function epoch() external view returns (uint256);
}

/// @notice Independent invite-only voting rooms using the global registry's JUKE token.
/// The admission service signs join permissions only; every transaction comes from a user's wallet.
contract LocalJukebox is EIP712, ReentrancyGuard {
    using SafeERC20 for IERC20;
    uint256 public constant CREATION_PRICE = 100 ether;
    uint256 public constant MAX_PLAYLIST = 50;
    uint256 public constant MAX_CANDIDATES = 24;
    uint256 public constant MAX_VOTERS = 64;
    uint256 public constant CUTOFF_MS = 15_000;
    bytes32 private constant JOIN_TYPEHASH = keccak256("JoinRoom(uint256 roomId,address member,uint256 expiresAt,uint256 nonce,uint256 epoch)");
    IMusicRegistry public immutable registry;
    address public immutable treasury;
    address public immutable admissionSigner;
    uint256 public immutable epoch;
    uint256 public roomCount;

    struct Rules { uint128 votePrice; uint16 maxVotes; uint8 tracksPerRound; bool votingEnabled; bool allowRepeats; }
    struct Playback { uint256 songId; uint256 startMs; uint256 endMs; uint256 roundId; bool voted; }
    struct RoundView {
        uint256[] candidates; uint256[] counts; uint256[] yours; uint256[] selected;
        bool finalized; bool paid; bool cancelled; uint256 startMs; uint256 endMs; uint256 votedCount; uint256 spent;
    }
    struct Room { address owner; bytes32 requestId; uint256 session; uint256 payoutSession; bool closed; }
    struct Round {
        uint256[] candidates; uint256[] selected;
        uint256 startMs; uint256 endMs; uint256 votedCount;
        bool finalized; bool paid; bool cancelled;
        uint256 payoutCandidate; uint256 payoutVoter;
        mapping(uint256 => uint256) votes;
        mapping(uint256 => mapping(address => uint256)) quantity;
        mapping(uint256 => address[]) voters;
        mapping(uint256 => bool) selectedSong;
        mapping(address => uint256) spent;
    }
    struct Session {
        Rules rules; uint256[] playlist;
        mapping(uint256 => uint32) duration;
        mapping(uint256 => uint256) next; mapping(uint256 => uint256) prev;
        uint256 head; uint256 tail; uint256 lastFinalized; uint256 nextPayout;
        bool started; bool stopped;
        mapping(uint256 => Round) rounds;
    }
    mapping(uint256 => Room) private rooms;
    mapping(uint256 => mapping(uint256 => Session)) private sessions;
    mapping(address => mapping(bytes32 => uint256)) public roomForRequest;
    mapping(uint256 => mapping(address => bool)) public members;
    mapping(uint256 => mapping(address => bool)) public banned;
    mapping(uint256 => mapping(address => uint256)) public joinNonces;

    event RoomCreated(uint256 indexed roomId, address indexed owner, bytes32 indexed requestId, uint256 amount);
    event RoomConfigured(uint256 indexed roomId, uint256 session);
    event RoomJoined(uint256 indexed roomId, address indexed member);
    event RoomLeft(uint256 indexed roomId, address indexed member);
    event MemberRemoved(uint256 indexed roomId, address indexed member);
    event MemberAllowed(uint256 indexed roomId, address indexed member);
    event RoomStarted(uint256 indexed roomId, uint256 session);
    event RoomPaused(uint256 indexed roomId, uint256 session);
    event RoomClosed(uint256 indexed roomId);
    event RoomVotesPurchased(uint256 indexed roomId, uint256 indexed session, uint256 indexed roundId, uint256 songId, address voter, uint256 quantity, uint256 amount);
    event LocalRoundFinalized(uint256 indexed roomId, uint256 indexed session, uint256 indexed roundId, uint256[] selected);
    event LocalVoteRefunded(uint256 indexed roomId, uint256 indexed session, uint256 indexed roundId, uint256 songId, address voter, uint256 amount);
    event LocalCreatorPaid(uint256 indexed roomId, uint256 indexed session, uint256 indexed roundId, uint256 songId, address uploader, uint256 amount);

    error InvalidRoom(); error OwnerOnly(); error RoomIsClosed(); error RoomRunning();
    error InvalidConfiguration(); error InvalidAdmission(); error MemberOnly();
    error VotingClosed(); error InvalidSong(); error VoteLimit(); error CapacityReached(); error RoundNotReady();
    error InvalidMember();

    constructor(address registryAddress, address feeRecipient, address joinSigner) EIP712("RadioJukeLocal", "1") {
        if (registryAddress.code.length == 0 || feeRecipient == address(0) || feeRecipient == address(this) || joinSigner == address(0)) revert InvalidConfiguration();
        registry = IMusicRegistry(registryAddress); treasury = feeRecipient; admissionSigner = joinSigner; epoch = block.timestamp;
    }

    modifier onlyOwner(uint256 id) { if (rooms[id].owner != msg.sender) revert OwnerOnly(); _; }
    function exists(uint256 id) private view { if (id == 0 || id > roomCount) revert InvalidRoom(); }
    function open(uint256 id) private view { exists(id); if (rooms[id].closed) revert RoomIsClosed(); }

    function createRoom(bytes32 requestId, uint256[] calldata playlist, Rules calldata rules) external nonReentrant returns (uint256 id) {
        if (requestId == bytes32(0) || roomForRequest[msg.sender][requestId] != 0) revert InvalidConfiguration();
        id = ++roomCount;
        rooms[id] = Room(msg.sender, requestId, 0, 1, false);
        roomForRequest[msg.sender][requestId] = id;
        members[id][msg.sender] = true;
        configure(id, playlist, rules);
        IERC20(address(registry)).safeTransferFrom(msg.sender, treasury, CREATION_PRICE);
        emit RoomCreated(id, msg.sender, requestId, CREATION_PRICE);
    }

    function configureRoom(uint256 id, uint256[] calldata playlist, Rules calldata rules) external onlyOwner(id) {
        open(id);
        Session storage previous = sessions[id][rooms[id].session];
        if (previous.started && !previous.stopped) revert RoomRunning();
        configure(id, playlist, rules);
    }

    function configure(uint256 id, uint256[] memory playlist, Rules memory rules) private {
        uint256 minimum = rules.allowRepeats ? rules.tracksPerRound : 2 * rules.tracksPerRound;
        if (rules.tracksPerRound < 1 || rules.tracksPerRound > 5 || rules.maxVotes < 1 || rules.maxVotes > 1000
            || rules.votePrice % 1 ether != 0 || playlist.length < minimum || playlist.length > MAX_PLAYLIST) revert InvalidConfiguration();
        Session storage state = sessions[id][++rooms[id].session];
        state.rules = rules; state.nextPayout = 1;
        for (uint256 i; i < playlist.length; ++i) {
            uint256 songId = playlist[i];
            if (state.duration[songId] != 0) revert InvalidConfiguration();
            IMusicRegistry.SongInfo memory song = registry.getSong(songId);
            if (song.durationMs < 15_000 || song.durationMs > 300_000) revert InvalidSong();
            state.duration[songId] = song.durationMs;
            state.playlist.push(songId);
            append(state, songId);
        }
        // A one-track 15-second session would leave no voting window.
        if (rules.tracksPerRound == 1) {
            for (uint256 i; i < playlist.length; ++i) if (state.duration[playlist[i]] <= CUTOFF_MS) revert InvalidConfiguration();
        }
        advancePaymentSession(id);
        emit RoomConfigured(id, rooms[id].session);
    }

    function joinRoom(uint256 id, uint256 expiresAt, uint256 nonce, bytes calldata signature) external {
        open(id);
        if (members[id][msg.sender] || banned[id][msg.sender]) revert InvalidAdmission();
        if (expiresAt < block.timestamp || expiresAt > block.timestamp + 600 || nonce != joinNonces[id][msg.sender]) revert InvalidAdmission();
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(JOIN_TYPEHASH, id, msg.sender, expiresAt, nonce, epoch)));
        if (ECDSA.recover(digest, signature) != admissionSigner) revert InvalidAdmission();
        ++joinNonces[id][msg.sender]; members[id][msg.sender] = true;
        emit RoomJoined(id, msg.sender);
    }

    function getMember(uint256 id, address member) external view returns (bool active, bool blocked, uint256 nonce) {
        exists(id); return (members[id][member], banned[id][member], joinNonces[id][member]);
    }

    /// @notice Leaving never changes purchased votes, refund recipients or the round's spent cap.
    function leaveRoom(uint256 id) external {
        exists(id);
        if (msg.sender == rooms[id].owner) revert InvalidMember();
        if (!members[id][msg.sender]) revert MemberOnly();
        members[id][msg.sender] = false; ++joinNonces[id][msg.sender];
        emit RoomLeft(id, msg.sender);
    }

    function removeMember(uint256 id, address member) external onlyOwner(id) {
        open(id);
        if (member == address(0) || member == rooms[id].owner || banned[id][member]) revert InvalidMember();
        banned[id][member] = true; members[id][member] = false; ++joinNonces[id][member];
        emit MemberRemoved(id, member);
    }

    function allowMember(uint256 id, address member) external onlyOwner(id) {
        open(id);
        if (!banned[id][member]) revert InvalidMember();
        banned[id][member] = false; ++joinNonces[id][member];
        emit MemberAllowed(id, member);
    }

    function startRoom(uint256 id) external onlyOwner(id) {
        open(id);
        Session storage previous = sessions[id][rooms[id].session];
        if (previous.started && !previous.stopped) revert RoomRunning();
        if (previous.started) configure(id, previous.playlist, previous.rules);
        Session storage state = sessions[id][rooms[id].session];
        state.started = true;
        schedule(id, rooms[id].session, fill(state, new uint256[](0), new uint256[](0)), 0, block.timestamp * 1000);
        state.rounds[1].paid = true; state.nextPayout = 2;
        emit RoomStarted(id, rooms[id].session);
    }

    function pauseRoom(uint256 id) external onlyOwner(id) { open(id); pause(id); }
    function closeRoom(uint256 id) external onlyOwner(id) {
        open(id);
        Session storage state = sessions[id][rooms[id].session];
        if (state.started && !state.stopped) pause(id);
        rooms[id].closed = true; emit RoomClosed(id);
    }
    function pause(uint256 id) private {
        uint256 generation = rooms[id].session;
        Session storage state = sessions[id][generation];
        if (!state.started || state.stopped) revert RoundNotReady();
        state.stopped = true;
        Round storage pending = state.rounds[++state.lastFinalized];
        pending.finalized = true; pending.cancelled = true;
        pending.paid = pending.candidates.length == 0;
        emit RoomPaused(id, generation);
    }

    function vote(uint256 id, uint256 generation, uint256 roundId, uint256 songId, uint256 quantity) external nonReentrant {
        open(id);
        if (!members[id][msg.sender]) revert MemberOnly();
        if (generation != rooms[id].session) revert VotingClosed();
        Session storage state = sessions[id][generation];
        if (!state.started || state.stopped || !state.rules.votingEnabled || roundId != state.lastFinalized + 1
            || block.timestamp * 1000 >= closesAt(state)) revert VotingClosed();
        if (state.duration[songId] == 0 || (!state.rules.allowRepeats && state.rounds[roundId - 1].selectedSong[songId])) revert InvalidSong();
        Round storage round = state.rounds[roundId];
        if (quantity == 0 || quantity > 1000 || round.spent[msg.sender] + quantity > state.rules.maxVotes) revert VoteLimit();
        if (round.votes[songId] == 0) {
            if (round.candidates.length == MAX_CANDIDATES) revert CapacityReached();
            round.candidates.push(songId);
        }
        if (round.quantity[songId][msg.sender] == 0) {
            if (round.voters[songId].length == MAX_VOTERS) revert CapacityReached();
            round.voters[songId].push(msg.sender);
        }
        round.spent[msg.sender] += quantity;
        round.votes[songId] += quantity;
        round.quantity[songId][msg.sender] += quantity;
        uint256 amount = quantity * state.rules.votePrice;
        if (amount != 0) IERC20(address(registry)).safeTransferFrom(msg.sender, address(this), amount);
        emit RoomVotesPurchased(id, generation, roundId, songId, msg.sender, quantity, amount);
    }

    function closesAt(Session storage state) private view returns (uint256) {
        return state.rounds[state.lastFinalized].endMs - CUTOFF_MS;
    }
    function canAdvance(uint256 id) public view returns (bool) {
        exists(id);
        Session storage state = sessions[id][rooms[id].session];
        return !rooms[id].closed && state.started && !state.stopped && block.timestamp * 1000 >= closesAt(state);
    }
    function advance(uint256 id) external {
        if (!canAdvance(id)) revert RoundNotReady();
        uint256 generation = rooms[id].session;
        Session storage state = sessions[id][generation];
        for (uint256 i; i < 8 && canAdvance(id); ++i) {
            (uint256[] memory selected, uint256 voted) = selection(state, state.lastFinalized + 1);
            schedule(id, generation, selected, voted, state.rounds[state.lastFinalized].endMs);
            Round storage round = state.rounds[state.lastFinalized];
            if (round.candidates.length == 0) round.paid = true;
        }
        advancePayout(state);
    }
    function schedule(uint256 id, uint256 generation, uint256[] memory chosen, uint256 voted, uint256 start) private {
        Session storage state = sessions[id][generation];
        Round storage round = state.rounds[++state.lastFinalized];
        uint256 end = start;
        for (uint256 i; i < chosen.length; ++i) {
            round.selected.push(chosen[i]); round.selectedSong[chosen[i]] = true;
            end += state.duration[chosen[i]]; moveToEnd(state, chosen[i]);
        }
        round.startMs = start; round.endMs = end; round.votedCount = voted; round.finalized = true;
        emit LocalRoundFinalized(id, generation, state.lastFinalized, chosen);
    }
    function selection(Session storage state, uint256 roundId) private view returns (uint256[] memory chosen, uint256 voted) {
        Round storage round = state.rounds[roundId];
        uint256[] memory ordered = round.candidates;
        for (uint256 i = 1; i < ordered.length; ++i) {
            uint256 key = ordered[i]; uint256 j = i;
            while (j > 0 && round.votes[ordered[j - 1]] < round.votes[key]) { ordered[j] = ordered[j - 1]; --j; }
            ordered[j] = key;
        }
        voted = ordered.length < state.rules.tracksPerRound ? ordered.length : state.rules.tracksPerRound;
        uint256[] memory top = new uint256[](voted);
        for (uint256 i; i < voted; ++i) top[i] = ordered[i];
        chosen = fill(state, top, state.rules.allowRepeats ? new uint256[](0) : state.rounds[roundId - 1].selected);
    }
    function fill(Session storage state, uint256[] memory first, uint256[] memory excluded) private view returns (uint256[] memory chosen) {
        chosen = new uint256[](state.rules.tracksPerRound);
        uint256 count;
        for (; count < first.length; ++count) chosen[count] = first[count];
        for (uint256 id = state.head; id != 0 && count < chosen.length; id = state.next[id]) {
            if (!contains(excluded, excluded.length, id) && !contains(chosen, count, id)) chosen[count++] = id;
        }
        assert(count == chosen.length);
    }
    function contains(uint256[] memory values, uint256 length, uint256 id) private pure returns (bool) {
        for (uint256 i; i < length; ++i) if (values[i] == id) return true;
        return false;
    }
    function append(Session storage state, uint256 id) private {
        state.prev[id] = state.tail; state.next[id] = 0;
        if (state.tail == 0) state.head = id; else state.next[state.tail] = id;
        state.tail = id;
    }
    function moveToEnd(Session storage state, uint256 id) private {
        if (id == state.tail) return;
        uint256 previous = state.prev[id]; uint256 following = state.next[id];
        if (previous == 0) state.head = following; else state.next[previous] = following;
        state.prev[following] = previous; append(state, id);
    }

    function processPayouts(uint256 id, uint256 generation, uint256 roundId, uint256 maximum) external nonReentrant {
        exists(id);
        Session storage state = sessions[id][generation];
        Round storage round = state.rounds[roundId];
        if (!round.finalized || maximum == 0 || maximum > 64) revert RoundNotReady();
        uint256 processed;
        while (round.payoutCandidate < round.candidates.length && processed < maximum) {
            uint256 songId = round.candidates[round.payoutCandidate];
            if (round.selectedSong[songId]) {
                uint256 amount = round.votes[songId] * state.rules.votePrice;
                address uploader = registry.getSong(songId).uploader;
                ++round.payoutCandidate; round.payoutVoter = 0;
                if (amount != 0) IERC20(address(registry)).safeTransfer(uploader, amount);
                emit LocalCreatorPaid(id, generation, roundId, songId, uploader, amount);
            } else {
                address voter = round.voters[songId][round.payoutVoter];
                uint256 amount = round.quantity[songId][voter] * state.rules.votePrice;
                if (++round.payoutVoter == round.voters[songId].length) { ++round.payoutCandidate; round.payoutVoter = 0; }
                if (amount != 0) IERC20(address(registry)).safeTransfer(voter, amount);
                emit LocalVoteRefunded(id, generation, roundId, songId, voter, amount);
            }
            ++processed;
        }
        if (round.payoutCandidate == round.candidates.length) round.paid = true;
        advancePayout(state); advancePaymentSession(id);
    }
    function advancePayout(Session storage state) private {
        while (state.nextPayout <= state.lastFinalized && state.rounds[state.nextPayout].paid) ++state.nextPayout;
    }
    function advancePaymentSession(uint256 id) private {
        Room storage room = rooms[id];
        while (room.payoutSession < room.session) {
            Session storage state = sessions[id][room.payoutSession];
            advancePayout(state);
            if (state.nextPayout <= state.lastFinalized) break;
            ++room.payoutSession;
        }
    }

    function getRoom(uint256 id) external view returns (Room memory) { exists(id); return rooms[id]; }
    function getSession(uint256 id, uint256 generation) external view returns (Rules memory rules, uint256[] memory playlist, uint256 lastFinalized, uint256 nextPayout, bool started, bool stopped) {
        exists(id); if (generation == 0 || generation > rooms[id].session) revert InvalidRoom();
        Session storage state = sessions[id][generation];
        return (state.rules, state.playlist, state.lastFinalized, state.nextPayout, state.started, state.stopped);
    }
    function nextPayment(uint256 id) external view returns (uint256 generation, uint256 roundId) {
        exists(id); generation = rooms[id].payoutSession;
        Session storage state = sessions[id][generation];
        roundId = state.nextPayout <= state.lastFinalized ? state.nextPayout : 0;
    }
    function getRound(uint256 id, uint256 generation, uint256 roundId, address voter) external view returns (RoundView memory result) {
        Round storage round = sessions[id][generation].rounds[roundId];
        result.candidates = round.candidates; result.counts = new uint256[](round.candidates.length); result.yours = new uint256[](round.candidates.length);
        for (uint256 i; i < round.candidates.length; ++i) { result.counts[i] = round.votes[round.candidates[i]]; result.yours[i] = round.quantity[round.candidates[i]][voter]; }
        result.selected = round.selected; result.finalized = round.finalized; result.paid = round.paid; result.cancelled = round.cancelled;
        result.startMs = round.startMs; result.endMs = round.endMs; result.votedCount = round.votedCount; result.spent = round.spent[voter];
    }
    function getVoting(uint256 id) external view returns (uint256 generation, uint256 roundId, bool votingOpen, uint256 closesAtMs, uint256[] memory projected, uint256 voted) {
        exists(id); generation = rooms[id].session; Session storage state = sessions[id][generation];
        if (rooms[id].closed || !state.started || state.stopped) return (generation, 0, false, 0, new uint256[](0), 0);
        roundId = state.lastFinalized + 1; closesAtMs = closesAt(state);
        votingOpen = state.rules.votingEnabled && block.timestamp * 1000 < closesAtMs;
        (projected, voted) = selection(state, roundId);
    }

    function getBroadcast(uint256 id) external view returns (Playback memory) {
        exists(id); Session storage state = sessions[id][rooms[id].session];
        if (rooms[id].closed || !state.started || state.stopped) return Playback(0, 0, 0, 0, false);
        uint256 nowMs = block.timestamp * 1000; uint256 last = state.lastFinalized;
        for (uint256 r = last > 1 ? last - 1 : 1; r <= last; ++r) {
            Round storage round = state.rounds[r];
            if (nowMs >= round.startMs && nowMs < round.endMs) return trackAt(state, round.selected, round.startMs, nowMs, r, round.votedCount);
        }
        (uint256[] memory preview, uint256 count) = selection(state, last + 1);
        uint256 previewEnd = state.rounds[last].endMs;
        for (uint256 i; i < preview.length; ++i) previewEnd += state.duration[preview[i]];
        if (nowMs < previewEnd) return trackAt(state, preview, state.rounds[last].endMs, nowMs, last + 1, count);
        uint256[] memory line = new uint256[](state.playlist.length); uint256 length;
        for (uint256 song = state.head; song != 0; song = state.next[song]) if (!contains(preview, preview.length, song)) line[length++] = song;
        for (uint256 i; i < preview.length; ++i) line[length++] = preview[i];
        return rotationAt(state, line, previewEnd, nowMs, last + 2);
    }
    function trackAt(Session storage state, uint256[] memory list, uint256 cursor, uint256 nowMs, uint256 roundId, uint256 votedCount)
        private view returns (Playback memory)
    {
        for (uint256 i; i < list.length; ++i) {
            uint256 end = cursor + state.duration[list[i]];
            if (nowMs < end) return Playback(list[i], cursor, end, roundId, i < votedCount);
            cursor = end;
        }
        revert RoundNotReady();
    }
    function rotationAt(Session storage state, uint256[] memory list, uint256 cursor, uint256 nowMs, uint256 firstRound)
        private view returns (Playback memory)
    {
        uint256 skipped;
        {
            uint256 cycle;
            for (uint256 i; i < list.length; ++i) cycle += state.duration[list[i]];
            uint256 cycles = (nowMs - cursor) / cycle; cursor += cycles * cycle; skipped = cycles * list.length;
        }
        for (uint256 i; i < list.length; ++i) {
            uint256 end = cursor + state.duration[list[i]];
            if (nowMs < end) return Playback(list[i], cursor, end, firstRound + (skipped + i) / state.rules.tracksPerRound, false);
            cursor = end;
        }
        revert RoundNotReady();
    }
}

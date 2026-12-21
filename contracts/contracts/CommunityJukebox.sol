// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {JukeCoin} from "./JukeCoin.sol";

/// @notice Wallet-paid music registry with paid listening and three-song voting rounds.
///
/// Every round plays exactly SONGS_PER_ROUND tracks, so its length is the sum of their durations.
/// While round N plays, paid votes choose the tracks of round N+1. Voting closes VOTING_CUTOFF_MS
/// before round N ends; in that break the next round is fixed. The most-voted tracks win (ties keep
/// the first paid vote's order) and free places are filled from the rotation line. Played tracks move
/// to the end of the line, new uploads join the end, and a track never plays in two rounds in a row.
///
/// No deposit account exists: votes stay in escrow only until their round is settled, then go to the
/// uploader (selected track) or back to the voter (track not selected).
///
/// One Golden Vote per round puts a track in the first place of that round, whatever the vote counts.
/// It costs GOLDEN_VOTE_PRICE: the uploader gets the price of one normal vote at once (a golden track
/// always plays) and the rest goes to the platform treasury. No JUKE is burned.
contract CommunityJukebox is JukeCoin {
    uint256 public constant UPLOAD_PRICE = 10 ether;
    uint256 public constant VOTE_PRICE = 1 ether;
    uint256 public constant GOLDEN_VOTE_PRICE = 10 * 10 ** 18;
    uint256 public constant SONGS_PER_ROUND = 3;
    /// @notice One round playing plus one round being chosen.
    uint256 public constant MIN_LIBRARY = 2 * SONGS_PER_ROUND;
    uint32 public constant MIN_DURATION_MS = 15_000;
    uint32 public constant MAX_DURATION_MS = 300_000;
    uint256 public constant VOTING_CUTOFF_MS = 15_000;
    uint256 public constant MAX_CANDIDATES = 24;
    uint256 public constant MAX_VOTERS_PER_SONG = 64;
    /// @notice Local-network audio links (http://localhost) are accepted only on this chain.
    uint256 public constant LOCAL_CHAIN_ID = 31337;

    uint256 public immutable epoch;
    uint256 public songCount;
    /// @notice Highest round whose tracks are fixed; 0 until the broadcast starts.
    uint256 public lastFinalizedRound;
    uint256 public nextPayoutRound = 1;
    uint256 public lineHead;
    uint256 public lineTail;

    struct SongInfo { string url; string title; string artist; uint32 durationMs; address uploader; }
    struct RoundInfo {
        uint256[] candidates;
        uint256[] selected;
        uint256 votedCount;
        uint256 startMs;
        uint256 endMs;
        bool finalized;
        bool payoutsComplete;
        uint256 payoutCandidate;
        uint256 payoutVoter;
    }
    struct Delegation { address delegate; uint256 votesPerRound; uint256 expiresAfterRound; }
    struct GoldenVote { address voter; uint256 songId; }

    mapping(uint256 => SongInfo) private songs;
    mapping(uint256 => RoundInfo) private rounds;
    mapping(uint256 => uint256) private lineNext;
    mapping(uint256 => uint256) private linePrev;
    mapping(uint256 => mapping(uint256 => uint256)) public voteCount;
    mapping(uint256 => mapping(uint256 => mapping(address => uint256))) public voteQuantity;
    mapping(uint256 => mapping(uint256 => address[])) private voters;
    mapping(uint256 => mapping(uint256 => bool)) public isSelected;
    mapping(uint256 => mapping(uint256 => mapping(address => bool))) public refunded;
    mapping(address => mapping(bytes32 => bool)) public usedListenIds;
    mapping(address => Delegation) public votingDelegations;
    mapping(uint256 => mapping(address => uint256)) public delegatedSpent;
    mapping(uint256 => mapping(uint256 => uint256)) public delegatedVoteCount;
    mapping(uint256 => mapping(uint256 => uint256)) public paidListenCount;
    mapping(uint256 => uint256) public registeredAt;
    mapping(uint256 => uint256) public lastSelectedRound;
    mapping(uint256 => string) public sunoSource;
    /// @notice The round's Golden Vote (voter 0 while it is still available).
    mapping(uint256 => GoldenVote) public goldenVotes;
    /// @notice The last round a wallet bought the Golden Vote for; it must skip the round after it.
    mapping(address => uint256) public lastGoldenRound;

    event SongRegistered(uint256 indexed songId, address indexed uploader);
    event SongRegistrationPaid(uint256 indexed songId, address indexed uploader, address treasury, uint256 amount);
    event SunoSongRegistered(uint256 indexed songId, address indexed uploader, string sourceUrl);
    event ListenPaid(address indexed listener, uint256 indexed songId, bytes32 indexed listenId, address uploader, uint256 amount);
    event VotesPurchased(uint256 indexed roundId, uint256 indexed songId, address indexed voter, uint256 quantity, uint256 amount);
    event BroadcastStarted(uint256 startMs);
    event RoundFinalized(uint256 indexed roundId, uint256[] selected, uint256 votedCount, uint256 startMs, uint256 endMs);
    event VoteRefunded(uint256 indexed roundId, uint256 indexed songId, address indexed voter, uint256 amount);
    event CreatorPaid(uint256 indexed roundId, uint256 indexed songId, address indexed uploader, uint256 amount);
    event VotingDelegateSet(address indexed owner, address indexed delegate, uint256 votesPerRound, uint256 expiresAfterRound);
    event DelegatedVotesPurchased(uint256 indexed roundId, uint256 indexed songId, address indexed voter, address delegate, uint256 quantity, uint256 amount);
    event BatchVotesPurchased(uint256 indexed roundId, address indexed payer, address indexed delegate, uint256[] songIds, uint256[] quantities, uint256 amount);
    event GoldenVotePurchased(uint256 indexed roundId, uint256 indexed songId, address indexed voter, address uploader, address treasury, uint256 amount, uint256 creatorShare, uint256 platformShare);

    error InvalidSong();
    error InvalidMetadata();
    error VotingClosed();
    error SongUnavailable();
    error InvalidVoteQuantity();
    error CapacityReached();
    error RoundNotReady();
    error InvalidListen();
    error InvalidDelegation();
    error DelegationLimitExceeded();
    error InvalidVoteBatch();
    error GoldenVoteTaken();
    error GoldenVoteCooldown();

    constructor(address feeRecipient) JukeCoin(feeRecipient) {
        epoch = block.timestamp;
    }

    // ---------------------------------------------------------------- registry

    function registerSong(string calldata url, string calldata title, string calldata artist, uint32 durationMs) external returns (uint256 id) {
        return registerAudioSong(url, title, artist, durationMs);
    }

    function supportsSunoImport() external pure returns (bool) { return true; }

    /// @notice Keep Suno attribution and the playable audio URL together. Playback and voting
    /// use the audio URL, so the global broadcast can seek and synchronize normally.
    function registerSunoSong(string calldata sourceUrl, string calldata audioUrl, string calldata title, string calldata artist, uint32 durationMs) external returns (uint256 id) {
        bytes memory prefix = bytes("https://suno.com/song/");
        bytes calldata source = bytes(sourceUrl);
        if (source.length != prefix.length + 36 || !startsWith(source, prefix)) revert InvalidMetadata();
        for (uint256 i; i < 36; ++i) {
            bytes1 character = source[prefix.length + i];
            if (i == 8 || i == 13 || i == 18 || i == 23) {
                if (character != '-') revert InvalidMetadata();
            } else if (!((character >= '0' && character <= '9') || (character >= 'a' && character <= 'f'))) revert InvalidMetadata();
        }
        id = registerAudioSong(audioUrl, title, artist, durationMs);
        sunoSource[id] = sourceUrl;
        emit SunoSongRegistered(id, msg.sender, sourceUrl);
    }

    function registerAudioSong(string calldata url, string calldata title, string calldata artist, uint32 durationMs) private returns (uint256 id) {
        if (!validAudioUrl(bytes(url)) || bytes(title).length == 0 || bytes(title).length > 200 || bytes(artist).length > 200
            || durationMs < MIN_DURATION_MS || durationMs > MAX_DURATION_MS) revert InvalidMetadata();
        _transfer(msg.sender, treasury, UPLOAD_PRICE);
        id = ++songCount;
        songs[id] = SongInfo(url, title, artist, durationMs, msg.sender);
        registeredAt[id] = block.timestamp;
        appendToLine(id);
        emit SongRegistered(id, msg.sender);
        emit SongRegistrationPaid(id, msg.sender, treasury, UPLOAD_PRICE);
    }

    /// @dev Public HTTPS everywhere; plain local links only on the local development chain.
    function validAudioUrl(bytes calldata link) private view returns (bool) {
        if (link.length < 9 || link.length > 2048) return false;
        if (startsWith(link, bytes("https://"))) return true;
        if (block.chainid != LOCAL_CHAIN_ID) return false;
        if (!startsWith(link, bytes("http://localhost:")) && !startsWith(link, bytes("http://localhost/"))
            && !startsWith(link, bytes("http://127.0.0.1:")) && !startsWith(link, bytes("http://127.0.0.1/"))) return false;
        // "http://localhost:@other.host" would point elsewhere: reject any user-info marker.
        for (uint256 i; i < link.length; ++i) if (link[i] == '@') return false;
        return true;
    }

    function startsWith(bytes calldata value, bytes memory prefix) private pure returns (bool) {
        if (value.length < prefix.length) return false;
        for (uint256 i; i < prefix.length; ++i) if (value[i] != prefix[i]) return false;
        return true;
    }

    function getSong(uint256 id) external view returns (SongInfo memory) {
        if (id == 0 || id > songCount) revert InvalidSong();
        return songs[id];
    }

    // ---------------------------------------------------------------- rotation line

    function appendToLine(uint256 id) private {
        linePrev[id] = lineTail;
        lineNext[id] = 0;
        if (lineTail == 0) lineHead = id; else lineNext[lineTail] = id;
        lineTail = id;
    }

    function moveToLineEnd(uint256 id) private {
        if (id == lineTail) return;
        uint256 previous = linePrev[id];
        uint256 following = lineNext[id];
        if (previous == 0) lineHead = following; else lineNext[previous] = following;
        linePrev[following] = previous;
        appendToLine(id);
    }

    /// @notice The rotation line from its front, at most `max` entries.
    function getLine(uint256 max) external view returns (uint256[] memory ids) {
        uint256 count = max < songCount ? max : songCount;
        ids = new uint256[](count);
        uint256 id = lineHead;
        for (uint256 i; i < count; ++i) { ids[i] = id; id = lineNext[id]; }
    }

    // ---------------------------------------------------------------- listening

    /// @notice Every individual listen pays the uploader directly from the listener wallet.
    function listen(uint256 songId, bytes32 listenId) external {
        payForListen(songId, listenId);
    }

    /// @notice Compatibility entry point for the file-play client; songId is a registry ID.
    /// It shares the direct-uploader payment and replay protection of listen().
    function payForPlay(uint256 songId, bytes32 playId) external {
        payForListen(songId, playId);
        emit SongPlayed(msg.sender, songId, playId, PLAY_PRICE);
    }

    function payForListen(uint256 songId, bytes32 listenId) private {
        if (songId == 0 || songId > songCount) revert InvalidSong();
        if (listenId == bytes32(0) || usedListenIds[msg.sender][listenId]) revert InvalidListen();
        finalizeDueRounds(2);
        usedListenIds[msg.sender][listenId] = true;
        _transfer(msg.sender, songs[songId].uploader, PLAY_PRICE);
        ++paidListenCount[currentVotingRound()][songId];
        emit ListenPaid(msg.sender, songId, listenId, songs[songId].uploader, PLAY_PRICE);
    }

    // ---------------------------------------------------------------- rounds

    /// @notice Round 1 plays the first tracks of the line; anyone can start once the library is large enough.
    function startBroadcast() external {
        if (lastFinalizedRound != 0 || songCount < MIN_LIBRARY) revert RoundNotReady();
        RoundInfo storage round = rounds[1];
        schedule(1, round, fillFromLine(new uint256[](0), new uint256[](0)), 0, block.timestamp * 1000);
        round.payoutsComplete = true;
        advancePayoutPointer();
        emit BroadcastStarted(round.startMs);
    }

    /// @notice The round that votes currently buy places in (0 before the broadcast starts).
    function currentVotingRound() public view returns (uint256) {
        return lastFinalizedRound == 0 ? 0 : lastFinalizedRound + 1;
    }

    /// @notice Voting for the next round closes this long before the last fixed round ends.
    function votingClosesAt() public view returns (uint256) {
        return lastFinalizedRound == 0 ? 0 : rounds[lastFinalizedRound].endMs - VOTING_CUTOFF_MS;
    }

    function canFinalize() public view returns (bool) {
        return lastFinalizedRound != 0 && block.timestamp * 1000 >= votingClosesAt();
    }

    /// @notice Anyone can fix the next round once its voting has closed.
    function finalizeRound(uint256 roundId) external {
        if (roundId != lastFinalizedRound + 1 || !canFinalize()) revert RoundNotReady();
        finalizeNext();
    }

    /// @notice Fixes every round whose voting has closed (bounded), e.g. after a late keeper.
    function advance() external {
        if (!canFinalize()) revert RoundNotReady();
        finalizeDueRounds(8);
    }

    function finalizeDueRounds(uint256 maxRounds) private {
        for (uint256 i; i < maxRounds && canFinalize(); ++i) finalizeNext();
    }

    function finalizeNext() private {
        uint256 roundId = lastFinalizedRound + 1;
        (uint256[] memory chosen, uint256 voted) = selection(roundId);
        RoundInfo storage round = rounds[roundId];
        // A late finalization keeps the schedule continuous: the round starts when the previous one ended.
        schedule(roundId, round, chosen, voted, rounds[roundId - 1].endMs);
        if (round.candidates.length == 0) round.payoutsComplete = true;
        advancePayoutPointer();
    }

    function schedule(uint256 roundId, RoundInfo storage round, uint256[] memory chosen, uint256 voted, uint256 startMs) private {
        uint256 total;
        for (uint256 i; i < chosen.length; ++i) {
            uint256 id = chosen[i];
            round.selected.push(id);
            isSelected[roundId][id] = true;
            lastSelectedRound[id] = roundId;
            total += songs[id].durationMs;
            moveToLineEnd(id);
        }
        round.votedCount = voted;
        round.startMs = startMs;
        round.endMs = startMs + total;
        round.finalized = true;
        lastFinalizedRound = roundId;
        emit RoundFinalized(roundId, round.selected, voted, startMs, round.endMs);
    }

    /// @dev The Golden Vote's track first, then the most-voted candidates (stable: ties keep the first
    /// paid vote's order), then the line. `voted` counts the golden track too.
    function selection(uint256 roundId) private view returns (uint256[] memory chosen, uint256 voted) {
        uint256[] memory ordered = rounds[roundId].candidates;
        for (uint256 i = 1; i < ordered.length; ++i) {
            uint256 key = ordered[i];
            uint256 j = i;
            while (j > 0 && voteCount[roundId][ordered[j - 1]] < voteCount[roundId][key]) {
                ordered[j] = ordered[j - 1];
                --j;
            }
            ordered[j] = key;
        }
        uint256 golden = goldenVotes[roundId].songId;
        uint256[] memory picked = new uint256[](SONGS_PER_ROUND);
        if (golden != 0) picked[voted++] = golden;
        for (uint256 i; i < ordered.length && voted < SONGS_PER_ROUND; ++i) {
            if (ordered[i] != golden) picked[voted++] = ordered[i];
        }
        uint256[] memory top = new uint256[](voted);
        for (uint256 i; i < voted; ++i) top[i] = picked[i];
        chosen = fillFromLine(top, rounds[roundId - 1].selected);
    }

    /// @dev Keeps `first`, then adds line tracks that are neither excluded nor already chosen.
    function fillFromLine(uint256[] memory first, uint256[] memory excluded) private view returns (uint256[] memory result) {
        uint256[] memory picked = new uint256[](SONGS_PER_ROUND);
        uint256 count;
        for (; count < first.length; ++count) picked[count] = first[count];
        for (uint256 id = lineHead; id != 0 && count < SONGS_PER_ROUND; id = lineNext[id]) {
            if (contains(excluded, excluded.length, id) || contains(picked, count, id)) continue;
            picked[count++] = id;
        }
        result = new uint256[](count);
        for (uint256 i; i < count; ++i) result[i] = picked[i];
    }

    function contains(uint256[] memory list, uint256 length, uint256 id) private pure returns (bool) {
        for (uint256 i; i < length; ++i) if (list[i] == id) return true;
        return false;
    }

    // ---------------------------------------------------------------- voting

    function vote(uint256 roundId, uint256 songId, uint256 quantity) external {
        purchaseVotes(msg.sender, roundId, songId, quantity, false);
    }

    function supportsBatchVoting() external pure returns (bool) { return true; }

    function supportsGoldenVote() external pure returns (bool) { return true; }
    function supportsRevenueDistribution() external pure returns (bool) { return true; }

    /// @notice Puts `songId` first in `roundId`. One per round, first come first served, paid by the
    /// caller's own wallet only (never by a voting delegate). A wallet that bought the Golden Vote for
    /// round N cannot buy it for round N+1.
    function goldenVote(uint256 roundId, uint256 songId) external {
        if (roundId == 0 || roundId != currentVotingRound() || block.timestamp * 1000 >= votingClosesAt()) revert VotingClosed();
        if (songId == 0 || songId > songCount) revert InvalidSong();
        if (isSelected[roundId - 1][songId]) revert SongUnavailable();
        if (goldenVotes[roundId].voter != address(0)) revert GoldenVoteTaken();
        uint256 last = lastGoldenRound[msg.sender];
        if (last != 0 && roundId == last + 1) revert GoldenVoteCooldown();
        uint256 balance = balanceOf(msg.sender);
        if (balance < GOLDEN_VOTE_PRICE) revert ERC20InsufficientBalance(msg.sender, balance, GOLDEN_VOTE_PRICE);
        goldenVotes[roundId] = GoldenVote(msg.sender, songId);
        lastGoldenRound[msg.sender] = roundId;
        address uploader = songs[songId].uploader;
        uint256 platformShare = GOLDEN_VOTE_PRICE - VOTE_PRICE;
        _transfer(msg.sender, uploader, VOTE_PRICE);
        _transfer(msg.sender, treasury, platformShare);
        emit GoldenVotePurchased(roundId, songId, msg.sender, uploader, treasury, GOLDEN_VOTE_PRICE, VOTE_PRICE, platformShare);
    }

    /// @notice A favorite-song draft is one atomic wallet payment: every vote succeeds or all revert.
    function voteBatch(uint256 roundId, uint256[] calldata songIds, uint256[] calldata quantities) external {
        validateBatch(songIds, quantities);
        uint256 total;
        for (uint256 i; i < songIds.length; ++i) {
            purchaseVotes(msg.sender, roundId, songIds[i], quantities[i], false);
            total += quantities[i];
        }
        emit BatchVotesPurchased(roundId, msg.sender, address(0), songIds, quantities, total * VOTE_PRICE);
    }

    function voteBatchFor(address owner, uint256 roundId, uint256[] calldata songIds, uint256[] calldata quantities) external {
        validateBatch(songIds, quantities);
        uint256 total;
        for (uint256 i; i < songIds.length; ++i) {
            purchaseDelegated(owner, roundId, songIds[i], quantities[i]);
            total += quantities[i];
        }
        emit BatchVotesPurchased(roundId, owner, msg.sender, songIds, quantities, total * VOTE_PRICE);
    }

    function validateBatch(uint256[] calldata songIds, uint256[] calldata quantities) private pure {
        if (songIds.length == 0 || songIds.length > MAX_CANDIDATES || songIds.length != quantities.length) revert InvalidVoteBatch();
        for (uint256 i; i < songIds.length; ++i) {
            for (uint256 j; j < i; ++j) if (songIds[i] == songIds[j]) revert InvalidVoteBatch();
        }
    }

    /// @notice A revocable, expiring voting mandate; never a token transfer allowance.
    /// A delegate pays gas, but only the owner's explicitly capped JUKE vote budget.
    function setVotingDelegate(address delegate, uint256 votesPerRound, uint256 expiresAfterRound) external {
        if (delegate == address(0)) {
            if (votesPerRound != 0 || expiresAfterRound != 0) revert InvalidDelegation();
            delete votingDelegations[msg.sender];
        } else {
            uint256 active = currentVotingRound();
            if (delegate == msg.sender || delegate == address(this) || votesPerRound == 0 || votesPerRound > 1000
                || expiresAfterRound < active || expiresAfterRound > active + 143) revert InvalidDelegation();
            votingDelegations[msg.sender] = Delegation(delegate, votesPerRound, expiresAfterRound);
        }
        // Changing/revoking a mandate never resets the round's already spent budget.
        emit VotingDelegateSet(msg.sender, delegate, votesPerRound, expiresAfterRound);
    }

    function getDelegation(address owner, uint256 roundId) external view returns (
        address delegate, uint256 votesPerRound, uint256 expiresAfterRound, uint256 spent, uint256 remaining
    ) {
        Delegation storage mandate = votingDelegations[owner];
        spent = delegatedSpent[roundId][owner];
        if (mandate.delegate != address(0) && roundId <= mandate.expiresAfterRound && mandate.votesPerRound > spent) {
            remaining = mandate.votesPerRound - spent;
        }
        return (mandate.delegate, mandate.votesPerRound, mandate.expiresAfterRound, spent, remaining);
    }

    function voteFor(address owner, uint256 roundId, uint256 songId, uint256 quantity) external {
        purchaseDelegated(owner, roundId, songId, quantity);
    }

    function purchaseDelegated(address owner, uint256 roundId, uint256 songId, uint256 quantity) private {
        if (roundId == 0 || roundId != currentVotingRound()) revert VotingClosed();
        Delegation storage mandate = votingDelegations[owner];
        if (mandate.delegate != msg.sender || roundId > mandate.expiresAfterRound) revert InvalidDelegation();
        if (quantity == 0 || quantity > 1000) revert InvalidVoteQuantity();
        if (delegatedSpent[roundId][owner] + quantity > mandate.votesPerRound) revert DelegationLimitExceeded();
        delegatedSpent[roundId][owner] += quantity;
        purchaseVotes(owner, roundId, songId, quantity, true);
        emit DelegatedVotesPurchased(roundId, songId, owner, msg.sender, quantity, quantity * VOTE_PRICE);
    }

    function purchaseVotes(address payer, uint256 roundId, uint256 songId, uint256 quantity, bool delegated) private {
        if (roundId == 0 || roundId != currentVotingRound() || block.timestamp * 1000 >= votingClosesAt()) revert VotingClosed();
        if (songId == 0 || songId > songCount) revert InvalidSong();
        // The round right before this one already plays it: no track plays twice in a row.
        if (isSelected[roundId - 1][songId]) revert SongUnavailable();
        if (quantity == 0 || quantity > 1000) revert InvalidVoteQuantity();
        RoundInfo storage round = rounds[roundId];
        if (voteCount[roundId][songId] == 0) {
            if (round.candidates.length == MAX_CANDIDATES) revert CapacityReached();
            round.candidates.push(songId);
        }
        if (voteQuantity[roundId][songId][payer] == 0) {
            if (voters[roundId][songId].length == MAX_VOTERS_PER_SONG) revert CapacityReached();
            voters[roundId][songId].push(payer);
        }
        uint256 cost = quantity * VOTE_PRICE;
        _transfer(payer, address(this), cost);
        voteCount[roundId][songId] += quantity;
        voteQuantity[roundId][songId][payer] += quantity;
        if (delegated) delegatedVoteCount[roundId][songId] += quantity;
        emit VotesPurchased(roundId, songId, payer, quantity, cost);
    }

    // ---------------------------------------------------------------- settlement

    /// @notice Bounded permissionless batches: selected tracks pay their uploader, others refund voters.
    function processPayouts(uint256 roundId, uint256 maxTransfers) external {
        RoundInfo storage round = rounds[roundId];
        if (!round.finalized || maxTransfers == 0 || maxTransfers > 64) revert RoundNotReady();
        uint256 processed;
        while (round.payoutCandidate < round.candidates.length && processed < maxTransfers) {
            uint256 songId = round.candidates[round.payoutCandidate];
            if (isSelected[roundId][songId]) {
                uint256 amount = voteCount[roundId][songId] * VOTE_PRICE;
                ++round.payoutCandidate;
                round.payoutVoter = 0;
                _transfer(address(this), songs[songId].uploader, amount);
                emit CreatorPaid(roundId, songId, songs[songId].uploader, amount);
                ++processed;
            } else {
                address[] storage list = voters[roundId][songId];
                address voter = list[round.payoutVoter];
                uint256 amount = voteQuantity[roundId][songId][voter] * VOTE_PRICE;
                refunded[roundId][songId][voter] = true;
                ++round.payoutVoter;
                if (round.payoutVoter == list.length) { ++round.payoutCandidate; round.payoutVoter = 0; }
                _transfer(address(this), voter, amount);
                emit VoteRefunded(roundId, songId, voter, amount);
                ++processed;
            }
        }
        if (round.payoutCandidate == round.candidates.length) round.payoutsComplete = true;
        advancePayoutPointer();
    }

    function advancePayoutPointer() private {
        while (nextPayoutRound <= lastFinalizedRound && rounds[nextPayoutRound].payoutsComplete) ++nextPayoutRound;
    }

    // ---------------------------------------------------------------- views

    function getRound(uint256 roundId) external view returns (
        uint256[] memory candidates, uint256[] memory counts, uint256[] memory selected,
        bool finalized, bool payoutsComplete, uint256 startMs, uint256 endMs, uint256 votedCount
    ) {
        RoundInfo storage round = rounds[roundId];
        candidates = round.candidates;
        counts = new uint256[](candidates.length);
        for (uint256 i; i < candidates.length; ++i) counts[i] = voteCount[roundId][candidates[i]];
        return (candidates, counts, round.selected, round.finalized, round.payoutsComplete,
                round.startMs, round.endMs, round.votedCount);
    }

    /// @notice What the next round would be right now: `upNext` if nobody votes, `projected` with current votes.
    function getVotingStatus() external view returns (
        uint256 roundId, bool open, uint256 closesAtMs, uint256 startsAtMs,
        uint256[] memory upNext, uint256[] memory projected, uint256 projectedVoted
    ) {
        if (lastFinalizedRound == 0) return (0, false, 0, 0, new uint256[](0), new uint256[](0), 0);
        roundId = lastFinalizedRound + 1;
        closesAtMs = votingClosesAt();
        open = block.timestamp * 1000 < closesAtMs;
        startsAtMs = rounds[lastFinalizedRound].endMs;
        upNext = fillFromLine(new uint256[](0), rounds[lastFinalizedRound].selected);
        (projected, projectedVoted) = selection(roundId);
    }

    /// @notice Bounded chart reads; votes include direct and delegated votes exactly once.
    function getSongStats(uint256 roundId, uint256[] calldata ids) external view returns (
        uint256[] memory votes, uint256[] memory delegated, uint256[] memory listens,
        uint256[] memory registrations, uint256[] memory lastSelected
    ) {
        if (ids.length > 100) revert CapacityReached();
        votes = new uint256[](ids.length); delegated = new uint256[](ids.length);
        listens = new uint256[](ids.length); registrations = new uint256[](ids.length); lastSelected = new uint256[](ids.length);
        for (uint256 i; i < ids.length; ++i) {
            uint256 id = ids[i];
            if (id == 0 || id > songCount) revert InvalidSong();
            votes[i] = voteCount[roundId][id]; delegated[i] = delegatedVoteCount[roundId][id];
            listens[i] = paidListenCount[roundId][id]; registrations[i] = registeredAt[id]; lastSelected[i] = lastSelectedRound[id];
        }
    }

    /// @notice The track playing now. After a late keeper the next round is previewed from its frozen votes,
    /// so the music never waits for a transaction.
    function getBroadcast() external view returns (uint256 songId, uint256 startsAtMs, uint256 endsAtMs, uint256 roundId, bool voted) {
        uint256 last = lastFinalizedRound;
        if (last == 0) return (0, 0, 0, 0, false);
        uint256 nowMs = block.timestamp * 1000;
        for (uint256 r = last > 1 ? last - 1 : 1; r <= last; ++r) {
            RoundInfo storage round = rounds[r];
            if (nowMs >= round.startMs && nowMs < round.endMs) return trackAt(r, round.selected, round.votedCount, round.startMs, nowMs);
        }
        if (nowMs >= rounds[last].endMs) {
            (uint256[] memory preview, uint256 previewVoted) = selection(last + 1);
            uint256 previewEnd = rounds[last].endMs;
            for (uint256 i; i < preview.length; ++i) previewEnd += songs[preview[i]].durationMs;
            if (nowMs < previewEnd) return trackAt(last + 1, preview, previewVoted, rounds[last].endMs, nowMs);
            // No later round can have votes until this pending round is recorded. Moving its
            // tracks to the line's tail leaves a circular queue of default three-song rounds.
            return rotationAt(lineAfter(preview), last + 2, previewEnd, nowMs);
        }
        return (0, 0, 0, last, false);
    }

    /// @dev Preview exactly the line mutation that schedule() will record for the pending round.
    function lineAfter(uint256[] memory played) private view returns (uint256[] memory list) {
        list = new uint256[](songCount);
        uint256 count;
        for (uint256 id = lineHead; id != 0; id = lineNext[id]) {
            if (!contains(played, played.length, id)) list[count++] = id;
        }
        for (uint256 i; i < played.length; ++i) list[count++] = played[i];
    }

    /// @dev Skip whole library cycles arithmetically: view cost depends on the library, not
    /// on how many rounds the keeper missed. Round boundaries still fall every three tracks,
    /// including when the library size is not divisible by three.
    function rotationAt(uint256[] memory list, uint256 firstRound, uint256 cursor, uint256 nowMs)
        private view returns (uint256, uint256, uint256, uint256, bool)
    {
        uint256 skipped;
        {
            uint256 cycleMs;
            for (uint256 i; i < list.length; ++i) cycleMs += songs[list[i]].durationMs;
            uint256 cycles = (nowMs - cursor) / cycleMs;
            cursor += cycles * cycleMs;
            skipped = cycles * list.length;
        }
        for (uint256 i; i < list.length; ++i) {
            uint256 end = cursor + songs[list[i]].durationMs;
            if (nowMs < end) return (list[i], cursor, end, firstRound + (skipped + i) / SONGS_PER_ROUND, false);
            cursor = end;
        }
        revert InvalidSong(); // Positive durations guarantee a match within this cycle.
    }

    function trackAt(uint256 roundId, uint256[] memory list, uint256 votedCount, uint256 cursor, uint256 nowMs)
        private view returns (uint256, uint256, uint256, uint256, bool)
    {
        for (uint256 i; i < list.length; ++i) {
            uint256 end = cursor + songs[list[i]].durationMs;
            if (nowMs < end) return (list[i], cursor, end, roundId, i < votedCount);
            cursor = end;
        }
        // The supplied finite round does not cover this timestamp.
        return (0, 0, 0, roundId, false);
    }
}

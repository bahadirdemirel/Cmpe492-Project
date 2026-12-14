// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {JukeCoin} from "./JukeCoin.sol";

/// @notice Wallet-paid music registry, paid listening and deterministic voting.
/// No deposit account exists. Only unsettled votes are held in round escrow.
contract CommunityJukebox is JukeCoin {
    uint256 public constant UPLOAD_PRICE = 10 ** 16;
    uint256 public constant VOTE_PRICE = 10 ** 15;
    uint256 public constant MAX_CANDIDATES = 24;
    uint256 public constant MAX_VOTERS_PER_SONG = 64;
    uint256 public immutable windowSeconds;
    uint256 public immutable epoch;
    uint256 public songCount;
    uint256 public lastFinalizedRound;
    uint256 public nextPayoutRound = 1;

    struct SongInfo { string url; string title; string artist; uint32 durationMs; address uploader; }
    struct RoundInfo {
        uint256[] candidates;
        uint256[] selected;
        bool finalized;
        bool payoutsComplete;
        uint256 payoutCandidate;
        uint256 payoutVoter;
        uint256 usedDurationMs;
    }
    mapping(uint256 => SongInfo) private songs;
    mapping(uint256 => RoundInfo) private rounds;
    mapping(uint256 => mapping(uint256 => uint256)) public voteCount;
    mapping(uint256 => mapping(uint256 => mapping(address => uint256))) public voteQuantity;
    mapping(uint256 => mapping(uint256 => address[])) private voters;
    mapping(uint256 => mapping(uint256 => bool)) public isSelected;
    mapping(uint256 => mapping(uint256 => mapping(address => bool))) public refunded;
    mapping(address => mapping(bytes32 => bool)) public usedListenIds;
    struct Delegation { address delegate; uint256 votesPerRound; uint256 expiresAfterRound; }
    mapping(address => Delegation) public votingDelegations;
    mapping(uint256 => mapping(address => uint256)) public delegatedSpent;
    mapping(uint256 => mapping(uint256 => uint256)) public delegatedVoteCount;
    mapping(uint256 => mapping(uint256 => uint256)) public paidListenCount;
    mapping(uint256 => uint256) public registeredAt;
    mapping(uint256 => uint256) public lastSelectedRound;
    mapping(uint256 => string) public sunoSource;

    event SongRegistered(uint256 indexed songId, address indexed uploader);
    event SunoSongRegistered(uint256 indexed songId, address indexed uploader, string sourceUrl);
    event ListenPaid(address indexed listener, uint256 indexed songId, bytes32 indexed listenId, address uploader, uint256 amount);
    event VotesPurchased(uint256 indexed roundId, uint256 indexed songId, address indexed voter, uint256 quantity, uint256 amount);
    event RoundFinalized(uint256 indexed roundId, uint256[] selected, uint256 usedDurationMs);
    event VoteRefunded(uint256 indexed roundId, uint256 indexed songId, address indexed voter, uint256 amount);
    event CreatorPaid(uint256 indexed roundId, uint256 indexed songId, address indexed uploader, uint256 amount);
    event VotingDelegateSet(address indexed owner, address indexed delegate, uint256 votesPerRound, uint256 expiresAfterRound);
    event DelegatedVotesPurchased(uint256 indexed roundId, uint256 indexed songId, address indexed voter, address delegate, uint256 quantity, uint256 amount);
    error InvalidSong();
    error InvalidMetadata();
    error InvalidWindow();
    error VotingClosed();
    error InvalidVoteQuantity();
    error CapacityReached();
    error RoundNotReady();
    error InvalidListen();
    error InvalidDelegation();
    error DelegationLimitExceeded();

    constructor(uint256 intervalSeconds) {
        if (intervalSeconds < 30 || intervalSeconds > 1 days) revert InvalidWindow();
        windowSeconds = intervalSeconds;
        epoch = block.timestamp;
    }

    function registerSong(string calldata url, string calldata title, string calldata artist, uint32 durationMs) external returns (uint256 id) {
        return registerAudioSong(url, title, artist, durationMs);
    }

    function supportsSunoImport() external pure returns (bool) { return true; }

    /// @notice Keep Suno attribution and the playable audio URL together. Playback and voting
    /// use the audio URL, so the global broadcast can seek and synchronize normally.
    function registerSunoSong(string calldata sourceUrl, string calldata audioUrl, string calldata title, string calldata artist, uint32 durationMs) external returns (uint256 id) {
        bytes memory prefix = bytes("https://suno.com/song/");
        bytes calldata source = bytes(sourceUrl);
        if (source.length != prefix.length + 36) revert InvalidMetadata();
        for (uint256 i; i < prefix.length; ++i) if (source[i] != prefix[i]) revert InvalidMetadata();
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
        bytes calldata link = bytes(url);
        if (link.length < 9 || link.length > 2048 || bytes(title).length == 0 || bytes(title).length > 200
            || bytes(artist).length > 200 || durationMs < 500 || durationMs > 3_600_000
            || link[0] != 'h' || link[1] != 't' || link[2] != 't' || link[3] != 'p'
            || link[4] != 's' || link[5] != ':' || link[6] != '/' || link[7] != '/') revert InvalidMetadata();
        _burn(msg.sender, UPLOAD_PRICE);
        id = ++songCount;
        songs[id] = SongInfo(url, title, artist, durationMs, msg.sender);
        registeredAt[id] = block.timestamp;
        emit SongRegistered(id, msg.sender);
    }

    function getSong(uint256 id) external view returns (SongInfo memory) {
        if (id == 0 || id > songCount) revert InvalidSong();
        return songs[id];
    }

    /// @notice Every individual listen pays the uploader directly from the listener wallet.
    function listen(uint256 songId, bytes32 listenId) external {
        if (songId == 0 || songId > songCount) revert InvalidSong();
        if (listenId == bytes32(0) || usedListenIds[msg.sender][listenId]) revert InvalidListen();
        usedListenIds[msg.sender][listenId] = true;
        _transfer(msg.sender, songs[songId].uploader, PLAY_PRICE);
        ++paidListenCount[currentVotingRound()][songId];
        emit ListenPaid(msg.sender, songId, listenId, songs[songId].uploader, PLAY_PRICE);
    }

    /// @notice While slot N plays, votes buy places in slot N+1.
    function currentVotingRound() public view returns (uint256) {
        return (block.timestamp - epoch) / windowSeconds + 1;
    }

    function vote(uint256 roundId, uint256 songId, uint256 quantity) external {
        purchaseVotes(msg.sender, roundId, songId, quantity, false);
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
        if (roundId != currentVotingRound()) revert VotingClosed();
        Delegation storage mandate = votingDelegations[owner];
        if (mandate.delegate != msg.sender || roundId > mandate.expiresAfterRound) revert InvalidDelegation();
        if (quantity == 0 || quantity > 1000) revert InvalidVoteQuantity();
        if (delegatedSpent[roundId][owner] + quantity > mandate.votesPerRound) revert DelegationLimitExceeded();
        delegatedSpent[roundId][owner] += quantity;
        purchaseVotes(owner, roundId, songId, quantity, true);
        emit DelegatedVotesPurchased(roundId, songId, owner, msg.sender, quantity, quantity * VOTE_PRICE);
    }

    function purchaseVotes(address payer, uint256 roundId, uint256 songId, uint256 quantity, bool delegated) private {
        if (roundId != currentVotingRound()) revert VotingClosed();
        if (songId == 0 || songId > songCount || songs[songId].durationMs > windowSeconds * 1000) revert InvalidSong();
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

    function getRound(uint256 roundId) external view returns (
        uint256[] memory candidates, uint256[] memory counts, uint256[] memory selected,
        bool finalized, bool payoutsComplete, uint256 deadline, uint256 usedDurationMs
    ) {
        RoundInfo storage round = rounds[roundId];
        candidates = round.candidates;
        counts = new uint256[](candidates.length);
        for (uint256 i; i < candidates.length; ++i) counts[i] = voteCount[roundId][candidates[i]];
        return (candidates, counts, round.selected, round.finalized, round.payoutsComplete,
                epoch + roundId * windowSeconds, round.usedDurationMs);
    }

    /// @notice Anyone can finalize. Sorting and the time budget are enforced on-chain.
    function finalizeRound(uint256 roundId) external {
        if (roundId != lastFinalizedRound + 1 || block.timestamp < epoch + roundId * windowSeconds) revert RoundNotReady();
        RoundInfo storage round = rounds[roundId];
        uint256[] memory ordered = round.candidates;
        // Stable insertion sort: ties preserve the first paid vote's order.
        for (uint256 i = 1; i < ordered.length; ++i) {
            uint256 key = ordered[i];
            uint256 j = i;
            while (j > 0 && voteCount[roundId][ordered[j - 1]] < voteCount[roundId][key]) {
                ordered[j] = ordered[j - 1];
                --j;
            }
            ordered[j] = key;
        }
        uint256 budget = windowSeconds * 1000;
        for (uint256 i; i < ordered.length; ++i) {
            uint256 id = ordered[i];
            uint256 duration = songs[id].durationMs;
            if (round.usedDurationMs + duration <= budget) {
                round.selected.push(id);
                isSelected[roundId][id] = true;
                round.usedDurationMs += duration;
                lastSelectedRound[id] = roundId;
            }
        }
        round.finalized = true;
        if (round.candidates.length == 0) round.payoutsComplete = true;
        lastFinalizedRound = roundId;
        advancePayoutPointer();
        emit RoundFinalized(roundId, round.selected, round.usedDurationMs);
    }

    /// @notice Bounded permissionless batches automatically return rejected votes to wallets.
    /// No user deposit balance or server-held money exists. Multiple callers are safe.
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

    /// @notice Fixed slot boundaries; selected tracks never overflow their slot.
    function getBroadcast() external view returns (uint256 songId, uint256 startsAtMs, uint256 endsAtMs, uint256 slotId, bool voted) {
        if (songCount == 0) return (0, 0, 0, 0, false);
        uint256 timestampMs = block.timestamp * 1000;
        slotId = (block.timestamp - epoch) / windowSeconds;
        uint256 slotStart = (epoch + slotId * windowSeconds) * 1000;
        uint256 cursor = slotStart;
        RoundInfo storage round = rounds[slotId];
        if (slotId > 0 && round.finalized) {
            for (uint256 i; i < round.selected.length; ++i) {
                uint256 id = round.selected[i];
                uint256 end = cursor + songs[id].durationMs;
                if (timestampMs < end) return (id, cursor, end, slotId, true);
                cursor = end;
            }
        }
        // Fill unused time with library rotation; only filler may be cut at a slot boundary.
        uint256 total;
        for (uint256 id = 1; id <= songCount; ++id) total += songs[id].durationMs;
        uint256 elapsed = timestampMs - cursor;
        uint256 loops = elapsed / total;
        cursor += loops * total;
        for (uint256 id = 1; id <= songCount; ++id) {
            uint256 end = cursor + songs[id].durationMs;
            if (timestampMs < end) {
                uint256 slotEnd = slotStart + windowSeconds * 1000;
                return (id, cursor, end < slotEnd ? end : slotEnd, slotId, false);
            }
            cursor = end;
        }
        revert InvalidSong();
    }
}

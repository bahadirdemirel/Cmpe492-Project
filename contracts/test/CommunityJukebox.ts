import { expect } from 'chai';
import { network } from 'hardhat';

const { ethers, networkHelpers } = await network.create();
const juke = (value: string) => ethers.parseEther(value);
const ids = (values: number[]) => values.map(BigInt);

describe('CommunityJukebox three-song rounds', function () {
  async function setup() {
    const signers = await ethers.getSigners();
    const [creator, alice, bob, carol, dave] = signers;
    const box = await ethers.deployContract('CommunityJukebox', [(await ethers.getSigners())[17].address]);
    for (const signer of [creator, alice, bob, carol, dave]) await box.connect(signer).claimTokens();
    return { box, creator, alice, bob, carol, dave, signers, treasury: signers[17] };
  }
  /** Registers one song per duration (seconds); returns their ids. */
  async function addSongs(box: any, seconds: number[], uploader?: any) {
    const added: number[] = [];
    for (const length of seconds) {
      const n = Number(await box.songCount()) + 1;
      await (uploader ? box.connect(uploader) : box).registerSong(`https://audio.example/${n}.mp3`, `Song ${n}`, 'Creator', length * 1000);
      added.push(n);
    }
    return added;
  }
  async function started(seconds = [20, 20, 20, 20, 20, 20]) {
    const context = await setup();
    await addSongs(context.box, seconds);
    await context.box.startBroadcast();
    return context;
  }
  async function closeVoting(box: any) {
    await networkHelpers.time.increaseTo(Math.ceil(Number(await box.votingClosesAt()) / 1000));
  }
  async function line(box: any) { return (await box.getLine(100)).map(Number); }
  async function round(box: any, id: number) {
    const data = await box.getRound(id);
    return { candidates: data[0].map(Number), counts: data[1].map(Number), selected: data[2].map(Number), finalized: data[3],
      payoutsComplete: data[4], startMs: data[5], endMs: data[6], votedCount: Number(data[7]) };
  }

  it('rejects an empty treasury and transfers each registration fee without changing supply', async function () {
    const { box, creator, treasury } = await setup();
    await expect(ethers.deployContract('CommunityJukebox', [ethers.ZeroAddress])).to.be.revertedWithCustomError(box, 'InvalidTreasury');
    const supply = await box.totalSupply();
    await expect(box.registerSong('https://audio.example/one.mp3', 'One', '', 20000))
      .to.emit(box, 'SongRegistrationPaid').withArgs(1, creator.address, treasury.address, juke('10'));
    await box.registerSunoSong('https://suno.com/song/8ef28503-54d3-4d9d-bced-e3c4c3234017', 'https://audio.example/two.mp3', 'Two', '', 20000);
    expect(await box.balanceOf(treasury.address)).to.equal(juke('20'));
    expect(await box.balanceOf(creator.address)).to.equal(juke('980'));
    expect(await box.totalSupply()).to.equal(supply);
    await expect(box.connect(creator).transfer(ethers.ZeroAddress, 1)).to.be.revertedWithCustomError(box, 'ERC20InvalidReceiver');
  });

  it('charges 9 net JUKE when a user gives their own song a Golden Vote', async function () {
    const { box, creator, treasury } = await started();
    const before = await box.balanceOf(creator.address), fees = await box.balanceOf(treasury.address), supply = await box.totalSupply();
    await box.goldenVote(2, 4);
    expect(await box.balanceOf(creator.address)).to.equal(before - juke('9'));
    expect(await box.balanceOf(treasury.address)).to.equal(fees + juke('9'));
    expect(await box.totalSupply()).to.equal(supply);
  });

  it('puts the Golden Vote song first and splits 1 JUKE to the uploader and 9 to treasury without reducing supply', async function () {
    const { box, creator, alice, bob, carol, treasury } = await started();
    const [golden] = await addSongs(box, [20], carol);
    const supply = await box.totalSupply(), aliceBefore = await box.balanceOf(alice.address), carolBefore = await box.balanceOf(carol.address);
    const treasuryBefore = await box.balanceOf(treasury.address);
    // Normal votes would pick 4, 5, 6; the Golden Vote still takes the first place.
    await box.connect(bob).vote(2, 4, 3);
    await box.connect(bob).vote(2, 5, 2);
    await box.connect(bob).vote(2, 6, 1);
    await expect(box.connect(alice).goldenVote(2, golden)).to.emit(box, 'GoldenVotePurchased')
      .withArgs(2, golden, alice.address, carol.address, treasury.address, juke('10'), juke('1'), juke('9'));
    expect(await box.balanceOf(alice.address)).to.equal(aliceBefore - juke('10'));
    expect(await box.balanceOf(carol.address)).to.equal(carolBefore + juke('1'));
    expect(await box.totalSupply()).to.equal(supply);
    expect(await box.balanceOf(treasury.address)).to.equal(treasuryBefore + juke('9'));
    expect((await box.goldenVotes(2)).map(String)).to.deep.equal([alice.address, String(golden)]);
    const projected = await box.getVotingStatus();
    expect(projected[5].map(Number)).to.deep.equal([golden, 4, 5]);
    await expect(box.connect(creator).goldenVote(2, 5)).to.be.revertedWithCustomError(box, 'GoldenVoteTaken');
    await closeVoting(box);
    await box.finalizeRound(2);
    const fixed = await round(box, 2);
    expect([fixed.selected, fixed.votedCount]).to.deep.equal([[golden, 4, 5], 3]);
    // Song 6 dropped to 4th place: its vote is refunded as usual.
    await expect(box.processPayouts(2, 10)).to.emit(box, 'VoteRefunded').withArgs(2, 6, bob.address, juke('1'));
  });

  it('keeps normal votes on the golden song for its uploader and fills the rest by votes', async function () {
    const { box, alice, bob } = await started();
    await box.connect(bob).vote(2, 4, 1);
    await box.connect(bob).vote(2, 5, 5);
    await box.connect(alice).goldenVote(2, 5);
    // Songs 1-3 played in round 1, so the free third place comes from the line: song 6.
    expect((await box.getVotingStatus())[5].map(Number)).to.deep.equal([5, 4, 6]);
    await closeVoting(box);
    await box.finalizeRound(2);
    expect((await round(box, 2)).selected).to.deep.equal([5, 4, 6]);
    await expect(box.processPayouts(2, 10)).to.emit(box, 'CreatorPaid').withArgs(2, 5, (await box.getSong(5)).uploader, juke('5'));
  });

  it('makes a Golden Vote wallet skip one round, and follows the normal voting rules', async function () {
    const { box, alice, bob } = await started();
    await expect(box.connect(alice).goldenVote(2, 1)).to.be.revertedWithCustomError(box, 'SongUnavailable');
    await expect(box.connect(alice).goldenVote(3, 4)).to.be.revertedWithCustomError(box, 'VotingClosed');
    await expect(box.connect(alice).goldenVote(2, 99)).to.be.revertedWithCustomError(box, 'InvalidSong');
    await box.connect(alice).goldenVote(2, 4);
    await closeVoting(box);
    await expect(box.connect(bob).goldenVote(2, 5)).to.be.revertedWithCustomError(box, 'VotingClosed');
    await box.finalizeRound(2);
    // Round 2 played 4, 5, 6. Round 3: alice must wait, bob may buy it.
    await expect(box.connect(alice).goldenVote(3, 1)).to.be.revertedWithCustomError(box, 'GoldenVoteCooldown');
    await box.connect(bob).goldenVote(3, 1);
    await closeVoting(box);
    await box.finalizeRound(3);
    // Round 3 played 1, 2, 3. Round 4: alice is allowed again, bob is not.
    await expect(box.connect(bob).goldenVote(4, 4)).to.be.revertedWithCustomError(box, 'GoldenVoteCooldown');
    await expect(box.connect(alice).goldenVote(4, 4)).to.emit(box, 'GoldenVotePurchased');
    expect(await box.lastGoldenRound(alice.address)).to.equal(4n);
  });

  it('charges a Golden Vote only to a wallet holding 10 JUKE, with nothing changed on failure', async function () {
    const { box, signers } = await started();
    const poor = signers[9];
    await box.connect(poor).claimTokens();
    await box.connect(poor).transfer(signers[0].address, juke('995'));
    await expect(box.connect(poor).goldenVote(2, 4)).to.be.revertedWithCustomError(box, 'ERC20InsufficientBalance');
    expect((await box.goldenVotes(2))[0]).to.equal(ethers.ZeroAddress);
    expect(await box.lastGoldenRound(poor.address)).to.equal(0n);
  });

  it('buys a favorite draft atomically and preserves candidate order', async function () {
    const { box, alice } = await started();
    const before = await box.balanceOf(alice.address);
    await expect(box.connect(alice).voteBatch(2, [6, 4, 5], [2, 3, 1])).to.emit(box, 'BatchVotesPurchased')
      .withArgs(2, alice.address, ethers.ZeroAddress, [6, 4, 5], [2, 3, 1], juke('6'));
    expect(await box.balanceOf(alice.address)).to.equal(before - juke('6'));
    expect((await round(box, 2)).candidates).to.deep.equal([6, 4, 5]);
    expect((await round(box, 2)).counts).to.deep.equal([2, 3, 1]);
  });

  it('rolls back every draft vote and payment when any row is invalid', async function () {
    const { box, alice } = await started();
    const before = await box.balanceOf(alice.address);
    for (const [songs, quantities] of [[[4, 1], [1, 1]], [[4, 5], [1, 0]], [[4, 999], [1, 1]]]) {
      await expect(box.connect(alice).voteBatch(2, songs, quantities)).to.revert(ethers);
      expect(await box.balanceOf(alice.address)).to.equal(before);
      expect((await round(box, 2)).candidates).to.deep.equal([]);
    }
    for (const [songs, quantities] of [[[], []], [[4, 4], [1, 1]], [[4], []], [Array.from({ length: 25 }, (_, i) => i + 1), Array(25).fill(1)]]) {
      await expect(box.connect(alice).voteBatch(2, songs, quantities)).to.be.revertedWithCustomError(box, 'InvalidVoteBatch');
    }
  });

  it('applies the whole delegated draft to one cumulative cap without charging the delegate', async function () {
    const { box, alice, bob } = await started();
    await box.connect(alice).setVotingDelegate(bob.address, 4, 3);
    const ownerBefore = await box.balanceOf(alice.address), delegateBefore = await box.balanceOf(bob.address);
    await expect(box.connect(bob).voteBatchFor(alice.address, 2, [4, 5], [3, 2])).to.be.revertedWithCustomError(box, 'DelegationLimitExceeded');
    expect((await box.getDelegation(alice.address, 2))[3]).to.equal(0n);
    expect(await box.balanceOf(alice.address)).to.equal(ownerBefore);
    expect((await round(box, 2)).candidates).to.deep.equal([]);
    await box.connect(bob).voteBatchFor(alice.address, 2, [4, 5], [3, 1]);
    expect((await box.getDelegation(alice.address, 2))[3]).to.equal(4n);
    expect(await box.balanceOf(alice.address)).to.equal(ownerBefore - juke('4'));
    expect(await box.balanceOf(bob.address)).to.equal(delegateBefore);
  });

  it('runs the agreed demo scenario: fixed round 1, five spread votes, top 3, tie order and a refund', async function () {
    const { box, signers } = await setup();
    const demo = signers.slice(1, 6);
    await box.connect(demo[4]).claimTokens(); // setup() already funded demo[0..3]
    const lengths = [40, 45, 35, 30, 50, 25, 55, 20, 60, 40];
    for (let i = 0; i < lengths.length; i++) {
      await box.connect(demo[i % 5]).registerSong(`http://localhost:8000/api/demo-songs/JukeBoxDemo${i + 1}.wav`,
        `JukeBoxDemo${i + 1}`, `demo${(i % 5) + 1}`, lengths[i] * 1000);
    }
    await box.startBroadcast();
    const first = await round(box, 1);
    expect(first.selected).to.deep.equal([1, 2, 3]);
    expect(first.endMs - first.startMs).to.equal(120000n);
    expect(await line(box)).to.deep.equal([4, 5, 6, 7, 8, 9, 10, 1, 2, 3]);
    let status = await box.getVotingStatus();
    expect(status.roundId).to.equal(2n);
    expect(status.open).to.equal(true);
    expect(status.closesAtMs).to.equal(first.endMs - 15000n);
    expect(status.upNext).to.deep.equal(ids([4, 5, 6]));

    // demo1 → 7, demo3 → 9, demo5 → 7, demo2 → 8, demo4 → 10 (one vote each, in this order)
    for (const [user, song] of [[0, 7], [2, 9], [4, 7], [1, 8], [3, 10]]) await box.connect(demo[user]).vote(2, song, 1);
    await expect(box.connect(demo[0]).vote(2, 1, 1)).to.be.revertedWithCustomError(box, 'SongUnavailable');
    status = await box.getVotingStatus();
    expect(status.projected).to.deep.equal(ids([7, 9, 8]));
    expect(status.projectedVoted).to.equal(3n);

    await closeVoting(box);
    await expect(box.connect(demo[0]).vote(2, 5, 1)).to.be.revertedWithCustomError(box, 'VotingClosed');
    await box.finalizeRound(2);
    const second = await round(box, 2);
    expect(second.selected).to.deep.equal([7, 9, 8]);
    expect(second.votedCount).to.equal(3);
    expect(second.startMs).to.equal(first.endMs);
    expect(second.endMs - second.startMs).to.equal(135000n);
    // Defaults 4-6 were dropped but keep their place at the front; played songs moved to the end.
    expect(await line(box)).to.deep.equal([4, 5, 6, 10, 1, 2, 3, 7, 9, 8]);

    await box.processPayouts(2, 64);
    expect(await box.refunded(2, 10, demo[3].address)).to.equal(true);
    const expected = ['979', '981', '980', '981', '979'];
    for (let i = 0; i < 5; i++) expect(await box.balanceOf(demo[i].address)).to.equal(juke(expected[i]));
    expect(await box.balanceOf(await box.getAddress())).to.equal(0n);

    // Round 3: the songs of round 2 cannot be voted for; the line offers 4, 5, 6.
    status = await box.getVotingStatus();
    expect(status.roundId).to.equal(3n);
    expect(status.upNext).to.deep.equal(ids([4, 5, 6]));
    await expect(box.connect(demo[0]).vote(3, 7, 1)).to.be.revertedWithCustomError(box, 'SongUnavailable');
    await box.connect(demo[0]).vote(3, 1, 1);
  });

  it('registers URL metadata on-chain, charges the wallet and appends to the rotation line', async function () {
    const { box, creator } = await setup();
    const [id] = await addSongs(box, [240]);
    const data = await box.getSong(id);
    expect(data.url).to.equal('https://audio.example/1.mp3');
    expect(data.uploader).to.equal(creator.address);
    expect(data.durationMs).to.equal(240000n);
    expect(await box.balanceOf(creator.address)).to.equal(juke('990'));
    expect(await line(box)).to.deep.equal([1]);
    expect(box.interface.hasFunction('deposit')).to.equal(false);
  });

  it('accepts 15 s to 5 min tracks and local links only on the local chain without user-info', async function () {
    const { box } = await setup();
    for (const ms of [14999, 300001]) {
      await expect(box.registerSong('https://audio.example/a.mp3', 'bad', '', ms)).to.be.revertedWithCustomError(box, 'InvalidMetadata');
    }
    await box.registerSong('https://audio.example/a.mp3', 'shortest', '', 15000);
    await box.registerSong('https://audio.example/b.mp3', 'longest', '', 300000);
    await box.registerSong('http://localhost:8000/api/demo-songs/a.wav', 'local', '', 20000);
    await box.registerSong('http://127.0.0.1:8000/a.wav', 'loopback', '', 20000);
    for (const url of ['http://localhost:@evil.test/a.mp3', 'http://example.com/a.mp3', 'file:///secret', 'http://localhostevil.test/a']) {
      await expect(box.registerSong(url, 'bad', '', 20000)).to.be.revertedWithCustomError(box, 'InvalidMetadata');
    }
    await expect(box.registerSong('https://audio.example/a.mp3', '', '', 20000)).to.be.revertedWithCustomError(box, 'InvalidMetadata');
    expect(await box.songCount()).to.equal(4n);
  });

  it('starts once with six songs: round 1 is the front of the line and lasts as long as its tracks', async function () {
    const { box, alice } = await setup();
    await addSongs(box, [20, 30, 40, 20, 20]);
    await expect(box.startBroadcast()).to.be.revertedWithCustomError(box, 'RoundNotReady');
    await expect(box.connect(alice).vote(1, 1, 1)).to.be.revertedWithCustomError(box, 'VotingClosed');
    expect((await box.getBroadcast())[0]).to.equal(0n);
    await addSongs(box, [20]);
    await expect(box.startBroadcast()).to.emit(box, 'BroadcastStarted');
    await expect(box.startBroadcast()).to.be.revertedWithCustomError(box, 'RoundNotReady');
    const first = await round(box, 1);
    expect(first.selected).to.deep.equal([1, 2, 3]);
    expect(first.endMs - first.startMs).to.equal(90000n);
    expect(first.payoutsComplete).to.equal(true);
    expect(await box.votingClosesAt()).to.equal(first.endMs - 15000n);
    const broadcast = await box.getBroadcast();
    expect(broadcast[0]).to.equal(1n);
    expect(broadcast[3]).to.equal(1n);
    expect(broadcast[4]).to.equal(false);
  });

  it('pays each listen directly to the uploader and counts it', async function () {
    const { box, creator, alice } = await started();
    const before = await box.balanceOf(creator.address);
    const listenId = ethers.id('listen-1');
    await expect(box.connect(alice).listen(1, listenId)).to.emit(box, 'ListenPaid')
      .withArgs(alice.address, 1, listenId, creator.address, juke('1'));
    expect(await box.balanceOf(creator.address)).to.equal(before + juke('1'));
    expect((await box.getSongStats(2, [1]))[2]).to.deep.equal([1n]);
    await expect(box.connect(alice).listen(1, listenId)).to.be.revertedWithCustomError(box, 'InvalidListen');
  });

  it('registers a Suno source with its playable audio and rejects malformed provenance', async function () {
    const { box, creator } = await setup();
    const source = 'https://suno.com/song/8ef28503-54d3-4d9d-bced-e3c4c3234017';
    await expect(box.registerSunoSong(source, 'https://audio.example/suno.mp3', 'Suno song', 'Creator', 192000))
      .to.emit(box, 'SunoSongRegistered').withArgs(1, creator.address, source);
    expect(await box.sunoSource(1)).to.equal(source);
    expect((await box.getSong(1)).url).to.equal('https://audio.example/suno.mp3');
    for (const bad of ['https://suno.com/s/ENNq4omguiJ3QSGb', 'https://evil.test/song/8ef28503-54d3-4d9d-bced-e3c4c3234017',
      'https://suno.com/song/8ef28503-54d3-4d9d-bced-e3c4c323401X']) {
      await expect(box.registerSunoSong(bad, 'https://audio.example/x.mp3', 'Bad', '', 20000)).to.be.revertedWithCustomError(box, 'InvalidMetadata');
    }
    expect(await box.songCount()).to.equal(1n);
  });

  it('plays three defaults when nobody votes, and nothing needs refunding', async function () {
    const { box } = await started();
    await closeVoting(box);
    await box.finalizeRound(2);
    const second = await round(box, 2);
    expect(second.selected).to.deep.equal([4, 5, 6]);
    expect(second.votedCount).to.equal(0);
    expect(second.payoutsComplete).to.equal(true);
    expect(await box.nextPayoutRound()).to.equal(3n);
  });

  it('fills free places from the line; dropped defaults keep their place at the front', async function () {
    const { box, alice, bob } = await started([20, 20, 20, 20, 20, 20, 20, 20]);
    expect((await box.getVotingStatus()).upNext).to.deep.equal(ids([4, 5, 6]));
    await box.connect(alice).vote(2, 7, 2);
    await box.connect(bob).vote(2, 8, 1);
    await closeVoting(box);
    await box.finalizeRound(2);
    const second = await round(box, 2);
    expect(second.selected).to.deep.equal([7, 8, 4]);
    expect(second.votedCount).to.equal(2);
    expect(await line(box)).to.deep.equal([5, 6, 1, 2, 3, 7, 8, 4]);
    expect((await box.getVotingStatus()).upNext).to.deep.equal(ids([5, 6, 1]));
    expect((await box.getBroadcast())[4]).to.equal(false);
  });

  it('adds new uploads to the end of the line', async function () {
    const { box } = await started();
    await addSongs(box, [30]);
    expect(await line(box)).to.deep.equal([4, 5, 6, 1, 2, 3, 7]);
  });

  it('closes voting 15 seconds before the playing round ends and rejects early finalization', async function () {
    const { box, alice } = await started([20, 30, 40, 20, 20, 20]);
    await expect(box.finalizeRound(2)).to.be.revertedWithCustomError(box, 'RoundNotReady');
    expect(await box.canFinalize()).to.equal(false);
    await box.connect(alice).vote(2, 4, 1);
    await closeVoting(box);
    expect((await box.getVotingStatus()).open).to.equal(false);
    await expect(box.connect(alice).vote(2, 4, 1)).to.be.revertedWithCustomError(box, 'VotingClosed');
    await expect(box.finalizeRound(3)).to.be.revertedWithCustomError(box, 'RoundNotReady');
    await box.finalizeRound(2);
    expect(await box.currentVotingRound()).to.equal(3n);
    // Voting for round 3 opens immediately, while round 1 is still finishing.
    await box.connect(alice).vote(3, 1, 1);
    await expect(box.connect(alice).vote(3, 4, 1)).to.be.revertedWithCustomError(box, 'SongUnavailable');
  });

  it('allows repeated multi-vote purchases funded by the voter wallet', async function () {
    const { box, alice } = await started();
    await box.connect(alice).vote(2, 4, 3);
    await box.connect(alice).vote(2, 4, 2);
    expect(await box.voteCount(2, 4)).to.equal(5n);
    expect(await box.voteQuantity(2, 4, alice.address)).to.equal(5n);
    expect(await box.balanceOf(alice.address)).to.equal(juke('995'));
    await expect(box.connect(alice).vote(2, 4, 0)).to.be.revertedWithCustomError(box, 'InvalidVoteQuantity');
    await expect(box.connect(alice).vote(2, 4, 1001)).to.be.revertedWithCustomError(box, 'InvalidVoteQuantity');
    await expect(box.connect(alice).vote(1, 4, 1)).to.be.revertedWithCustomError(box, 'VotingClosed');
  });

  it('settles in bounded batches: winners pay uploaders, every 4th-place voter is refunded', async function () {
    const { box, creator, alice, bob, carol } = await started([20, 20, 20, 20, 20, 20, 20, 20, 20, 20]);
    await box.connect(alice).vote(2, 7, 3);
    await box.connect(bob).vote(2, 8, 2);
    await box.connect(carol).vote(2, 9, 2);
    await box.connect(alice).vote(2, 10, 1);
    await box.connect(bob).vote(2, 10, 1);
    const creatorBefore = await box.balanceOf(creator.address);
    await closeVoting(box);
    await box.finalizeRound(2);
    expect((await round(box, 2)).selected).to.deep.equal([7, 8, 9]);
    for (let i = 0; i < 5; i++) await box.processPayouts(2, 1);
    expect((await round(box, 2)).payoutsComplete).to.equal(true);
    expect(await box.balanceOf(creator.address)).to.equal(creatorBefore + juke('7'));
    expect(await box.balanceOf(alice.address)).to.equal(juke('997'));
    expect(await box.balanceOf(bob.address)).to.equal(juke('998'));
    expect(await box.refunded(2, 10, alice.address)).to.equal(true);
    expect(await box.refunded(2, 10, bob.address)).to.equal(true);
    expect(await box.balanceOf(await box.getAddress())).to.equal(0n);
    const balance = await box.balanceOf(alice.address);
    await box.processPayouts(2, 64);
    expect(await box.balanceOf(alice.address)).to.equal(balance);
  });

  it('keeps the music going when the keeper is late, then catches up without gaps', async function () {
    const { box, alice } = await started();
    await box.connect(alice).vote(2, 5, 1);
    const first = await round(box, 1);
    await networkHelpers.time.increaseTo(Number(first.endMs / 1000n) + 3);
    // Round 2 is not finalized yet, but its frozen votes already decide what plays.
    let broadcast = await box.getBroadcast();
    expect(broadcast[0]).to.equal(5n);
    expect(broadcast[3]).to.equal(2n);
    expect(broadcast[4]).to.equal(true);
    expect(broadcast[1]).to.equal(first.endMs);
    await box.finalizeRound(2);
    expect((await round(box, 2)).startMs).to.equal(first.endMs);
    expect((await box.getBroadcast())[0]).to.equal(5n);
    // Far behind: advance() fixes every due round back to back.
    await networkHelpers.time.increaseTo(Number(first.endMs / 1000n) + 400);
    await box.advance();
    const last = Number(await box.lastFinalizedRound());
    expect(last).to.be.greaterThan(3);
    for (let r = 2; r <= last; r++) expect((await round(box, r)).startMs).to.equal((await round(box, r - 1)).endMs);
    await expect(box.advance()).to.be.revertedWithCustomError(box, 'RoundNotReady');
  });

  it('lets any listen move a due round forward', async function () {
    const { box, alice } = await started();
    await closeVoting(box);
    await box.connect(alice).listen(1, ethers.id('nudge'));
    expect(await box.lastFinalizedRound()).to.equal(2n);
  });

  it('lets an authorized delegate spend only the owner vote budget, with no token allowance', async function () {
    const { box, creator, alice, bob } = await started();
    await box.connect(alice).setVotingDelegate(bob.address, 5, 3);
    const delegateBalance = await box.balanceOf(bob.address);
    await expect(box.connect(bob).voteFor(alice.address, 2, 4, 3)).to.emit(box, 'DelegatedVotesPurchased')
      .withArgs(2, 4, alice.address, bob.address, 3, juke('3'));
    await box.connect(alice).vote(2, 4, 2);
    expect(await box.balanceOf(alice.address)).to.equal(juke('995'));
    expect(await box.balanceOf(bob.address)).to.equal(delegateBalance);
    expect(await box.allowance(alice.address, bob.address)).to.equal(0n);
    expect(await box.voteCount(2, 4)).to.equal(5n);
    expect(await box.delegatedVoteCount(2, 4)).to.equal(3n);
    expect((await box.getDelegation(alice.address, 2))[4]).to.equal(2n);
    await expect(box.connect(bob).voteFor(alice.address, 2, 4, 3)).to.be.revertedWithCustomError(box, 'DelegationLimitExceeded');
    await expect(box.connect(creator).voteFor(alice.address, 2, 4, 1)).to.be.revertedWithCustomError(box, 'InvalidDelegation');
    await expect(box.connect(bob).voteFor(alice.address, 2, 1, 1)).to.be.revertedWithCustomError(box, 'SongUnavailable');
  });

  it('returns excluded delegated votes to the paying owner, never to the delegate', async function () {
    const { box, alice, bob, carol } = await started([20, 20, 20, 20, 20, 20, 20, 20]);
    await box.connect(carol).vote(2, 4, 5);
    await box.connect(carol).vote(2, 5, 5);
    await box.connect(carol).vote(2, 6, 5);
    await box.connect(alice).setVotingDelegate(bob.address, 5, 2);
    await box.connect(bob).voteFor(alice.address, 2, 7, 2);
    const balance = await box.balanceOf(bob.address);
    await closeVoting(box);
    await box.finalizeRound(2);
    await box.processPayouts(2, 64);
    expect(await box.balanceOf(alice.address)).to.equal(juke('1000'));
    expect(await box.balanceOf(bob.address)).to.equal(balance);
    expect(await box.refunded(2, 7, alice.address)).to.equal(true);
  });

  it('revokes immediately and keeps per-round caps across delegate changes and rounds', async function () {
    const { box, creator, alice, bob } = await started();
    await box.connect(alice).setVotingDelegate(bob.address, 3, 3);
    await box.connect(bob).voteFor(alice.address, 2, 4, 2);
    await box.connect(alice).setVotingDelegate(ethers.ZeroAddress, 0, 0);
    await expect(box.connect(bob).voteFor(alice.address, 2, 4, 1)).to.be.revertedWithCustomError(box, 'InvalidDelegation');
    await box.connect(alice).setVotingDelegate(creator.address, 3, 3);
    expect((await box.getDelegation(alice.address, 2))[4]).to.equal(1n);
    await expect(box.connect(creator).voteFor(alice.address, 2, 4, 2)).to.be.revertedWithCustomError(box, 'DelegationLimitExceeded');
    await closeVoting(box);
    await box.finalizeRound(2);
    // The next round has its own cap again.
    expect((await box.getDelegation(alice.address, 3))[4]).to.equal(3n);
    await box.connect(creator).voteFor(alice.address, 3, 1, 3);
    await closeVoting(box);
    await box.finalizeRound(3);
    await expect(box.connect(creator).voteFor(alice.address, 4, 2, 1)).to.be.revertedWithCustomError(box, 'InvalidDelegation');
  });

  it('rejects invalid mandates and rolls back the delegate budget when payment fails', async function () {
    const { box, alice, bob, signers } = await started();
    for (const args of [[alice.address, 1, 3], [bob.address, 0, 3], [bob.address, 1001, 3], [bob.address, 1, 146], [bob.address, 1, 1], [ethers.ZeroAddress, 1, 0]]) {
      await expect(box.connect(alice).setVotingDelegate(...args as [string, number, number])).to.be.revertedWithCustomError(box, 'InvalidDelegation');
    }
    const broke = signers[9];
    await box.connect(broke).setVotingDelegate(bob.address, 3, 2);
    await expect(box.connect(bob).voteFor(broke.address, 2, 4, 2)).to.be.revertedWithCustomError(box, 'ERC20InsufficientBalance');
    expect(await box.delegatedSpent(2, broke.address)).to.equal(0n);
    expect((await round(box, 2)).candidates).to.have.length(0);
  });

  it('keeps bounded per-round metrics without double-counting delegated votes', async function () {
    const { box, alice, bob } = await started();
    await box.connect(alice).setVotingDelegate(bob.address, 3, 2);
    await box.connect(alice).listen(4, ethers.id('stats-listen'));
    await box.connect(alice).vote(2, 4, 2);
    await box.connect(bob).voteFor(alice.address, 2, 4, 3);
    const stats = await box.getSongStats(2, [4]);
    expect(stats[0]).to.deep.equal([5n]); expect(stats[1]).to.deep.equal([3n]); expect(stats[2]).to.deep.equal([1n]);
    await closeVoting(box);
    await box.finalizeRound(2);
    expect((await box.getSongStats(2, [4]))[4]).to.deep.equal([2n]);
    await expect(box.getSongStats(2, Array(101).fill(4))).to.be.revertedWithCustomError(box, 'CapacityReached');
  });
});

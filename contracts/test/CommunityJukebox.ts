import { expect } from 'chai';
import { network } from 'hardhat';

const { ethers, networkHelpers } = await network.create();

describe('CommunityJukebox wallet payments and timed voting', function () {
  async function setup(window = 600) {
    const [creator, alice, bob, keeper] = await ethers.getSigners();
    const box = await ethers.deployContract('CommunityJukebox', [window]);
    for (const signer of [creator, alice, bob]) await box.connect(signer).claimTokens();
    return { box, creator, alice, bob, keeper };
  }
  async function song(box: any, duration = 240000, title = 'Song') {
    await box.registerSong(`https://audio.example/${title}.mp3`, title, 'Creator', duration);
    return Number(await box.songCount());
  }
  async function endRound(box: any, id = 1) {
    await networkHelpers.time.increaseTo(Number(await box.epoch()) + Number(await box.windowSeconds()) * id);
  }

  it('registers only URL metadata on-chain and charges the wallet directly', async function () {
    const { box, creator } = await setup();
    const id = await song(box);
    const data = await box.getSong(id);
    expect(data.url).to.equal('https://audio.example/Song.mp3');
    expect(data.uploader).to.equal(creator.address);
    expect(data.durationMs).to.equal(240000n);
    expect(await box.balanceOf(creator.address)).to.equal(ethers.parseEther('999.99'));
    expect(box.interface.hasFunction('deposit')).to.equal(false);
    expect(box.interface.hasFunction('platformBalance')).to.equal(false);
  });

  it('pays each individual listen directly to the uploader without burning coins', async function () {
    const { box, creator, alice } = await setup();
    const id = await song(box);
    const before = await box.balanceOf(creator.address);
    const supply = await box.totalSupply();
    const listenId = ethers.id('listen-1');
    await expect(box.connect(alice).listen(id, listenId)).to.emit(box, 'ListenPaid')
      .withArgs(alice.address, id, listenId, creator.address, ethers.parseEther('0.001'));
    expect(await box.balanceOf(creator.address)).to.equal(before + ethers.parseEther('0.001'));
    expect(await box.balanceOf(alice.address)).to.equal(ethers.parseEther('999.999'));
    expect(await box.totalSupply()).to.equal(supply);
    expect(await box.balanceOf(await box.getAddress())).to.equal(0n);
    await expect(box.connect(alice).listen(id, listenId)).to.be.revertedWithCustomError(box, 'InvalidListen');
  });

  it('registers a Suno source and playable audio in one wallet payment, then broadcasts it normally', async function () {
    const { box, creator, alice } = await setup();
    const source = 'https://suno.com/song/8ef28503-54d3-4d9d-bced-e3c4c3234017';
    const audio = 'https://audio.example/authorized-suno-export.mp3';
    await expect(box.registerSunoSong(source, audio, 'Suno song', 'Creator', 192000)).to.emit(box, 'SunoSongRegistered')
      .withArgs(1, creator.address, source);
    expect(await box.supportsSunoImport()).to.equal(true);
    expect(await box.sunoSource(1)).to.equal(source);
    expect((await box.getSong(1)).url).to.equal(audio);
    expect(await box.balanceOf(creator.address)).to.equal(ethers.parseEther('999.99'));
    const before = await box.balanceOf(creator.address);
    await box.connect(alice).listen(1, ethers.id('suno-listen'));
    expect(await box.balanceOf(creator.address)).to.equal(before + ethers.parseEther('0.001'));
    await box.connect(alice).vote(1, 1, 3);
    await endRound(box);
    await box.finalizeRound(1);
    expect((await box.getRound(1))[2]).to.deep.equal([1n]);
    expect((await box.getBroadcast())[0]).to.equal(1n);
    await box.processPayouts(1, 64);
    expect(await box.balanceOf(creator.address)).to.equal(before + ethers.parseEther('0.004'));
  });

  it('rejects malformed Suno provenance and rolls back failed registration without charging JUKE', async function () {
    const { box, creator } = await setup();
    for (const source of ['https://suno.com/s/ENNq4omguiJ3QSGb', 'https://evil.test/song/8ef28503-54d3-4d9d-bced-e3c4c3234017',
      'https://suno.com/song/8ef28503-54d3-4d9d-bced-e3c4c323401X', 'https://suno.com/song/8ef28503-54d3-4d9d-bced-e3c4c3234017?x=1']) {
      await expect(box.registerSunoSong(source, 'https://audio.example/song.mp3', 'Bad', '', 1000)).to.be.revertedWithCustomError(box, 'InvalidMetadata');
    }
    await expect(box.registerSunoSong('https://suno.com/song/8ef28503-54d3-4d9d-bced-e3c4c3234017', 'file:///song.mp3', 'Bad', '', 1000)).to.be.revertedWithCustomError(box, 'InvalidMetadata');
    expect(await box.balanceOf(creator.address)).to.equal(ethers.parseEther('1000'));
    expect(await box.songCount()).to.equal(0n);
  });

  it('allows repeated multi-vote purchases funded directly by the voter wallet', async function () {
    const { box, alice } = await setup();
    const id = await song(box);
    await box.connect(alice).vote(1, id, 3);
    await box.connect(alice).vote(1, id, 2);
    expect(await box.voteCount(1, id)).to.equal(5n);
    expect(await box.voteQuantity(1, id, alice.address)).to.equal(5n);
    expect(await box.balanceOf(alice.address)).to.equal(ethers.parseEther('999.995'));
    expect(await box.balanceOf(await box.getAddress())).to.equal(ethers.parseEther('0.005'));
  });

  it('fits complete tracks within 10 minutes, skips oversized ranks and refunds all losing voters', async function () {
    const { box, creator, alice, bob, keeper } = await setup();
    const a = await song(box, 240000, 'A');
    const b = await song(box, 420000, 'B');
    const c = await song(box, 300000, 'C');
    await box.connect(alice).vote(1, a, 5);
    await box.connect(alice).vote(1, b, 2);
    await box.connect(bob).vote(1, b, 2);
    await box.connect(bob).vote(1, c, 1);
    const creatorBefore = await box.balanceOf(creator.address);
    await endRound(box);
    await box.connect(keeper).finalizeRound(1);
    let round = await box.getRound(1);
    expect(round[2]).to.deep.equal([BigInt(a), BigInt(c)]);
    expect(round[6]).to.equal(540000n);
    // One transfer per call tests persisted cursors, including two separate refund recipients.
    for (let i = 0; i < 4; i++) await box.connect(keeper).processPayouts(1, 1);
    round = await box.getRound(1);
    expect(round[4]).to.equal(true);
    expect(await box.balanceOf(alice.address)).to.equal(ethers.parseEther('999.995'));
    expect(await box.balanceOf(bob.address)).to.equal(ethers.parseEther('999.999'));
    expect(await box.balanceOf(creator.address)).to.equal(creatorBefore + ethers.parseEther('0.006'));
    expect(await box.refunded(1, b, alice.address)).to.equal(true);
    expect(await box.refunded(1, b, bob.address)).to.equal(true);
    expect(await box.balanceOf(await box.getAddress())).to.equal(0n);
    const balance = await box.balanceOf(alice.address);
    await box.processPayouts(1, 64);
    expect(await box.balanceOf(alice.address)).to.equal(balance);
  });

  it('orders equal scores by the first paid vote, and never adds zero-vote songs', async function () {
    const { box, alice, bob } = await setup();
    const a = await song(box, 100000, 'A');
    const b = await song(box, 100000, 'B');
    await song(box, 100000, 'No-votes');
    await box.connect(alice).vote(1, b, 1);
    await box.connect(bob).vote(1, a, 1);
    await endRound(box);
    await box.finalizeRound(1);
    expect((await box.getRound(1))[2]).to.deep.equal([BigInt(b), BigInt(a)]);
  });

  it('enforces the voting deadline and opens the next round while selected music plays', async function () {
    const { box, alice } = await setup();
    const id = await song(box);
    await box.connect(alice).vote(1, id, 1);
    await expect(box.finalizeRound(1)).to.be.revertedWithCustomError(box, 'RoundNotReady');
    await endRound(box);
    await expect(box.connect(alice).vote(1, id, 1)).to.be.revertedWithCustomError(box, 'VotingClosed');
    await box.finalizeRound(1);
    const broadcast = await box.getBroadcast();
    expect(broadcast[0]).to.equal(BigInt(id));
    expect(broadcast[3]).to.equal(1n);
    expect(broadcast[4]).to.equal(true);
    const next = await song(box, 100000, 'Next');
    await box.connect(alice).vote(2, next, 2);
    expect(await box.voteCount(2, next)).to.equal(2n);
    expect((await box.getBroadcast())[3]).to.equal(1n);
  });

  it('keeps slot boundaries fixed and uses clipped library filler only for unused time', async function () {
    const { box, alice } = await setup();
    const id = await song(box, 240000);
    await box.connect(alice).vote(1, id, 1);
    await endRound(box);
    await box.finalizeRound(1);
    const epoch = Number(await box.epoch());
    await networkHelpers.time.increaseTo(epoch + 600 + 250);
    const filler = await box.getBroadcast();
    expect(filler[4]).to.equal(false);
    expect(filler[2]).to.be.lte(BigInt((epoch + 1200) * 1000));
    await networkHelpers.time.increaseTo(epoch + 1201);
    expect((await box.getBroadcast())[3]).to.equal(2n);
  });

  it('supports a one-hour interval without changing payment logic', async function () {
    const { box } = await setup(3600);
    expect(await box.windowSeconds()).to.equal(3600n);
    const epoch = Number(await box.epoch());
    await networkHelpers.time.increaseTo(epoch + 3599);
    expect(await box.currentVotingRound()).to.equal(1n);
    await networkHelpers.time.increaseTo(epoch + 3600);
    expect(await box.currentVotingRound()).to.equal(2n);
  });

  it('rejects bad URLs, invalid durations/votes and songs longer than the voting slot', async function () {
    const { box, alice } = await setup();
    await expect(box.registerSong('file:///secret', 'bad', '', 1000)).to.be.revertedWithCustomError(box, 'InvalidMetadata');
    await expect(box.registerSong('https://audio.example/a.mp3', '', '', 1000)).to.be.revertedWithCustomError(box, 'InvalidMetadata');
    const id = await song(box, 700000);
    await expect(box.connect(alice).vote(1, id, 1)).to.be.revertedWithCustomError(box, 'InvalidSong');
    const valid = await song(box, 1000, 'valid');
    await expect(box.connect(alice).vote(1, valid, 0)).to.be.revertedWithCustomError(box, 'InvalidVoteQuantity');
    await expect(box.connect(alice).vote(1, valid, 1001)).to.be.revertedWithCustomError(box, 'InvalidVoteQuantity');
  });

  it('handles empty rounds and permissionless settlement without stuck payout pointers', async function () {
    const { box } = await setup();
    await endRound(box);
    await box.finalizeRound(1);
    expect((await box.getRound(1))[4]).to.equal(true);
    expect(await box.nextPayoutRound()).to.equal(2n);
    await expect(box.finalizeRound(1)).to.be.revertedWithCustomError(box, 'RoundNotReady');
  });

  it('lets an authorized delegate spend only the owner vote budget, with no token allowance', async function () {
    const { box, creator, alice, bob } = await setup();
    const id = await song(box);
    await box.connect(alice).setVotingDelegate(bob.address, 5, 2);
    const delegateBalance = await box.balanceOf(bob.address);
    await expect(box.connect(bob).voteFor(alice.address, 1, id, 3)).to.emit(box, 'DelegatedVotesPurchased')
      .withArgs(1, id, alice.address, bob.address, 3, ethers.parseEther('0.003'));
    await box.connect(alice).vote(1, id, 2);
    expect(await box.balanceOf(alice.address)).to.equal(ethers.parseEther('999.995'));
    expect(await box.balanceOf(bob.address)).to.equal(delegateBalance);
    expect(await box.allowance(alice.address, bob.address)).to.equal(0n);
    expect(await box.voteCount(1, id)).to.equal(5n);
    expect(await box.voteQuantity(1, id, alice.address)).to.equal(5n);
    expect(await box.delegatedVoteCount(1, id)).to.equal(3n);
    expect((await box.getDelegation(alice.address, 1))[4]).to.equal(2n);
    await expect(box.connect(bob).voteFor(alice.address, 1, id, 3)).to.be.revertedWithCustomError(box, 'DelegationLimitExceeded');
    await expect(box.connect(creator).voteFor(alice.address, 1, id, 1)).to.be.revertedWithCustomError(box, 'InvalidDelegation');
    await expect(box.connect(bob).transferFrom(alice.address, bob.address, 1)).to.be.revertedWithCustomError(box, 'ERC20InsufficientAllowance');
  });

  it('returns excluded delegated votes to the paying owner, never to the delegate', async function () {
    const { box, creator, alice, bob } = await setup();
    const a = await song(box, 400000, 'A');
    const b = await song(box, 400000, 'B');
    await box.connect(alice).setVotingDelegate(bob.address, 5, 1);
    await box.connect(bob).voteFor(alice.address, 1, a, 3);
    await box.connect(bob).voteFor(alice.address, 1, b, 2);
    const balance = await box.balanceOf(bob.address), creatorBalance = await box.balanceOf(creator.address);
    await endRound(box);
    await box.finalizeRound(1);
    await box.processPayouts(1, 64);
    expect(await box.balanceOf(alice.address)).to.equal(ethers.parseEther('999.997'));
    expect(await box.balanceOf(bob.address)).to.equal(balance);
    expect(await box.balanceOf(creator.address)).to.equal(creatorBalance + ethers.parseEther('0.003'));
    expect(await box.refunded(1, b, alice.address)).to.equal(true);
    expect(await box.refunded(1, b, bob.address)).to.equal(false);
  });

  it('revokes immediately and preserves spent limits across delegate changes and reauthorization', async function () {
    const { box, creator, alice, bob } = await setup();
    const id = await song(box);
    await box.connect(alice).setVotingDelegate(bob.address, 3, 2);
    await box.connect(bob).voteFor(alice.address, 1, id, 2);
    await box.connect(alice).setVotingDelegate(ethers.ZeroAddress, 0, 0);
    await expect(box.connect(bob).voteFor(alice.address, 1, id, 1)).to.be.revertedWithCustomError(box, 'InvalidDelegation');
    await box.connect(alice).setVotingDelegate(creator.address, 3, 2);
    expect((await box.getDelegation(alice.address, 1))[4]).to.equal(1n);
    await expect(box.connect(creator).voteFor(alice.address, 1, id, 2)).to.be.revertedWithCustomError(box, 'DelegationLimitExceeded');
    await box.connect(creator).voteFor(alice.address, 1, id, 1);
    await endRound(box);
    // New round restores its independent cap, without needing to move or deposit tokens.
    expect((await box.getDelegation(alice.address, 2))[4]).to.equal(3n);
    await box.connect(creator).voteFor(alice.address, 2, id, 3);
    await endRound(box, 2);
    expect((await box.getDelegation(alice.address, 3))[4]).to.equal(0n);
    await expect(box.connect(creator).voteFor(alice.address, 3, id, 1)).to.be.revertedWithCustomError(box, 'InvalidDelegation');
  });

  it('rejects invalid mandates and rolls back delegate budget when payment fails', async function () {
    const { box, alice, bob, keeper } = await setup();
    const id = await song(box);
    for (const args of [[alice.address, 1, 1], [bob.address, 0, 1], [bob.address, 1001, 1], [bob.address, 1, 145], [ethers.ZeroAddress, 1, 0]]) {
      await expect(box.connect(alice).setVotingDelegate(...args as [string, number, number])).to.be.revertedWithCustomError(box, 'InvalidDelegation');
    }
    await box.connect(keeper).setVotingDelegate(bob.address, 3, 1);
    await expect(box.connect(bob).voteFor(keeper.address, 1, id, 2)).to.be.revertedWithCustomError(box, 'ERC20InsufficientBalance');
    expect(await box.delegatedSpent(1, keeper.address)).to.equal(0n);
    expect((await box.getRound(1))[0]).to.have.length(0);
  });

  it('accepts direct and delegated votes for the same song in consecutive playing slots', async function () {
    const { box, creator, alice, bob } = await setup();
    const id = await song(box);
    const creatorBefore = await box.balanceOf(creator.address);
    await box.connect(alice).setVotingDelegate(bob.address, 3, 3);
    await box.connect(alice).vote(1, id, 2);
    await endRound(box);
    await box.finalizeRound(1);
    await box.processPayouts(1, 64);
    expect((await box.getBroadcast())[0]).to.equal(BigInt(id));
    expect((await box.getBroadcast())[4]).to.equal(true);
    await box.connect(alice).vote(2, id, 1);
    await box.connect(bob).voteFor(alice.address, 2, id, 2);
    expect(await box.voteCount(2, id)).to.equal(3n);
    expect(await box.delegatedSpent(2, alice.address)).to.equal(2n);
    await endRound(box, 2);
    await box.finalizeRound(2);
    await box.processPayouts(2, 64);
    expect((await box.getRound(1))[2]).to.deep.equal([BigInt(id)]);
    expect((await box.getRound(2))[2]).to.deep.equal([BigInt(id)]);
    expect((await box.getBroadcast())[0]).to.equal(BigInt(id));
    expect((await box.getBroadcast())[3]).to.equal(2n);
    expect((await box.getBroadcast())[4]).to.equal(true);
    expect(await box.balanceOf(creator.address)).to.equal(creatorBefore + ethers.parseEther('0.005'));
    expect(await box.balanceOf(alice.address)).to.equal(ethers.parseEther('999.995'));
    expect(await box.balanceOf(await box.getAddress())).to.equal(0n);
  });

  it('keeps consecutive-round votes eligible when previous finalization is delayed', async function () {
    const { box, creator, alice, bob } = await setup();
    const id = await song(box);
    const creatorBefore = await box.balanceOf(creator.address);
    await box.connect(alice).vote(1, id, 2);
    await endRound(box);
    await box.connect(bob).vote(2, id, 3);
    await box.finalizeRound(1);
    await endRound(box, 2);
    await box.finalizeRound(2);
    expect((await box.getRound(1))[2]).to.deep.equal([BigInt(id)]);
    expect((await box.getRound(2))[2]).to.deep.equal([BigInt(id)]);
    await box.processPayouts(1, 64);
    await box.processPayouts(2, 64);
    expect(await box.balanceOf(bob.address)).to.equal(ethers.parseEther('999.997'));
    expect(await box.refunded(2, id, bob.address)).to.equal(false);
    expect(await box.balanceOf(creator.address)).to.equal(creatorBefore + ethers.parseEther('0.005'));
  });

  it('keeps bounded on-chain epoch metrics without double-counting delegated votes', async function () {
    const { box, alice, bob } = await setup();
    const id = await song(box);
    await box.connect(alice).setVotingDelegate(bob.address, 3, 1);
    await box.connect(alice).listen(id, ethers.id('stats-listen'));
    await box.connect(alice).vote(1, id, 2);
    await box.connect(bob).voteFor(alice.address, 1, id, 3);
    const stats = await box.getSongStats(1, [id]);
    expect(stats[0]).to.deep.equal([5n]); expect(stats[1]).to.deep.equal([3n]); expect(stats[2]).to.deep.equal([1n]);
    expect(stats[3][0]).to.be.gte(await box.epoch());
    await endRound(box);
    await box.connect(alice).listen(id, ethers.id('stats-next-listen'));
    expect((await box.getSongStats(1, [id]))[2]).to.deep.equal([1n]);
    expect((await box.getSongStats(2, [id]))[2]).to.deep.equal([1n]);
    await expect(box.getSongStats(1, Array(101).fill(id))).to.be.revertedWithCustomError(box, 'CapacityReached');
  });

  it('includes recently selected tracks in continuous library filler', async function () {
    const { box, alice } = await setup();
    const selected = await song(box, 100000, 'Selected');
    const filler = await song(box, 100000, 'Filler');
    await box.connect(alice).vote(1, selected, 1);
    await endRound(box);
    await box.finalizeRound(1);
    await networkHelpers.time.increaseTo(Number(await box.epoch()) + 710);
    let broadcast = await box.getBroadcast();
    expect(broadcast[0]).to.equal(BigInt(selected)); expect(broadcast[4]).to.equal(false);
    await networkHelpers.time.increaseTo(Number(await box.epoch()) + 815);
    broadcast = await box.getBroadcast();
    expect(broadcast[0]).to.equal(BigInt(filler)); expect(broadcast[4]).to.equal(false);
  });
});

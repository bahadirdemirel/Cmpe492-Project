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
    await box.connect(alice).vote(2, id, 2);
    expect(await box.voteCount(2, id)).to.equal(2n);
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
});

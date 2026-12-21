import { expect } from 'chai';
import { network } from 'hardhat';

const { ethers, networkHelpers } = await network.create();
const juke = ethers.parseEther;

describe('Broadcast continuity during keeper outages', function () {
  async function setup(durations = Array(8).fill(15000)) {
    const [creator, alice, bob] = await ethers.getSigners();
    const box = await ethers.deployContract('CommunityJukebox', [(await ethers.getSigners())[17].address]);
    for (const signer of [creator, alice, bob]) await box.connect(signer).claimTokens();
    for (let i = 0; i < durations.length; i++) {
      await box.registerSong(`https://audio.example/${i + 1}.mp3`, `Song ${i + 1}`, 'Creator', durations[i]);
    }
    await box.startBroadcast();
    return { box, creator, alice, bob };
  }

  it('keeps playing after both the last fixed round and its preview have ended', async function () {
    const { box } = await setup();
    const first = await box.getRound(1);
    await networkHelpers.time.increaseTo(Number(first[6] / 1000n) + 46);
    expect(Array.from(await box.getBroadcast())).to.deep.equal([
      7n, first[6] + 45000n, first[6] + 60000n, 3n, false,
    ]);
    expect(await box.lastFinalizedRound()).to.equal(1n);
  });

  it('keeps three-song round boundaries across library wraps without back-to-back repeats', async function () {
    const { box } = await setup();
    const first = await box.getRound(1);
    const schedule = [
      [90, 7, 3], [105, 8, 3], [120, 1, 3],
      [135, 2, 4], [150, 3, 4], [165, 4, 4],
      [180, 5, 5], [195, 6, 5], [210, 7, 5],
      [225, 8, 6], [240, 1, 6], [255, 2, 6],
    ];
    for (const [offset, id, roundId] of schedule) {
      const startMs = first[5] + BigInt(offset * 1000);
      await networkHelpers.time.increaseTo(Number(startMs / 1000n));
      expect(Array.from(await box.getBroadcast())).to.deep.equal([BigInt(id), startMs, startMs + 15000n, BigInt(roundId), false]);
    }
  });

  for (const count of [6, 7, 8, 10]) {
    it(`matches actual finalized history with ${count} variable-length songs after many missed rounds`, async function () {
      const { box, alice } = await setup(Array.from({ length: count }, (_, i) => 15000 + i * 1237));
      await box.connect(alice).vote(2, 4, 1);
      await box.connect(alice).vote(2, 6, 2);
      const first = await box.getRound(1);
      await networkHelpers.time.increaseTo(Math.ceil(Number(first[6]) / 1000) + 600);
      expect((await box.getBroadcast())[0]).not.to.equal(0n);
      expect(await box.lastFinalizedRound()).to.equal(1n);
      expect(await box.balanceOf(await box.getAddress())).to.equal(juke('3'));
      const stalled = await networkHelpers.takeSnapshot();

      for (let i = 0; await box.canFinalize(); i++) {
        expect(i).to.be.lessThan(10);
        await box.advance();
      }
      const recorded = Array.from(await box.getBroadcast());
      const timestamp = await networkHelpers.time.latest();
      const last = Number(await box.lastFinalizedRound());
      for (let id = 2; id <= last; id++) {
        const previous = await box.getRound(id - 1);
        const current = await box.getRound(id);
        expect(current[5]).to.equal(previous[6]);
        expect(current[2]).to.have.length(3);
        expect(new Set(current[2]).size).to.equal(3);
        expect(current[2].some(song => previous[2].includes(song))).to.equal(false);
      }

      // Compare the read-only outage prediction with real settlement at exactly the same time.
      await stalled.restore();
      await networkHelpers.time.increaseTo(timestamp);
      expect(Array.from(await box.getBroadcast())).to.deep.equal(recorded);
      expect(await box.lastFinalizedRound()).to.equal(1n);
      expect(await box.balanceOf(await box.getAddress())).to.equal(juke('3'));
    });
  }

  it('skips years of elapsed rotations without work proportional to the outage length', async function () {
    const { box } = await setup(Array(7).fill(20000));
    const first = await box.getRound(1);
    await networkHelpers.time.increaseTo(Number(first[6] / 1000n) + 61);
    const near = Array.from(await box.getBroadcast());
    const nearGas = await box.getBroadcast.estimateGas();
    const cycles = 3000000n;
    const deltaMs = cycles * 7n * 20000n;
    await networkHelpers.time.increase(Number(deltaMs / 1000n));
    const far = Array.from(await box.getBroadcast());
    expect(far).to.deep.equal([near[0], near[1] + deltaMs, near[2] + deltaMs, near[3] + cycles * 7n / 3n, false]);
    expect(await box.getBroadcast.estimateGas()).to.be.lessThan(nearGas + 5000n);
    expect(await box.lastFinalizedRound()).to.equal(1n);
  });

  it('keeps playback stable through partial catch-up and settles old votes exactly once', async function () {
    const { box, creator, alice, bob } = await setup(Array(10).fill(20000));
    const creatorBefore = await box.balanceOf(creator.address);
    const aliceBefore = await box.balanceOf(alice.address);
    const bobBefore = await box.balanceOf(bob.address);
    await box.connect(alice).vote(2, 7, 3);
    await box.connect(alice).vote(2, 8, 2);
    await box.connect(alice).vote(2, 9, 2);
    await box.connect(alice).setVotingDelegate(bob.address, 1, 2);
    await box.connect(bob).voteFor(alice.address, 2, 10, 1);
    const first = await box.getRound(1);
    await networkHelpers.time.increaseTo(Number(first[6] / 1000n) + 613);
    const predicted = Array.from(await box.getBroadcast());
    expect(predicted[0]).not.to.equal(0n);
    expect(predicted[4]).to.equal(false);

    await box.advance();
    expect(await box.canFinalize()).to.equal(true);
    expect(Array.from(await box.getBroadcast())).to.deep.equal(predicted);
    expect((await box.getRound(2))[2]).to.deep.equal([7n, 8n, 9n]);
    expect(await box.balanceOf(await box.getAddress())).to.equal(juke('8'));
    await box.processPayouts(2, 64);
    await box.processPayouts(2, 64);
    expect(await box.balanceOf(creator.address)).to.equal(creatorBefore + juke('7'));
    expect(await box.balanceOf(alice.address)).to.equal(aliceBefore - juke('7'));
    expect(await box.balanceOf(bob.address)).to.equal(bobBefore);
    expect(await box.refunded(2, 10, alice.address)).to.equal(true);
    expect(await box.refunded(2, 10, bob.address)).to.equal(false);
    expect(await box.balanceOf(await box.getAddress())).to.equal(0n);
    await box.advance();
    expect(await box.canFinalize()).to.equal(false);
    expect(Array.from(await box.getBroadcast())).to.deep.equal(predicted);
  });
});

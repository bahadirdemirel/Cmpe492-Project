import { expect } from 'chai';
import { network } from 'hardhat';
const { ethers, networkHelpers } = await network.create();
const juke = ethers.parseEther;
const defaultRules = [juke('1'), 100, 3, true, false];
const list = Array.from({ length: 10 }, (_, i) => i + 1);

describe('LocalJukebox', function () {
  async function setup(rules = defaultRules, playlist = list) {
    const signers = await ethers.getSigners();
    const [owner, alice, bob] = signers;
    const token = await ethers.deployContract('CommunityJukebox', [signers[17].address]);
    for (const signer of [owner, alice, bob]) await token.connect(signer).claimTokens();
    for (const id of list) await token.registerSong(`https://audio.example/${id}`, `Song ${id}`, 'Owner', 20000);
    const local = await ethers.deployContract('LocalJukebox', [await token.getAddress(), signers[17].address, signers[18].address]);
    await token.approve(await local.getAddress(), juke('100'));
    const request = ethers.id('room creation');
    await local.createRoom(request, playlist, rules);
    return { local, token, owner, alice, bob, treasury: signers[17], admission: signers[18], request };
  }
  async function permit(context: any, member: any, roomId = 1, changes: any = {}) {
    const { local, admission } = context;
    const expiresAt = (await networkHelpers.time.latest()) + 300;
    const nonce = await local.joinNonces(roomId, member.address);
    const values = { roomId, member: member.address, expiresAt, nonce, epoch: await local.epoch(), ...changes };
    const signature = await admission.signTypedData({ name: 'RadioJukeLocal', version: '1', chainId: (await ethers.provider.getNetwork()).chainId,
      verifyingContract: await local.getAddress() }, { JoinRoom: [
        { name: 'roomId', type: 'uint256' }, { name: 'member', type: 'address' }, { name: 'expiresAt', type: 'uint256' },
        { name: 'nonce', type: 'uint256' }, { name: 'epoch', type: 'uint256' },
      ] }, values);
    return { ...values, signature };
  }
  async function join(context: any, member: any, roomId = 1) {
    const signed = await permit(context, member, roomId);
    await context.local.connect(member).joinRoom(roomId, signed.expiresAt, signed.nonce, signed.signature);
  }
  async function cutoff(local: any) {
    const voting = await local.getVoting(1);
    await networkHelpers.time.increaseTo(Math.ceil(Number(voting.closesAtMs) / 1000));
  }

  it('preserves round caps and cancelled-vote refunds when a member leaves and rejoins', async function () {
    const context = await setup([juke('1'), 3, 3, true, false]);
    const { local, token, alice } = context;
    await local.startRoom(1); await join(context, alice);
    await token.connect(alice).approve(await local.getAddress(), juke('1000'));
    await local.connect(alice).vote(1, 1, 2, 7, 2);
    await local.connect(alice).leaveRoom(1);
    expect((await local.getMember(1, alice.address)).active).to.equal(false);
    await expect(local.connect(alice).vote(1, 1, 2, 8, 1)).to.be.revertedWithCustomError(local, 'MemberOnly');
    await join(context, alice);
    await expect(local.connect(alice).vote(1, 1, 2, 8, 2)).to.be.revertedWithCustomError(local, 'VoteLimit');
    expect((await local.getRound(1, 1, 2, alice.address)).spent).to.equal(2n);
    await local.connect(alice).leaveRoom(1); await local.pauseRoom(1);
    await local.processPayouts(1, 1, 2, 64);
    expect(await token.balanceOf(alice.address)).to.equal(juke('1000'));
  });

  it('blocks removed members and old admissions until the owner explicitly allows a fresh join', async function () {
    const context = await setup(); const { local, alice, bob, owner } = context;
    const stale = await permit(context, alice);
    await expect(local.connect(bob).removeMember(1, alice.address)).to.be.revertedWithCustomError(local, 'OwnerOnly');
    await expect(local.removeMember(1, owner.address)).to.be.revertedWithCustomError(local, 'InvalidMember');
    await local.removeMember(1, alice.address);
    await expect(local.connect(alice).joinRoom(1, stale.expiresAt, stale.nonce, stale.signature)).to.revert(ethers);
    await local.allowMember(1, alice.address);
    expect((await local.getMember(1, alice.address)).active).to.equal(false);
    await expect(local.connect(alice).joinRoom(1, stale.expiresAt, stale.nonce, stale.signature)).to.revert(ethers);
    await join(context, alice);
    expect((await local.getMember(1, alice.address)).active).to.equal(true);
  });

  it('refunds a removed member while preserving other members and selected votes', async function () {
    const context = await setup(); const { local, token, alice } = context;
    await local.startRoom(1); await join(context, alice);
    await token.connect(alice).approve(await local.getAddress(), juke('1000'));
    await local.connect(alice).vote(1, 1, 2, 7, 2);
    await local.removeMember(1, alice.address);
    expect((await local.getRound(1, 1, 2, alice.address)).spent).to.equal(2n);
    await local.pauseRoom(1); await local.processPayouts(1, 1, 2, 64);
    expect(await token.balanceOf(alice.address)).to.equal(juke('1000'));
  });

  it('charges exactly 100 JUKE directly to the treasury once and creates an owner member', async function () {
    const { local, token, owner, treasury, request } = await setup();
    expect(await local.CREATION_PRICE()).to.equal(juke('100'));
    expect(await token.totalSupply()).to.equal(juke('3000'));
    expect(await token.balanceOf(treasury.address)).to.equal(juke('200')); // 100 from registrations, 100 from the room.
    expect(await token.balanceOf(await local.getAddress())).to.equal(0n);
    expect(await local.members(1, owner.address)).to.equal(true);
    expect(await local.roomForRequest(owner.address, request)).to.equal(1n);
    await expect(local.createRoom(request, list, defaultRules)).to.be.revertedWithCustomError(local, 'InvalidConfiguration');
    expect(await local.roomCount()).to.equal(1n);
    expect(await token.balanceOf(treasury.address)).to.equal(juke('200'));
  });

  it('does not create a room if the wallet has not approved its exact fee', async function () {
    const { local, token, treasury } = await setup();
    await expect(local.createRoom(ethers.id('unpaid'), list, defaultRules)).to.be.revertedWithCustomError(token, 'ERC20InsufficientAllowance');
    expect(await local.roomCount()).to.equal(1n);
    expect(await token.balanceOf(treasury.address)).to.equal(juke('200'));
  });

  it('validates playlist size, uniqueness, song duration and room rules', async function () {
    const { local, token } = await setup();
    for (const [playlist, rules] of [
      [[1, 2, 3], defaultRules], [[1, 2, 3, 4, 5, 5], defaultRules], [list, [0, 0, 3, true, false]],
      [list, [0, 1, 6, true, false]], [list, [juke('0.0001'), 10, 3, true, false]],
    ] as any[]) await expect(local.configureRoom(1, playlist, rules)).to.be.revertedWithCustomError(local, 'InvalidConfiguration');
    await expect(local.configureRoom(1, [1, 2, 3, 4, 5, 99], defaultRules)).to.be.revertedWithCustomError(token, 'InvalidSong');
  });

  it('accepts a wallet-bound, room-bound admission once and rejects altered or expired vouchers', async function () {
    const context = await setup();
    const { local, alice, bob } = context;
    const signed = await permit(context, alice);
    await expect(local.connect(bob).joinRoom(1, signed.expiresAt, signed.nonce, signed.signature)).to.be.revertedWithCustomError(local, 'InvalidAdmission');
    const expired = await permit(context, alice, 1, { expiresAt: (await networkHelpers.time.latest()) - 1 });
    await expect(local.connect(alice).joinRoom(1, expired.expiresAt, expired.nonce, expired.signature)).to.be.revertedWithCustomError(local, 'InvalidAdmission');
    const stale = await permit(context, alice, 1, { epoch: 1 });
    await expect(local.connect(alice).joinRoom(1, stale.expiresAt, stale.nonce, stale.signature)).to.be.revertedWithCustomError(local, 'InvalidAdmission');
    await local.connect(alice).joinRoom(1, signed.expiresAt, signed.nonce, signed.signature);
    expect(await local.members(1, alice.address)).to.equal(true);
    await expect(local.connect(alice).joinRoom(1, signed.expiresAt, signed.nonce, signed.signature)).to.be.revertedWithCustomError(local, 'InvalidAdmission');
  });

  it('allows only the owner to start, pause, configure and close a room', async function () {
    const { local, alice } = await setup();
    for (const method of ['startRoom', 'pauseRoom', 'closeRoom']) await expect(local.connect(alice)[method](1)).to.be.revertedWithCustomError(local, 'OwnerOnly');
    await expect(local.connect(alice).configureRoom(1, list, defaultRules)).to.be.revertedWithCustomError(local, 'OwnerOnly');
    await local.startRoom(1);
    await expect(local.configureRoom(1, list, defaultRules)).to.be.revertedWithCustomError(local, 'RoomRunning');
  });

  it('keeps local rooms, member rights and global votes independent', async function () {
    const context = await setup(); const { local, token, alice } = context;
    await token.approve(await local.getAddress(), juke('100'));
    await local.createRoom(ethers.id('second'), list.slice().reverse(), defaultRules);
    await local.startRoom(1); await local.startRoom(2); await token.startBroadcast();
    await join(context, alice);
    await token.connect(alice).approve(await local.getAddress(), juke('3'));
    await local.connect(alice).vote(1, 1, 2, 4, 3);
    await token.connect(alice).vote(2, 4, 7);
    expect(await token.voteCount(2, 4)).to.equal(7n);
    expect((await local.getRound(1, 1, 2, alice.address)).counts).to.deep.equal([3n]);
    expect((await local.getRound(2, 1, 2, alice.address)).counts).to.deep.equal([]);
    await expect(local.connect(alice).vote(2, 1, 2, 4, 1)).to.be.revertedWithCustomError(local, 'MemberOnly');
  });

  it('selects the top three, pays uploaders, refunds the fourth and cannot pay twice', async function () {
    const context = await setup(); const { local, token, alice, owner } = context;
    await local.startRoom(1); await join(context, alice);
    await token.connect(alice).approve(await local.getAddress(), juke('25'));
    const before = await token.balanceOf(owner.address);
    for (const [song, quantity] of [[7, 10], [8, 7], [9, 5], [10, 3]]) await local.connect(alice).vote(1, 1, 2, song, quantity);
    await cutoff(local); await local.advance(1);
    expect((await local.getRound(1, 1, 2, alice.address)).selected).to.deep.equal([7n, 8n, 9n]);
    for (let i = 0; i < 4; i++) await local.processPayouts(1, 1, 2, 1);
    expect((await local.getRound(1, 1, 2, alice.address)).paid).to.equal(true);
    expect(await token.balanceOf(owner.address)).to.equal(before + juke('22'));
    expect(await token.balanceOf(alice.address)).to.equal(juke('978'));
    expect(await token.balanceOf(await local.getAddress())).to.equal(0n);
    await local.processPayouts(1, 1, 2, 64);
    expect(await token.balanceOf(owner.address)).to.equal(before + juke('22'));
  });

  it('enforces cumulative member caps, membership and the room playlist before taking money', async function () {
    const context = await setup([juke('1'), 3, 3, true, false], list.slice(0, 6));
    const { local, token, alice, bob } = context;
    await local.startRoom(1); await join(context, alice);
    await token.connect(alice).approve(await local.getAddress(), juke('1000'));
    await expect(local.connect(bob).vote(1, 1, 2, 4, 1)).to.be.revertedWithCustomError(local, 'MemberOnly');
    await expect(local.connect(alice).vote(1, 1, 2, 7, 1)).to.be.revertedWithCustomError(local, 'InvalidSong');
    await expect(local.connect(alice).vote(1, 1, 2, 1, 1)).to.be.revertedWithCustomError(local, 'InvalidSong');
    await local.connect(alice).vote(1, 1, 2, 4, 2);
    await expect(local.connect(alice).vote(1, 1, 2, 5, 2)).to.be.revertedWithCustomError(local, 'VoteLimit');
    expect(await token.balanceOf(alice.address)).to.equal(juke('998'));
  });

  it('supports free votes and explicitly allowed consecutive repeats', async function () {
    const context = await setup([0, 3, 3, true, true], [1, 2, 3]);
    const { local, token, alice } = context;
    await local.startRoom(1); await join(context, alice);
    await local.connect(alice).vote(1, 1, 2, 1, 2);
    expect(await token.balanceOf(alice.address)).to.equal(juke('1000'));
    await cutoff(local); await local.advance(1); await local.processPayouts(1, 1, 2, 64);
    expect((await local.getRound(1, 1, 2, alice.address)).selected).to.deep.equal([1n, 2n, 3n]);
    expect((await local.getRound(1, 1, 2, alice.address)).paid).to.equal(true);
  });

  it('plays only the owner playlist when voting is disabled', async function () {
    const { local, owner } = await setup([0, 10, 2, false, false], [6, 4, 2, 1]);
    await local.startRoom(1);
    expect((await local.getRound(1, 1, 1, owner.address)).selected).to.deep.equal([6n, 4n]);
    await expect(local.vote(1, 1, 2, 2, 1)).to.be.revertedWithCustomError(local, 'VotingClosed');
    await cutoff(local); await local.advance(1);
    expect((await local.getRound(1, 1, 2, owner.address)).selected).to.deep.equal([2n, 1n]);
  });

  it('refunds pending votes on pause under the old rules after a reconfiguration and restart', async function () {
    const context = await setup(); const { local, token, alice } = context;
    await local.startRoom(1); await join(context, alice);
    await token.connect(alice).approve(await local.getAddress(), juke('5'));
    await local.connect(alice).vote(1, 1, 2, 4, 5);
    await local.pauseRoom(1);
    expect((await local.getBroadcast(1)).songId).to.equal(0n);
    expect((await local.getRound(1, 1, 2, alice.address)).cancelled).to.equal(true);
    await local.configureRoom(1, list.slice().reverse(), [juke('5'), 1, 2, true, false]);
    await local.startRoom(1);
    expect((await local.getRoom(1)).session).to.equal(2n);
    await expect(local.connect(alice).vote(1, 1, 2, 4, 1)).to.be.revertedWithCustomError(local, 'VotingClosed');
    expect((await local.nextPayment(1)).generation).to.equal(1n);
    await local.processPayouts(1, 1, 2, 64);
    expect(await token.balanceOf(alice.address)).to.equal(juke('1000'));
    expect((await local.nextPayment(1)).roundId).to.equal(0n);
    expect((await local.getSession(1, 2)).rules.votePrice).to.equal(juke('5'));
  });

  it('resumes into a new session without charging another room creation fee', async function () {
    const { local, token, treasury } = await setup();
    await local.startRoom(1); await local.pauseRoom(1); await local.startRoom(1);
    expect((await local.getRoom(1)).session).to.equal(2n);
    expect(await token.balanceOf(treasury.address)).to.equal(juke('200'));
  });

  it('closes permanently while leaving pending refunds permissionlessly payable', async function () {
    const context = await setup(); const { local, token, alice } = context;
    await local.startRoom(1); await join(context, alice);
    await token.connect(alice).approve(await local.getAddress(), juke('2'));
    await local.connect(alice).vote(1, 1, 2, 4, 2);
    await local.closeRoom(1);
    await expect(local.startRoom(1)).to.be.revertedWithCustomError(local, 'RoomIsClosed');
    await expect(local.connect(alice).vote(1, 1, 2, 4, 1)).to.be.revertedWithCustomError(local, 'RoomIsClosed');
    await local.connect(alice).processPayouts(1, 1, 2, 64);
    expect(await token.balanceOf(alice.address)).to.equal(juke('1000'));
  });

  for (const tracks of [2, 3, 5]) it(`keeps ${tracks}-track local rounds playing through a long keeper outage and agrees with catch-up`, async function () {
    const context = await setup([juke('1'), 100, tracks, true, false]);
    const { local, owner } = context;
    await local.startRoom(1);
    await networkHelpers.time.increase(1200);
    expect((await local.getBroadcast(1)).songId).not.to.equal(0n);
    const stopped = await networkHelpers.takeSnapshot();
    for (let i = 0; await local.canAdvance(1); i++) {
      expect(i).to.be.lessThan(10); await local.advance(1);
    }
    const expected = Array.from(await local.getBroadcast(1));
    const timestamp = await networkHelpers.time.latest();
    const last = Number((await local.getSession(1, 1)).lastFinalized);
    for (let id = 2; id <= last; id++) {
      const before = await local.getRound(1, 1, id - 1, owner.address), after = await local.getRound(1, 1, id, owner.address);
      expect(after.selected.length).to.equal(tracks);
      expect(after.selected.some(song => before.selected.includes(song))).to.equal(false);
      expect(after.startMs).to.equal(before.endMs);
    }
    await stopped.restore(); await networkHelpers.time.increaseTo(timestamp);
    expect(Array.from(await local.getBroadcast(1))).to.deep.equal(expected);
  });
});

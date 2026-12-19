import { useCallback, useEffect, useState } from 'react'

export function RoomMembers({ room, closed, canPay, busy, request, transact, run }) {
  const [page, setPage] = useState(1), [data, setData] = useState(null), [error, setError] = useState('')
  const refresh = useCallback(async () => {
    try { setData(await request(`/local/rooms/${room.id}/members/?page=${page}`)); setError('') }
    catch (problem) { setError(problem.message) }
  }, [room.id, page, request])
  useEffect(() => { const timer = setTimeout(() => { void refresh() }, 0); return () => clearTimeout(timer) }, [refresh])
  async function remove(member) {
    if (!window.confirm(`Remove ${member.username}? They cannot rejoin until you allow it. Existing votes and refunds remain valid.`)) return
    if (member.wallet_address && !member.banned) await transact('removeMember', [room.onchain_id, member.wallet_address])
    await request(`/local/rooms/${room.id}/members/${member.id}/remove/`, { method: 'POST' })
    await refresh()
  }
  async function allow(member) {
    if (member.wallet_address && member.banned) await transact('allowMember', [room.onchain_id, member.wallet_address])
    await request(`/local/rooms/${room.id}/members/${member.id}/allow/`, { method: 'POST' })
    await refresh()
  }
  return <section className="card room-members"><h2>Room members {data ? `(${data.count})` : ''}</h2>
    <p>Removing a member blocks rejoining with the current invite. Allowing rejoin lets them use the current invite again. Their purchased votes, refund rights and round cap stay recorded.</p>
    {error && <p className="field-error">{error}</p>}
    <ul className="track-list compact">{data?.members.map(member => <li className="track" key={member.id}>
      <div><strong>{member.username}{member.is_owner ? ' · owner' : ''}</strong><p>{member.status} · {member.wallet_address || 'No linked wallet'}{member.onchain_member ? ' · voting enabled' : ''}</p></div>
      {!member.is_owner && (member.status === 'removed' ? <button className="button" disabled={busy || closed || (member.wallet_address && !canPay)}
        onClick={() => run(() => allow(member))}>Allow rejoin</button> : <button className="button" disabled={busy || closed || (member.wallet_address && !canPay)}
          onClick={() => run(() => remove(member))}>Remove member</button>)}
    </li>)}</ul>
    <div className="toolbar"><button className="button" disabled={busy || page <= 1} onClick={() => setPage(page - 1)}>Previous members</button>
      <span>Page {page}</span><button className="button" disabled={busy || !data?.has_more} onClick={() => setPage(page + 1)}>More members</button>
      <button className="button" disabled={busy} onClick={() => run(refresh)}>Refresh members</button></div>
  </section>
}

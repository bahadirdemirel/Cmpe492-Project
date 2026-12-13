import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { formatUnits } from 'ethers';
import { CHAIN_NAME, FAUCET_AMOUNT, TOKEN_DECIMALS } from '../web3/config';
import { useWallet } from '../web3/WalletProvider';
import { describeError } from '../web3/errors';
import { useTheme } from '../theme';
import { Body, Button } from './UI';

// Truncate base units before formatting, so a low balance is never rounded up.
function formatJuke(amount: bigint) {
  const precision = 10n ** BigInt(TOKEN_DECIMALS - 3);
  const decimal = formatUnits(amount / precision * precision, TOKEN_DECIMALS);
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(Number(decimal));
}

export function WalletPanel() {
  const wallet = useWallet();
  const { styles } = useTheme();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [now, setNow] = useState(Date.now() / 1000);
  const lock = useRef(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() / 1000), 30_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => { setMessage(null); }, [wallet.account]);
  async function run(action: () => Promise<void>, successText?: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await action();
      if (successText) setMessage({ kind: 'success', text: successText });
    } catch (error) { setMessage({ kind: 'error', text: describeError(error) }); }
    finally { lock.current = false; setBusy(false); }
  }
  const coolingDown = wallet.nextClaimAt > now;
  return <View style={styles.wallet} accessibilityLabel="Wallet">
    {!wallet.configured ? <Body style={styles.muted}>Wallet connection is not configured yet.</Body>
      : !wallet.account ? <Button accent disabled={busy || wallet.connecting} onPress={() => { void run(wallet.connect); }}>
        {wallet.connecting ? 'Connecting…' : 'Connect Wallet'}
      </Button>
      : !wallet.onCorrectChain ? <>
        <Body style={styles.muted}>MetaMask is on a different network.</Body>
        <Button accent disabled={busy} onPress={() => { void run(wallet.switchNetwork); }}>Switch to {CHAIN_NAME}</Button>
      </> : <>
        <View style={styles.walletStats}>
          <View>
            <Body style={styles.statLabel}>Wallet</Body>
            <Body style={[styles.statValue, styles.link]} accessibilityRole="button" accessibilityLabel="Manage connected wallet"
              onPress={() => { void run(wallet.manage); }}>{wallet.account.slice(0, 6)}…{wallet.account.slice(-4)}</Body>
          </View>
          <View>
            <Body style={styles.statLabel}>Balance</Body>
            <Body style={styles.balance} accessibilityLiveRegion="polite">{wallet.balance === null ? '—' : `${formatJuke(wallet.balance)} JUKE`}</Body>
          </View>
        </View>
        <Button accent disabled={busy || coolingDown || !wallet.ready} onPress={() => { void run(wallet.claim, `Claimed ${formatJuke(FAUCET_AMOUNT)} JUKE.`); }}>
          {busy ? 'Claiming…' : 'Claim 1000 JukeCoin'}
        </Button>
        {coolingDown && <Body style={[styles.hint, styles.fullWidth]}>Next claim available {new Date(wallet.nextClaimAt * 1000).toLocaleString()}.</Body>}
        {Boolean(wallet.readError) && <Body style={[styles.error, styles.fullWidth]}>{wallet.readError}</Body>}
      </>}
    {message && <Body style={[message.kind === 'error' ? styles.error : styles.success, styles.fullWidth]}
      accessibilityLiveRegion="polite">{message.text}</Body>}
  </View>;
}

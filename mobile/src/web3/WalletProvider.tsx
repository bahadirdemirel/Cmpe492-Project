import '@walletconnect/react-native-compat';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { AppKit, AppKitProvider, createAppKit, useAccount, useAppKit, useAppKitState, useAppKitTheme, useProvider } from '@reown/appkit-react-native';
import { EthersAdapter } from '@reown/appkit-ethers-react-native';
import { BrowserProvider, Contract, JsonRpcProvider, type Eip1193Provider } from 'ethers';
import { useTheme } from '../theme';
import { CHAIN_ID, JUKECOIN_ABI, JUKECOIN_ADDRESS, PROJECT_ID, CHAIN_RPC_URL, network } from './config';
import { describeError } from './errors';
import { walletStorage } from './storage';

const appKit = PROJECT_ID ? createAppKit({
  projectId: PROJECT_ID,
  networks: [network],
  defaultNetwork: network,
  adapters: [new EthersAdapter()],
  storage: walletStorage,
  metadata: {
    name: 'Jukebox',
    description: 'Claim JukeCoin and pay 0.001 JUKE to play a song.',
    url: 'https://github.com/bahadirdemirel/Cmpe492-Project',
    icons: [],
    redirect: {
      native: Constants.executionEnvironment === ExecutionEnvironment.StoreClient
        ? Constants.linkingUri
        : 'jukebox://',
    },
  },
  features: { swaps: false, onramp: false, socials: false },
}) : null;

type Submitted = (hash: string) => void | Promise<void>;
type WalletState = {
  configured: boolean;
  account: string | null;
  onCorrectChain: boolean;
  ready: boolean;
  balance: bigint | null;
  nextClaimAt: number;
  connecting: boolean;
  readError: string;
  connect(): Promise<void>;
  switchNetwork(): Promise<void>;
  manage(): Promise<void>;
  claim(): Promise<void>;
  payForPlay(songId: number, playId: string, onSubmitted?: Submitted): Promise<string>;
};
const WalletContext = createContext<WalletState | null>(null);
const unavailable = async (): Promise<never> => { throw new Error('Wallet connection is not configured.'); };
const unconfigured: WalletState = {
  configured: false, account: null, onCorrectChain: false, ready: false, balance: null,
  nextClaimAt: 0, connecting: false, readError: '', connect: unavailable, manage: unavailable,
  switchNetwork: unavailable, claim: unavailable, payForPlay: unavailable,
};

function ConnectedWalletProvider({ children }: PropsWithChildren) {
  const { address, chainId, isConnected } = useAccount();
  const { provider: walletProvider } = useProvider();
  const { open, switchNetwork } = useAppKit();
  const { isLoading } = useAppKitState();
  const { setThemeMode, setThemeVariables } = useAppKitTheme();
  const { isDark, colors } = useTheme();
  const [balance, setBalance] = useState<bigint | null>(null);
  const [nextClaimAt, setNextClaimAt] = useState(0);
  const [readError, setReadError] = useState('');
  const rpc = useMemo(() => new JsonRpcProvider(CHAIN_RPC_URL, undefined, { cacheTimeout: -1 }), []);
  const account = isConnected && address ? address : null;
  const onCorrectChain = Number(chainId) === CHAIN_ID;
  const configured = Boolean(JUKECOIN_ADDRESS);
  const ready = Boolean(account && onCorrectChain && configured && walletProvider);
  const identity = `${account}:${chainId}`;
  const latestIdentity = useRef(identity);
  latestIdentity.current = identity;

  useEffect(() => () => rpc.destroy(), [rpc]);
  useEffect(() => {
    setThemeMode(isDark ? 'dark' : 'light');
    setThemeVariables({ accent: colors.accent });
  }, [isDark, colors.accent, setThemeMode, setThemeVariables]);

  const refresh = useCallback(async () => {
    if (!ready || !account) return;
    try {
      if ((await rpc.getNetwork()).chainId !== BigInt(CHAIN_ID)) throw new Error('The configured blockchain node is on a different network.');
      if (await rpc.getCode(JUKECOIN_ADDRESS) === '0x') throw new Error('JukeCoin is not deployed on this network. Redeploy after restarting the local blockchain.');
      const contract = new Contract(JUKECOIN_ADDRESS, JUKECOIN_ABI, rpc);
      const [amount, next] = await Promise.all([contract.balanceOf(account), contract.nextClaimAt(account)]);
      if (identity !== latestIdentity.current) return;
      setBalance(amount as bigint);
      setNextClaimAt(Number(next));
      setReadError('');
    } catch (error) {
      if (identity !== latestIdentity.current) return;
      setBalance(null);
      setReadError(describeError(error));
    }
  }, [rpc, ready, account, identity]);

  useEffect(() => {
    setBalance(null);
    setNextClaimAt(0);
    setReadError('');
    void refresh();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    return () => listener.remove();
  }, [refresh]);

  const signingContract = useCallback(async () => {
    if (!ready || !walletProvider || !account) throw new Error('Connect your wallet to the correct network first.');
    const provider = new BrowserProvider(walletProvider as Eip1193Provider);
    if ((await provider.getNetwork()).chainId !== BigInt(CHAIN_ID)) throw new Error('Switch to the configured network before sending a transaction.');
    if (await rpc.getCode(JUKECOIN_ADDRESS) === '0x') throw new Error('JukeCoin is not deployed on this network.');
    return new Contract(JUKECOIN_ADDRESS, JUKECOIN_ABI, await provider.getSigner(account));
  }, [ready, walletProvider, account, rpc]);

  const connect = useCallback(async () => { await open({ view: 'Connect' }); }, [open]);
  const manage = useCallback(async () => { await open({ view: 'Account' }); }, [open]);
  const switchToNetwork = useCallback(async () => { await switchNetwork(network); }, [switchNetwork]);
  const claim = useCallback(async () => {
    const contract = await signingContract();
    const tx = await contract.claimTokens();
    const receipt = await rpc.waitForTransaction(tx.hash, 1, 120_000);
    if (!receipt || receipt.status !== 1) throw new Error('The claim transaction failed on-chain.');
    await refresh();
  }, [signingContract, rpc, refresh]);
  const payForPlay = useCallback(async (songId: number, playId: string, onSubmitted?: Submitted) => {
    const contract = await signingContract();
    const tx = await contract.payForPlay(songId, playId);
    await onSubmitted?.(tx.hash);
    // Read mining status from the configured RPC; only signing goes to the wallet.
    const receipt = await rpc.waitForTransaction(tx.hash, 1, 120_000);
    if (!receipt || receipt.status !== 1) throw new Error('The payment transaction failed on-chain.');
    await refresh();
    return receipt.hash;
  }, [signingContract, rpc, refresh]);
  const value = useMemo(() => ({
    configured, account, onCorrectChain, ready, balance, nextClaimAt, connecting: Boolean(isLoading),
    readError, connect, switchNetwork: switchToNetwork, manage, claim, payForPlay,
  }), [configured, account, onCorrectChain, ready, balance, nextClaimAt, isLoading, readError, connect, switchToNetwork, manage, claim, payForPlay]);
  return <WalletContext.Provider value={value}>{children}<AppKit /></WalletContext.Provider>;
}

export function WalletProvider({ children }: PropsWithChildren) {
  if (!appKit) return <WalletContext.Provider value={unconfigured}>{children}</WalletContext.Provider>;
  return <AppKitProvider instance={appKit}><ConnectedWalletProvider>{children}</ConnectedWalletProvider></AppKitProvider>;
}

export function useWallet() {
  const wallet = useContext(WalletContext);
  if (!wallet) throw new Error('useWallet must be used inside WalletProvider');
  return wallet;
}

import { parseUnits } from 'ethers';

export const CHAIN_ID = Number(process.env.EXPO_PUBLIC_CHAIN_ID || 31337);
export const CHAIN_NAME = process.env.EXPO_PUBLIC_CHAIN_NAME || 'Hardhat Local';
export const CHAIN_RPC_URL = process.env.EXPO_PUBLIC_CHAIN_RPC_URL || 'http://10.0.2.2:8545';
export const JUKECOIN_ADDRESS = process.env.EXPO_PUBLIC_JUKECOIN_ADDRESS || '';
export const PROJECT_ID = process.env.EXPO_PUBLIC_WALLETCONNECT_PROJECT_ID || '';
export const TOKEN_DECIMALS = 18;
export const PLAY_PRICE = parseUnits('0.001', TOKEN_DECIMALS);
export const FAUCET_AMOUNT = parseUnits('1000', TOKEN_DECIMALS);
export const JUKECOIN_ABI = [
  'function balanceOf(address account) view returns (uint256)',
  'function nextClaimAt(address account) view returns (uint256)',
  'function claimTokens()',
  'function payForPlay(uint256 songId, bytes32 playId)',
  'error FaucetCooldownActive(uint256 nextClaimAt)',
  'error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)',
];

export const network = {
  id: CHAIN_ID,
  name: CHAIN_NAME,
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [CHAIN_RPC_URL] } },
  chainNamespace: 'eip155' as const,
  caipNetworkId: `eip155:${CHAIN_ID}` as `eip155:${number}`,
  testnet: CHAIN_ID === 31337,
};

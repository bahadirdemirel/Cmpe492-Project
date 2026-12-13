type WalletError = {
  code?: string | number;
  info?: { error?: { code?: number } };
  revert?: { name?: string; args: unknown[] };
  shortMessage?: string;
  message?: string;
};

export function describeError(error: unknown): string {
  const err = error as WalletError | null;
  if (err?.code === 'ACTION_REJECTED' || err?.code === 4001 || err?.info?.error?.code === 4001) {
    return 'You rejected the request in MetaMask.';
  }
  switch (err?.revert?.name) {
    case 'FaucetCooldownActive':
      return `You already claimed today. Try again after ${new Date(Number(err.revert.args[0]) * 1000).toLocaleString()}.`;
    case 'ERC20InsufficientBalance':
      return 'Not enough JukeCoin. Claim some from the faucet first.';
  }
  return err?.shortMessage || err?.message || 'Something went wrong.';
}

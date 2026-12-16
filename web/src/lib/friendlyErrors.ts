'use client';

export type NoticeTone = 'success' | 'info' | 'warning' | 'error';

export interface UserNotice {
  tone: NoticeTone;
  title: string;
  message: string;
  hint?: string;
  txHash?: string;
}

/**
 * Strips raw viem / RPC / hex / stack traces so users NEVER see confusing developer dumps
 * like "Contract Call: address: 0xf007... args: (0x2dab...) Docs: https://viem.sh Version: viem@2.58.13".
 */
export function sanitizeRawMessage(raw: string): string {
  let clean = raw
    .replace(/Docs:\s*https?:\/\/\S+/gi, '')
    .replace(/Version:\s*viem@[\d.]+/gi, '')
    .replace(/Contract Call:[\s\S]*$/i, '')
    .replace(/Request Arguments:[\s\S]*$/i, '')
    .replace(/Request body:[\s\S]*$/i, '')
    .replace(/Details:\s*/gi, '')
    .replace(/0x[0-9a-fA-F]{24,}/g, '0x...')
    .replace(/\s+/g, ' ')
    .trim();

  if (clean.length > 180) {
    clean = `${clean.slice(0, 177).trim()}...`;
  }
  return clean;
}

/**
 * Converts ANY thrown error (wallet, viem, smart contract revert, Nym mixnet, network, or validation)
 * into a calm, crystal-clear, non-confusing UserNotice with an actionable next step.
 */
export function toUserNotice(
  err: unknown,
  fallbackTitle = 'Action Could Not Be Completed'
): UserNotice {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const lower = raw.toLowerCase();

  // 1. User canceled MetaMask / wallet popup (calm info, NOT an error)
  if (
    lower.includes('user rejected') ||
    lower.includes('user denied') ||
    lower.includes('rejected the request') ||
    lower.includes('transaction rejected in wallet') ||
    lower.includes('wallet connection rejected') ||
    lower.includes('action_rejected') ||
    lower.includes('code: 4001')
  ) {
    return {
      tone: 'info',
      title: 'Canceled in Wallet',
      message: 'You closed or canceled the wallet prompt — no funds were spent.',
      hint: 'Click the button again whenever you are ready to confirm.',
    };
  }

  // 2. Wallet extension missing
  if (lower.includes('no evm wallet') || lower.includes('metamask') && lower.includes('detected')) {
    return {
      tone: 'info',
      title: 'Wallet Extension Needed',
      message: 'Install MetaMask or Rabby in your browser to sign live BSC Testnet transactions.',
      hint: 'You can still explore Groth16 proofs, Holder Club, and Nym Mixnet without a wallet.',
    };
  }

  // 3. Wrong network / chain switch required
  if (
    lower.includes('wrong network') ||
    lower.includes('switch your wallet') ||
    lower.includes('chain id 97') ||
    lower.includes('bsc testnet (0x61)')
  ) {
    return {
      tone: 'warning',
      title: 'Switch to BNB Testnet',
      message: 'Your wallet is currently on another network instead of BNB Smart Chain Testnet (Chain ID 97).',
      hint: 'Approve the network switch prompt in your wallet and try again.',
    };
  }

  // 4. Insufficient tBNB gas in wallet
  if (
    lower.includes('insufficient funds for gas') ||
    lower.includes('insufficient funds for intrinsic') ||
    lower.includes('exceeds the balance of the account') ||
    lower.includes('not enough tbnb')
  ) {
    return {
      tone: 'warning',
      title: 'Not Enough tBNB for Gas',
      message: 'Your wallet needs a small amount of BSC Testnet tBNB to pay network gas fees.',
      hint: 'Claim free testnet tBNB from the official BNB Chain faucet, then retry.',
    };
  }

  // 5. Insufficient vBNB quote token balance
  if (lower.includes('insufficient vbnb')) {
    return {
      tone: 'warning',
      title: 'Not Enough vBNB Balance',
      message: sanitizeRawMessage(raw).replace(/Click "\+100 vBNB Faucet".*$/i, '').trim(),
      hint: 'Click "+100 vBNB Faucet" in the top bar to mint free test vBNB.',
    };
  }

  // 6. Sybil / Fair-Launch Quota Cap Reached (NullifierQuotaExceeded / 0x83d60318)
  if (
    lower.includes('nullifierquotaexceeded') ||
    lower.includes('0x83d60318') ||
    lower.includes('sybil quota limit') ||
    lower.includes('exceeds tier')
  ) {
    const usedCapMatch = raw.match(/used\s+([\d.]+)\s*\/\s*([\d.]+)\s*vBNB.*?remaining cap:\s*([\d.]+)/i);
    if (usedCapMatch) {
      const [, used, cap, rem] = usedCapMatch;
      return {
        tone: 'warning',
        title: 'Fair-Launch Limit Reached',
        message: `Anti-Sybil protection is active: this private identity already used ${used} of its ${cap} vBNB limit on this token (${rem} vBNB left).`,
        hint:
          Number(rem) > 0
            ? `Lower your buy amount to ${rem} vBNB or less, or switch to another ZK Identity.`
            : 'Switch to another ZK Identity or wait for the open Public Phase.',
      };
    }
    return {
      tone: 'warning',
      title: 'Fair-Launch Limit Reached',
      message: 'Your order exceeds the maximum vBNB allowance for this ZK identity during the Private Window.',
      hint: 'Reduce your buy amount, select a higher eligible tier, or switch ZK Identity.',
    };
  }

  // 7. Anti-Dump Private Window Sell Lock (SellLockedDuringPrivateWindow / 0x082b7ce0)
  if (
    lower.includes('selllockedduringprivatewindow') ||
    lower.includes('0x082b7ce0') ||
    lower.includes('anti-dump sell lock')
  ) {
    const timeMatch = raw.match(/at\s+([0-9:.\sAMP]+)/i);
    return {
      tone: 'warning',
      title: 'Selling Locked During Private Window',
      message: timeMatch
        ? `Early selling is paused until ${timeMatch[1].trim()} to prevent instant private-window dumping.`
        : 'Early selling is paused during the Private Window to protect fair-launch participants.',
      hint: 'Selling unlocks automatically once the Public Phase begins.',
    };
  }

  // 8. ZK Proof required / expired / bound to different wallet
  if (
    lower.includes('proofrequired') ||
    lower.includes('malformedproofpayload') ||
    lower.includes('invalidproofrecipient') ||
    lower.includes('invalidzkproof') ||
    lower.includes('generate your groth16') ||
    lower.includes('does not match') ||
    lower.includes('0x5ccc2bd9')
  ) {
    return {
      tone: 'warning',
      title: 'Refresh Your Privacy Proof',
      message: 'A valid Groth16 proof bound to your active wallet and selected token is required first.',
      hint: 'Click "Generate Groth16 Proof" (Step 1), then submit your transaction again.',
    };
  }

  // 9. Anonymous Club Pass already claimed for this epoch
  if (lower.includes('clubpassalreadyclaimed')) {
    return {
      tone: 'info',
      title: 'Pass Already Claimed for This Epoch',
      message: 'This anonymous identity already minted a Whale Card for the selected epoch (1 claim per epoch).',
      hint: 'Select another Epoch date on the left to mint a new unlinkable pass.',
    };
  }

  // 10. Club proof / threshold mismatch
  if (lower.includes('invalidclubproof') || lower.includes('invalidclubthreshold')) {
    return {
      tone: 'warning',
      title: 'Regenerate Your Whale Card',
      message: 'This proof card does not match the active wallet address or selected tier threshold.',
      hint: 'Click "Generate Anonymous Whale Card" again, then claim on-chain.',
    };
  }

  // 11. Balance below selected tier threshold during proving
  if (lower.includes('holding balance') || lower.includes('below') && lower.includes('threshold')) {
    return {
      tone: 'warning',
      title: 'Selected Tier Is Above Identity Balance',
      message: 'This demo holder identity does not hold enough points for the tier you selected.',
      hint: 'Choose a lower tier or switch to a Whale identity (e.g. Whale Alpha).',
    };
  }

  // 12. Nym Mixnet exit node silent / timed out / disconnected
  if (
    lower.includes('exitsilent') ||
    lower.includes('exit_silent') ||
    lower.includes('tunnel not ready') ||
    lower.includes('exit node went silent') ||
    lower.includes('task_exited') ||
    lower.includes('task_panicked') ||
    lower.includes('echo ip') && lower.includes('timed out') ||
    lower.includes('mixnet') && lower.includes('timed out')
  ) {
    return {
      tone: 'warning',
      title: 'Nym Exit Node Did Not Respond',
      message: 'The current public Nym exit node paused or timed out under network load.',
      hint: 'Click "Switch Exit IPR" above to reconnect cleanly through a fresh 3-hop Nym exit node.',
    };
  }

  // 13. Browser timeout / AbortError
  if (lower.includes('timed out') || lower.includes('timeout') || lower.includes('aborterror')) {
    return {
      tone: 'warning',
      title: 'Request Took Too Long',
      message: 'The remote network node did not reply in time.',
      hint: 'Wait a few seconds and try again.',
    };
  }

  // 14. Gas limit / generic contract revert
  if (
    lower.includes('gas limit too high') ||
    lower.includes('reverted') ||
    lower.includes('execution reverted')
  ) {
    return {
      tone: 'warning',
      title: 'Transaction Blocked by Launch Rules',
      message: 'The smart contract could not execute this order with the current parameters.',
      hint: 'Check your vBNB balance, remaining tier cap, and regenerate your Groth16 proof.',
    };
  }

  // 15. Network / RPC offline or unreachable
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('http request failed') ||
    lower.includes('status 502') ||
    lower.includes('status 503') ||
    lower.includes('status 504') ||
    lower.includes('429')
  ) {
    return {
      tone: 'warning',
      title: 'Network Temporarily Busy',
      message: 'Could not reach the BSC Testnet RPC node right now.',
      hint: 'Check your connection or click Retry in a few seconds.',
    };
  }

  // 16. Simple form validation messages (keep them clean and friendly!)
  const cleaned = sanitizeRawMessage(raw);
  if (
    cleaned &&
    !cleaned.includes('Error:') &&
    !cleaned.includes('RPC ') &&
    !cleaned.includes('0x...')
  ) {
    return {
      tone: 'warning',
      title: fallbackTitle,
      message: cleaned,
    };
  }

  return {
    tone: 'error',
    title: fallbackTitle,
    message: 'Something unexpected interrupted this action.',
    hint: 'Refresh the page or try again in a moment.',
  };
}

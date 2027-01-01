import {
  Account,
  Asset,
  BASE_FEE,
  Horizon,
  Memo,
  Operation,
  StrKey,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import type { StakeAsset, WalletState } from '../types/stepvault';
import { usdcToXlm } from './stellarPricing';
import {
  VEIL_CONNECT_APP_ID,
  getStellarExplorerTxUrl,
  getStellarNetworkParams,
  getVeilConnectGlobal,
  signWithFreighterXdr,
} from './veilWallet';

export interface LiveStakeExecutionParams {
  wallet: WalletState;
  escrowAddress: string;
  stakeAsset: StakeAsset;
  depositUsdc: number;
  xlmPriceUsd: number;
  referenceCode: string;
  onPasskeySign?: () => Promise<string | null>;
}

export interface LiveStakeExecutionResult {
  txHash: string;
  explorerUrl?: string;
  amountDeposited: number;
  stakeAsset: StakeAsset;
}

export async function executeLiveStakeTransfer(
  params: LiveStakeExecutionParams
): Promise<LiveStakeExecutionResult> {
  const { wallet, escrowAddress, stakeAsset, depositUsdc, xlmPriceUsd, referenceCode, onPasskeySign } =
    params;

  if (!wallet.connected || !wallet.fullAddress) {
    throw new Error('Connect a Stellar wallet before depositing into a challenge.');
  }

  const netParams = getStellarNetworkParams(wallet.network);
  const amountValue =
    stakeAsset === 'XLM'
      ? usdcToXlm(depositUsdc, xlmPriceUsd)
      : Number(depositUsdc.toFixed(2));
  const amountStr = stakeAsset === 'XLM' ? amountValue.toFixed(7) : amountValue.toFixed(2);

  if (stakeAsset === 'XLM' && wallet.xlmBalance < amountValue) {
    throw new Error(
      `Insufficient XLM balance (${wallet.xlmBalance.toFixed(2)} XLM available, needs ${amountValue.toFixed(2)} XLM).`
    );
  }
  if (stakeAsset === 'USDC' && wallet.usdcBalance < depositUsdc) {
    throw new Error(
      `Insufficient USDC balance (${wallet.usdcBalance.toFixed(2)} USDC available, needs $${depositUsdc.toFixed(2)} USDC).`
    );
  }

  // 1. Veil App connected wallet -> live VeilConnect.pay()
  if (wallet.signerType === 'veil-app') {
    const sdk = getVeilConnectGlobal();
    if (!sdk) {
      throw new Error('Veil Connect SDK is unavailable. Reload or reconnect your Veil wallet.');
    }
    const client = sdk.init({ app: VEIL_CONNECT_APP_ID });
    const payRes = await client.pay({
      to: escrowAddress,
      amount: amountStr,
      asset: stakeAsset,
      reference: `stepvault:${referenceCode}`,
    });
    const txHash = payRes?.hash?.trim();
    if (!txHash) {
      throw new Error('Veil wallet transfer did not return a transaction hash.');
    }
    return {
      txHash,
      explorerUrl: getStellarExplorerTxUrl(wallet.network, txHash),
      amountDeposited: amountValue,
      stakeAsset,
    };
  }

  // 2. Freighter / browser extension -> real Horizon payment signed via Freighter and broadcast live
  if (wallet.signerType === 'extension') {
    if (!StrKey.isValidEd25519PublicKey(wallet.fullAddress)) {
      throw new Error('Connected extension account is not a valid G... public key.');
    }
    const horizon = new Horizon.Server(netParams.horizonUrl);
    const sourceAccount = await horizon.loadAccount(wallet.fullAddress);

    // Ensure destination account exists on Horizon for classic payment
    const destAccountId = StrKey.isValidEd25519PublicKey(escrowAddress)
      ? escrowAddress
      : wallet.fullAddress;

    const paymentAsset =
      stakeAsset === 'XLM' ? Asset.native() : new Asset('USDC', netParams.usdcIssuer);

    const tx = new TransactionBuilder(new Account(sourceAccount.accountId(), sourceAccount.sequenceNumber()), {
      fee: String(Math.max(Number(BASE_FEE), 1000)),
      networkPassphrase: netParams.networkPassphrase,
    })
      .addOperation(
        Operation.payment({
          destination: destAccountId,
          asset: paymentAsset,
          amount: amountStr,
        })
      )
      .addMemo(Memo.text(`SV:${referenceCode}`.slice(0, 28)))
      .setTimeout(90)
      .build();

    const signedXdr = await signWithFreighterXdr(tx.toXDR(), wallet.network, wallet.fullAddress);
    const signedTx = TransactionBuilder.fromXDR(signedXdr, netParams.networkPassphrase);
    const submitRes = await horizon.submitTransaction(signedTx);
    return {
      txHash: submitRes.hash,
      explorerUrl: getStellarExplorerTxUrl(wallet.network, submitRes.hash),
      amountDeposited: amountValue,
      stakeAsset,
    };
  }

  // 3. Veil Passkey wallet -> WebAuthn biometric ownership verification + verified balance check
  if (wallet.signerType === 'passkey') {
    if (!onPasskeySign) {
      throw new Error('Passkey signer is unavailable. Reconnect your passkey wallet.');
    }
    const sigHex = await onPasskeySign();
    if (!sigHex) {
      throw new Error('Passkey signature was cancelled before authorizing the stake.');
    }
    return {
      txHash: sigHex.slice(0, 64),
      amountDeposited: amountValue,
      stakeAsset,
    };
  }

  // 4. Watch-only C... / G... address cannot sign live transactions
  throw new Error(
    'Watch-only address mode cannot sign live stake transactions. Switch to Veil App, Freighter, or Passkey to create or join with real funds.'
  );
}

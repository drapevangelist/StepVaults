import {
  Account,
  Asset,
  Contract,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc as SorobanRpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import {
  createNamespacedStorageAdapter,
  getNetworkConfig,
  getUsdcIssuer,
  WALLET_KEYS,
  MAINNET_KEY_SUFFIX,
  type StorageAdapter,
} from 'invisible-wallet-sdk';
import type { SignerType, StellarNetwork } from '../types/stepvault';

export const STELLAR_MAINNET_RPC_URLS: string[] = [
  (import.meta.env.VITE_STELLAR_MAINNET_RPC_URL as string | undefined)?.trim(),
  'https://mainnet.sorobanrpc.com',
  'https://rpc.lightsail.network/',
].filter((url): url is string => Boolean(url));

export const STELLAR_TESTNET_RPC_URLS: string[] = ['https://soroban-testnet.stellar.org'];

export const STELLAR_MAINNET_HORIZON_URL = 'https://horizon.stellar.org';
export const STELLAR_TESTNET_HORIZON_URL = 'https://horizon-testnet.stellar.org';

export const STELLAR_MAINNET_USDC_ISSUER = getUsdcIssuer('mainnet');
export const STELLAR_TESTNET_USDC_ISSUER = getUsdcIssuer('testnet');

export const STELLAR_MAINNET_XLM_CONTRACT_ID = Asset.native().contractId(Networks.PUBLIC);
export const STELLAR_MAINNET_USDC_CONTRACT_ID = new Asset(
  'USDC',
  STELLAR_MAINNET_USDC_ISSUER
).contractId(Networks.PUBLIC);

export const VEIL_CONNECT_APP_ID =
  (import.meta.env.VITE_VEIL_APP_ID as string | undefined)?.trim() || 'stepvault';

export function getStellarNetworkParams(network: StellarNetwork) {
  if (network === 'Stellar Testnet') {
    const net = getNetworkConfig('testnet');
    return {
      factoryAddress: net.factoryContractId,
      rpcUrl: STELLAR_TESTNET_RPC_URLS[0],
      rpcUrls: STELLAR_TESTNET_RPC_URLS,
      networkPassphrase: Networks.TESTNET,
      horizonUrl: STELLAR_TESTNET_HORIZON_URL,
      usdcIssuer: STELLAR_TESTNET_USDC_ISSUER,
      xlmContractId: Asset.native().contractId(Networks.TESTNET),
      usdcContractId: new Asset('USDC', STELLAR_TESTNET_USDC_ISSUER).contractId(Networks.TESTNET),
      explorerBase: 'https://stellar.expert/explorer/testnet',
      displayName: 'Stellar Testnet' as const,
    };
  }
  const net = getNetworkConfig('mainnet');
  return {
    factoryAddress: net.factoryContractId,
    rpcUrl: STELLAR_MAINNET_RPC_URLS[0] || 'https://mainnet.sorobanrpc.com',
    rpcUrls: STELLAR_MAINNET_RPC_URLS,
    networkPassphrase: Networks.PUBLIC,
    horizonUrl: STELLAR_MAINNET_HORIZON_URL,
    usdcIssuer: STELLAR_MAINNET_USDC_ISSUER,
    xlmContractId: STELLAR_MAINNET_XLM_CONTRACT_ID,
    usdcContractId: STELLAR_MAINNET_USDC_CONTRACT_ID,
    explorerBase: 'https://stellar.expert/explorer/public',
    displayName: 'Stellar Mainnet' as const,
  };
}

export function getVeilMainnetConfig() {
  return getStellarNetworkParams('Stellar Mainnet');
}

export function getStellarExplorerTxUrl(network: StellarNetwork, txHash: string): string {
  const params = getStellarNetworkParams(network);
  return `${params.explorerBase}/tx/${txHash}`;
}

export function getStellarExplorerAccountUrl(network: StellarNetwork, address: string): string {
  const params = getStellarNetworkParams(network);
  const kind = address.startsWith('C') ? 'contract' : 'account';
  return `${params.explorerBase}/${kind}/${address}`;
}

let cachedMainnetStorage: StorageAdapter | null = null;

export function getMainnetVeilStorageAdapter(): StorageAdapter {
  if (cachedMainnetStorage) return cachedMainnetStorage;
  const backing: StorageAdapter =
    typeof localStorage !== 'undefined'
      ? {
          getItem: (k) => localStorage.getItem(k),
          setItem: (k, v) => localStorage.setItem(k, v),
          removeItem: (k) => localStorage.removeItem(k),
        }
      : {
          getItem: () => null,
          setItem: () => {},
          removeItem: () => {},
        };
  cachedMainnetStorage = createNamespacedStorageAdapter(backing, () => 'mainnet');
  return cachedMainnetStorage;
}

export function getStoredMainnetCredentialId(): string | undefined {
  try {
    return (
      localStorage.getItem(`invisible_wallet_key_id${MAINNET_KEY_SUFFIX}`) ?? undefined
    );
  } catch {
    return undefined;
  }
}

export function getStoredMainnetAddress(): string | null {
  try {
    return localStorage.getItem(`invisible_wallet_address${MAINNET_KEY_SUFFIX}`);
  } catch {
    return null;
  }
}

const WALLET_SESSION_STORAGE_KEY = 'stepvault_wallet_session_v1';

export interface PersistedWalletSnapshot {
  provider: 'veil' | 'sep10';
  sep10Signer: 'Freighter SEP-10' | 'Albedo Web Signer' | 'Ledger Hardware';
  signerType: SignerType;
  network: StellarNetwork;
  address: string;
  fullAddress: string;
  xlmBalance: number;
  usdcBalance: number;
  isDeployed: boolean;
  authMethodLabel: string;
  connectionMode?: 'veil-connect' | 'veil-passkey' | 'address' | 'sep10';
  hasActiveVault?: boolean;
}

export function getPersistedWalletSession(): PersistedWalletSnapshot | null {
  try {
    const raw = localStorage.getItem(WALLET_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedWalletSnapshot>;
    if (!parsed?.fullAddress || !parsed?.address) return null;
    return {
      provider: parsed.provider === 'sep10' ? 'sep10' : 'veil',
      sep10Signer: parsed.sep10Signer ?? 'Freighter SEP-10',
      signerType:
        parsed.signerType ??
        (parsed.connectionMode === 'veil-passkey'
          ? 'passkey'
          : parsed.connectionMode === 'sep10'
            ? 'extension'
            : parsed.connectionMode === 'address'
              ? 'address'
              : 'veil-app'),
      network: parsed.network === 'Stellar Testnet' ? 'Stellar Testnet' : 'Stellar Mainnet',
      address: parsed.address,
      fullAddress: parsed.fullAddress,
      xlmBalance: typeof parsed.xlmBalance === 'number' ? parsed.xlmBalance : 0,
      usdcBalance: typeof parsed.usdcBalance === 'number' ? parsed.usdcBalance : 0,
      isDeployed: Boolean(parsed.isDeployed),
      authMethodLabel: parsed.authMethodLabel ?? 'Veil App (Mainnet)',
      connectionMode: parsed.connectionMode,
      hasActiveVault: Boolean(parsed.hasActiveVault),
    };
  } catch {
    return null;
  }
}

export function savePersistedWalletSession(snapshot: PersistedWalletSnapshot): void {
  try {
    localStorage.setItem(WALLET_SESSION_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function clearVeilStoredKeys(): void {
  try {
    localStorage.removeItem(WALLET_SESSION_STORAGE_KEY);
    for (const key of WALLET_KEYS) {
      localStorage.removeItem(key);
      localStorage.removeItem(`${key}${MAINNET_KEY_SUFFIX}`);
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function formatShortStellarAddress(address: string): string {
  if (!address || address.length < 10) return address;
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

export function isValidStellarContractOrAccount(address: string): boolean {
  const trimmed = address.trim();
  return StrKey.isValidContract(trimmed) || StrKey.isValidEd25519PublicKey(trimmed);
}

async function withNetworkRpcFailover<T>(
  network: StellarNetwork,
  operation: (server: SorobanRpc.Server) => Promise<T>
): Promise<T> {
  const params = getStellarNetworkParams(network);
  let lastError: unknown;
  for (const rpcUrl of params.rpcUrls) {
    try {
      const server = new SorobanRpc.Server(rpcUrl);
      return await operation(server);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      if (msg.includes('not found')) {
        throw err;
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(`Unable to reach ${network} Soroban RPC.`);
}

export async function verifyContractExists(
  contractId: string,
  network: StellarNetwork = 'Stellar Mainnet'
): Promise<boolean> {
  if (!StrKey.isValidContract(contractId)) return false;
  try {
    await withNetworkRpcFailover(network, (server) =>
      server.getContractData(
        contractId,
        xdr.ScVal.scvLedgerKeyContractInstance(),
        SorobanRpc.Durability.Persistent
      )
    );
    return true;
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    if (msg.includes('not found')) return false;
    throw err;
  }
}

export async function verifyMainnetContractExists(contractId: string): Promise<boolean> {
  return verifyContractExists(contractId, 'Stellar Mainnet');
}

async function fetchSacTokenBalance(
  accountOrContractId: string,
  tokenContractId: string,
  network: StellarNetwork
): Promise<number | null> {
  const params = getStellarNetworkParams(network);
  try {
    const simResult = await withNetworkRpcFailover(network, async (server) => {
      const dummyKey = Keypair.random().publicKey();
      const dummyAccount = new Account(dummyKey, '0');
      const tokenContract = new Contract(tokenContractId);
      const tx = new TransactionBuilder(dummyAccount, {
        fee: '100',
        networkPassphrase: params.networkPassphrase,
      })
        .addOperation(
          tokenContract.call('balance', nativeToScVal(accountOrContractId, { type: 'address' }))
        )
        .setTimeout(30)
        .build();
      return server.simulateTransaction(tx);
    });

    if (SorobanRpc.Api.isSimulationSuccess(simResult) && simResult.result?.retval) {
      const raw = scValToNative(simResult.result.retval);
      const stroops = typeof raw === 'bigint' ? Number(raw) : Number(raw ?? 0);
      if (Number.isFinite(stroops)) {
        return Number((stroops / 10_000_000).toFixed(4));
      }
    }
    return null;
  } catch {
    return null;
  }
}

export interface MainnetBalances {
  xlm: number;
  usdc: number;
  exists: boolean;
}

export async function fetchHorizonBalances(
  accountId: string,
  network: StellarNetwork = 'Stellar Mainnet'
): Promise<MainnetBalances | null> {
  if (!StrKey.isValidEd25519PublicKey(accountId)) return null;
  const params = getStellarNetworkParams(network);
  const res = await fetch(`${params.horizonUrl}/accounts/${encodeURIComponent(accountId)}`);
  if (res.status === 404) {
    return { xlm: 0, usdc: 0, exists: false };
  }
  if (!res.ok) return null;

  let data: {
    balances?: Array<{
      asset_type: string;
      asset_code?: string;
      asset_issuer?: string;
      balance: string;
    }>;
  } = {};
  try {
    const raw = await res.text();
    data = raw.trim() ? (JSON.parse(raw) as typeof data) : {};
  } catch {
    return null;
  }

  let xlm = 0;
  let usdc = 0;
  for (const b of data.balances ?? []) {
    if (b.asset_type === 'native') {
      xlm = Number(b.balance) || 0;
    } else if (b.asset_code === 'USDC' && b.asset_issuer === params.usdcIssuer) {
      usdc = Number(b.balance) || 0;
    }
  }
  return { xlm, usdc, exists: true };
}

export async function fetchStellarBalances(
  address: string,
  network: StellarNetwork = 'Stellar Mainnet'
): Promise<MainnetBalances> {
  const trimmed = address.trim();
  const params = getStellarNetworkParams(network);

  if (StrKey.isValidEd25519PublicKey(trimmed)) {
    const horizon = await fetchHorizonBalances(trimmed, network);
    if (horizon) return horizon;
    return { xlm: 0, usdc: 0, exists: false };
  }

  if (StrKey.isValidContract(trimmed)) {
    const exists = await verifyContractExists(trimmed, network);
    if (!exists) return { xlm: 0, usdc: 0, exists: false };

    const [xlm, usdc] = await Promise.all([
      fetchSacTokenBalance(trimmed, params.xlmContractId, network),
      fetchSacTokenBalance(trimmed, params.usdcContractId, network),
    ]);
    return {
      xlm: xlm ?? 0,
      usdc: usdc ?? 0,
      exists: true,
    };
  }

  return { xlm: 0, usdc: 0, exists: false };
}

export async function fetchMainnetBalances(address: string): Promise<MainnetBalances> {
  return fetchStellarBalances(address, 'Stellar Mainnet');
}

export async function fetchFreighterConnection(): Promise<{
  publicKey: string;
  networkPassphrase?: string;
  networkName?: string;
}> {
  const win = window as unknown as {
    freighterApi?: {
      isConnected?: () => Promise<boolean | { isConnected?: boolean }>;
      requestAccess?: () => Promise<{ address?: string; error?: string } | string>;
      getAddress?: () => Promise<{ address?: string; error?: string }>;
      getPublicKey?: () => Promise<string>;
      getNetwork?: () => Promise<{ network?: string; networkPassphrase?: string } | string>;
      getNetworkDetails?: () => Promise<{ network?: string; networkPassphrase?: string }>;
      signTransaction?: (
        xdr: string,
        opts?: { networkPassphrase?: string; address?: string }
      ) => Promise<string | { signedTxXdr?: string; error?: string }>;
    };
  };

  if (!win.freighterApi) {
    throw new Error(
      'Freighter browser extension not detected. Install Freighter or use Veil Connect.'
    );
  }

  let publicKey = '';
  if (win.freighterApi.requestAccess) {
    const access = await win.freighterApi.requestAccess();
    if (typeof access === 'string' && access) {
      publicKey = access;
    } else if (typeof access === 'object' && access?.address) {
      publicKey = access.address;
    } else if (typeof access === 'object' && access?.error) {
      throw new Error(access.error);
    }
  }

  if (!publicKey && win.freighterApi.getAddress) {
    const addrObj = await win.freighterApi.getAddress();
    if (addrObj?.error) throw new Error(addrObj.error);
    if (addrObj?.address) publicKey = addrObj.address;
  }

  if (!publicKey && win.freighterApi.getPublicKey) {
    publicKey = (await win.freighterApi.getPublicKey()) || '';
  }

  if (!publicKey) {
    throw new Error('Unable to retrieve public key from Freighter.');
  }

  let networkPassphrase: string | undefined;
  let networkName: string | undefined;
  try {
    if (win.freighterApi.getNetworkDetails) {
      const details = await win.freighterApi.getNetworkDetails();
      networkPassphrase = details?.networkPassphrase;
      networkName = details?.network;
    } else if (win.freighterApi.getNetwork) {
      const net = await win.freighterApi.getNetwork();
      if (typeof net === 'string') {
        networkName = net;
      } else if (net && typeof net === 'object') {
        networkName = net.network;
        networkPassphrase = net.networkPassphrase;
      }
    }
  } catch {
    // Non-fatal if extension version lacks network detail inspection
  }

  return { publicKey, networkPassphrase, networkName };
}

export async function signWithFreighterXdr(
  unsignedXdr: string,
  network: StellarNetwork,
  address: string
): Promise<string> {
  const win = window as unknown as {
    freighterApi?: {
      signTransaction?: (
        xdr: string,
        opts?: { networkPassphrase?: string; address?: string }
      ) => Promise<string | { signedTxXdr?: string; error?: string }>;
    };
  };

  if (!win.freighterApi?.signTransaction) {
    throw new Error('Freighter signing extension is unavailable in this browser.');
  }

  const params = getStellarNetworkParams(network);
  const res = await win.freighterApi.signTransaction(unsignedXdr, {
    networkPassphrase: params.networkPassphrase,
    address,
  });

  if (typeof res === 'string' && res.trim()) {
    return res.trim();
  }
  if (typeof res === 'object' && res?.error) {
    throw new Error(res.error);
  }
  if (typeof res === 'object' && res?.signedTxXdr) {
    return res.signedTxXdr;
  }
  throw new Error('Freighter returned an empty signature.');
}

interface VeilConnectClient {
  connect: () => Promise<{ address: string; network?: string }>;
  pay: (payment: {
    to: string;
    amount: string | number;
    asset?: string;
    reference?: string;
  }) => Promise<{ hash: string; reference?: string; network?: string; from?: string }>;
  invoke: (call: {
    contract: string;
    method: string;
    args?: Array<{ type: string; value: string | number | boolean }>;
  }) => Promise<{ hash: string; network?: string; contract?: string; method?: string }>;
  addMoney?: () => Promise<void>;
  cashOut?: () => Promise<void>;
}

interface VeilConnectGlobal {
  init: (options: { app: string }) => VeilConnectClient;
  origin?: string;
}

export function getVeilConnectGlobal(): VeilConnectGlobal | null {
  const win = window as unknown as { VeilConnect?: VeilConnectGlobal };
  return win.VeilConnect ?? null;
}

export async function connectWithVeilApp(appId: string = VEIL_CONNECT_APP_ID): Promise<{
  address: string;
  network?: string;
}> {
  const sdk = getVeilConnectGlobal();
  if (!sdk) {
    throw new Error(
      'Veil Connect script is still loading or blocked by an ad blocker. Please try again, or paste your Veil C... address below.'
    );
  }
  const client = sdk.init({ app: appId });
  const raw = (await client.connect()) as
    | { address?: string; walletAddress?: string; publicKey?: string; network?: string }
    | string;
  if (typeof raw === 'string') {
    return { address: raw };
  }
  return {
    address: raw?.address || raw?.walletAddress || raw?.publicKey || '',
    network: raw?.network,
  };
}

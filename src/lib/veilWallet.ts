import { Keypair, StrKey } from '@stellar/stellar-sdk';
import { getNetworkConfig, type VeilNetworkName } from 'invisible-wallet-sdk';

export function getVeilConfig(network: 'Stellar Testnet' | 'Mainnet Preview') {
  const networkName: VeilNetworkName = network === 'Mainnet Preview' ? 'mainnet' : 'testnet';
  const net = getNetworkConfig(networkName);
  return {
    factoryAddress: net.factoryContractId,
    rpcUrl: net.rpcUrl || 'https://soroban-testnet.stellar.org',
    networkPassphrase: net.networkPassphrase,
    horizonUrl: net.horizonUrl,
    friendbotUrl: net.friendbotUrl,
    displayName: net.displayName,
  };
}

export function formatShortStellarAddress(address: string): string {
  if (!address || address.length < 10) return address;
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

export function isValidStellarContractOrAccount(address: string): boolean {
  const trimmed = address.trim();
  return StrKey.isValidContract(trimmed) || StrKey.isValidEd25519PublicKey(trimmed);
}

export async function fundEphemeralTestnetSigner(): Promise<Keypair> {
  const feePayer = Keypair.random();
  const res = await fetch(
    `https://friendbot.stellar.org/?addr=${encodeURIComponent(feePayer.publicKey())}`
  );
  if (!res.ok) {
    throw new Error(`Friendbot fee-payer funding failed (${res.status})`);
  }
  return feePayer;
}

export async function fundAddressWithFriendbot(address: string): Promise<void> {
  if (!StrKey.isValidEd25519PublicKey(address)) {
    throw new Error('Friendbot only funds standard Stellar G... accounts directly.');
  }
  const res = await fetch(
    `https://friendbot.stellar.org/?addr=${encodeURIComponent(address)}`
  );
  if (!res.ok) {
    throw new Error(`Friendbot request failed (${res.status})`);
  }
}

export async function fetchFreighterPublicKey(): Promise<string> {
  const win = window as unknown as {
    freighterApi?: {
      isConnected: () => Promise<boolean>;
      requestAccess?: () => Promise<{ address?: string; error?: string } | string>;
      getAddress?: () => Promise<{ address?: string; error?: string }>;
      getPublicKey?: () => Promise<string>;
    };
  };

  if (!win.freighterApi) {
    throw new Error(
      'Freighter browser extension not detected. Install Freighter or use Veil Passkey Sign-In.'
    );
  }

  if (win.freighterApi.requestAccess) {
    const access = await win.freighterApi.requestAccess();
    if (typeof access === 'string' && access) return access;
    if (typeof access === 'object' && access?.address) return access.address;
    if (typeof access === 'object' && access?.error) throw new Error(access.error);
  }

  if (win.freighterApi.getAddress) {
    const addrObj = await win.freighterApi.getAddress();
    if (addrObj?.address) return addrObj.address;
  }

  if (win.freighterApi.getPublicKey) {
    const pk = await win.freighterApi.getPublicKey();
    if (pk) return pk;
  }

  throw new Error('Unable to retrieve public key from Freighter.');
}

export async function fetchHorizonXlmBalance(
  accountId: string,
  horizonUrl: string
): Promise<number | null> {
  if (!StrKey.isValidEd25519PublicKey(accountId)) return null;
  const res = await fetch(`${horizonUrl}/accounts/${encodeURIComponent(accountId)}`);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    balances?: Array<{ asset_type: string; balance: string }>;
  };
  const native = data.balances?.find((b) => b.asset_type === 'native');
  return native ? Number(native.balance) : 0;
}

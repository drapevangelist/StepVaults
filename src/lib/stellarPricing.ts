import { StakeAsset } from '../types/stepvault';

export const DEFAULT_XLM_USD_PRICE = 0.4; // Reference fallback if spot API is unavailable

function roundTwo(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function usdcToXlm(usdcAmount: number, xlmPriceUsd: number): number {
  const safePrice = xlmPriceUsd > 0 ? xlmPriceUsd : DEFAULT_XLM_USD_PRICE;
  return roundTwo(usdcAmount / safePrice);
}

export function xlmToUsdc(xlmAmount: number, xlmPriceUsd: number): number {
  const safePrice = xlmPriceUsd > 0 ? xlmPriceUsd : DEFAULT_XLM_USD_PRICE;
  return roundTwo(xlmAmount * safePrice);
}

export function formatAssetEquivalent(
  usdcAmount: number,
  asset: StakeAsset,
  xlmPriceUsd: number
): string {
  if (asset === 'XLM') {
    const xlm = usdcToXlm(usdcAmount, xlmPriceUsd);
    return `${xlm.toFixed(2)} XLM (~$${usdcAmount.toFixed(2)})`;
  }
  return `$${usdcAmount.toFixed(2)} USDC`;
}

export function formatAssetShort(
  usdcAmount: number,
  asset: StakeAsset,
  xlmPriceUsd: number
): string {
  if (asset === 'XLM') {
    return `${usdcToXlm(usdcAmount, xlmPriceUsd).toFixed(2)} XLM`;
  }
  return `$${usdcAmount.toFixed(2)}`;
}

export async function fetchLiveXlmUsdPrice(): Promise<{
  priceUsd: number;
  source: 'live' | 'reference';
}> {
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4000);
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=stellar&vs_currencies=usd',
      { signal: controller.signal }
    );
    window.clearTimeout(timeout);
    if (!res.ok) {
      return { priceUsd: DEFAULT_XLM_USD_PRICE, source: 'reference' };
    }
    const data = (await res.json()) as { stellar?: { usd?: number } };
    const price = data?.stellar?.usd;
    if (typeof price === 'number' && Number.isFinite(price) && price > 0.01 && price < 100) {
      return { priceUsd: Number(price.toFixed(4)), source: 'live' };
    }
  } catch {
    // Fallback gracefully to reference rate when offline or blocked
  }
  return { priceUsd: DEFAULT_XLM_USD_PRICE, source: 'reference' };
}

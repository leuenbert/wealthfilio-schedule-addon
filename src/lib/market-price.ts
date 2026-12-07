import type { HostAPI } from '@wealthfolio/addon-sdk';
import { translate } from '../i18n/translate';
import { cashCurrency, majorPrice } from './currency';
import type { ScheduledAsset } from './schedule';

const HOST = 'https://query1.finance.yahoo.com';
const DAY = 86_400_000;

/** How Yahoo marks each exchange. US symbols have no suffix. */
const SUFFIXES: Record<string, string> = {
  XNYS: '', XNAS: '', XASE: '', ARCX: '', BATS: '', OTCM: '',
  XTSE: '.TO', XTSX: '.V', XCNQ: '.CN', NEOE: '.NE', XMEX: '.MX', XLON: '.L', AQSE: '.AQ',
  BCXE: '.XC', CCXE: '.XD', XDUB: '.IR', XETR: '.DE', XFRA: '.F', XSTU: '.SG', XHAM: '.HM',
  XDUS: '.DU', XMUN: '.MU', XBER: '.BE', XHAN: '.HA', XPAR: '.PA', XAMS: '.AS', XBRU: '.BR',
  XLIS: '.LS', XMIL: '.MI', XMAD: '.MC', XATH: '.AT', XSTO: '.ST', XHEL: '.HE', XCSE: '.CO',
  XOSL: '.OL', XICE: '.IC', XSWX: '.SW', XWBO: '.VI', XWAR: '.WA', XPRA: '.PR', XBUD: '.BD',
  XIST: '.IS', XBSE: '.RO', XTAL: '.TL', XRIS: '.RG', XLIT: '.VS', XSHG: '.SS', XSHE: '.SZ',
  XHKG: '.HK', XTKS: '.T', XKRX: '.KS', XKOS: '.KQ', XSES: '.SI', XBKK: '.BK', XIDX: '.JK',
  XKLS: '.KL', XBOM: '.BO', XNSE: '.NS', XTAI: '.TW', ROCO: '.TWO', XASX: '.AX', XNZE: '.NZ',
  BVMF: '.SA', XBUE: '.BA', XSGO: '.SN', XTAE: '.TA', XSAU: '.SAU', XDFM: '.AE', XADS: '.AE',
  DSMD: '.QA', XJSE: '.JO', XCAI: '.CA',
};

export function yahooSymbol(asset: ScheduledAsset): string | null {
  if (asset.providerId === 'YAHOO' && asset.providerSymbol) return asset.providerSymbol;
  if (/^crypto/i.test(asset.instrumentType ?? ''))
    return `${asset.symbol.replace(/-.*/, '')}-${asset.quoteCurrency}`;
  const suffix = SUFFIXES[asset.exchangeMic ?? ''];
  return suffix === undefined ? null : asset.symbol.replace(/\./g, '-') + suffix;
}

/** The finest price history Yahoo still keeps for a time this long ago. */
function intervalFor(age: number): string | null {
  if (age < 25 * DAY) return '1m';
  if (age < 55 * DAY) return '5m';
  if (age < 720 * DAY) return '60m';
  return null;
}

export type MarketPrice =
  | { status: 'found'; price: number; at: Date }
  /** The market has not traded since then. */
  | { status: 'pending' }
  /** This security or date has no intraday prices. */
  | { status: 'unavailable' };

interface Chart {
  chart: {
    result: {
      meta: { currency: string };
      timestamp?: number[];
      indicators: { quote: { open?: (number | null)[] }[] };
    }[];
  };
}

/** The first traded price at or after `at`. */
export async function marketPrice(
  network: HostAPI['network'],
  asset: ScheduledAsset,
  currency: string,
  at: Date,
  now: Date,
): Promise<MarketPrice> {
  const symbol = yahooSymbol(asset);
  const interval = intervalFor(now.getTime() - at.getTime());
  if (!symbol || !interval) return { status: 'unavailable' };
  if (at > now) return { status: 'pending' };

  const from = Math.floor(at.getTime() / 1000);
  const to = Math.max(from + 60, Math.ceil(Math.min(at.getTime() + 7 * DAY, now.getTime()) / 1000));
  const response = await network.request({
    url: `${HOST}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&period1=${from}&period2=${to}`,
    headers: { 'User-Agent': 'recurring-transactions-addon' },
  });
  if (response.status === 404) return { status: 'unavailable' };
  if (response.status !== 200)
    throw new Error(translate('errors.marketPrice', { status: response.status }));

  const [result] = (JSON.parse(response.body) as Chart).chart.result;
  // A different currency means a different listing, so its price would be wrong.
  if (cashCurrency(result.meta.currency) !== currency) return { status: 'unavailable' };
  const opens = result.indicators.quote[0]?.open ?? [];
  const times = result.timestamp ?? [];
  const index = times.findIndex((time, i) => time >= from && (opens[i] ?? 0) > 0);
  if (index < 0) return { status: 'pending' };
  return {
    status: 'found',
    // Yahoo sends 32-bit numbers, which hold 7 digits: 151.45 arrives as 151.44999695.
    price: majorPrice(Number(opens[index]!.toPrecision(7)), result.meta.currency),
    at: new Date(times[index] * 1000),
  };
}

import { expect, it } from 'vitest';
import { yahooSymbol } from './market-price';

it('finds the Yahoo symbol for a security', () => {
  const symbol = (change: object) => yahooSymbol({ symbol: 'X', name: '', quoteCurrency: 'USD', ...change });
  expect(symbol({ symbol: 'NESN', exchangeMic: 'XSWX' })).toBe('NESN.SW');
  expect(symbol({ symbol: 'BRK.B', exchangeMic: 'XNYS' })).toBe('BRK-B');
  expect(symbol({ symbol: 'BTC', instrumentType: 'CRYPTOCURRENCY' })).toBe('BTC-USD');
  expect(symbol({ providerId: 'YAHOO', providerSymbol: 'VWRL.AS' })).toBe('VWRL.AS');
  expect(symbol({ exchangeMic: 'NOPE' })).toBeNull();
});

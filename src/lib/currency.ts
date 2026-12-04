const MINOR_UNITS: Record<string, string> = {
  GBp: 'GBP',
  GBX: 'GBP',
  ZAc: 'ZAR',
  ZAC: 'ZAR',
  ILA: 'ILS',
};

/** The currency cash moves in: shares quoted in pence are paid for in pounds. */
export const cashCurrency = (currency: string) => MINOR_UNITS[currency] ?? currency;

export const round = (value: number, digits: number) => Number(value.toFixed(digits));

export const majorPrice = (price: number, currency: string) =>
  round(currency in MINOR_UNITS ? price / 100 : price, 8);

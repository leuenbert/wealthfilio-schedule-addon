import { useQuery } from '@tanstack/react-query';
import type { AddonContext } from '@wealthfolio/addon-sdk';
import { Button } from '@wealthfolio/ui';
import { useEffect, useState } from 'react';
import { useT } from '../i18n';
import type { ScheduledAsset } from '../lib/schedule';
import { Field } from './fields';

interface Props {
  ctx: AddonContext;
  asset: ScheduledAsset | null;
  fallbackCurrency: string;
  onChange: (asset: ScheduledAsset | null) => void;
}

export function AssetSearch({ ctx, asset, fallbackCurrency, onChange }: Props) {
  const { t } = useT();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const search = useQuery({
    queryKey: ['recurring-transactions', 'search', query],
    queryFn: () => ctx.api.market.searchTicker(query),
    enabled: query.length > 1 && !asset,
  });

  if (asset)
    return (
      <div className="flex items-center justify-between gap-4 rounded-md border p-3">
        <div className="min-w-0">
          <p className="font-medium">{asset.symbol}</p>
          <p className="text-muted-foreground truncate text-sm">{asset.name}</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange(null)}>
          {t('asset.change')}
        </Button>
      </div>
    );

  return (
    <div className="space-y-2">
      <Field label={t('asset.investIn')} value={text} placeholder={t('asset.search')} onChange={setText} />
      {search.isFetching && <p className="text-muted-foreground text-sm">{t('asset.searching')}</p>}
      {search.isError && <p className="text-destructive text-sm">{t('asset.searchFailed')}</p>}
      {search.data?.length === 0 && <p className="text-muted-foreground text-sm">{t('asset.noMatches')}</p>}
      {!!search.data?.length && (
        <ul className="divide-y rounded-md border">
          {search.data.slice(0, 8).map((result) => (
            <li key={`${result.providerId}:${result.symbol}:${result.exchange}`}>
              <Button
                type="button"
                variant="ghost"
                className="h-auto w-full justify-between gap-4 py-2 text-left"
                onClick={() =>
                  onChange({
                    symbol: result.canonicalSymbol ?? result.symbol,
                    name: result.longName || result.shortName || result.symbol,
                    quoteCurrency: result.currency || fallbackCurrency,
                    assetId: result.existingAssetId,
                    exchangeMic: result.canonicalExchangeMic ?? result.exchangeMic,
                    instrumentType: result.quoteType,
                    providerId: result.providerId,
                    providerSymbol: result.providerSymbol,
                  })
                }
              >
                <span className="truncate">
                  {result.symbol} · {result.longName || result.shortName}
                </span>
                <span className="text-muted-foreground shrink-0 text-xs">
                  {result.exchangeName ?? result.exchange} {result.currency}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

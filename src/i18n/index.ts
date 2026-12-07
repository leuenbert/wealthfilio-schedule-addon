import { useAddonTranslation } from '@wealthfolio/addon-sdk';
import { useMemo } from 'react';
import { type Language, type Translate, resolveLanguage, setLanguage, translateIn } from './translate';

export * from './translate';
export { resources } from './resources';

/**
 * Translations for React components. The SDK hook supplies the host language and
 * re-renders on a change; the lookup is our own, so components, the runner and
 * toasts all resolve strings the same way.
 */
export function useT(): { t: Translate; language: Language } {
  const { language: host } = useAddonTranslation();
  const language = resolveLanguage(host);
  setLanguage(language);
  return useMemo(
    () => ({ t: (key, values) => translateIn(language, key, values), language }),
    [language],
  );
}

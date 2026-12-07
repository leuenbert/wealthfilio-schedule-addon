import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type AddonEnableFunction, registerTranslations } from '@wealthfolio/addon-sdk';
import { RecurringPage } from './components/recurring-page';
import { resources, translate as t } from './i18n';
import { localTime } from './lib/recurrence';
import { Runner } from './lib/runner';
import { pending } from './lib/schedule';

const ID = 'recurring-transactions';
const ROUTE = `/addons/${ID}`;
const CHECK_INTERVAL = 60 * 1000;

// The manifest declares no `contributes.routes` on purpose. Wealthfolio starts
// such addons at launch; with a declared route, automatic schedules would only
// post after the user opens this page.
const enable: AddonEnableFunction = (ctx) => {
  registerTranslations(resources);
  const runner = new Runner(ctx.api);

  const runNow = async () => {
    try {
      const { posted, failed } = await runner.run();
      if (posted) ctx.api.toast.success(t('addon.posted', { count: posted }));
      if (failed) ctx.api.toast.error(t('addon.failed'));
    } catch (error) {
      ctx.api.logger.error(`Recurring run failed: ${String(error)}`);
    }
  };

  const RecurringRoute = () => (
    <QueryClientProvider client={ctx.api.query.getClient() as QueryClient}>
      <RecurringPage ctx={ctx} runner={runner} runNow={runNow} />
    </QueryClientProvider>
  );

  ctx.router.add({ id: ID, path: ROUTE, component: RecurringRoute });
  const addSidebarItem = () =>
    ctx.sidebar.addItem({ id: ID, label: t('addon.sidebar'), icon: 'calendar', route: ROUTE, order: 100 });
  let sidebarItem = addSidebarItem();
  let sidebarLabel = t('addon.sidebar');
  // The sandbox keeps <html lang> on the host language. A label can't be
  // changed in place, so the item is added again under the new one.
  const languageWatch = new MutationObserver(() => {
    if (t('addon.sidebar') === sidebarLabel) return;
    sidebarItem.remove();
    sidebarItem = addSidebarItem();
    sidebarLabel = t('addon.sidebar');
  });
  languageWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

  void runNow().then(() => {
    const due = runner.getSnapshot().schedules.flatMap((schedule) => pending(schedule, localTime())).length;
    if (!due) return;
    ctx.api.toast.info(t('addon.toReview', { count: due }));
    void ctx.api.navigation.navigate(ROUTE).catch((error) =>
      ctx.api.logger.error(`Couldn't open the review page: ${String(error)}`),
    );
  });
  const timer = setInterval(() => void runNow(), CHECK_INTERVAL);

  ctx.onDisable(() => {
    clearInterval(timer);
    languageWatch.disconnect();
    runner.stop();
    sidebarItem.remove();
  });
};

export default enable;

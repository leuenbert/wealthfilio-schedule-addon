import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AddonEnableFunction } from '@wealthfolio/addon-sdk';
import { RecurringPage } from './components/recurring-page';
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
  const runner = new Runner(ctx.api);

  const runNow = async () => {
    try {
      const { posted, failed } = await runner.run();
      if (posted)
        ctx.api.toast.success(posted === 1 ? 'Posted 1 recurring transaction' : `Posted ${posted} recurring transactions`);
      if (failed) ctx.api.toast.error("Some recurring transactions couldn't be posted. Open the page to review them.");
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
  const sidebarItem = ctx.sidebar.addItem({
    id: ID,
    label: 'Recurring',
    icon: 'calendar',
    route: ROUTE,
    order: 100,
  });

  void runNow().then(() => {
    const due = runner.getSnapshot().schedules.flatMap((schedule) => pending(schedule, localTime())).length;
    if (!due) return;
    ctx.api.toast.info(due === 1 ? '1 recurring transaction to review' : `${due} recurring transactions to review`);
    void ctx.api.navigation.navigate(ROUTE).catch((error) =>
      ctx.api.logger.error(`Couldn't open the review page: ${String(error)}`),
    );
  });
  const timer = setInterval(() => void runNow(), CHECK_INTERVAL);

  ctx.onDisable(() => {
    clearInterval(timer);
    runner.stop();
    sidebarItem.remove();
  });
};

export default enable;

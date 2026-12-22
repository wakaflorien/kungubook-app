import { EmptyState, Screen } from '../../../../ui';

/** Screen 50 · Insights (charts arrive in M6). */
export default function InsightsScreen() {
  return (
    <Screen title="Insights">
      <EmptyState
        icon="monitoring"
        title="Insights are coming soon"
        body="Spending by category, cash flow and budgets will show here, based on the transactions you add."
      />
    </Screen>
  );
}

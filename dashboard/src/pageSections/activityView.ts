export function renderDashboardActivityView(): string {
  return `
      <section class="view" data-view-panel="activity">
        <article class="panel-card bots-activity-card">
          <div class="bots-activity-head">
            <div>
              <h3>Runtime activity</h3>
              <p class="bots-activity-subtitle" id="bots-activity-subtitle">Starts, stops, connection changes and errors.</p>
            </div>
            <div class="dashboard-tabs bots-activity-filter" role="group" aria-label="Show activity for">
              <button class="ghost active" type="button" data-activity-scope="messenger" aria-pressed="true">This messenger</button>
              <button class="ghost" type="button" data-activity-scope="all" aria-pressed="false">All messengers</button>
            </div>
          </div>
          <ol class="bots-activity-list" id="bots-activity-list" aria-live="polite"></ol>
          <p class="bots-empty-state" id="bots-activity-empty">No runtime activity yet. Start a messenger to see its events here.</p>
        </article>
      </section>
`;
}

export function renderDashboardActivityView(): string {
  return `
      <section class="view" data-view-panel="activity">
        <section class="bots-card">
          <header class="bots-card-head">
            <span class="bots-card-icon" aria-hidden="true"><i class="bi bi-activity"></i></span>
            <div class="bots-card-titles">
              <h3>Activity</h3>
              <p id="bots-activity-subtitle">Starts, stops, connection changes and errors.</p>
            </div>
            <div class="tabs workspace-subtabs bots-activity-filter" role="group" aria-label="Show activity for">
              <button class="ghost active" type="button" data-activity-scope="messenger" aria-pressed="true"><i class="bi bi-chat-dots" aria-hidden="true"></i>This messenger</button>
              <button class="ghost" type="button" data-activity-scope="all" aria-pressed="false"><i class="bi bi-collection" aria-hidden="true"></i>All</button>
            </div>
          </header>
          <ol class="bots-activity-list" id="bots-activity-list" aria-live="polite"></ol>
          <p class="bots-empty" id="bots-activity-empty"><i class="bi bi-moon-stars" aria-hidden="true"></i>Nothing yet. Start a messenger to see its events here.</p>
        </section>
      </section>
`;
}

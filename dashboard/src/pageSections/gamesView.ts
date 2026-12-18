export function renderDashboardGamesView(): string {
  return `
    <section class="view" data-view-panel="games" data-discord-only="true">
        <div class="games-dashboard-shell">
          <section class="bots-card games-list-card">
            <header class="bots-card-head">
              <span class="bots-card-icon" aria-hidden="true"><i class="bi bi-controller"></i></span>
              <div class="bots-card-titles"><h3>Installed games <span class="bots-count" id="games-installed-count">0</span></h3><p id="games-dashboard-status" role="status" aria-live="polite">Loading installed games…</p></div>
              <div class="bots-card-actions games-import-actions">
                <label class="bots-btn bots-btn-quiet games-import-file-label" for="games-package-file"><i class="bi bi-folder2-open" aria-hidden="true"></i><span>Choose package</span></label>
                <input id="games-package-file" type="file" accept=".uragegame.json,application/json,.json" class="hidden">
                <button class="bots-btn bots-btn-primary" id="games-import-file-button" type="button"><i class="bi bi-download" aria-hidden="true"></i><span>Import</span></button>
                <button class="bots-btn bots-btn-quiet" id="games-refresh-button" type="button"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i><span>Refresh</span></button>
              </div>
            </header>
            <div class="games-package-list" id="games-installed-list"></div>
          </section>
          <section class="bots-card games-list-card">
            <header class="bots-card-head">
              <span class="bots-card-icon" aria-hidden="true"><i class="bi bi-box-seam"></i></span>
              <div class="bots-card-titles"><h3>Available packages <span class="bots-count" id="games-available-count">0</span></h3><p>Packages are data only: they can't run code.</p></div>
            </header>
            <div class="games-package-list" id="games-available-list"></div>
          </section>
        </div>
      </section>`;
}

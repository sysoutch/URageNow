export function renderDashboardMessengerDashboardView(): string {
  return `
      <section class="view messenger-dashboard-view" data-view-panel="dashboard">
        <div class="messenger-dashboard-shell">
          <article class="panel-card messenger-dashboard-header-card">
            <div class="messenger-dashboard-head">
              <div class="messenger-dashboard-identity">
                <span class="messenger-dashboard-icon" id="messenger-dashboard-icon-badge">D</span>
                <div class="messenger-dashboard-copy">
                  <h3 id="messenger-dashboard-title">Discord</h3>
                  <div class="panel-subtitle" id="messenger-dashboard-subtitle">Connect, manage, and interact with your Discord bot and server.</div>
                </div>
                <span class="messenger-dashboard-enabled" id="messenger-dashboard-enabled-pill">Enabled</span>
              </div>
              <div class="row messenger-dashboard-head-actions">
                <button class="secondary" id="messenger-dashboard-quick-runtime-button" type="button">Start Messenger</button>
                <button class="secondary" id="messenger-dashboard-runtime-button" type="button">Runtime Control</button>
              </div>
            </div>
            <div id="messenger-dashboard-fetch-status" hidden></div>
            <div class="dashboard-tabs">
              <button class="ghost active" data-view="dashboard" type="button">Overview</button>
              <button class="ghost" data-view="messaging" data-discord-only="true" type="button">Messages</button>
              <button class="ghost" data-view="messenger" data-non-discord-only="true" type="button">Messages</button>
              <button class="ghost" data-view="guild" data-discord-only="true" type="button">Guild</button>
              <button class="ghost" data-view="games" data-discord-only="true" type="button">Games</button>
              <button class="ghost" data-view="automation" type="button">Automation</button>
              <button class="ghost" data-view="moderation" data-discord-only="true" type="button">Moderation</button>
              <button class="ghost" data-view="activity" type="button">Activity</button>
            </div>
          </article>

          <div class="bots-stats">
            <article class="bots-stat" hidden>
              <div class="messenger-dashboard-runtime-state" id="messenger-dashboard-runtime-state">Offline</div>
              <div id="messenger-dashboard-runtime-meta">Uptime: --</div>
            </article>
            <article class="bots-stat">
              <span class="bots-card-icon" aria-hidden="true"><i class="bi bi-hdd-stack"></i></span>
              <div><span class="bots-stat-label" id="messenger-dashboard-space-label">Servers</span><strong class="bots-stat-value" id="messenger-dashboard-space-count">0</strong><small id="messenger-dashboard-space-subtitle">No server selected</small></div>
            </article>
            <article class="bots-stat">
              <span class="bots-card-icon" aria-hidden="true"><i class="bi bi-people"></i></span>
              <div><span class="bots-stat-label" id="messenger-dashboard-member-label">Members</span><strong class="bots-stat-value" id="messenger-dashboard-member-count">0</strong><small id="messenger-dashboard-member-subtitle">No member cache yet</small></div>
            </article>
            <article class="bots-stat">
              <span class="bots-card-icon" aria-hidden="true"><i class="bi bi-hash"></i></span>
              <div><span class="bots-stat-label" id="messenger-dashboard-channel-label">Channels</span><strong class="bots-stat-value" id="messenger-dashboard-channel-count">0</strong><small id="messenger-dashboard-channel-subtitle"></small></div>
            </article>
            <article class="bots-stat">
              <span class="bots-card-icon" aria-hidden="true"><i class="bi bi-activity"></i></span>
              <div><span class="bots-stat-label">Runtime events</span><strong class="bots-stat-value" id="messenger-dashboard-message-count">0</strong><small id="messenger-dashboard-message-subtitle">No activity yet</small></div>
            </article>
          </div>

          <div class="bots-overview-grid">
            <section class="bots-card">
              <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-clock-history"></i></span><div class="bots-card-titles"><h3 id="messenger-dashboard-recent-title">Recent events</h3></div></header>
              <div class="bots-card-body">
                <div class="messenger-dashboard-message-list" id="messenger-dashboard-recent-list"></div>
              </div>
            </section>
            <section class="bots-card">
              <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-robot"></i></span><div class="bots-card-titles"><h3>Bot</h3></div></header>
              <div class="bots-card-body">
                <div class="bots-row"><span class="bots-row-label">Name</span><strong class="bots-value" id="messenger-dashboard-bot-name">URage Bot</strong></div>
                <div class="bots-row"><span class="bots-row-label" id="messenger-dashboard-bot-id-label">Bot ID</span><strong class="bots-value" id="messenger-dashboard-bot-id">Unknown</strong></div>
                <div class="bots-row"><span class="bots-row-label">Running since</span><strong class="bots-value" id="messenger-dashboard-connected-since">Unknown</strong></div>
                <div class="bots-row"><span class="bots-row-label">Credentials</span><strong class="bots-value" id="messenger-dashboard-permissions">Configured</strong></div>
              </div>
            </section>
            <section class="bots-card">
              <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-hdd-network"></i></span><div class="bots-card-titles"><h3 id="messenger-dashboard-space-title">Server info</h3></div></header>
              <div class="bots-card-body">
                <div class="bots-row"><span class="bots-row-label" id="messenger-dashboard-server-name-label">Server name</span><strong class="bots-value" id="messenger-dashboard-server-name">None</strong></div>
                <div class="bots-row"><span class="bots-row-label" id="messenger-dashboard-server-id-label">Server ID</span><strong class="bots-value" id="messenger-dashboard-server-id">None</strong></div>
                <div class="bots-row"><span class="bots-row-label" id="messenger-dashboard-server-region-label">Channel</span><strong class="bots-value" id="messenger-dashboard-server-region">None</strong></div>
                <div class="bots-row"><span class="bots-row-label" id="messenger-dashboard-server-members-label">Members</span><strong class="bots-value" id="messenger-dashboard-server-members">0</strong></div>
              </div>
            </section>
            <section class="bots-card" data-discord-only="true">
              <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-lightning-charge"></i></span><div class="bots-card-titles"><h3>Shortcuts</h3></div></header>
              <div class="bots-card-body">
                <button class="bots-shortcut" id="messenger-dashboard-send-message-button" type="button"><i class="bi bi-send" aria-hidden="true"></i><span>Write a message</span><i class="bi bi-chevron-right" aria-hidden="true"></i></button>
                <button class="bots-shortcut" id="messenger-dashboard-load-messages-button" type="button"><i class="bi bi-chat-left-text" aria-hidden="true"></i><span>See recent bot messages</span><i class="bi bi-chevron-right" aria-hidden="true"></i></button>
                <button class="bots-shortcut" id="messenger-dashboard-view-server-button" type="button"><i class="bi bi-sliders" aria-hidden="true"></i><span>Server settings</span><i class="bi bi-chevron-right" aria-hidden="true"></i></button>
                <button class="bots-shortcut" id="messenger-dashboard-open-browser-button" type="button"><i class="bi bi-box-arrow-up-right" aria-hidden="true"></i><span>Open in Discord</span><i class="bi bi-chevron-right" aria-hidden="true"></i></button>
                <button class="bots-shortcut" id="messenger-dashboard-refresh-guilds-button" type="button"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i><span>Reload servers and channels</span><i class="bi bi-chevron-right" aria-hidden="true"></i></button>
              </div>
            </section>
          </div>
          <div hidden>
            <button id="messenger-dashboard-load-channels-button" type="button">Load channels</button>
            <button id="messenger-dashboard-view-bot-button" type="button">Open Bot View</button>
            <span id="messenger-dashboard-activity-label"></span><div id="messenger-dashboard-activity-bars"></div>
            <span id="messenger-dashboard-command-title"></span><div id="messenger-dashboard-command-list"></div>
          </div>
        </div>
      </section>`;
}

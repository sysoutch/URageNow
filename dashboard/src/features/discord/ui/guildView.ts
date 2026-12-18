import { renderDashboardGuildOverviewPanels } from "./guildPanelsOverview.js";
import { renderDashboardGuildChannelsPanels } from "./guildPanelsChannels.js";
import { renderDashboardGuildBotPanels } from "./guildPanelsBot.js";
import { renderDashboardGuildInvitesCommandsPanels } from "./guildPanelsInvitesCommands.js";
import { renderDashboardGuildRodPanels } from "./guildPanelsRod.js";

export function renderDashboardGuildView(): string {
  return `
      <section class="view" data-view-panel="guild" data-discord-only="true">
        <div class="tabs workspace-subtabs">
          <button class="ghost active" type="button" data-subview="guild-overview"><i class="bi bi-people" aria-hidden="true"></i>People</button>
          <button class="ghost" type="button" data-subview="guild-channels"><i class="bi bi-hash" aria-hidden="true"></i>Channels</button>
          <button class="ghost" type="button" data-subview="guild-invites"><i class="bi bi-envelope-open" aria-hidden="true"></i>Invites</button>
          <button class="ghost" type="button" data-subview="guild-bot"><i class="bi bi-robot" aria-hidden="true"></i>Bot</button>
          <button class="ghost" type="button" data-subview="guild-commands"><i class="bi bi-slash-square" aria-hidden="true"></i>Commands</button>
          <button class="ghost" type="button" data-subview="guild-rod"><i class="bi bi-stars" aria-hidden="true"></i>LazyDev</button>
        </div>
${renderDashboardGuildOverviewPanels()}
${renderDashboardGuildChannelsPanels()}
${renderDashboardGuildBotPanels()}
${renderDashboardGuildInvitesCommandsPanels()}
${renderDashboardGuildRodPanels()}
      </section>
`;
}

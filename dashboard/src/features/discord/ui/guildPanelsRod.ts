import { botsButton, botsCard, botsTextArea } from "./botsFormParts.js";

export function renderDashboardGuildRodPanels(): string {
  return `
        <div class="bots-split" data-subview-panel="guild-rod">
          ${botsCard({
            icon: "bi-stars",
            title: "Plan channels with LazyDev",
            copy: "Describe the server you want, or ask for a review of this one.",
            body: `${botsTextArea("guild-ai-prompt", "What do you want?", "A cozy indie game server with announcements, devlogs, bug reports, off-topic chat and voice hangouts.", { rows: 6 })}
              <div class="bots-actions">${botsButton("plan-guild-channels-button", "Plan channels", "bi-diagram-3", "primary")}${botsButton("run-guild-audit-button", "Review server", "bi-clipboard-check")}</div>
              <div class="bots-result bots-result-text" id="guild-ai-output">No LazyDev guild action run yet.</div>`
          })}
          ${botsCard({
            icon: "bi-diagram-3",
            title: "Planned channels",
            copy: "Nothing is created until you say so.",
            body: `<div class="bots-list" id="guild-channel-plan-list"></div>
              <div class="bots-actions">${botsButton("apply-guild-channel-plan-button", "Create these", "bi-check2", "primary")}${botsButton("clear-guild-channel-plan-button", "Clear plan", "bi-x-lg")}</div>`
          })}
        </div>
`;
}

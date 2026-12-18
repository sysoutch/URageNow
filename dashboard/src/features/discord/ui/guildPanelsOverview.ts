import { botsButton, botsCard, botsInput, botsRow, botsSelect, botsSwitch, botsTextArea } from "./botsFormParts.js";

export function renderDashboardGuildOverviewPanels(): string {
  return `
        <div class="bots-card-row" data-subview-panel="guild-overview">${[
          botsCard({
            icon: "bi-emoji-smile",
            title: "Welcome message",
            copy: "Posted when someone joins.",
            body: `${botsSwitch("welcome-enabled", "Welcome new members")}
              ${botsTextArea("welcome-message", "Message", "Welcome to {server}, {user}!", { hint: "You can use {user}, {username} and {server}." })}
              <div class="bots-actions">${botsButton("save-welcome-button", "Save welcome", "bi-check2", "primary")}</div>`
          }),
          botsCard({
            icon: "bi-person-badge",
            title: "Member roles",
            copy: "Give or take a role.",
            body: `${botsRow("Member", `<span class="bots-value" data-selected-member>Pick one in the rail's direct messages</span>`)}
              ${botsSelect("role-select", "Role", [])}
              <div class="bots-actions">${botsButton("assign-role-button", "Give role", "bi-person-plus", "primary")}${botsButton("remove-role-button", "Take role", "bi-person-dash")}</div>`
          }),
          botsCard({
            icon: "bi-123",
            title: "Member counter",
            copy: "Keeps a channel's name up to date with the member count.",
            body: `${botsSelect("member-counter-channel-select", "Channel", [])}
              ${botsInput("member-counter-template", "Channel name", "Members: {count}", { hint: "{count} becomes the number." })}
              ${botsRow("Status", `<span class="bots-value" id="member-counter-channel-chip">Disabled</span>`)}
              <div class="bots-actions">${botsButton("save-member-counter-button", "Save counter", "bi-check2", "primary")}${botsButton("refresh-member-counter-button", "Update now", "bi-arrow-repeat")}${botsButton("clear-member-counter-button", "Turn off", "bi-power")}</div>`
          })
        ].join("")}
        </div>
`;
}

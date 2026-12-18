import { botsButton, botsCard, botsNumber, botsSelect, botsSwitch } from "./botsFormParts.js";

export function renderDashboardGuildInvitesCommandsPanels(): string {
  return `
        <div class="bots-card-row" data-subview-panel="guild-invites">${[
          botsCard({
            icon: "bi-envelope-open",
            title: "Server invites",
            copy: "Pick one to replace or delete it.",
            body: `<div class="bots-list" id="guild-invite-list"></div>
              <div class="bots-actions">${botsButton("replace-guild-invite-button", "Replace", "bi-arrow-repeat")}${botsButton("delete-guild-invite-button", "Delete", "bi-trash3", "danger")}</div>
              <p class="bots-note">Discord can't edit an invite. Replace makes a new one with the settings under New invite.</p>`
          }),
          botsCard({
            icon: "bi-plus-square",
            title: "New invite",
            body: `${botsSelect("invite-channel-select", "Channel", [])}
              ${botsNumber("invite-max-age", "Expires after", "s", { min: 0, hint: "0 means never." })}
              ${botsNumber("invite-max-uses", "Uses", "max", { min: 0, hint: "0 means unlimited." })}
              ${botsSwitch("invite-temporary", "Temporary membership")}
              ${botsSwitch("invite-unique", "Always make a new link", { checked: true })}
              <div class="bots-actions">${botsButton("create-guild-invite-button", "Create invite", "bi-plus-lg", "primary")}</div>`
          }),
          botsCard({
            icon: "bi-robot",
            title: "Add the bot to a server",
            copy: "Discord asks you to approve it.",
            body: `<div class="bots-result bots-result-link" id="invite-link-output">Pick a server to get the bot's invite link.</div>
              <div class="bots-actions">${botsButton("open-invite-link-button", "Open link", "bi-box-arrow-up-right", "primary")}${botsButton("copy-invite-link-button", "Copy link", "bi-clipboard")}</div>`
          })
        ].join("")}
        </div>

        <div class="bots-form" id="guild-commands-form" data-subview-panel="guild-commands" data-form-save="save-guild-command-settings-button">
          <div class="bots-form-bar">
            <span class="bots-form-state" data-form-state>All changes saved</span>
            ${botsButton("sync-guild-commands-button", "Sync to Discord", "bi-arrow-repeat")}
            ${botsButton("save-guild-command-settings-button", "Save commands", "bi-check2", "primary")}
          </div>
          <div class="bots-stack">
            ${botsCard({
              icon: "bi-slash-square",
              title: "Only in this server",
              copy: "Commands that are off everywhere else. New ones show up in Discord after a sync.",
              body: `<div class="bots-command-list" id="guild-command-enable-list"></div>`
            })}
            ${botsCard({
              icon: "bi-globe2",
              title: "From all servers",
              copy: "Switch one off and the bot refuses it here. Discord still lists it.",
              body: `<div class="bots-command-list" id="guild-command-disable-list"></div>`
            })}
          </div>
        </div>
`;
}

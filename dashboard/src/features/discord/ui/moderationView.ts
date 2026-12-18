import { botsButton, botsCard, botsNumber, botsPicker, botsRow, botsSelect, botsSwitch, botsTextArea } from "./botsFormParts.js";

function roleChooser(prefix: string, label: string, hint: string, defaultName: string): string {
  return botsRow(label, `
                <div class="bots-inline">
                  <select id="${prefix}-role-select" aria-label="${label}"></select>
                  <details class="bots-create">
                    <summary class="bots-btn bots-btn-quiet" title="Create a new role for this"><i class="bi bi-plus-lg" aria-hidden="true"></i><span>New</span></summary>
                    <div class="bots-create-pop">
                      <input id="${prefix}-role-name" placeholder="${defaultName}" aria-label="New role name">
                      ${botsButton(`create-${prefix}-role-button`, "Create", "bi-check-lg", "primary")}
                    </div>
                  </details>
                </div>`, { hint, forId: `${prefix}-role-select`, stack: true });
}

export function renderDashboardModerationView(): string {
  const rules = [
    botsCard({
      icon: "bi-shield-exclamation",
      title: "Spam filter",
      copy: "Text rules, blocked links and timeouts for repeat posts.",
      body: [
        botsSwitch("anti-spam-enabled", "Filter spam", { checked: true }),
        botsSwitch("anti-spam-timeouts", "Time out spammers", { checked: true }),
        botsSwitch("anti-spam-images", "Check images with Llava", { checked: true }),
        botsNumber("anti-spam-window-seconds", "Duplicate window", "s", { min: 5, step: 5, hint: "Same message again within this time counts as spam." }),
        botsNumber("anti-spam-timeout-minutes", "Timeout length", "min", { min: 1 }),
        botsTextArea("anti-spam-text-rules", "Spam patterns", "One regex per line&#10;cheap\\s+nitro", { hint: "Regular expressions, one per line." }),
        botsTextArea("anti-spam-link-rules", "Blocked links", "One wildcard per line&#10;discord.gg/*", { hint: "Wildcards, one per line." })
      ].join("")
    }),
    botsCard({
      icon: "bi-images",
      title: "Image scanning",
      copy: "Where every image is checked, and what counts as bad.",
      body: [
        botsPicker("antiSpamImageScanChannelIds", "Scan every image in", "channel", { empty: "No channels" }),
        botsSwitch("anti-spam-image-flag-spam", "Flag spam and scams", { checked: true }),
        botsSwitch("anti-spam-image-flag-nsfw", "Flag NSFW", { checked: true }),
        botsSwitch("anti-spam-image-flag-crypto-spam", "Flag crypto spam", { checked: true }),
        botsSwitch("anti-spam-image-flag-crypto-image", "Flag crypto imagery", { checked: true }),
        botsSwitch("anti-spam-temp-hold-enabled", "Hold images until checked", { hint: "Gives the poster the temporary block role while the scan runs." }),
        botsNumber("anti-spam-temp-hold-seconds", "Minimum hold", "s", { min: 0 })
      ].join("")
    }),
    botsCard({
      icon: "bi-person-lock",
      title: "Hold and investigation roles",
      copy: "Saved as soon as you pick one.",
      body: [
        roleChooser("temp-block", "Temporary block role", "Blocks images and link previews while a scan runs.", "Image hold"),
        roleChooser("investigation", "Investigation role", "Confirmed scam-image posters move here.", "Investigation")
      ].join("")
    }),
    botsCard({
      icon: "bi-funnel",
      title: "Exceptions and alerts",
      body: [
        botsPicker("antiSpamExcludedChannelIds", "Skip these channels", "channel", { empty: "None" }),
        botsPicker("antiSpamExcludedRoleIds", "Skip members with", "role", { empty: "No roles" }),
        botsPicker("antiSpamAlertChannelId", "Send alerts to", "channel", { multi: false, empty: "No alerts" })
      ].join("")
    }),
    botsCard({
      icon: "bi-bullseye",
      title: "Honeypot",
      copy: "A trap channel: anyone who posts there is stopped at once.",
      body: [
        botsSwitch("honeypot-enabled", "Use a honeypot"),
        botsPicker("honeypotChannelId", "Trap channel", "channel", { multi: false, empty: "Not set" }),
        botsSwitch("honeypot-trigger-text", "Trigger on text", { checked: true }),
        botsSwitch("honeypot-trigger-files", "Trigger on files", { checked: true }),
        botsSwitch("honeypot-trigger-links", "Trigger on links", { checked: true }),
        botsSelect("honeypot-immediate-action", "Then", [["timeout", "Time out"], ["kick", "Kick"], ["ban", "Ban"]]),
        botsNumber("honeypot-timeout-minutes", "Timeout length", "min", { min: 1 }),
        botsSwitch("honeypot-remove-message", "Delete the message", { checked: true }),
        botsPicker("honeypotBackupChannelId", "Copy messages to", "channel", { multi: false, empty: "Nowhere" })
      ].join("")
    }),
    botsCard({
      icon: "bi-shield-check",
      title: "Protected members",
      copy: "Never moderated. Admins and moderators already are.",
      body: [
        botsPicker("protectedRoleIds", "Protected roles", "role", { empty: "Discord permissions only" }),
        botsPicker("protectedUserIds", "Protected members", "user", { empty: "Discord permissions only" }),
        botsPicker("honeypotExcludedChannelIds", "Honeypot ignores channels", "channel", { empty: "None" }),
        botsPicker("honeypotExcludedRoleIds", "Honeypot ignores roles", "role", { empty: "None" })
      ].join("")
    }),
    botsCard({
      icon: "bi-patch-check",
      title: "Verification",
      copy: "How a stopped member proves they are human.",
      body: [
        botsSwitch("honeypot-dm-enabled", "DM a verify button", { checked: true }),
        botsTextArea("honeypot-dm-message", "DM text", "Explain why they were stopped and how to verify."),
        botsPicker("honeypotReviewChannelId", "Review requests in", "channel", { multi: false, empty: "Not set" }),
        botsSelect("honeypot-post-verify-action", "After verifying", [["remove-timeout", "Remove the timeout"], ["unban", "Unban"], ["none", "Only notify staff"]]),
        botsNumber("honeypot-verification-window-days", "Time to verify", "days", { min: 1 }),
        botsSelect("honeypot-unverified-action", "If they don't", [["ban", "Ban"], ["kick", "Kick"], ["none", "Do nothing"]], { hint: "Kicks can't be undone automatically." })
      ].join("")
    })
  ].join("");

  return `
      <section class="view" data-view-panel="moderation" data-discord-only="true">
        <div class="tabs workspace-subtabs">
          <button class="ghost active" type="button" data-subview="moderation-rules"><i class="bi bi-sliders" aria-hidden="true"></i>Rules</button>
          <button class="ghost" type="button" data-subview="moderation-simulator"><i class="bi bi-play-circle" aria-hidden="true"></i>Simulator</button>
          <button class="ghost" type="button" data-subview="moderation-log"><i class="bi bi-journal-text" aria-hidden="true"></i>Log</button>
        </div>
        <div class="bots-form" id="moderation-form" data-subview-panel="moderation-rules" data-form-save="save-anti-spam-button">
          <div class="bots-form-bar">
            <span class="bots-form-state" data-form-state>All changes saved</span>
            ${botsButton("save-anti-spam-button", "Save moderation", "bi-check2", "primary")}
          </div>
          <div class="bots-card-grid">${rules}
          </div>
        </div>
        <div class="bots-split" data-subview-panel="moderation-simulator">
          ${botsCard({
            icon: "bi-play-circle",
            title: "Test a message",
            copy: "Runs your saved rules on a sample. Nothing is sent or deleted.",
            body: `
              ${botsTextArea("moderation-test-text", "Message", "Paste the message to test.", { rows: 4 })}
              ${botsRow("Images", `
                <div class="ai-dropzone bots-dropzone" id="moderation-dropzone" tabindex="0">
                  <i class="bi bi-cloud-arrow-up" aria-hidden="true"></i>
                  <span>Drop, paste or <button type="button" class="bots-link" id="browse-moderation-images-button">browse</button> images</span>
                </div>
                <input id="moderation-image-input" type="file" accept="image/*" multiple hidden>
                <div class="bots-thumbs" id="moderation-image-list"></div>`, { stack: true })}
              <div class="bots-actions">
                ${botsButton("simulate-moderation-button", "Run test", "bi-play-fill", "primary")}
                ${botsButton("clear-moderation-images-button", "Clear images", "bi-images")}
                ${botsButton("clear-moderation-simulation-button", "Reset", "bi-arrow-counterclockwise")}
              </div>`
          })}
          ${botsCard({
            icon: "bi-clipboard-data",
            title: "Result",
            body: `<pre class="bots-result" id="moderation-simulation-output">No test run yet.</pre>`
          })}
        </div>
        <div class="bots-card-grid" data-subview-panel="moderation-log">
          ${botsCard({
            icon: "bi-journal-text",
            title: "Moderation log",
            copy: "What the bot did, newest first.",
            wide: true,
            body: `<div class="list tall-list bots-log" id="feed-moderation"></div>`
          })}
        </div>
      </section>
`;
}

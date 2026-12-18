import { botsButton, botsCard, botsRow, botsSelect, botsSwitch, botsTextArea } from "./botsFormParts.js";

export function renderDashboardMessagingView(): string {
  return `
      <section class="view" data-view-panel="messaging" data-discord-only="true">
        <div class="bots-chat">
          <section class="bots-card bots-chat-main">
            <header class="bots-card-head">
              <span class="bots-card-icon" aria-hidden="true"><i class="bi bi-hash"></i></span>
              <div class="bots-card-titles">
                <h3 id="messaging-selected-channel-chip">No channel selected</h3>
                <p id="bot-messages-refresh-status">Bot messages not loaded yet.</p>
              </div>
              <div class="bots-card-actions">
                ${botsButton("messaging-new-chat-button", "Clear", "bi-eraser", "quiet", ` title="Empty every text box here"`)}
                ${botsButton("refresh-bot-messages-button", "Refresh", "bi-arrow-clockwise")}
              </div>
            </header>
            <div class="bots-chat-feed" id="bot-message-list" aria-label="Recent bot messages"></div>
            <div class="bots-composer">
              <textarea id="channel-message" rows="3" aria-label="Message" placeholder="Pick a channel in the rail first"></textarea>
              <div class="bots-composer-bar">
                <div class="bots-chat-status" id="main-output" role="status">Ready.</div>
                ${botsButton("send-channel-button", "Send", "bi-send-fill", "primary", ` title="Send (Ctrl+Enter)"`)}
              </div>
            </div>
          </section>

          <div class="bots-chat-side">
            ${botsCard({
              icon: "bi-stars",
              title: "Let LazyDev write it",
              body: `${botsTextArea("llm-prompt", "Prompt", "Announce this week's playtest in two friendly sentences.")}
              ${botsSwitch("require-confirmation", "Show me a draft first", { checked: true })}
              <div class="bots-result bots-result-text" id="lazydev-draft-preview" hidden></div>
              <div class="bots-actions">${botsButton("ask-to-channel-button", "Write", "bi-stars", "primary")}${botsButton("confirm-latest-button", "Post draft", "bi-check2")}</div>`
            })}
            ${botsCard({
              icon: "bi-pencil-square",
              title: "Edit a bot message",
              copy: `<span id="bot-message-time-chip">Pick a recent bot message to edit</span>`,
              body: `
              <span id="bot-message-id-chip" hidden>No bot message selected</span>
              <textarea id="bot-message-edit-text" rows="4" aria-label="Message text" placeholder="Pick a message on the left"></textarea>
              <details class="bots-more">
                <summary><i class="bi bi-eye" aria-hidden="true"></i>Current message</summary>
                <div class="bots-result bots-result-text" id="bot-message-preview">Select a recent bot message to preview it here.</div>
              </details>
              <div class="bots-actions">${botsButton("save-bot-message-button", "Save edit", "bi-check2", "primary")}</div>`
            })}
            ${botsCard({
              icon: "bi-person-lines-fill",
              title: "Direct message",
              copy: `<span id="messaging-selected-user-chip">No user selected</span>`,
              actions: botsButton("refresh-dm-conversation-button", "Refresh", "bi-arrow-clockwise"),
              body: `
              <p class="bots-note" id="dm-conversation-status">Pick a direct message in the rail.</p>
              <div class="bots-dm-list" id="dm-conversation-list" aria-live="polite"></div>
              <textarea id="dm-message" rows="2" aria-label="Direct message" placeholder="Pick a direct message in the rail first"></textarea>
              <div class="bots-actions">${botsButton("send-dm-button", "Send DM", "bi-send", "primary")}</div>`
            })}
            ${botsCard({
              icon: "bi-megaphone",
              title: "Promo posts",
              copy: "Finds the current deal and posts it in this channel.",
              body: `${botsRow("Unity Publisher Gift", botsButton("post-gift-button", "Post", "bi-gift"))}
              ${botsRow("Humble Software", botsButton("post-humble-button", "Post", "bi-box-seam"))}
              <div class="bots-hidden-controls" hidden>
                ${botsSelect("messaging-quick-preset-select", "Preset", [["unity-publisher-gift", "Unity Publisher Gift"], ["humble-software", "Humble Software Bundles"]])}
                ${botsButton("run-messaging-quick-preset-button", "Run preset", "bi-play-fill")}
              </div>`
            })}
            ${botsCard({
              icon: "bi-incognito",
              title: "Image privacy",
              copy: "Removes prompts and camera data from images before they go out.",
              body: `${botsSwitch("strip-metadata-webui", "Images sent from here", { checked: true })}
              ${botsSwitch("strip-metadata-discord", "Images sent by the bot", { checked: true })}`
            })}
          </div>
        </div>
      </section>`;
}

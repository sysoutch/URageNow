import { botsButton, botsCard, botsInput, botsNumber, botsRow, botsSelect, botsSwitch, botsTextArea } from "./botsFormParts.js";

const archiveTimes: Array<[string, string]> = [["60", "1 hour"], ["1440", "24 hours"], ["4320", "3 days"], ["10080", "7 days"]];

export function renderDashboardGuildChannelsPanels(): string {
  return `
        <div class="bots-card-grid" data-subview-panel="guild-channels">${[
          botsCard({
            icon: "bi-sliders",
            title: "Channel settings",
            copy: `<span id="channel-settings-chip">No channel selected</span>`,
            id: "channel-settings-card",
            body: `<p class="bots-note" id="channel-settings-edit-hint">Pick a channel in the rail to edit it.</p>
              ${botsInput("channel-settings-name", "Name", "channel-name")}
              ${botsTextArea("channel-settings-topic", "Topic", "What this channel is for", { rows: 2 })}
              ${botsSelect("channel-settings-category", "Category", [])}
              ${botsSwitch("channel-settings-nsfw", "NSFW")}
              ${botsNumber("channel-settings-slowmode", "Slowmode", "s", { min: 0 })}
              ${botsSelect("channel-settings-auto-archive", "Archive threads after", archiveTimes)}
              <div class="bots-actions">${botsButton("save-channel-settings-button", "Save channel", "bi-check2", "primary")}</div>`
          }),
          botsCard({
            icon: "bi-lightning-charge",
            title: "Use this channel for",
            copy: "Applies to the channel picked in the rail.",
            body: `${botsRow("Welcome messages", botsButton("channel-set-welcome-button", "Use here", "bi-emoji-smile"))}
              ${botsRow("Image scanning", `<div class="bots-inline">${botsButton("channel-set-image-scan-button", "Scan", "bi-images")}${botsButton("channel-clear-image-scan-button", "Stop", "bi-slash-circle")}</div>`)}`
          }),
          botsCard({
            icon: "bi-plus-square",
            title: "New channel",
            body: `${botsInput("create-channel-name", "Name", "new-channel")}
              ${botsSelect("create-channel-type", "Type", [["text", "Text"], ["announcement", "Announcement"], ["voice", "Voice"], ["category", "Category"]])}
              ${botsSelect("create-channel-parent-category", "Category", [])}
              ${botsTextArea("create-channel-topic", "Topic", "Optional", { rows: 2 })}
              <div class="bots-actions">${botsButton("create-channel-button", "Create channel", "bi-plus-lg", "primary")}</div>`
          }),
          botsCard({
            icon: "bi-chat-square-dots",
            title: "New thread",
            copy: "Starts in the channel picked in the rail.",
            body: `${botsInput("create-thread-name", "Name", "follow-up")}
              ${botsTextArea("create-thread-message", "First message", "What the thread is about")}
              ${botsSelect("create-thread-auto-archive", "Archive after", archiveTimes)}
              <div class="bots-actions">${botsButton("create-thread-button", "Start thread", "bi-chat-square-dots", "primary")}</div>`
          }),
          botsCard({
            icon: "bi-postcard",
            title: "New forum post",
            copy: "Needs a forum channel picked in the rail.",
            body: `${botsInput("create-post-title", "Title", "Post title")}
              ${botsTextArea("create-post-content", "Text", "Write the post")}
              <div class="bots-actions">${botsButton("create-post-button", "Publish post", "bi-send", "primary")}</div>`
          })
        ].join("")}
        </div>
`;
}

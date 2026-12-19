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
          }),
          botsCard({
            icon: "bi-collection",
            title: "Move a category into a forum",
            copy: "Creates a forum channel with one post for every text channel you pick. Nothing is deleted.",
            id: "forum-move-card",
            wide: true,
            body: `<div class="bots-forum-move">
              <div>
                ${botsSelect("forum-move-category", "Category", [])}
                ${botsInput("forum-move-name", "Forum name", "resources", { hint: "Use the name of an existing forum in this category to add to it." })}
                ${botsSelect("forum-move-messages", "Copy messages", [["all", "All messages"], ["recent", "Last 100 per channel"], ["none", "None, topic only"]])}
                ${botsSelect("forum-move-old-channels", "Old channels", [["keep", "Leave as they are"], ["link", "Post a link to the new post"], ["read-only", "Post a link, make read-only"]])}
                <p class="bots-note" id="forum-move-hint"></p>
                <div class="bots-actions">${botsButton("forum-move-start-button", "Create forum", "bi-collection", "primary")}${botsButton("forum-move-stop-button", "Stop", "bi-stop-fill", "danger", " hidden")}</div>
                <div class="bots-forum-progress" id="forum-move-progress" role="status" hidden><progress></progress><p></p></div>
              </div>
              <div>
                <div class="bots-forum-list-head"><span>Post title</span><span id="forum-move-count"></span>${botsButton("forum-move-all-button", "Select none", "bi-check2-square")}</div>
                <div class="bots-forum-list" id="forum-move-list"></div>
              </div>
            </div>`
          })
        ].join("")}
        </div>
`;
}

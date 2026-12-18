import { botsButton, botsCard, botsNumber, botsPicker, botsSelect, botsSwitch } from "./botsFormParts.js";

// Everything the bot may do on its own, grouped by what it touches.
const selfTaskGroups: Array<{ title: string; icon: string; actions: Array<[string, string]> }> = [
  {
    title: "Channels",
    icon: "bi-hash",
    actions: [
      ["create_channel", "Create channels"], ["rename_channel", "Rename channels"], ["move_channel", "Move channels"],
      ["update_channel_settings", "Change channel settings"], ["set_channel_role_permissions", "Change who can see a channel"],
      ["set_channel_slowmode", "Set slowmode"], ["list_channels", "List channels"], ["explain_channel_permissions", "Explain permissions"]
    ]
  },
  {
    title: "Messages and threads",
    icon: "bi-chat-dots",
    actions: [
      ["send_message", "Send messages"], ["edit_bot_message", "Edit its own messages"], ["create_thread", "Start threads"],
      ["create_post", "Create forum posts"], ["archive_thread", "Archive threads"], ["lock_thread", "Lock threads"]
    ]
  },
  {
    title: "Roles and members",
    icon: "bi-person-badge",
    actions: [
      ["create_role", "Create roles"], ["rename_role", "Rename roles"], ["assign_role", "Give a role"], ["assign_roles", "Give several roles"],
      ["remove_role", "Take a role"], ["remove_roles", "Take several roles"], ["list_roles", "List roles"], ["list_members", "List members"]
    ]
  },
  {
    title: "Invites and setup",
    icon: "bi-gear",
    actions: [
      ["create_invite", "Create invites"], ["replace_invite", "Replace invites"], ["delete_invite", "Delete invites"], ["list_invites", "List invites"],
      ["set_welcome_channel", "Set the welcome channel"], ["set_welcome_message", "Set the welcome message"],
      ["set_member_counter", "Set the member counter"], ["set_chat_mode", "Set chat mode"]
    ]
  }
];

const mediaRulesExample = `[
  {
    "enabled": true,
    "sourceChannelId": "channel that receives uploads",
    "resultChannelId": "channel for generated results",
    "allowedRoleIds": [],
    "allowedUserIds": [],
    "imageActions": ["generate-3d-model", "create-pixel-art"],
    "modelActions": ["generate-lowpoly", "generate-highpoly"]
  }
]`;

export function renderDashboardGuildBotPanels(): string {
  const selfTasks = selfTaskGroups.map(group => `
                <fieldset class="bots-check-group">
                  <legend><i class="bi ${group.icon}" aria-hidden="true"></i>${group.title}</legend>
                  ${group.actions.map(([action, label]) => `<label class="bots-check"><input data-self-task-action="${action}" type="checkbox" checked><span>${label}</span></label>`).join("")}
                </fieldset>`).join("");
  return `
        <div class="bots-form" id="guild-bot-form" data-subview-panel="guild-bot" data-form-save="save-bot-mode-button">
          <div class="bots-form-bar">
            <span class="bots-form-state" data-form-state>All changes saved</span>
            ${botsButton("save-bot-mode-button", "Save bot", "bi-check2", "primary")}
          </div>
          <div class="bots-card-row">${[
            botsCard({
              icon: "bi-robot",
              title: "Behaviour",
              copy: "How the bot acts in this server.",
              body: [
                botsSelect("bot-mode-select", "Mode", [["normal", "Normal bot"], ["act-on-user-behalf", "Act for a user"], ["act-on-itself", "Act on its own"]], { hint: "Acting for a user never logs in as them." }),
                botsSelect("bot-acting-preset-select", "Acts like", [["user", "User"], ["mod", "Mod"], ["admin", "Admin"]]),
                botsPicker("autonomousStatusChannelId", "Status updates in", "channel", { multi: false, empty: "Off" }),
                botsSwitch("autonomous-heartbeat-enabled", "Check in regularly"),
                botsNumber("autonomous-heartbeat-minutes", "Every", "min", { min: 1 }),
                botsSwitch("autonomous-reply-to-mentions", "Reply to mentions on its own")
              ].join("")
            }),
            botsCard({
              icon: "bi-chat-heart",
              title: "Chat safety",
              copy: "Limits for what chat can make the bot do.",
              body: [
                botsSwitch("bot-safety-require-mention", "Only answer mentions and replies"),
                botsSwitch("bot-safety-suggest-only", "Suggest, never act"),
                botsSwitch("bot-safety-role-suggestions", "May suggest roles"),
                botsSwitch("bot-safety-channel-suggestions", "May suggest channels"),
                botsSwitch("bot-safety-promotion-suggestions", "May suggest promotions"),
                botsSwitch("bot-safety-chat-self-tasks", "Chat can start tasks"),
                botsSwitch("bot-safety-chat-self-tasks-admin-only", "Only admins can start tasks", { checked: true }),
                botsNumber("bot-safety-chat-task-confidence", "Minimum confidence", "%", { hint: "How sure the bot must be before it starts one." })
              ].join("")
            }),
            botsCard({
              icon: "bi-collection",
              title: "Image pools",
              copy: "Who may add to the verified pool. Admins always can.",
              body: [
                botsPicker("imagePoolVerifiedRoleIds", "Roles", "role", { empty: "Admins only" }),
                botsPicker("imagePoolVerifiedUserIds", "Members", "user", { empty: "Admins only" }),
                `
              <details class="bots-more">
                <summary><i class="bi bi-braces" aria-hidden="true"></i>Upload reactions (JSON)</summary>
                <p class="bots-note">Which channels offer image and model actions on uploads, and where results go.</p>
                <textarea id="media-reaction-rules-json" rows="10" spellcheck="false" aria-label="Upload reaction rules" placeholder='${mediaRulesExample}'></textarea>
              </details>`
              ].join("")
            }),
            `
          </div>
          <div class="bots-stack">`,
            botsCard({
              icon: "bi-list-check",
              title: "What the bot may do on its own",
              copy: "Used when a task is triggered.",
              wide: true,
              actions: `${botsButton("self-task-all-button", "All", "bi-check2-all")}${botsButton("self-task-none-button", "None", "bi-x-lg")}`,
              body: `${botsSwitch("self-task-dry-run-only", "Dry run", { hint: "Plans tasks and reports them, but changes nothing." })}
              <div class="bots-check-groups">${selfTasks}
              </div>`
            })
          ].join("")}
          </div>
        </div>
        <div class="bots-form" id="guild-chat-mode" data-subview-panel="guild-bot" data-form-save="save-chat-mode-button">${botsCard({
            icon: "bi-chat-left-text",
            title: "Chat mode for one channel",
            copy: `<span id="chat-mode-channel-chip">No channel selected</span>`,
            wide: true,
            actions: `<span class="bots-form-state" data-form-state>All changes saved</span>` + botsButton("save-chat-mode-button", "Save chat mode", "bi-check2", "primary"),
            body: `
              <div class="bots-split">
                <div>${[
                  botsSwitch("chat-mode-enabled", "Chat in this channel"),
                  botsSwitch("chat-mode-require-mention", "Only answer mentions and replies"),
                  botsNumber("chat-mode-cooldown-seconds", "Cooldown", "s", { min: 0 }),
                  botsPicker("allowedRoleIds", "Roles that can chat", "role", { save: "chat-mode", empty: "Nobody yet" }),
                  botsPicker("allowedUserIds", "Members that can chat", "user", { save: "chat-mode", empty: "Nobody yet" })
                ].join("")}
                </div>
                <div>
                  <div class="bots-row bots-row-stack">
                    <div class="bots-row-text"><label class="bots-row-label" for="chat-mode-system-prompt">Instructions</label></div>
                    <div class="bots-row-control"><textarea id="chat-mode-system-prompt" rows="5" placeholder="Be concise and focus on game-dev questions."></textarea></div>
                  </div>
                  <div class="bots-status-line" id="chat-mode-debug-card">
                    <i class="bi bi-activity" aria-hidden="true"></i>
                    <div>
                      <strong id="chat-mode-debug-status">No chat-mode activity yet.</strong>
                      <span id="chat-mode-debug-reason">Shows why the last message was answered or ignored.</span>
                      <small id="chat-mode-debug-meta"></small>
                    </div>
                  </div>
                </div>
              </div>`
          })}
        </div>
`;
}

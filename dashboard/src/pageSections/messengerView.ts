export function renderDashboardMessengerView(): string {
  return `
      <section class="view" data-view-panel="messenger" data-non-discord-only="true">
        <div class="bots-split messenger-chat-workspace">
          <span id="messenger-active-chip" hidden>Telegram</span>

          <section class="bots-card" data-messenger-panel="telegram">
            <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-telegram"></i></span><div class="bots-card-titles"><h3>Telegram chats</h3><p><span id="telegram-selected-chat-chip">Pick a chat to write to it.</span></p></div><div class="bots-card-actions"><button class="bots-btn bots-btn-quiet" id="telegram-refresh-chats-button" type="button"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i><span>Refresh</span></button></div></header>
            <div class="bots-list messenger-specific-chat-list" id="telegram-chat-list">Start the bot, then refresh to see its chats.</div>
          </section>

          <section class="bots-card" data-messenger-panel="telegram">
            <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-send"></i></span><div class="bots-card-titles"><h3>Write a message</h3><p>Sent by the bot.</p></div></header>
            <div class="bots-row bots-row-stack"><div class="bots-row-text"><label class="bots-row-label" for="telegram-chat-id-input">Chat ID</label></div><div class="bots-row-control"><input id="telegram-chat-id-input" type="text" placeholder="Telegram chat ID"></div></div>
            <div class="bots-row bots-row-stack"><div class="bots-row-text"><label class="bots-row-label" for="telegram-message-text">Message</label></div><div class="bots-row-control"><textarea id="telegram-message-text" rows="5" placeholder="Write to this chat"></textarea></div></div>
            <div class="bots-actions"><button class="bots-btn bots-btn-primary" id="telegram-send-message-button" type="button"><i class="bi bi-send-fill" aria-hidden="true"></i><span>Send</span></button></div>
          </section>

          <section class="bots-card" data-messenger-panel="matrix">
            <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-grid-3x3-gap"></i></span><div class="bots-card-titles"><h3>Matrix rooms</h3><p><span id="matrix-selected-room-chip">Pick a room to write to it.</span></p></div><div class="bots-card-actions"><button class="bots-btn bots-btn-quiet" id="matrix-refresh-rooms-button" type="button"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i><span>Rooms</span></button><button class="bots-btn bots-btn-quiet" id="matrix-refresh-activity-button" type="button"><i class="bi bi-activity" aria-hidden="true"></i><span>Activity</span></button></div></header>
            <p class="bots-note" id="matrix-runtime-health-chip" hidden></p>
            <div class="bots-list messenger-specific-chat-list" id="matrix-activity-list" aria-live="polite">Start the bot, then load its rooms.</div>
          </section>

          <section class="bots-card" data-messenger-panel="matrix">
            <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-send"></i></span><div class="bots-card-titles"><h3>Write a message</h3><p>Sent by the bot.</p></div></header>
            <div class="bots-row bots-row-stack"><div class="bots-row-text"><label class="bots-row-label" for="matrix-room-id-input">Room ID</label></div><div class="bots-row-control"><input id="matrix-room-id-input" type="text" placeholder="!room:example.com"></div></div>
            <div class="bots-row bots-row-stack"><div class="bots-row-text"><label class="bots-row-label" for="matrix-message-text">Message</label></div><div class="bots-row-control"><textarea id="matrix-message-text" rows="5" placeholder="Write to this room"></textarea></div></div>
            <div class="bots-actions"><button class="bots-btn bots-btn-primary" id="matrix-send-message-button" type="button"><i class="bi bi-send-fill" aria-hidden="true"></i><span>Send</span></button></div>
          </section>

          <section class="bots-card" data-messenger-panel="matrix">
            <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-shield-lock"></i></span><div class="bots-card-titles"><h3>Who may use what</h3><p>Pick what members of a room can ask the bot for. Rooms without a rule use the old allow list.</p></div><div class="bots-card-actions"><button class="bots-btn bots-btn-quiet" id="matrix-load-workflow-permissions-button" type="button"><i class="bi bi-cloud-download" aria-hidden="true"></i><span>Load</span></button></div></header>
            <div class="bots-row bots-row-stack"><div class="bots-row-text"><label class="bots-row-label" for="matrix-workflow-room-id">Room ID</label></div><div class="bots-row-control"><input id="matrix-workflow-room-id" type="text" placeholder="!room:example.com"></div></div>
            <div class="bots-check-inline" id="matrix-workflow-permission-actions"><label class="bots-check"><input type="checkbox" value="chat"><span>Ask</span></label><label class="bots-check"><input type="checkbox" value="image"><span>Image</span></label><label class="bots-check"><input type="checkbox" value="audio"><span>Audio</span></label><label class="bots-check"><input type="checkbox" value="music"><span>Music</span></label><label class="bots-check"><input type="checkbox" value="video"><span>Video</span></label><label class="bots-check"><input type="checkbox" value="model3d"><span>3D</span></label></div>
            <div class="bots-row"><div class="bots-row-text"><label class="bots-row-label" for="matrix-workflow-allow-all-members">Open to every member</label></div><div class="bots-row-control"><input class="bots-switch" id="matrix-workflow-allow-all-members" type="checkbox"></div></div>
            <div class="bots-actions"><button class="bots-btn bots-btn-primary" id="matrix-save-workflow-permissions-button" type="button"><i class="bi bi-check2" aria-hidden="true"></i><span>Save permissions</span></button><span class="bots-note" id="matrix-workflow-permission-summary"></span></div>
          </section>

          <section class="bots-card" data-messenger-panel="whatsapp">
            <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-send"></i></span><div class="bots-card-titles"><h3>WhatsApp message</h3><p>Sent by the bot.</p></div></header>
            <div class="bots-row bots-row-stack"><div class="bots-row-text"><label class="bots-row-label" for="whatsapp-to-input">Phone number</label></div><div class="bots-row-control"><input id="whatsapp-to-input" type="text" placeholder="+15551234567"></div></div>
            <div class="bots-row bots-row-stack"><div class="bots-row-text"><label class="bots-row-label" for="whatsapp-message-text">Message</label></div><div class="bots-row-control"><textarea id="whatsapp-message-text" rows="5" placeholder="Write to this number"></textarea></div></div>
            <div class="bots-actions"><button class="bots-btn bots-btn-primary" id="whatsapp-send-message-button" type="button"><i class="bi bi-send-fill" aria-hidden="true"></i><span>Send</span></button></div>
          </section>
        </div>
      </section>`;
}

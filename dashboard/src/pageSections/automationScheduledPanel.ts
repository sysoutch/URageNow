interface DashboardScheduledAutomationPanelInput {
  model3dInitialThreadExtraText: string;
  model3dDestinationExtraText: string;
}

export function renderDashboardScheduledAutomationPanel(input: DashboardScheduledAutomationPanelInput): string {
  return `
        <div class="automation-panel active" id="automation-panel-scheduled">
          <div class="bots-auto">
            <div class="bots-auto-side">
              <section class="bots-card">
                <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-calendar2-week" aria-hidden="true"></i></span><div class="bots-card-titles"><h3>Scheduled jobs</h3><p>Pick one to change it.</p></div><div class="bots-card-actions"><button type="button" class="bots-btn bots-btn-quiet" id="clear-schedule-form-button"><i class="bi bi-plus-lg" aria-hidden="true"></i><span>New</span></button></div></header>
                <div class="bots-list" id="scheduled-automation-list"></div>
                <div class="bots-preset"><label for="schedule-preset-select">Start from a preset</label><div class="bots-inline"><select id="schedule-preset-select"></select><button type="button" class="bots-btn bots-btn-quiet" id="apply-schedule-preset-button"><i class="bi bi-magic" aria-hidden="true"></i><span>Use</span></button></div></div>
              </section>
              <details class="bots-card bots-fold"><summary><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-file-text" aria-hidden="true"></i></span><span>Text files</span><i class="bi bi-chevron-down" aria-hidden="true"></i></summary>

                  <div class="bots-list" id="automation-text-source-list"></div>
                  <div class="row automation-toolbar">
                    <button type="button" class="bots-btn bots-btn-quiet" id="refresh-automation-text-sources-button"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i><span>Refresh</span></button>
                  </div>
                  <div class="hint" id="automation-text-sources-refresh-status">Text sources not loaded yet.</div>
                  <div class="hint">Create reusable text pools here, then mix several files together in one scheduled post.</div>
                </details>

              <details class="bots-card bots-fold" id="automation-text-generator-fold"><summary><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-stars" aria-hidden="true"></i></span><span>Write text with LazyDev</span><i class="bi bi-chevron-down" aria-hidden="true"></i></summary>
                  <div class="field">
                    <label for="automation-text-file-name">File name</label>
                    <input id="automation-text-file-name" placeholder="jokes.txt or questions.txt">
                  </div>
                  <div class="compact-grid two-col">
                    <div class="field">
                      <label for="automation-text-mode">Save mode</label>
                      <select id="automation-text-mode">
                        <option value="append">Append To File</option>
                        <option value="replace">Replace File</option>
                      </select>
                    </div>
                    <div class="field">
                      <label for="automation-text-quick-type">Quick prompt</label>
                      <select id="automation-text-quick-type">
                        <option value="jokes">Jokes</option>
                        <option value="questions">Questions</option>
                        <option value="tips">Tips</option>
                        <option value="icebreakers">Icebreakers</option>
                        <option value="custom">Custom</option>
                      </select>
                    </div>
                  </div>
                  <div class="field">
                    <label for="automation-text-prompt">LazyDev prompt</label>
                    <textarea id="automation-text-prompt" placeholder="Generate 25 short clean jokes, one per line, for a Discord community. Return only the lines."></textarea>
                  </div>
                  <div class="row">
                    <button type="button" class="bots-btn bots-btn-primary" id="generate-automation-text-button"><i class="bi bi-stars" aria-hidden="true"></i><span>Generate and save</span></button>
                  </div>
                  <div class="output simulation-output" id="automation-text-output">No text-source generation run yet.</div>
                </details>

            </div>
            <div class="bots-auto-main">
              <div class="bots-form-bar">
                <button type="button" class="bots-btn bots-btn-danger" id="delete-scheduled-button"><i class="bi bi-trash3" aria-hidden="true"></i><span>Delete job</span></button>
                <button type="button" class="bots-btn bots-btn-primary" id="save-scheduled-button"><i class="bi bi-check2" aria-hidden="true"></i><span>Save job</span></button>
              </div>
              <div class="bots-auto-grid">
                <div class="bots-auto-when">
                  <section class="bots-card">
                    <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-geo-alt" aria-hidden="true"></i></span><div class="bots-card-titles"><h3>Job and target</h3><p>What it is called and where it posts.</p><span id="scheduled-target-channel-chip" hidden></span></div></header>
                                      <div class="field">
                    <label for="scheduled-name">Name</label>
                    <input id="scheduled-name" placeholder="Daily tip">
                  </div>
                  <div class="toggle">
                    <span>Enabled</span>
                    <input id="scheduled-enabled" type="checkbox" checked>
                  </div>
                <div class="field">
                <label for="scheduled-target-messenger-select">Messenger</label>
                <select id="scheduled-target-messenger-select">
                  <option value="discord">Discord</option>
                  <option value="telegram">Telegram</option>
                  <option value="matrix">Matrix</option>
                </select>
              </div>
              <div class="field" id="scheduled-target-discord-field">
                <label for="scheduled-target-channel-select">Channel</label>
                <select id="scheduled-target-channel-select">
                  <option value="">Choose channel</option>
                </select>
              </div>
              <div class="row" id="scheduled-target-discord-actions">
                <button type="button" class="bots-btn bots-btn-quiet" id="scheduled-use-selected-channel-button"><i class="bi bi-crosshair" aria-hidden="true"></i><span>Use the rail's channel</span></button>
              </div>
              <div class="field hidden" id="scheduled-target-telegram-field">
                <label for="scheduled-target-telegram-chat-id">Telegram chat ID</label>
                <input id="scheduled-target-telegram-chat-id" placeholder="Telegram chat ID">
              </div>
              <div class="row hidden" id="scheduled-target-telegram-actions">
                <button type="button" class="bots-btn bots-btn-quiet" id="scheduled-use-selected-telegram-chat-button"><i class="bi bi-crosshair" aria-hidden="true"></i><span>Use the selected chat</span></button>
              </div>
              <div class="field hidden" id="scheduled-target-matrix-field">
                <label for="scheduled-target-matrix-room-id">Matrix room ID</label>
                <input id="scheduled-target-matrix-room-id" placeholder="!room:server">
              </div>
              <div class="row hidden" id="scheduled-target-matrix-actions">
                <button type="button" class="bots-btn bots-btn-quiet" id="scheduled-use-selected-matrix-room-button"><i class="bi bi-crosshair" aria-hidden="true"></i><span>Use this room</span></button>
              </div>

              
                  </section>
                  <section class="bots-card">
                    <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-clock" aria-hidden="true"></i></span><div class="bots-card-titles"><h3>When</h3></div></header>
                                      <div class="tabs workspace-subtabs">
                    <button class="ghost active" data-scheduled-trigger-mode="cron"><i class="bi bi-calendar3" aria-hidden="true"></i>On a schedule</button>
                    <button class="ghost" data-scheduled-trigger-mode="interval"><i class="bi bi-arrow-repeat" aria-hidden="true"></i>Every so often</button>
                  </div>
                  <div class="tabs workspace-subtabs">
                    <button class="ghost active" data-schedule-mode="basic">Basic</button>
                    <button class="ghost" data-schedule-mode="advanced">Advanced</button>
                  </div>
                  <div id="scheduled-cron-panels">
                    <div id="scheduled-basic-panel">
                      <div class="compact-grid two-col">
                        <div class="field">
                          <label for="scheduled-basic-pattern">Repeat</label>
                          <select id="scheduled-basic-pattern">
                            <option value="daily">Every day</option>
                            <option value="weekdays">Weekdays</option>
                            <option value="weekly">Weekly</option>
                            <option value="monthly">Monthly</option>
                          </select>
                        </div>
                        <div class="field">
                          <label for="scheduled-basic-time">Time</label>
                          <input id="scheduled-basic-time" type="time" value="09:00">
                        </div>
                      </div>
                      <div class="compact-grid two-col">
                        <div class="field" id="scheduled-weekday-field">
                          <label for="scheduled-basic-weekday">Weekday</label>
                          <select id="scheduled-basic-weekday">
                            <option value="1">Monday</option>
                            <option value="2">Tuesday</option>
                            <option value="3">Wednesday</option>
                            <option value="4">Thursday</option>
                            <option value="5">Friday</option>
                            <option value="6">Saturday</option>
                            <option value="0">Sunday</option>
                          </select>
                        </div>
                        <div class="field hidden" id="scheduled-monthday-field">
                          <label for="scheduled-basic-monthday">Day of month</label>
                          <input id="scheduled-basic-monthday" type="number" min="1" max="31" step="1" value="1">
                        </div>
                      </div>
                      <div class="field">
                        <label>Cron</label>
                        <div class="chip" id="scheduled-cron-preview">0 9 * * *</div>
                      </div>
                    </div>
                    <div id="scheduled-advanced-panel" class="hidden">
                      <div class="field">
                        <label for="scheduled-cron">Cron</label>
                        <input id="scheduled-cron" placeholder="0 9 * * *">
                      </div>
                      <div class="hint">Example: <code>0 9 * * *</code> for every day at 09:00, or <code>0 18 * * 0</code> for Sundays at 18:00.</div>
                    </div>
                  </div>
                  <div id="scheduled-interval-panel" class="hidden">
                    <div class="compact-grid two-col">
                      <div class="field">
                        <label for="scheduled-interval-value">Run every</label>
                        <input id="scheduled-interval-value" type="number" min="1" step="1" value="1">
                      </div>
                      <div class="field">
                        <label for="scheduled-interval-unit">Unit</label>
                        <select id="scheduled-interval-unit">
                          <option value="minutes">Minutes</option>
                          <option value="hours">Hours</option>
                          <option value="days">Days</option>
                          <option value="weeks">Weeks</option>
                        </select>
                      </div>
                    </div>
                    <div class="field">
                      <label>Result</label>
                      <div class="chip" id="scheduled-interval-preview">Runs every 1 day.</div>
                    </div>
                  </div>
                  <div class="compact-grid two-col">
                    <div class="field">
                      <label for="scheduled-repeat-count">Posts per run</label>
                      <input id="scheduled-repeat-count" type="number" min="1" step="1" value="1">
                    </div>
                    <div class="field">
                      <label for="scheduled-repeat-delay-seconds">Pause between repeats (s)</label>
                      <input id="scheduled-repeat-delay-seconds" type="number" min="0" step="1" value="0">
                    </div>
                  </div>
                
                  </section>
                  <details class="bots-card bots-fold"><summary><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-globe2" aria-hidden="true"></i></span><span>Website feed</span><i class="bi bi-chevron-down" aria-hidden="true"></i></summary>
                  <div class="toggle">
                    <span>Write sent media links to the website feed</span>
                    <input id="scheduled-write-published-media-manifest" type="checkbox">
                  </div>
                  <div class="toggle">
                    <span>Upload generated media to the URageNet Media Library</span>
                    <input id="scheduled-publish-to-uragenet-media-gallery" type="checkbox">
                  </div>
                  <div class="compact-grid two-col">
                    <div class="field"><label for="uragenet-media-gallery-url">URageNet URL</label><input id="uragenet-media-gallery-url" placeholder="https://www.urage.net"></div>
                    <div class="field"><label for="uragenet-media-gallery-username">URageNet username</label><input id="uragenet-media-gallery-username" autocomplete="username"></div>
                  </div>
                  <div class="field"><label for="uragenet-media-gallery-password">Application password</label><input id="uragenet-media-gallery-password" type="password" autocomplete="new-password" placeholder="Leave blank to keep the saved password"></div>
                  <div class="row automation-toolbar"><button type="button" class="bots-btn bots-btn-quiet" id="save-uragenet-media-gallery-settings-button"><i class="bi bi-check2" aria-hidden="true"></i><span>Save connection</span></button><span class="hint" id="uragenet-media-gallery-settings-status"></span></div>
                  <div class="row automation-toolbar">
                    <a class="secondary button-link" href="/api/automation-published-media" target="_blank" rel="noopener noreferrer">Open feed JSON</a>
                  </div>
                  <div class="hint">The feed writes <code>automation-published-media.json</code> after each delivery. Gallery publishing uploads the generated image, model, and available previews to URageNet using its configured API credentials and records the permanent website URLs in that feed.</div>
                </details>

                </div>
                <section class="bots-card bots-auto-content">
                  <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-card-text" aria-hidden="true"></i></span><div class="bots-card-titles"><h3>Content</h3></div></header>
                  <div class="bots-subgroups">
                  <div class="bots-subgroup">
<h4><i class="bi bi-pencil-square" aria-hidden="true"></i>What to post</h4>
                  <div class="field">
                    <label for="scheduled-source">Source</label>
                    <select id="scheduled-source">
                      <option value="unity-publisher-gift">Unity Publisher Gift</option>
                      <option value="jokes-file">Random Line From File</option>
                      <option value="ollama">LazyDev prompt</option>
                      <option value="image">Text To Image</option>
                      <option value="template">Plain Template</option>
                      <option value="model-3d">3D Model From Image</option>
                    </select>
                  </div>
                  <div class="field" id="scheduled-jokes-file-field">
                    <label for="scheduled-text-files">Source files</label>
                    <select id="scheduled-text-files" multiple size="6"></select>
                    <div class="hint">A random line from these files. Ctrl-click to pick several.</div>
                  </div>
                  <div class="field" id="scheduled-prompt-field">
                    <label for="scheduled-prompt">Prompt</label>
                    <textarea id="scheduled-prompt" placeholder="Write one short useful community tip for the {server} Discord server."></textarea>
                  </div>
                  <div class="field hidden" id="scheduled-prompt-text-file-field">
                    <label for="scheduled-prompt-text-file">Prompt text source file</label>
                    <select id="scheduled-prompt-text-file"></select>
                    <div class="hint">Optional. Adds one random line from this file to each run.</div>
                    <div class="hint">Put <code>{line}</code> in the prompt to choose where it goes.</div>
                  </div>
                  <div class="field hidden" id="scheduled-text-source-selection-field">
                    <div class="toggle">
                      <span>Avoid repeats until all lines are used</span>
                      <input id="scheduled-text-source-no-repeat" type="checkbox">
                    </div>
                    <div class="hint">Starts over once every line was used.</div>
                  </div>
                  <div class="toggle hidden" id="scheduled-image-auto-prompt-toggle">
                    <span>Let LazyDev expand this into a richer image prompt</span>
                    <input id="scheduled-image-auto-prompt" type="checkbox">
                  </div>
                  <div class="toggle hidden" id="scheduled-image-auto-filename-toggle">
                    <span>Let LazyDev create the image filename separately</span>
                    <input id="scheduled-image-auto-filename" type="checkbox">
                  </div>
                  <div class="toggle hidden" id="scheduled-image-auto-description-toggle">
                    <span>Let LazyDev create the Discord description separately</span>
                    <input id="scheduled-image-auto-description" type="checkbox">
                  </div>
                  <div class="field" id="scheduled-template-field">
                    <label for="scheduled-template">Template</label>
                    <textarea id="scheduled-template" placeholder="Daily reminder for {server}."></textarea>
                  </div>
</div>
<div class="bots-group-field hidden" id="scheduled-image-candidates-field">
<div class="bots-subgroup">
<h4><i class="bi bi-ui-checks-grid" aria-hidden="true"></i>Pick the best image</h4>
                    <div class="toggle">
                      <span>Generate several images, then choose one to post</span>
                      <input id="scheduled-image-candidate-selection-enabled" type="checkbox">
                    </div>
                    <div class="compact-grid three-col" id="scheduled-image-candidate-options">
                      <div class="field">
                        <label for="scheduled-image-candidate-count">Candidate amount</label>
                        <input id="scheduled-image-candidate-count" type="number" min="1" max="12" step="1" value="3">
                      </div>
                      <div class="field">
                        <label for="scheduled-image-candidate-selection-mode">Pick winner</label>
                        <select id="scheduled-image-candidate-selection-mode">
                          <option value="llm">Let LazyDev pick</option>
                          <option value="first">Use first image</option>
                        </select>
                      </div>
                      <div class="field">
                        <label for="scheduled-image-candidate-queue-mode">Queue mode</label>
                        <select id="scheduled-image-candidate-queue-mode">
                          <option value="sequential">Wait for each image</option>
                          <option value="comfy">Send all to Comfy queue</option>
                        </select>
                      </div>
                      <div class="field">
                        <label for="scheduled-image-candidate-processing-mode">Version processing</label>
                        <select id="scheduled-image-candidate-processing-mode">
                          <option value="selected">Only chosen image</option>
                          <option value="all">All candidates</option>
                        </select>
                      </div>
                    </div>
                    <div class="hint">Candidate amount counts original choices. Sequential queueing is the default, and version processing can run only on the chosen image or on every candidate.</div>
                  </div>
</div>
                  <div class="bots-group-field hidden" id="scheduled-image-video-followup-field">
<div class="bots-subgroup">
<h4><i class="bi bi-film" aria-hidden="true"></i>Follow-up video</h4>
                    <div class="toggle">
                      <span>Also let LazyDev create and post a video after the image</span>
                      <input id="scheduled-image-create-video" type="checkbox">
                    </div>
                    <label for="scheduled-image-video-direction">Video prompt direction</label>
                    <input id="scheduled-image-video-direction" placeholder="Optional motion, camera, mood, or story direction">
                    <div class="field">
                      <label for="scheduled-image-video-mode">Video generation mode</label>
                      <select id="scheduled-image-video-mode">
                        <option value="text-to-video">Text to video</option>
                        <option value="text-image-to-video">Text + image to video</option>
                        <option value="both">Both versions</option>
                      </select>
                    </div>
                    <div class="studio-field-preset-strip">
                      <button class="secondary mini-button" data-field-preset-label="Sprite Animation" data-field-preset-values="scheduled-image-video-width:512|scheduled-image-video-height:512|scheduled-image-video-frames:13|scheduled-image-video-fps:6|scheduled-image-video-steps:25" type="button">Sprite Animation</button>
                      <button class="secondary mini-button" data-field-preset-label="Portrait Clip" data-field-preset-values="scheduled-image-video-width:480|scheduled-image-video-height:720|scheduled-image-video-frames:49|scheduled-image-video-fps:8|scheduled-image-video-steps:25" type="button">Portrait Clip</button>
                      <button class="secondary mini-button" data-field-preset-label="Wide Scene" data-field-preset-values="scheduled-image-video-width:832|scheduled-image-video-height:480|scheduled-image-video-frames:49|scheduled-image-video-fps:8|scheduled-image-video-steps:25" type="button">Wide Scene</button>
                    </div>
                    <div class="field">
                      <label for="scheduled-image-video-negative">Video negative prompt</label>
                      <textarea id="scheduled-image-video-negative" placeholder="Optional: avoid blur, artifacts, extra limbs, text overlays."></textarea>
                    </div>
                    <div class="image-workflow-input-grid">
                      <div class="field">
                        <label for="scheduled-image-video-width">Video width</label>
                        <input id="scheduled-image-video-width" type="number" min="64" max="4096" step="8" value="512">
                      </div>
                      <div class="field">
                        <label for="scheduled-image-video-height">Video height</label>
                        <input id="scheduled-image-video-height" type="number" min="64" max="4096" step="8" value="512">
                      </div>
                      <div class="field">
                        <label for="scheduled-image-video-frames">Frames</label>
                        <input id="scheduled-image-video-frames" type="number" min="1" max="512" step="1" value="13">
                      </div>
                      <div class="field">
                        <label for="scheduled-image-video-fps">FPS</label>
                        <input id="scheduled-image-video-fps" type="number" min="1" max="60" step="1" value="6">
                      </div>
                      <div class="field">
                        <label for="scheduled-image-video-steps">Steps</label>
                        <input id="scheduled-image-video-steps" type="number" min="1" max="250" step="1" value="25">
                      </div>
                    </div>
                    <div class="hint">Applies to Discord text-to-image schedules. LazyDev writes a video prompt from the image prompt plus this direction, then posts the generated video to the same destination.</div>
                  </div>
</div>
                  <div class="bots-group-field hidden" id="scheduled-image-post-processing-field">
<div class="bots-subgroup">
<h4><i class="bi bi-layers" aria-hidden="true"></i>Extra versions</h4>
                    <label>Post image versions</label>
                    <div class="toggle">
                      <span>Also post remove-background version</span>
                      <input id="scheduled-image-variant-remove-background" type="checkbox">
                    </div>
                    <div class="toggle">
                      <span>Also post delight version</span>
                      <input id="scheduled-image-variant-delight" type="checkbox">
                    </div>
                    <div class="toggle">
                      <span>Also post pixel-art version</span>
                      <input id="scheduled-image-variant-pixel-art" type="checkbox">
                    </div>
                    <div class="toggle">
                      <span>After video generation, convert video to GIF</span>
                      <input id="scheduled-image-video-convert-gif" type="checkbox">
                    </div>
                    <div class="field">
                      <label for="scheduled-image-video-gif-playback-mode">GIF playback mode</label>
                      <select id="scheduled-image-video-gif-playback-mode">
                        <option value="loop">Loop</option>
                        <option value="pingpong">Pingpong</option>
                      </select>
                    </div>
                    <div class="toggle">
                      <span>Remove background from generated GIF</span>
                      <input id="scheduled-image-video-gif-remove-background" type="checkbox">
                    </div>
                    <div class="toggle">
                      <span>Convert generated GIF to pixel art</span>
                      <input id="scheduled-image-video-gif-pixel-art" type="checkbox">
                    </div>
</div>
<div class="bots-subgroup">
<h4><i class="bi bi-diagram-2" aria-hidden="true"></i>Custom versions</h4>
                    <div class="field">
                      <textarea class="hidden" id="scheduled-image-variant-recipes"></textarea>
                      <div class="variant-recipe-builder" id="scheduled-image-variant-recipe-builder"></div>
                      <div class="row variant-recipe-actions">
                        <button class="secondary mini-button" id="scheduled-image-add-variant-recipe-button" type="button">Add Custom Version</button>
                        <button class="secondary mini-button" id="scheduled-image-add-default-variant-recipe-button" type="button">Add Toggle Chain</button>
                        <button class="secondary mini-button" data-image-variant-recipe-preset="remove-background" type="button">Clean Cutout</button>
                        <button class="secondary mini-button" data-image-variant-recipe-preset="remove-background>pixel-art" type="button">Transparent Pixel Art</button>
                        <button class="secondary mini-button" data-image-variant-recipe-preset="pixel-art" type="button">Pixel Only</button>
                        <button class="secondary mini-button" id="scheduled-image-clear-variant-recipes-button" type="button">Clear Recipes</button>
                      </div>
                      <div class="hint">Leave recipes empty to use the toggle chain. Add custom versions only when one run should create several different outputs.</div>
                    </div>
                    <div class="field">
                      <label for="scheduled-image-variant-post-mode">Version posting</label>
                      <select id="scheduled-image-variant-post-mode">
                        <option value="combined">Edit one Discord message with all versions</option>
                        <option value="separate">Post versions in separate messages</option>
                      </select>
                    </div>
                    <div class="field">
                      <label for="scheduled-image-variant-targets">Per-Version targets</label>
                      <input id="scheduled-image-variant-targets" type="hidden">
                      <div class="variant-route-builder" id="scheduled-image-variant-target-list"></div>
                      <div class="row">
                        <button class="secondary" id="scheduled-image-add-variant-target-button" type="button">Add Destination Route</button>
                      </div>
                      <div class="hint">Add a route only when a specific version should go somewhere other than the main image destination.</div>
                    </div>
</div>
<div class="bots-subgroup">
<h4><i class="bi bi-send" aria-hidden="true"></i>Where the image goes</h4>
                    <div class="field">
                      <label for="scheduled-image-post-target-mode">Image post target</label>
                      <select id="scheduled-image-post-target-mode">
                        <option value="channel">Selected channel message</option>
                        <option value="thread">Create new thread in selected channel</option>
                        <option value="forum-post">Create post in forum channel (choose below)</option>
                        <option value="forum-create-and-post">Create/find forum channel and post</option>
                      </select>
                    </div>
                    <div class="toggle" id="scheduled-image-initial-post-toggle">
                      <span>Also post initial image message in selected channel</span>
                      <input id="scheduled-image-send-initial" type="checkbox">
                    </div>
                    <div class="field" id="scheduled-image-selected-channel-image-mode-field">
                      <label for="scheduled-image-selected-channel-image-mode">Selected channel images</label>
                      <select id="scheduled-image-selected-channel-image-mode">
                        <option value="notice-only">Notice only</option>
                        <option value="original">Original image</option>
                        <option value="all">All generated image versions</option>
                        <option value="custom">Specific version labels</option>
                      </select>
                    </div>
                    <div class="field" id="scheduled-image-selected-channel-labels-field">
                      <label for="scheduled-image-selected-channel-labels">Selected channel version labels</label>
                      <input id="scheduled-image-selected-channel-labels" placeholder="Original, Pixel Art, remove-background > pixel-art">
                      <div class="hint">Comma-separated labels. Use the recipe line text or built-in labels like Original, Delight, Pixel Art.</div>
                    </div>
                    <div class="field" id="scheduled-image-thread-name-mode-field">
                      <label for="scheduled-image-thread-name-mode">Thread/Post name mode</label>
                      <select id="scheduled-image-thread-name-mode">
                        <option value="fixed">Specific name</option>
                        <option value="increment">Base name + increasing number</option>
                        <option value="image-name">Image filename</option>
                      </select>
                    </div>
                    <div class="field" id="scheduled-image-thread-name-field">
                      <label for="scheduled-image-thread-name">Thread/Post name</label>
                      <input id="scheduled-image-thread-name" placeholder="Daily Image Drop">
                    </div>
                    <div class="field" id="scheduled-image-thread-base-field">
                      <label for="scheduled-image-thread-base">Thread/Post base name</label>
                      <input id="scheduled-image-thread-base" placeholder="Image Drop">
                    </div>
                    <div class="field" id="scheduled-image-forum-channel-id-field">
                      <label for="scheduled-image-forum-channel-id">Forum channel</label>
                      <select id="scheduled-image-forum-channel-id">
                        <option value="">Choose forum channel below</option>
                      </select>
                    </div>
                    <div class="field" id="scheduled-image-forum-channel-name-field">
                      <label for="scheduled-image-forum-channel-name">Forum channel name</label>
                      <input id="scheduled-image-forum-channel-name" placeholder="images">
                    </div>
                    <div class="field" id="scheduled-image-destination-extra-field">
                      <label for="scheduled-image-destination-extra">Extra message in destination</label>
                      <textarea id="scheduled-image-destination-extra" placeholder="Optional extra text appended to the image post."></textarea>
                    </div>
                    <div class="field" id="scheduled-image-initial-extra-field">
                      <label for="scheduled-image-initial-extra">Extra message in initial channel post</label>
                      <textarea id="scheduled-image-initial-extra" placeholder="Optional extra text for the selected-channel mirror."></textarea>
                    </div>
                    <div class="toggle" id="scheduled-image-include-embed-toggle">
                      <span>Include metadata embeds</span>
                      <input id="scheduled-image-include-embed" type="checkbox" checked>
                    </div>
                    <div class="hint">Applies to Discord text-to-image schedules. The original image is always included.</div>
                  </div>
</div>
                  <div class="bots-group-field hidden" id="scheduled-model-image-field">
<div class="bots-subgroup">
<h4><i class="bi bi-image" aria-hidden="true"></i>Source image</h4>
                    <label for="scheduled-model-image">Model source image</label>
                    <input id="scheduled-model-image" placeholder="https://example.com/image.png or C:\\images\\seed.png">
                    <input id="scheduled-model-image-file" type="file" accept="image/*" hidden>
                    <div class="row">
                      <button class="secondary" id="scheduled-model-image-browse-button">Choose Local Image</button>
                    </div>
                    <div class="hint">Required for 3D model source. Supports URLs, local paths, and data URLs. Multiple lines are allowed and one is picked randomly each run.</div>
                    <div class="toggle">
                      <span>Pick random source image from all available inputs</span>
                      <input id="scheduled-model-random-source" type="checkbox" checked>
                    </div>
                    <div class="field">
                      <label for="scheduled-model-image-pool">Image pool</label>
                      <select id="scheduled-model-image-pool"></select>
                      <div class="hint">Optional. Pool entries are merged with manual image entries at run time.</div>
                    </div>
                    <div class="field">
                      <label for="scheduled-model-generation-target">Generate on</label>
                      <select id="scheduled-model-generation-target">
                        <option value="local">This machine</option>
                        <option value="remote">Remote worker machine</option>
                      </select>
                    </div>
</div>
<div class="bots-subgroup">
<h4><i class="bi bi-stars" aria-hidden="true"></i>LazyDev's part</h4>
                    <div class="toggle">
                      <span>Let bot create its own 3D prompt</span>
                      <input id="scheduled-model-auto-prompt" type="checkbox">
                    </div>
                    <div class="toggle">
                      <span>Let LazyDev decide if it is metallic</span>
                      <input id="scheduled-model-ask-llm-metallic" type="checkbox">
                    </div>
                    <div class="hint">Fully metallic objects enable metallic, non-metal objects disable it, mixed materials stay unchanged.</div>
                    <div class="toggle">
                      <span>Scale to real-world height</span>
                      <input id="scheduled-model-auto-scale-real-height" type="checkbox">
                    </div>
                    <div class="hint">Estimated from the source image.</div>
                    <div class="toggle">
                      <span>LazyDev names the file</span>
                      <input id="scheduled-model-llm-filename" type="checkbox">
                    </div>
                    <div class="toggle">
                      <span>LazyDev writes the description</span>
                      <input id="scheduled-model-llm-description" type="checkbox">
                    </div>
                    <div class="field">
                      <label for="scheduled-model-llm-metadata-timing">Write name and text</label>
                      <select id="scheduled-model-llm-metadata-timing">
                        <option value="before">Before 3D generation</option>
                        <option value="after">After 3D generation</option>
                        <option value="parallel">At same time as 3D generation</option>
                      </select>
                    </div>
                    <div class="field">
                      <label for="scheduled-model-metadata-target">Name and text run on</label>
                      <select id="scheduled-model-metadata-target">
                        <option value="local">This machine</option>
                        <option value="remote">Remote worker machine</option>
                      </select>
                    </div>
                    <div class="toggle">
                      <span>Free the LLM's memory first</span>
                      <input id="scheduled-model-unload-llm-before-generate" type="checkbox" checked>
                    </div>
</div>
<div class="bots-subgroup">
<h4><i class="bi bi-send" aria-hidden="true"></i>Where the model goes</h4>
                    <div class="toggle">
                      <span>Post source image start notice before generation</span>
                      <input id="scheduled-model-send-start-notice" type="checkbox" checked>
                    </div>
                    <div class="toggle">
                      <span>Send source image to selected channel</span>
                      <input id="scheduled-model-send-source-image-selected" type="checkbox">
                    </div>
                    <div class="field" id="scheduled-model-post-target-field">
                      <label for="scheduled-model-post-target-mode">3D post target</label>
                      <select id="scheduled-model-post-target-mode">
                        <option value="channel">Selected channel message</option>
                        <option value="thread">Create new thread in selected channel</option>
                        <option value="forum-post">Create post in forum channel (choose below)</option>
                        <option value="forum-create-and-post">Create/find forum channel and post</option>
                      </select>
                    </div>
                    <div class="toggle" id="scheduled-model-initial-post-toggle">
                      <span>Also post initial model message in selected channel</span>
                      <input id="scheduled-model-send-initial" type="checkbox">
                    </div>
                    <div class="field" id="scheduled-model-thread-name-mode-field">
                      <label for="scheduled-model-thread-name-mode">Thread/Post name mode</label>
                      <select id="scheduled-model-thread-name-mode">
                        <option value="fixed">Specific name</option>
                        <option value="increment">Base name + increasing number</option>
                        <option value="model-name">Model name</option>
                      </select>
                    </div>
                    <div class="field" id="scheduled-model-model-name-source-field">
                      <label for="scheduled-model-model-name-source">Model name source</label>
                      <select id="scheduled-model-model-name-source">
                        <option value="llm">LLM</option>
                        <option value="filename">Filename</option>
                      </select>
                    </div>
                    <div class="field" id="scheduled-model-thread-name-field">
                      <label for="scheduled-model-thread-name">Thread/Post name</label>
                      <input id="scheduled-model-thread-name" placeholder="Daily Texture Drop">
                    </div>
                    <div class="field" id="scheduled-model-thread-base-field">
                      <label for="scheduled-model-thread-base">Thread/Post base name</label>
                      <input id="scheduled-model-thread-base" placeholder="Day">
                    </div>
                    <div class="field" id="scheduled-model-forum-channel-id-field">
                      <label for="scheduled-model-forum-channel-id">Forum channel</label>
                      <select id="scheduled-model-forum-channel-id">
                        <option value="">Choose forum channel below</option>
                      </select>
                    </div>
                    <div class="field" id="scheduled-model-forum-channel-name-field">
                      <label for="scheduled-model-forum-channel-name">Forum channel name</label>
                      <input id="scheduled-model-forum-channel-name" placeholder="textures">
                    </div>
                    <div class="field">
                      <label for="scheduled-model-destination-extra">Extra message in destination</label>
                  <textarea id="scheduled-model-destination-extra" placeholder="Optional extra text appended to the destination model post.">${input.model3dDestinationExtraText}</textarea>
                    </div>
                    <div class="field">
                      <label for="scheduled-model-initial-extra">Extra message in initial channel post</label>
                  <textarea id="scheduled-model-initial-extra" placeholder="Optional extra text for the initial selected-channel post.">${input.model3dInitialThreadExtraText}</textarea>
                    </div>
                    <div class="field" id="scheduled-model-model-upload-target-field">
                      <label for="scheduled-model-model-upload-target">Model upload location</label>
                      <select id="scheduled-model-model-upload-target">
                        <option value="selected">Upload in selected channel message</option>
                        <option value="target">Upload in target thread/forum post</option>
                      </select>
                      <div class="hint">The other message uses a link to this uploaded model instead of uploading again.</div>
                    </div>
</div>
<div class="bots-subgroup">
<h4><i class="bi bi-paperclip" aria-hidden="true"></i>What to attach</h4>
                    <div class="toggle" id="scheduled-model-embed-in-initial-toggle">
                      <span>Include metadata embed in initial selected-channel post</span>
                      <input id="scheduled-model-embed-in-initial" type="checkbox" checked>
                    </div>
                    <div class="toggle">
                      <span>Include model file (.glb/.gltf)</span>
                      <input id="scheduled-model-include-model" type="checkbox" checked>
                    </div>
                    <div class="toggle">
                      <span>Include preview image/GIF</span>
                      <input id="scheduled-model-include-preview" type="checkbox" checked>
                    </div>
                    <div class="toggle">
                      <span>Include source image</span>
                      <input id="scheduled-model-include-source-image" type="checkbox" checked>
                    </div>
                    <div class="toggle">
                      <span>Include metadata embed</span>
                      <input id="scheduled-model-include-embed" type="checkbox" checked>
                    </div>
                    <div class="toggle">
                      <span>Include action buttons</span>
                      <input id="scheduled-model-include-buttons" type="checkbox" checked>
                    </div>
</div>
<div class="bots-subgroup">
<h4><i class="bi bi-grid-3x3" aria-hidden="true"></i>Textures</h4>
                    <div class="toggle" id="scheduled-model-upload-textures-toggle">
                      <span>Upload texture messages (Multi View / UV / Normal)</span>
                      <input id="scheduled-model-upload-textures" type="checkbox">
                    </div>
                    <div class="field" id="scheduled-model-texture-upload-target-field">
                      <label for="scheduled-model-texture-upload-target">Texture upload location</label>
                      <select id="scheduled-model-texture-upload-target">
                        <option value="target">Target channel/thread/post</option>
                        <option value="selected">Selected channel</option>
                      </select>
                    </div>
                    <div class="toggle" id="scheduled-model-upload-multiview-toggle">
                      <span>Include Multi View texture message</span>
                      <input id="scheduled-model-upload-multiview" type="checkbox" checked>
                    </div>
                    <div class="toggle" id="scheduled-model-upload-uv-toggle">
                      <span>Include UV texture message</span>
                      <input id="scheduled-model-upload-uv" type="checkbox" checked>
                    </div>
                    <div class="toggle" id="scheduled-model-upload-normal-toggle">
                      <span>Include Normal texture message</span>
                      <input id="scheduled-model-upload-normal" type="checkbox" checked>
                    </div>
</div>
<div class="bots-subgroup">
<h4><i class="bi bi-gem" aria-hidden="true"></i>Low poly version</h4>
                    <div class="toggle" id="scheduled-model-generate-lowpoly-toggle">
                      <span>Generate Low Poly follow-up version</span>
                      <input id="scheduled-model-generate-lowpoly" type="checkbox">
                    </div>
                    <div class="toggle" id="scheduled-model-lowpoly-use-llm-target-faces-toggle">
                      <span>LazyDev picks the face count</span>
                      <input id="scheduled-model-lowpoly-use-llm-target-faces" type="checkbox">
                    </div>
                    <div class="field" id="scheduled-model-lowpoly-llm-decision-source-field">
                      <label for="scheduled-model-lowpoly-llm-decision-source">Low poly LLM decision source</label>
                      <select id="scheduled-model-lowpoly-llm-decision-source">
                        <option value="input-image">Input image</option>
                        <option value="model-render">Generated 3D model render</option>
                      </select>
                    </div>
                    <div class="field">
                      <label for="scheduled-model-lowpoly-target-face-preset">Low poly target preset</label>
                      <select id="scheduled-model-lowpoly-target-face-preset">
                        <option value="500">Tiny (500 faces)</option>
                        <option value="1000">Small (1000 faces)</option>
                        <option value="1500" selected>Medium (1500 faces)</option>
                        <option value="3000">Large (3000 faces)</option>
                        <option value="5000">Huge (5000 faces)</option>
                        <option value="custom">Custom (use value below)</option>
                      </select>
                    </div>
                    <div class="field">
                      <label for="scheduled-model-lowpoly-target-face-count">Low poly target faces</label>
                      <input id="scheduled-model-lowpoly-target-face-count" type="number" min="1" step="1" value="1500">
                    </div>
                    <div class="field" id="scheduled-model-lowpoly-forum-channel-id-field">
                      <label for="scheduled-model-lowpoly-forum-channel-id">Low poly forum channel</label>
                      <select id="scheduled-model-lowpoly-forum-channel-id">
                        <option value="">Post lowpoly in same destination</option>
                      </select>
                      <div class="hint">Optional override. If set, lowpoly follow-up is posted in this forum channel as its own forum post.</div>
                    </div>
                  </div>
</div>
                </div>
                </section>
              </div>
            </div>
          </div>
        </div>
`;
}

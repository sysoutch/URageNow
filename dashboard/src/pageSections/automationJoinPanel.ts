export function renderDashboardJoinAutomationPanel(): string {
  return `
        <div class="automation-panel" id="automation-panel-join" data-discord-only="true">
          <div class="bots-auto">
            <div class="bots-auto-side">
              <section class="bots-card">
                <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-person-plus" aria-hidden="true"></i></span><div class="bots-card-titles"><h3>Join actions</h3><p>Pick one to change it.</p></div><div class="bots-card-actions"><button type="button" class="bots-btn bots-btn-quiet" id="clear-join-form-button"><i class="bi bi-plus-lg" aria-hidden="true"></i><span>New</span></button></div></header>
                <div class="bots-list" id="join-automation-list"></div>
                <div class="bots-preset"><label for="join-preset-select">Start from a preset</label><div class="bots-inline"><select id="join-preset-select"></select><button type="button" class="bots-btn bots-btn-quiet" id="apply-join-preset-button"><i class="bi bi-magic" aria-hidden="true"></i><span>Use</span></button></div></div>
              </section>
            </div>
            <div class="bots-auto-main">
              <div class="bots-form-bar">
                <button type="button" class="bots-btn bots-btn-danger" id="delete-join-button"><i class="bi bi-trash3" aria-hidden="true"></i><span>Delete action</span></button>
                <button type="button" class="bots-btn bots-btn-primary" id="save-join-button"><i class="bi bi-check2" aria-hidden="true"></i><span>Save action</span></button>
              </div>
              <div class="bots-auto-grid">
                <div class="bots-auto-when">
                  <section class="bots-card">
                    <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-geo-alt" aria-hidden="true"></i></span><div class="bots-card-titles"><h3>Action and target</h3><p>What it is called and where it posts.</p><span id="join-target-channel-chip" hidden></span></div></header>
                                      <div class="field">
                    <label for="join-name">Name</label>
                    <input id="join-name" placeholder="Welcome checklist">
                  </div>
                  <div class="toggle">
                    <span>Enabled</span>
                    <input id="join-enabled" type="checkbox" checked>
                  </div>
                  <div class="field">
                    <label for="join-delay-seconds">Wait after joining (s)</label>
                    <input id="join-delay-seconds" type="number" min="0" step="1">
                  </div>
                <div class="field">
                <label for="join-target-channel-select">Channel</label>
                <select id="join-target-channel-select">
                  <option value="">Choose channel</option>
                </select>
              </div>
              <div class="row">
                <button type="button" class="bots-btn bots-btn-quiet" id="join-use-selected-channel-button"><i class="bi bi-crosshair" aria-hidden="true"></i><span>Use the rail's channel</span></button>
              </div>

              
                  </section>
                </div>
                <section class="bots-card bots-auto-content">
                  <header class="bots-card-head"><span class="bots-card-icon" aria-hidden="true"><i class="bi bi-card-text" aria-hidden="true"></i></span><div class="bots-card-titles"><h3>Content</h3></div></header>
                  <div class="bots-subgroups">
                  <div class="bots-subgroup">
<h4><i class="bi bi-pencil-square" aria-hidden="true"></i>What to post</h4>
                  <div class="field">
                    <label for="join-source">Source</label>
                    <select id="join-source">
                      <option value="jokes-file">Random Line From File</option>
                      <option value="ollama">LazyDev prompt</option>
                      <option value="template">Plain Template</option>
                      <option value="model-3d">3D Model From Image</option>
                    </select>
                  </div>
                  <div class="field" id="join-jokes-file-field">
                    <label for="join-text-files">Source files</label>
                    <select id="join-text-files" multiple size="6"></select>
                    <div class="hint">A random line from these files. Ctrl-click to pick several.</div>
                  </div>
                  <div class="field" id="join-prompt-field">
                    <label for="join-prompt">Prompt</label>
                    <textarea id="join-prompt" placeholder="Write one short warm onboarding tip for {username} joining {server}."></textarea>
                  </div>
                  <div class="field hidden" id="join-prompt-text-file-field">
                    <label for="join-prompt-text-file">Prompt text source file</label>
                    <select id="join-prompt-text-file"></select>
                    <div class="hint">Optional. Adds one random line from this file to each run.</div>
                    <div class="hint">Put <code>{line}</code> in the prompt to choose where it goes.</div>
                  </div>
                  <div class="field hidden" id="join-text-source-selection-field">
                    <div class="toggle">
                      <span>Avoid repeats until all lines are used</span>
                      <input id="join-text-source-no-repeat" type="checkbox">
                    </div>
                    <div class="hint">Starts over once every line was used.</div>
                  </div>
                  <div class="field" id="join-template-field">
                    <label for="join-template">Template</label>
                    <textarea id="join-template" placeholder="Good to have you here, {user}."></textarea>
                  </div>
</div>
<div class="bots-group-field hidden" id="join-model-image-field">
<div class="bots-subgroup">
<h4><i class="bi bi-image" aria-hidden="true"></i>Source image</h4>
                    <label for="join-model-image">Model source image</label>
                    <input id="join-model-image" placeholder="https://example.com/image.png or C:\\images\\seed.png">
                    <input id="join-model-image-file" type="file" accept="image/*" hidden>
                    <div class="row">
                      <button class="secondary" id="join-model-image-browse-button">Choose Local Image</button>
                    </div>
                    <div class="hint">Required for 3D model source. Supports URLs, local paths, and data URLs. Multiple lines are allowed and one is picked randomly each run.</div>
                    <div class="toggle">
                      <span>Pick random source image from all available inputs</span>
                      <input id="join-model-random-source" type="checkbox" checked>
                    </div>
                    <div class="field">
                      <label for="join-model-image-pool">Image pool</label>
                      <select id="join-model-image-pool"></select>
                      <div class="hint">Optional. Pool entries are merged with manual image entries at run time.</div>
                    </div>
                    <div class="field">
                      <label for="join-model-generation-target">Generate on</label>
                      <select id="join-model-generation-target">
                        <option value="local">This machine</option>
                        <option value="remote">Remote worker machine</option>
                      </select>
                    </div>
</div>
<div class="bots-subgroup">
<h4><i class="bi bi-stars" aria-hidden="true"></i>LazyDev's part</h4>
                    <div class="toggle">
                      <span>Let bot create its own 3D prompt</span>
                      <input id="join-model-auto-prompt" type="checkbox">
                    </div>
                    <div class="toggle">
                      <span>Let LazyDev decide if it is metallic</span>
                      <input id="join-model-ask-llm-metallic" type="checkbox">
                    </div>
                    <div class="hint">Fully metallic objects enable metallic, non-metal objects disable it, mixed materials stay unchanged.</div>
                    <div class="toggle">
                      <span>Scale to real-world height</span>
                      <input id="join-model-auto-scale-real-height" type="checkbox">
                    </div>
                    <div class="hint">Estimated from the source image.</div>
                    <div class="toggle">
                      <span>LazyDev names the file</span>
                      <input id="join-model-llm-filename" type="checkbox">
                    </div>
                    <div class="toggle">
                      <span>LazyDev writes the description</span>
                      <input id="join-model-llm-description" type="checkbox">
                    </div>
                    <div class="field">
                      <label for="join-model-llm-metadata-timing">Write name and text</label>
                      <select id="join-model-llm-metadata-timing">
                        <option value="before">Before 3D generation</option>
                        <option value="after">After 3D generation</option>
                        <option value="parallel">At same time as 3D generation</option>
                      </select>
                    </div>
                    <div class="field">
                      <label for="join-model-metadata-target">Name and text run on</label>
                      <select id="join-model-metadata-target">
                        <option value="local">This machine</option>
                        <option value="remote">Remote worker machine</option>
                      </select>
                    </div>
                    <div class="toggle">
                      <span>Free the LLM's memory first</span>
                      <input id="join-model-unload-llm-before-generate" type="checkbox" checked>
                    </div>
</div>
<div class="bots-subgroup">
<h4><i class="bi bi-send" aria-hidden="true"></i>Posting</h4>
                    <div class="toggle">
                      <span>Post source image start notice before generation</span>
                      <input id="join-model-send-start-notice" type="checkbox" checked>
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

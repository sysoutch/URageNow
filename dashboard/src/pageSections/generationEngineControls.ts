// Which engine makes pictures and 3D models, and the options of A Real
// Generator. The studios and Settings > Setup > Local AI show the same saved
// settings; dashboard/media/generationEngineHelpers.js keeps them in step.
import { renderButtonIcon } from "../shared/dashboardIcons.js";
import {
  aRealGeneratorLimits,
  generationEngineIds,
  generationEngineLabels
} from "@urage/shared/media/generationEngines";

type EngineKind = "image" | "model3d";

function renderEngineSelect(kind: EngineKind, id: string): string {
  const options = generationEngineIds.map(engine => `<option value="${engine}">${generationEngineLabels[engine]}</option>`).join("");
  return `<select id="${id}" data-generation-engine="${kind}">${options}</select>`;
}

function renderModelOptions(idPrefix: string): string {
  const { versions, triangles, textures } = aRealGeneratorLimits;
  return `
                <div class="field">
                  <label for="${idPrefix}-quality">Quality</label>
                  <select id="${idPrefix}-quality" data-generator-setting="quality">
                    <option value="fast">Fast</option>
                    <option value="fine">Fine (slower)</option>
                  </select>
                </div>
                <div class="field">
                  <label for="${idPrefix}-versions">Colour versions</label>
                  <input id="${idPrefix}-versions" data-generator-setting="versions" type="number" min="${versions.min}" max="${versions.max}" step="1" title="How many times the model is painted. The one closest to the picture is kept.">
                </div>
                <div class="field">
                  <label for="${idPrefix}-triangles">Triangles</label>
                  <input id="${idPrefix}-triangles" data-generator-setting="triangles" type="number" min="${triangles.min}" max="${triangles.max}" step="1000">
                </div>
                <div class="field">
                  <label for="${idPrefix}-texture">Texture size</label>
                  <select id="${idPrefix}-texture" data-generator-setting="texture">
                    ${textures.map(size => `<option value="${size}">${size} px</option>`).join("")}
                  </select>
                </div>`;
}

function renderFrameToggle(id: string): string {
  return `
                <div class="toggle compact-toggle">
                  <label for="${id}" title="Adds words to the prompt that show one whole object, ready for a 3D model.">Frame as one object for 3D</label>
                  <input id="${id}" data-generator-setting="frameForModel" type="checkbox">
                </div>`;
}

/** The engine choice in Image Studio or 3D Studio. */
export function renderGenerationEngineField(kind: EngineKind): string {
  const id = `${kind}-generation-engine`;
  return `
            <div class="field generation-engine-field" data-generation-engine-field="${kind}">
              <label for="${id}">Engine</label>
              <div class="generation-engine-row">
                ${renderEngineSelect(kind, id)}
                <button class="secondary mini-button" data-generation-engine-settings type="button" title="A Real Generator settings" aria-label="A Real Generator settings">${renderButtonIcon("settings")}</button>
              </div>
              <div class="generation-engine-options" data-generation-engine-options hidden>${kind === "image" ? renderFrameToggle(`${id}-frame`) : renderModelOptions(id)}
              </div>
              <div class="hint" data-generation-engine-hint role="status" hidden></div>
            </div>`;
}

export function renderGeneratorSettingsCard(): string {
  return `
          <article class="status-card settings-overlay-card local-model-server-card generator-settings-card" id="a-real-generator-card">
            <div class="local-model-server-head">
              <h4>A Real Generator</h4>
              <span class="settings-state-pill" data-generator-state role="status">Checking...</span>
            </div>
            <div class="hint">Makes pictures from a prompt and 3D models from a picture on your own graphics card, without ComfyUI. Changes save on their own.</div>
            <div class="field">
              <label for="a-real-generator-folder">Folder</label>
              <div class="row">
                <input id="a-real-generator-folder" data-generator-setting="folder" placeholder="Found on its own when left empty" spellcheck="false">
                <button class="secondary" data-generator-browse type="button"><i class="bi bi-folder2-open" aria-hidden="true"></i><span>Browse</span></button>
              </div>
            </div>
            <div class="generator-settings-columns">
              <fieldset>
                <legend><i class="bi bi-image" aria-hidden="true"></i>Pictures</legend>
                <div class="field">
                  <label for="a-real-generator-image-engine">Make pictures with</label>
                  ${renderEngineSelect("image", "a-real-generator-image-engine")}
                </div>${renderFrameToggle("a-real-generator-frame")}
              </fieldset>
              <fieldset>
                <legend><i class="bi bi-box" aria-hidden="true"></i>3D models</legend>
                <div class="field">
                  <label for="a-real-generator-model3d-engine">Make 3D models with</label>
                  ${renderEngineSelect("model3d", "a-real-generator-model3d-engine")}
                </div>
                <div class="generator-settings-options">${renderModelOptions("a-real-generator")}
                </div>
              </fieldset>
            </div>
            <div class="hint">The engines chosen here are also used by the bots, chat and automation. Picture edits, MultiView and texturing always run in ComfyUI.</div>
            <div class="row">
              <button class="secondary" data-generator-open type="button"><i class="bi bi-box-arrow-up-right" aria-hidden="true"></i><span>Open the app</span></button>
              <button class="secondary" data-generator-search type="button"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i><span>Check again</span></button>
            </div>
            <div class="hint" data-generator-message aria-live="polite"></div>
          </article>`;
}

// Settings > Setup > Generators: what makes the media. The choice for pictures
// and 3D models is on top, then ComfyUI (dashboardOverlayHelpers.js) and
// A Real Generator (dashboard/media/generationEngineHelpers.js).
import { renderGenerationEngineChoices, renderGeneratorSettingsCard } from "./generationEngineControls.js";

const comfyUiCard = String.raw`
            <article class="status-card settings-overlay-card local-model-server-card" id="comfyui-settings-card">
            <div class="local-model-server-head"><h4>ComfyUI</h4><span class="settings-state-pill" id="comfy-runtime-state" role="status">Checking...</span></div>
            <div class="hint">Makes images, 3D models, audio, music and video from workflows. The dashboard starts only the batch file you select. Keep <code>--listen 127.0.0.1</code> for a ComfyUI instance used only by this PC’s dashboard.</div>
            <div class="field"><label for="comfy-runtime-root-input">ComfyUI launcher folder</label><div class="row"><input id="comfy-runtime-root-input" placeholder="Choose the folder containing venv and ComfyUI"><button class="secondary" id="comfy-runtime-browse-folder-button" type="button"><i class="bi bi-folder2-open" aria-hidden="true"></i><span>Browse</span></button></div></div>
            <div class="field"><label for="comfy-runtime-launcher-input">Launcher batch file</label><div class="row"><input id="comfy-runtime-launcher-input" value="scripts/comfyui/run-comfyui.bat" placeholder="scripts/comfyui/run-comfyui.bat"><button class="secondary" id="comfy-runtime-browse-launcher-button" type="button"><i class="bi bi-folder2-open" aria-hidden="true"></i><span>Browse</span></button></div><div class="hint">Default: bundled launcher. Choose a custom <code>.bat</code> or <code>.cmd</code> file to override it.</div></div>
            <label class="check-row" for="comfy-runtime-autostart-checkbox"><input id="comfy-runtime-autostart-checkbox" type="checkbox"><span>Start ComfyUI automatically with the dashboard</span></label>
            <div class="row settings-actions"><button id="comfy-runtime-start-button" type="button"><i class="bi bi-play-fill" aria-hidden="true"></i><span>Start ComfyUI</span></button><button class="secondary" id="comfy-runtime-stop-button" type="button"><i class="bi bi-stop-fill" aria-hidden="true"></i><span>Stop</span></button><button class="secondary" id="comfy-runtime-refresh-button" type="button"><i class="bi bi-arrow-clockwise" aria-hidden="true"></i><span>Refresh</span></button><span class="settings-actions-gap" aria-hidden="true"></span><button class="secondary" id="comfy-runtime-save-button" type="button"><i class="bi bi-check2" aria-hidden="true"></i><span>Save settings</span></button><button class="secondary" id="comfy-runtime-create-launchers-button" type="button"><i class="bi bi-file-earmark-plus" aria-hidden="true"></i><span>Create URage launchers</span></button></div>
            <div class="comfy-runtime-progress" id="comfy-runtime-progress" aria-live="polite"><div class="comfy-runtime-progress-bar"><span id="comfy-runtime-progress-fill"></span></div><strong id="comfy-runtime-progress-label">Waiting to start.</strong><pre id="comfy-runtime-output">No ComfyUI output yet.</pre></div>
            <div class="hint" id="comfy-runtime-status">ComfyUI runtime not loaded yet.</div>
          </article>`;

export function renderGeneratorsSettingsPanel(): string {
  return `
        <div class="settings-overlay-subpanel" data-settings-subpanel="generators">
          <header class="local-model-servers-intro">
            <h4>Pictures and 3D models</h4>
            <p>Choose what makes them. The studios, bots, chat and automation all use this choice. Picture edits, MultiView, texturing, audio, music and video always run in ComfyUI.</p>
          </header>${renderGenerationEngineChoices()}
          <div class="local-model-servers-grid">${comfyUiCard}${renderGeneratorSettingsCard()}
          </div>
        </div>`;
}

// Settings > Setup > Local AI: start and stop the local model servers the
// LLM providers talk to. The client fills the fields from
// /api/local-model-servers (dashboardOverlayHelpers.js).

import { renderGeneratorSettingsCard } from "./generationEngineControls.js";

const servers = [
  {
    id: "ollama",
    label: "Ollama",
    placeholder: "ollama.exe",
    hint: "Runs <code>ollama serve</code>. If the Ollama tray app already runs, it shows as Running and nothing new starts."
  },
  {
    id: "lmstudio",
    label: "LM Studio",
    placeholder: "lms.exe",
    hint: "Uses LM Studio's <code>lms</code> command to start its local server; Stop runs <code>lms server stop</code>."
  },
  {
    id: "llamacpp",
    label: "llama.cpp",
    placeholder: "llama-server.exe",
    hint: "Point <code>-m</code> at a .gguf file. Give it its own <code>--port</code> (Strata and Basalt use 8080), and the status follows that port."
  },
  {
    id: "strata",
    label: "Strata",
    placeholder: "Strata-main\\START-HERE.bat",
    hint: "Choose <code>START-HERE.bat</code> (or one of your <code>run-*.bat</code> files) in the Strata folder."
  },
  {
    id: "basalt",
    label: "Basalt",
    placeholder: "basalt\\bin\\basalt.exe",
    hint: "For NVIDIA RTX 50 cards. <code>--config</code> names the model file. If the config has its own port, set the same one in the Basalt base URL."
  },
  {
    id: "basaltampere",
    label: "Basalt Ampere",
    placeholder: "basalt-ampere\\bin\\basalt.exe",
    hint: "For NVIDIA RTX 30 and 40 cards. <code>--config</code> names the model file. If the config has its own port, set the same one in the Basalt Ampere base URL."
  }
] as const;

export function renderLocalModelServersSettingsPanel(): string {
  const cards = servers.map(server => `
            <article class="status-card settings-overlay-card local-model-server-card" data-local-server="${server.id}">
              <div class="local-model-server-head">
                <h4>${server.label}</h4>
                <span class="local-model-server-state" data-local-server-state role="status">Checking...</span>
              </div>
              <div class="field">
                <label for="local-server-${server.id}-command">Program or start script</label>
                <div class="row"><input id="local-server-${server.id}-command" data-local-server-command placeholder="${server.placeholder}"><button class="secondary" data-local-server-browse type="button"><i class="bi bi-folder2-open" aria-hidden="true"></i><span>Browse</span></button></div>
              </div>
              <div class="field">
                <label for="local-server-${server.id}-args">Arguments</label>
                <input id="local-server-${server.id}-args" data-local-server-args>
              </div>
              <div class="field">
                <label for="local-server-${server.id}-cwd">Start in folder (optional)</label>
                <input id="local-server-${server.id}-cwd" data-local-server-cwd placeholder="The program's own folder">
              </div>
              <div class="hint">${server.hint}</div>
              <div class="row">
                <button data-local-server-start type="button"><i class="bi bi-play-fill" aria-hidden="true"></i><span>Start ${server.label}</span></button>
                <button class="secondary" data-local-server-stop type="button"><i class="bi bi-stop-fill" aria-hidden="true"></i><span>Stop</span></button>
                <button class="secondary" data-local-server-save type="button"><i class="bi bi-check2" aria-hidden="true"></i><span>Save</span></button>
              </div>
              <div class="hint" data-local-server-message aria-live="polite"></div>
            </article>`).join("");
  return `
        <div class="settings-overlay-subpanel" data-settings-subpanel="local-ai">
          <header class="local-model-servers-intro">
            <h4>Local AI servers</h4>
            <p>Start the servers your LLM providers use. Each opens in its own window and shows as Running once it answers.</p>
          </header>
          <div class="local-model-servers-grid">${cards}
          </div>
          <header class="local-model-servers-intro">
            <h4>Pictures and 3D models</h4>
            <p>ComfyUI makes them unless you choose A Real Generator.</p>
          </header>${renderGeneratorSettingsCard()}
        </div>`;
}

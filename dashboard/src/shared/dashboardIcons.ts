export type DashboardWorkflowIconKey = "chat" | "image" | "model3d" | "audio" | "music" | "video";
export type ButtonIconKey = "plus" | "send" | "history" | "upload" | "trash" | "image" | "camera" | "box" | "sparkle" | "refresh" | "download" | "copy" | "expand" | "settings" | "tags" | "wand" | "folder" | "save" | "undo" | "file" | "cube" | "hand" | "video" | "audio" | "close" | "pin" | "float" | "collapseLeft" | "remesh" | "combine" | "bake" | "split" | "rig" | "rotate" | "ruler" | "lowpoly" | "sun" | "relief" | "external" | "layers" | "crop" | "palette" | "zoomIn" | "arrowLeft" | "arrowRight" | "arrowUp" | "arrowDown";

const workflowBootstrapIconNames: Record<DashboardWorkflowIconKey, string> = {
  chat: "chat-dots",
  image: "image",
  model3d: "box",
  audio: "soundwave",
  music: "music-note-beamed",
  video: "camera-video"
};

const buttonBootstrapIconNames: Record<ButtonIconKey, string> = {
  plus: "plus-lg",
  send: "send",
  history: "clock-history",
  upload: "upload",
  trash: "trash3",
  image: "image",
  camera: "camera",
  box: "box",
  sparkle: "stars",
  refresh: "arrow-clockwise",
  download: "download",
  copy: "copy",
  expand: "arrows-fullscreen",
  settings: "gear",
  tags: "tags",
  wand: "magic",
  folder: "folder2-open",
  save: "floppy",
  undo: "arrow-counterclockwise",
  file: "file-earmark",
  cube: "box",
  hand: "hand-index-thumb",
  video: "camera-video",
  audio: "soundwave",
  close: "x-lg",
  pin: "pin-angle",
  float: "window-stack",
  collapseLeft: "layout-sidebar-inset",
  remesh: "grid-3x3",
  combine: "union",
  bake: "fire",
  split: "scissors",
  rig: "person-arms-up",
  rotate: "arrow-repeat",
  ruler: "rulers",
  lowpoly: "gem",
  sun: "brightness-high",
  relief: "layers-half",
  external: "box-arrow-up-right",
  layers: "layers",
  crop: "crop",
  palette: "palette",
  zoomIn: "zoom-in",
  arrowLeft: "arrow-left",
  arrowRight: "arrow-right",
  arrowUp: "arrow-up",
  arrowDown: "arrow-down"
};

const toolsBootstrapIconNames = {
  tools: "tools",
  art: "palette",
  audio: "soundwave",
  dev: "code-slash",
  game: "controller",
  image: "image",
  plan: "list-task",
  video: "camera-video",
  search: "search"
};

const blenderIconPaths = {
  blender: '<path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2Zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Z"/><path d="M9.5 9.5a2.5 2.5 0 1 1-5-.001A2.5 2.5 0 0 1 9.5 9.5Z"/><path d="M19.5 9.5a2.5 2.5 0 1 1-5-.001A2.5 2.5 0 0 1 19.5 9.5Z"/><path d="M12 7a5 5 0 0 1 5 5v.5a2.5 2.5 0 0 1-5 0V12a3 3 0 0 0-3-3H9a2.5 2.5 0 0 1 0-5h.5Z"/>'
};

const dashboardBootstrapIconNames = {
  about: "question-circle",
  resources: "folder2-open",
  skills: "file-earmark-text",
  console: "terminal"
};

const dashboardIconPaths = {
  bots: '<path d="M8 7.5h8a4.5 4.5 0 0 1 4.5 4.5v1a4.5 4.5 0 0 1-4.5 4.5H8A4.5 4.5 0 0 1 3.5 13v-1A4.5 4.5 0 0 1 8 7.5Z"/><circle cx="9.5" cy="12.6" r="1.05"/><circle cx="14.5" cy="12.6" r="1.05"/>',
  // Brand marks from Bootstrap Icons (16px grid, scaled to 24).
  discord: '<g transform="translate(2 2) scale(1.25)"><path style="fill:currentColor!important;stroke:none!important" d="M13.545 2.907a13.2 13.2 0 0 0-3.257-1.011.05.05 0 0 0-.052.025c-.141.25-.297.577-.406.833a12.2 12.2 0 0 0-3.658 0 8 8 0 0 0-.412-.833.05.05 0 0 0-.052-.025c-1.125.194-2.22.534-3.257 1.011a.04.04 0 0 0-.021.018C.356 6.024-.213 9.047.066 12.032q.003.022.021.037a13.3 13.3 0 0 0 3.995 2.02.05.05 0 0 0 .056-.019q.463-.63.818-1.329a.05.05 0 0 0-.01-.059l-.018-.011a9 9 0 0 1-1.248-.595.05.05 0 0 1-.02-.066l.015-.019q.127-.095.248-.195a.05.05 0 0 1 .051-.007c2.619 1.196 5.454 1.196 8.041 0a.05.05 0 0 1 .053.007q.121.1.248.195a.05.05 0 0 1-.004.085 8 8 0 0 1-1.249.594.05.05 0 0 0-.03.03.05.05 0 0 0 .003.041c.24.465.515.909.817 1.329a.05.05 0 0 0 .056.019 13.2 13.2 0 0 0 4.001-2.02.05.05 0 0 0 .021-.037c.334-3.451-.559-6.449-2.366-9.106a.03.03 0 0 0-.02-.019m-8.198 7.307c-.789 0-1.438-.724-1.438-1.612s.637-1.613 1.438-1.613c.807 0 1.45.73 1.438 1.613 0 .888-.637 1.612-1.438 1.612m5.316 0c-.788 0-1.438-.724-1.438-1.612s.637-1.613 1.438-1.613c.807 0 1.451.73 1.438 1.613 0 .888-.631 1.612-1.438 1.612"/></g>',
  telegram: '<g transform="translate(2 2) scale(1.25)"><path style="fill:currentColor!important;stroke:none!important" d="M16 8A8 8 0 1 1 0 8a8 8 0 0 1 16 0M8.287 5.906q-1.168.486-4.666 2.01-.567.225-.595.442c-.03.243.275.339.69.47l.175.055c.408.133.958.288 1.243.294q.39.01.868-.32 3.269-2.206 3.374-2.23c.05-.012.12-.026.166.016s.042.12.037.141c-.03.129-1.227 1.241-1.846 1.817-.193.18-.33.307-.358.336a8 8 0 0 1-.188.186c-.38.366-.664.64.015 1.088.327.216.589.393.85.571.284.194.568.387.936.629q.14.092.27.187c.331.236.63.448.997.414.214-.02.435-.22.547-.82.265-1.417.786-4.486.906-5.751a1.4 1.4 0 0 0-.013-.315.34.34 0 0 0-.114-.217.53.53 0 0 0-.31-.093c-.3.005-.763.166-2.984 1.09"/></g>',
  matrix: '<path d="M4 4h3v2H6v12h1v2H4V4Zm16 0v16h-3v-2h1V6h-1V4h3Zm-11 4h2l1 2 1-2h2v8h-2v-4l-1 2-1-2v4H9V8Z"/>',
  whatsapp: '<g transform="translate(2 2) scale(1.25)"><path style="fill:currentColor!important;stroke:none!important" d="M13.601 2.326A7.85 7.85 0 0 0 7.994 0C3.627 0 .068 3.558.064 7.926c0 1.399.366 2.76 1.057 3.965L0 16l4.204-1.102a7.9 7.9 0 0 0 3.79.965h.004c4.368 0 7.926-3.558 7.93-7.93A7.9 7.9 0 0 0 13.6 2.326zM7.994 14.521a6.6 6.6 0 0 1-3.356-.92l-.24-.144-2.494.654.666-2.433-.156-.251a6.56 6.56 0 0 1-1.007-3.505c0-3.626 2.957-6.584 6.591-6.584a6.56 6.56 0 0 1 4.66 1.931 6.56 6.56 0 0 1 1.928 4.66c-.004 3.639-2.961 6.592-6.592 6.592m3.615-4.934c-.197-.099-1.17-.578-1.353-.646-.182-.065-.315-.099-.445.099-.133.197-.513.646-.627.775-.114.133-.232.148-.43.05-.197-.1-.836-.308-1.592-.985-.59-.525-.985-1.175-1.103-1.372-.114-.198-.011-.304.088-.403.087-.088.197-.232.296-.346.1-.114.133-.198.198-.33.065-.134.034-.248-.015-.347-.05-.099-.445-1.076-.612-1.47-.16-.389-.323-.335-.445-.34-.114-.007-.247-.007-.38-.007a.73.73 0 0 0-.529.247c-.182.198-.691.677-.691 1.654s.71 1.916.81 2.049c.098.133 1.394 2.132 3.383 2.992.47.205.84.326 1.129.418.475.152.904.129 1.246.08.38-.058 1.171-.48 1.338-.943.164-.464.164-.86.114-.943-.049-.084-.182-.133-.38-.232"/></g>',
  about: '<circle cx="12" cy="12" r="8.5"/><path d="M9.8 9.2a2.35 2.35 0 0 1 4.45 1.05c0 1.7-1.74 2.12-2.18 3.28"/><path d="M12 17.2h.01"/>',
  resources: '<path d="M4.5 7.2h5.4l1.7 2h7.9v8.6a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2V9.2a2 2 0 0 1 2-2Z"/><path d="M5.1 7.2V5.4a1.7 1.7 0 0 1 1.7-1.7h4.1l1.7 2h4.6a1.7 1.7 0 0 1 1.7 1.7v1.8"/>',
  skills: '<path d="M6.4 4.6h8.1l3.1 3.1v11.7H6.4Z"/><path d="M14.5 4.6v3.1h3.1"/><path d="M8.6 10.6h6.8"/><path d="M8.6 13.5h6.8"/><path d="M8.6 16.4h4.4"/>',
  console: '<path d="M4.6 5.2h14.8v13.6H4.6Z"/><path d="M7.2 9.2 10 12l-2.8 2.8"/><path d="M11.4 15h5.1"/>'
};

function renderIconSvg(paths: string, ariaHidden = true): string {
  return `<svg viewBox="0 0 24 24" focusable="false"${ariaHidden ? ' aria-hidden="true"' : ""}>${paths}</svg>`;
}

export function renderBootstrapIcon(iconName: string, className = ""): string {
  const normalizedName = /^[a-z0-9-]+$/.test(iconName) ? iconName : "question-circle";
  const normalizedClassName = className.split(/\s+/).filter(name => /^[a-z0-9_-]+$/i.test(name)).join(" ");
  return `<i class="bi bi-${normalizedName}${normalizedClassName ? ` ${normalizedClassName}` : ""}" aria-hidden="true"></i>`;
}

export function renderDashboardNavigationIcon(iconKey: keyof typeof dashboardIconPaths | keyof typeof dashboardBootstrapIconNames): string {
  const bootstrapIconName = dashboardBootstrapIconNames[iconKey as keyof typeof dashboardBootstrapIconNames];
  return bootstrapIconName
    ? renderBootstrapIcon(bootstrapIconName)
    : renderIconSvg(dashboardIconPaths[iconKey as keyof typeof dashboardIconPaths], false);
}

export function renderWorkflowIcon(iconKey: DashboardWorkflowIconKey): string {
  return renderBootstrapIcon(workflowBootstrapIconNames[iconKey]);
}

export function renderButtonIcon(iconKey: ButtonIconKey): string {
  return `<span class="button-icon" aria-hidden="true"><i class="bi bi-${buttonBootstrapIconNames[iconKey]}"></i></span>`;
}

export function renderToolsIcon(): string {
  return renderBootstrapIcon(toolsBootstrapIconNames.tools);
}

export function renderBlenderIconSvg(): string {
  return renderIconSvg(blenderIconPaths.blender);
}

export function renderAssetsIcon(): string {
  return renderBootstrapIcon("collection");
}

export function renderToolsCategoryIcon(categoryId: string): string {
  const normalized = String(categoryId || "").trim().toLowerCase() as keyof typeof toolsBootstrapIconNames;
  return renderBootstrapIcon(toolsBootstrapIconNames[normalized] || toolsBootstrapIconNames.tools);
}

export function renderToolsSearchIcon(): string {
  return renderBootstrapIcon(toolsBootstrapIconNames.search);
}

export type GameEngineKey = "unity" | "godot" | "unreal";

const gameEngineLogoPaths: Record<GameEngineKey, string> = {
  unity: "/assets/game-engines/unity.svg",
  godot: "/assets/game-engines/godot.svg",
  unreal: "/assets/game-engines/unreal.svg"
};

export function renderGameEngineLogo(engine: GameEngineKey): string {
  return `<img class="game-engine-logo" src="${gameEngineLogoPaths[engine]}" alt="" width="18" height="18">`;
}

const suiteBootstrapIconNames = { "3ds-max": "badge-3d", "houdini": "tornado", "cinema-4d": "camera-reels" };

// One mark per 3D suite, so 3ds Max and Cinema 4D are not the same cube.
export function renderSuiteIcon(suiteKey: string): string {
  const iconName = suiteBootstrapIconNames[suiteKey as keyof typeof suiteBootstrapIconNames];
  return iconName
    ? `<span class="button-icon" aria-hidden="true"><i class="bi bi-${iconName}"></i></span>`
    : renderBlenderIconSvg();
}

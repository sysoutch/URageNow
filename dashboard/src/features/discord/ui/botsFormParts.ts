// Shared building blocks for the Bots page settings forms: a card per
// topic with an icon header, then compact rows of label left, control right.
// Channel and role lists use a picker (chips plus an "Add" menu) that the
// Bots page script renders from its state; see botsDiscordWorkspaceClient.js.

export interface BotsCardOptions {
  icon: string;
  title: string;
  copy?: string;
  body: string;
  wide?: boolean;
  actions?: string;
  subview?: string;
  id?: string;
}

export function botsCard(options: BotsCardOptions): string {
  const classes = ["bots-card", options.wide ? "bots-card-wide" : ""].filter(Boolean).join(" ");
  const subview = options.subview ? ` data-subview-panel="${options.subview}"` : "";
  const id = options.id ? ` id="${options.id}"` : "";
  return `
          <section class="${classes}"${subview}${id}>
            <header class="bots-card-head">
              <span class="bots-card-icon" aria-hidden="true"><i class="bi ${options.icon}"></i></span>
              <div class="bots-card-titles">
                <h3>${options.title}</h3>
                ${options.copy ? `<p>${options.copy}</p>` : ""}
              </div>
              ${options.actions ? `<div class="bots-card-actions">${options.actions}</div>` : ""}
            </header>
            <div class="bots-card-body">${options.body}
            </div>
          </section>`;
}

/** A row: label (and an optional one-line hint) left, any control right. */
export function botsRow(label: string, control: string, options: { hint?: string; forId?: string; stack?: boolean } = {}): string {
  const labelTag = options.forId ? `<label class="bots-row-label" for="${options.forId}">${label}</label>` : `<span class="bots-row-label">${label}</span>`;
  return `
              <div class="bots-row${options.stack ? " bots-row-stack" : ""}">
                <div class="bots-row-text">${labelTag}${options.hint ? `<span class="bots-row-hint">${options.hint}</span>` : ""}</div>
                <div class="bots-row-control">${control}</div>
              </div>`;
}

export function botsSwitch(id: string, label: string, options: { checked?: boolean; hint?: string } = {}): string {
  return botsRow(label, `<input class="bots-switch" id="${id}" type="checkbox"${options.checked ? " checked" : ""}>`, { hint: options.hint, forId: id });
}

export function botsInput(id: string, label: string, placeholder: string, options: { hint?: string } = {}): string {
  return botsRow(label, `<input id="${id}" type="text" placeholder="${placeholder}">`, { hint: options.hint, forId: id });
}

export function botsNumber(id: string, label: string, unit: string, options: { min?: number; step?: number; hint?: string } = {}): string {
  const control = `<span class="bots-number"><input id="${id}" type="number" min="${options.min ?? 0}" step="${options.step ?? 1}"><span class="bots-unit">${unit}</span></span>`;
  return botsRow(label, control, { hint: options.hint, forId: id });
}

export function botsSelect(id: string, label: string, options: Array<[string, string]>, extra: { hint?: string } = {}): string {
  const items = options.map(([value, text]) => `<option value="${value}">${text}</option>`).join("");
  return botsRow(label, `<select id="${id}">${items}</select>`, { hint: extra.hint, forId: id });
}

export function botsTextArea(id: string, label: string, placeholder: string, options: { hint?: string; rows?: number } = {}): string {
  return botsRow(label, `<textarea id="${id}" rows="${options.rows ?? 3}" placeholder="${placeholder}"></textarea>`, { hint: options.hint, forId: id, stack: true });
}

export type BotsPickerKind = "channel" | "role" | "user";

/**
 * A channel, role or member list. `save` says what a change does:
 * "form" marks the card's form as unsaved, "guild" saves the guild setting
 * at once, "chat-mode" saves the selected channel's chat mode.
 */
export function botsPicker(field: string, label: string, kind: BotsPickerKind, options: { multi?: boolean; hint?: string; save?: "form" | "guild" | "chat-mode"; empty?: string } = {}): string {
  const attrs = [
    `data-picker-field="${field}"`,
    `data-picker-kind="${kind}"`,
    `data-picker-multi="${options.multi === false ? "false" : "true"}"`,
    `data-picker-save="${options.save ?? "form"}"`,
    options.empty ? `data-picker-empty="${options.empty}"` : ""
  ].filter(Boolean).join(" ");
  return botsRow(label, `<div class="bots-picker" ${attrs}></div>`, { hint: options.hint, stack: true });
}

export function botsButton(id: string, text: string, icon: string, variant: "primary" | "quiet" | "danger" = "quiet", extra = ""): string {
  return `<button type="button" class="bots-btn bots-btn-${variant}" id="${id}"${extra}><i class="bi ${icon}" aria-hidden="true"></i><span>${text}</span></button>`;
}

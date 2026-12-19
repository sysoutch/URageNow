// One public message per round that is edited when players act. Edits run one
// after the other, and actions that arrive during an edit share the next one.
export class LiveGameMessage {
  #message: any;
  #editThroughInteraction: (payload: any) => Promise<unknown>;
  #render: () => unknown | Promise<unknown>;
  #running: Promise<void> | null = null;
  #dirty = false;
  #closed = false;

  constructor(message: any, interaction: any, render: () => unknown | Promise<unknown>) {
    this.#message = message;
    this.#editThroughInteraction = payload => interaction.webhook.editMessage(message.id, payload);
    this.#render = render;
  }

  /** A fresh button press on this message; its right to edit lasts 15 minutes. */
  useInteraction(interaction: any): void {
    this.#editThroughInteraction = payload => interaction.editReply(payload);
  }

  refresh(): Promise<void> {
    this.#dirty = true;
    this.#running ??= this.#run().finally(() => { this.#running = null; });
    return this.#running;
  }

  /** Stops the live edits, so a later round can never overwrite this message. */
  async close(finalPayload?: unknown): Promise<void> {
    this.#closed = true;
    await this.#running;
    if (finalPayload) await this.#edit(finalPayload);
  }

  async #run(): Promise<void> {
    while (this.#dirty && !this.#closed) {
      this.#dirty = false;
      const payload = await this.#render();
      if (!this.#closed) await this.#edit(payload);
    }
  }

  async #edit(payload: unknown): Promise<void> {
    try {
      await this.#message.edit(payload);
    } catch {
      try {
        // Without access to the channel the interaction may still edit it.
        await this.#editThroughInteraction(payload);
      } catch (error) {
        console.warn(`A game message could not be updated: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
}

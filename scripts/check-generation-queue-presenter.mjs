import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import {fileURLToPath} from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const modulePath = path.join(repoRoot, "dashboard", "src", "client", "modules", "dashboard", "media", "generationQueuePresenter.js");
const source = await readFile(modulePath, "utf8");

class TestElement {
  constructor(id = "") {
    this.id = id;
    this.children = [];
    this.className = "";
    this.textContent = "";
    this.attributes = {};
    this.classList = {contains: value => this.className.split(/\s+/).includes(value)};
  }
  get firstChild() { return this.children[0] || null; }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.children.push(child); return child; }
  removeChild(child) { this.children.splice(this.children.indexOf(child), 1); }
  setAttribute(name, value) { this.attributes[name] = value; }
}

function createDocument({message = "", idle = true, stateClass = idle ? "is-idle" : "is-running"} = {}) {
  const container = new TestElement("queue");
  const status = new TestElement("image-status");
  status.textContent = message;
  const state = new TestElement("image-status-state");
  state.className = stateClass;
  const elements = new Map([[container.id, container], [status.id, status], [state.id, state]]);
  return {
    container,
    document: {
      createElement: () => new TestElement(),
      getElementById: id => elements.get(id) || null
    }
  };
}

const context = vm.createContext({document: undefined});
vm.runInContext(`${source}\nthis.createPresenter = createDashboardGenerationQueuePresenter;`, context, {filename: modulePath});

const idleFixture = createDocument();
const idleResult = context.createPresenter({document: idleFixture.document}).render({
  containerId: "queue",
  statusKey: "image",
  noun: "image",
  studioLabel: "Image Studio"
});
assert.equal(idleResult.isActive, false);
assert.match(idleResult.item.className, /studio-component-empty-state/);
assert.equal(idleResult.item.children[1].textContent, "No active image jobs.");

const activeFixture = createDocument({message: "Generating 42%", idle: false});
const activeResult = context.createPresenter({document: activeFixture.document}).render({
  containerId: "queue",
  statusKey: "image",
  noun: "image",
  studioLabel: "Image Studio",
  createActiveAction() {
    const button = new TestElement();
    button.textContent = "Cancel";
    return button;
  }
});
assert.equal(activeResult.isActive, true);
assert.match(activeResult.item.className, /active/);
assert.equal(activeResult.item.children[1].textContent, "Generating 42%");
assert.equal(activeResult.item.children[2].textContent, "Cancel");

for (const [stateClass, message] of [["is-success", "Albedo-to-geometry finished."], ["is-error", "3D quick action failed."]]) {
  const endedFixture = createDocument({message, stateClass});
  const endedResult = context.createPresenter({document: endedFixture.document}).render({
    containerId: "queue",
    statusKey: "image",
    noun: "image",
    studioLabel: "Image Studio",
    createActiveAction: () => new TestElement()
  });
  assert.equal(endedResult.isActive, false, `${stateClass} is not a running job`);
  assert.equal(endedResult.item.children.length, 2, `${stateClass} offers no Cancel`);
}

const commonSource = await readFile(path.join(repoRoot, "dashboard", "src", "client", "modules", "commonHelpers.js"), "utf8");
const phaseSource = commonSource.slice(commonSource.indexOf("function resolveStudioStatusPhase"), commonSource.indexOf("function getStudioStatusCurrentText"));
const phaseContext = vm.createContext({});
vm.runInContext(`${phaseSource}\nthis.phase = resolveStudioStatusPhase;`, phaseContext);
for (const message of ["Remeshed castle.glb \u2014 500 faces.", "Combined 2 objects of castle.glb.", "Baked castle.glb.", "Separated castle.glb by loose parts.", "Scaled castle.glb.", "Albedo-to-geometry finished."]) {
  assert.equal(phaseContext.phase(message).stateClass, "is-success", message);
}
for (const message of ["Remeshing castle.glb with Voxel...", "Combining castle.glb...", "Baking castle.glb...", "Separating castle.glb by loose parts...", "Generating geometry from the selected model albedo..."]) {
  assert.equal(phaseContext.phase(message).stateClass, "is-running", message);
}

console.log("Shared Studio generation queue presenter validation passed.");

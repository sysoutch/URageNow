// Empty conversation: say what Chat can do and offer a few ways to start.
// Each suggestion fills the message box (and stays editable) instead of sending.
const DASHBOARD_CHAT_STARTERS = [
  { icon: "bi-list-check", label: "Plan a feature", prompt: "Make a step by step plan, with priorities and risks, for: " },
  { icon: "bi-code-slash", label: "Explain some code", prompt: "Explain this code in simple steps:\n" },
  { icon: "bi-image", label: "Make an image", prompt: "/generate-image " },
  { icon: "bi-box", label: "Make a 3D prop", prompt: "/generate-model " }
];

function createDashboardChatEmptyState() {
  const empty = document.createElement("section");
  empty.className = "ask-chat-empty";
  empty.setAttribute("aria-label", "Start a conversation");
  const title = document.createElement("h4");
  title.className = "ask-chat-empty-title";
  title.textContent = "What are we making?";
  const intro = document.createElement("p");
  intro.className = "ask-chat-empty-intro";
  intro.textContent = "Ask LazyDev anything, or start from one of these.";
  const starters = document.createElement("div");
  starters.className = "ask-chat-empty-starters";
  DASHBOARD_CHAT_STARTERS.forEach(starter => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ask-chat-empty-starter";
    button.innerHTML = `<i class="bi ${starter.icon}" aria-hidden="true"></i><span></span>`;
    button.querySelector("span").textContent = starter.label;
    button.addEventListener("click", () => {
      const prompt = document.getElementById("ask-prompt");
      if (!(prompt instanceof HTMLTextAreaElement)) {
        return;
      }
      prompt.value = starter.prompt;
      prompt.dispatchEvent(new Event("input", { bubbles: true }));
      prompt.focus();
      prompt.setSelectionRange(prompt.value.length, prompt.value.length);
    });
    starters.appendChild(button);
  });
  const hint = document.createElement("p");
  hint.className = "ask-chat-empty-hint";
  hint.textContent = "Type / for commands. Paste an image, or attach files and 3D models with the upload button.";
  empty.append(title, intro, starters, hint);
  return empty;
}

interface MobileNavItem {
  label: string;
  title: string;
  icon: string;
  targetAttribute: "data-view" | "data-ai-scroll-target";
  target: string;
  discordOnly?: boolean;
}

const mobileNavItems: readonly MobileNavItem[] = [
  {label: "Studio", title: "Studio", icon: '<i class="bi bi-stars"></i>', targetAttribute: "data-view", target: "ai"},
  {label: "Dash", title: "Dashboard", icon: '<i class="bi bi-speedometer2"></i>', targetAttribute: "data-view", target: "dashboard"},
  {label: "Chat", title: "Chat", icon: '<i class="bi bi-chat-dots"></i>', targetAttribute: "data-ai-scroll-target", target: "ask-rod-card"},
  {label: "Auto", title: "Automation", icon: '<i class="bi bi-stopwatch"></i>', targetAttribute: "data-view", target: "automation"},
  {label: "Guild", title: "Guild", icon: '<i class="bi bi-gear"></i>', targetAttribute: "data-view", target: "guild", discordOnly: true},
  {label: "Mod", title: "Moderation", icon: '<i class="bi bi-shield-check"></i>', targetAttribute: "data-view", target: "moderation", discordOnly: true},
  {label: "Profile", title: "Profile", icon: '<i class="bi bi-person-circle"></i>', targetAttribute: "data-view", target: "profile"}
];

function renderMobileNavItem(item: MobileNavItem, index: number): string {
  const activeClass = index === 0 ? " active" : "";
  const messengerScope = item.discordOnly ? ' data-discord-only="true"' : "";
  return `
      <button class="nav-link mobile-nav-link${activeClass}" ${item.targetAttribute}="${item.target}"${messengerScope} type="button" title="${item.title}" aria-label="${item.title}">
        <span class="mobile-nav-icon" aria-hidden="true">${item.icon}</span>
        <span class="mobile-nav-label">${item.label}</span>
      </button>`;
}

export function renderDashboardMobileNav(): string {
  return `
    <nav class="mobile-bottom-nav" aria-label="Mobile workspace navigation">
${mobileNavItems.map(renderMobileNavItem).join("")}
    </nav>
`;
}

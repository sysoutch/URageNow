import { renderDashboardScheduledAutomationPanel } from "./automationScheduledPanel.js";
import { renderDashboardJoinAutomationPanel } from "./automationJoinPanel.js";

interface DashboardAutomationViewInput {
  model3dInitialThreadExtraText: string;
  model3dDestinationExtraText: string;
}

export function renderDashboardAutomationView(input: DashboardAutomationViewInput): string {
  return `
      <section class="view" data-view-panel="automation">
        <div class="tabs workspace-subtabs">
          <button class="ghost active" type="button" data-automation-panel="scheduled"><i class="bi bi-calendar2-week" aria-hidden="true"></i>Scheduled posts</button>
          <button class="ghost" type="button" data-automation-panel="join" data-discord-only="true"><i class="bi bi-person-plus" aria-hidden="true"></i>When someone joins</button>
        </div>
${renderDashboardScheduledAutomationPanel(input)}
${renderDashboardJoinAutomationPanel()}
      </section>`;
}

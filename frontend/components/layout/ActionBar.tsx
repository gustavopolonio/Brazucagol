import { ActionButton } from "@/components/layout/ActionButton";
import type { ActionButtonData } from "@/components/layout/layoutTypes";

const STANDARD_COOLDOWN_SECONDS = 10 * 60;
const VIP_COOLDOWN_SECONDS = 5 * 60;

// Mock: the logged in player has an active VIP, as shown in MyAccountCard
const isVipActive = true;
const cooldownTotalSeconds = isVipActive ? VIP_COOLDOWN_SECONDS : STANDARD_COOLDOWN_SECONDS;

const actionButtons: ActionButtonData[] = [
  {
    label: "AUTO",
    primaryColor: "var(--action-auto-primary)",
    secondaryColor: "var(--action-auto-secondary)",
    cooldownRemainingSeconds: 0,
    cooldownTotalSeconds: 90,
  },
  {
    label: "PÊNALTI",
    primaryColor: "var(--action-penalty-primary)",
    secondaryColor: "var(--action-penalty-secondary)",
    cooldownRemainingSeconds: 87,
    cooldownTotalSeconds,
  },
  {
    label: "FALTA",
    primaryColor: "var(--action-free-kick-primary)",
    secondaryColor: "var(--action-free-kick-secondary)",
    cooldownRemainingSeconds: 42,
    cooldownTotalSeconds,
  },
  {
    label: "TIKI-TAKA",
    primaryColor: "var(--action-trail-primary)",
    secondaryColor: "var(--action-trail-secondary)",
    cooldownRemainingSeconds: 0,
    cooldownTotalSeconds,
  },
];

export function ActionBar() {
  return (
    <section className="mx-auto w-115">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {actionButtons.map((actionButton) => (
          <ActionButton key={actionButton.label} actionButton={actionButton} />
        ))}
      </div>
    </section>
  );
}

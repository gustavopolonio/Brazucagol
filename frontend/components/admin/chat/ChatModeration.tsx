import { AdminSection } from "@/components/admin/AdminSection";
import { ChatMessages } from "@/components/admin/chat/ChatMessages";
import { PlayerModeration } from "@/components/admin/chat/PlayerModeration";

export function ChatModeration() {
  return (
    <AdminSection title="Chat">
      <div className="space-y-6">
        <ChatMessages />
        <div className="border-t border-[var(--homepage-panel-divider)] pt-6">
          <PlayerModeration />
        </div>
      </div>
    </AdminSection>
  );
}

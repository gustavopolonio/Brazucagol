import { Newspaper } from "lucide-react";

import { RemoteImage } from "@/components/ui/RemoteImage";
import { cn } from "@/lib/cn";

/** Nothing when the post has no cover, and an icon when the cover does not load. */
export function NewsCover({ className, imageUrl }: Readonly<{ className?: string; imageUrl?: string }>) {
  if (!imageUrl) {
    return null;
  }

  return (
    <div
      className={cn(
        "flex items-center justify-center overflow-hidden rounded-[14px] border border-[var(--homepage-panel-text-strong)]/16 bg-white/60",
        className,
      )}
    >
      <RemoteImage
        alt=""
        fallback={<Newspaper className="h-10 w-10 text-[var(--homepage-panel-text-muted)]" />}
        imageUrl={imageUrl}
        key={imageUrl}
      />
    </div>
  );
}

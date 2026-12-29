import { cn } from "@/lib/cn";

/** Nothing when there is nothing unread. Hidden from screen readers: say the count in the label of its parent. */
export function UnreadBadge({ className, count }: Readonly<{ className?: string; count: number }>) {
  if (count <= 0) {
    return null;
  }

  return (
    <span
      aria-hidden
      className={cn(
        "flex min-h-5 min-w-5 items-center justify-center rounded-full border border-white bg-[linear-gradient(180deg,var(--homepage-notification-start)_0%,var(--homepage-notification-end)_100%)] px-1 text-[10px] font-black leading-none text-white",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

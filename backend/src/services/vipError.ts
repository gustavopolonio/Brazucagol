import { MAX_ACTIVE_VIP_SECONDS } from "@/config/vip";

// An expected refusal. The route sends `payload` to the client.
export class ActiveVipLimitError extends Error {
  readonly statusCode = 409;
  readonly payload: {
    error: "active_vip_limit_exceeded";
    message: string;
    maxActiveVipSeconds: number;
    availableSeconds: number; // How much VIP time can still be activated now
  };

  constructor(availableSeconds: number) {
    const message = "The activation would exceed the limit of active VIP time.";
    super(message);
    this.name = "ActiveVipLimitError";
    this.payload = {
      error: "active_vip_limit_exceeded",
      message,
      maxActiveVipSeconds: MAX_ACTIVE_VIP_SECONDS,
      availableSeconds,
    };
  }
}

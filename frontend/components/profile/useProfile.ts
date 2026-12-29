"use client";

import { toPlayerProfileData } from "@/components/profile/profile-view";
import { demoPlayerProfileData } from "@/components/profile/profileDemoData";
import type { PlayerProfileData } from "@/components/profile/profileTypes";
import { usePlayerProfile } from "@/components/session/usePlayerProfile";
import type { ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";

type Profile = {
  list: ServerList<PlayerProfileData>;
  reload: () => void;
};

const MOCK_PROFILE: Profile = {
  list: { items: [demoPlayerProfileData], status: "ready" },
  reload: () => {},
};

export const useProfile: () => Profile = SERVER_URL ? () => usePlayerProfile(toPlayerProfileData) : () => MOCK_PROFILE;

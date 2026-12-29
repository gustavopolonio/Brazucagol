import { ProfileAvatarCard } from "@/components/profile/ProfileAvatarCard";
import { ProfileHonorsSection } from "@/components/profile/ProfileHonorsSection";
import { ProfileStatsSection } from "@/components/profile/ProfileStatsSection";
import type { PlayerProfileData } from "@/components/profile/profileTypes";

export function PlayerProfile({
  profileData,
  isViewingOwnProfile = false,
}: Readonly<{
  profileData: PlayerProfileData;
  isViewingOwnProfile?: boolean;
}>) {
  return (
    <>
      <div className="grid gap-5 xl:grid-cols-[2fr_3fr]">
        <ProfileStatsSection profileData={profileData} />
        <ProfileAvatarCard
          isViewingOwnProfile={isViewingOwnProfile}
          profileData={profileData}
        />
      </div>

      {profileData.honors ? <ProfileHonorsSection honors={profileData.honors} /> : null}
    </>
  );
}

import { ProfileAchievementsSection } from "@/components/profile/ProfileAchievementsSection";
import { ProfileAvatarCard } from "@/components/profile/ProfileAvatarCard";
import { ProfileHonorsSection } from "@/components/profile/ProfileHonorsSection";
import { ProfileStatsSection } from "@/components/profile/ProfileStatsSection";
import type { PlayerProfileData } from "@/components/profile/profileTypes";

export function PlayerProfile({
  isViewingOwnProfile,
  playerId,
  profileData,
}: Readonly<{
  isViewingOwnProfile: boolean;
  playerId: string;
  profileData: PlayerProfileData;
}>) {
  return (
    <>
      <div className="grid gap-5 xl:grid-cols-[2fr_3fr]">
        <ProfileStatsSection profileData={profileData} />
        <ProfileAvatarCard
          isViewingOwnProfile={isViewingOwnProfile}
          playerId={playerId}
          profileData={profileData}
        />
      </div>

      {profileData.honors ? <ProfileHonorsSection honors={profileData.honors} /> : null}
      {profileData.achievements ? <ProfileAchievementsSection achievementItems={profileData.achievements} /> : null}
    </>
  );
}

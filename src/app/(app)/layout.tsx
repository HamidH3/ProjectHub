import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { getSidebarProjects } from "@/lib/projects";
import { SIDEBAR_COOKIE } from "@/lib/constants";
import { AppShell } from "@/components/layout/app-shell";
import { countWaitingForProject } from "@/lib/meetings/data";
import { getUnreadCounts } from "@/lib/notifications";

// Everything inside (app) requires a signed-in user who has passed 2FA.
// getCurrentUser() redirects to /login or /mfa otherwise.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const [projects, cookieStore, meetingsWaiting, unread] = await Promise.all([
    getSidebarProjects(),
    cookies(),
    // Only people allowed to send the meeting bot have recordings.
    user.canUseMeetingBot ? countWaitingForProject() : 0,
    getUnreadCounts(),
  ]);
  const collapsed = cookieStore.get(SIDEBAR_COOKIE)?.value === "collapsed";

  return (
    <AppShell
      user={{
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        role: user.role,
        canCreateProjects: user.canCreateProjects,
        canUseMeetingBot: user.canUseMeetingBot,
        canUseCrm: user.canUseCrm,
      }}
      projects={projects}
      meetingsWaiting={meetingsWaiting}
      unread={unread}
      initiallyCollapsed={collapsed}
    >
      {children}
    </AppShell>
  );
}

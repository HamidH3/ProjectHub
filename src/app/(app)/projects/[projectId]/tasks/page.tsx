import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth";
import { getProject } from "@/lib/projects";
import { getProjectTaskBoard, getTeam, toProjectLite } from "@/lib/tasks";
import { todayIn } from "@/lib/dates";
import { ScheduleProvider } from "@/components/tasks/schedule-context";
import { ScheduleDialogs } from "@/components/tasks/schedule-dialogs";
import { TasksView } from "@/components/tasks/tasks-view";

export const metadata: Metadata = { title: "Tasks" };

export default async function TasksPage({ params, searchParams }: PageProps<"/projects/[projectId]/tasks">) {
  const [{ projectId }, query] = await Promise.all([params, searchParams]);
  const openTaskId = typeof query.task === "string" ? query.task : null;
  const [user, project, team] = await Promise.all([getCurrentUser(), getProject(projectId), getTeam()]);
  const today = todayIn(user.timezone);
  const { tasks, meetings } = await getProjectTaskBoard(project.id, today, openTaskId);

  return (
    <ScheduleProvider
      today={today}
      team={team}
      meId={user.id}
      projects={[toProjectLite(project)]}
      fixedProjectId={project.id}
      initialTasks={tasks}
      initialMeetings={meetings}
      openTaskId={openTaskId}
    >
      <TasksView timezone={user.timezone} calendarHref={`/projects/${project.id}/calendar`} />
      <ScheduleDialogs />
    </ScheduleProvider>
  );
}

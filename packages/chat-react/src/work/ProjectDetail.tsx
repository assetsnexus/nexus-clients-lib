/**
 * Project detail (React).
 *
 * Presentational: header, description, milestones, shares (with the federation
 * badge) and counters. The host supplies the project and wires the actions.
 */
import { FederationBadge } from './WorkBadges.js';

export interface ProjectMilestoneRow {
  id: string;
  name: string;
  status?: string;
  dueDate?: string;
}

export interface ProjectShareRow {
  id: string;
  target?: { kind?: string; regionId?: string } | null;
  access?: string;
  acceptedAt?: Date | string | null;
}

export interface ProjectDetailProject {
  id: string;
  name: string;
  key?: string;
  projectType?: string;
  status?: string;
  description?: string;
  tasksCount?: number;
  milestones?: ProjectMilestoneRow[];
  shares?: ProjectShareRow[];
}

export interface ProjectDetailProps {
  project: ProjectDetailProject;
  onOpenTask?: (id: string) => void;
}

export function ProjectDetail({ project }: ProjectDetailProps) {
  return (
    <div className="nexus-work-project-detail">
      <header className="nexus-work-project-detail__header">
        <h3 className="nexus-work-project-detail__title">{project.name}</h3>
        {project.key ? <span className="nexus-work-project-detail__key">{project.key}</span> : null}
        <span className="nexus-work-project-detail__type">{project.projectType || 'general'}</span>
        <span className={`nexus-work-project-detail__status nexus-work-project-detail__status--${project.status || 'active'}`}>
          {project.status || 'active'}
        </span>
        {typeof project.tasksCount === 'number' ? (
          <span className="nexus-work-project-detail__count">{project.tasksCount} tasks</span>
        ) : null}
      </header>

      {project.description ? (
        <p className="nexus-work-project-detail__description">{project.description}</p>
      ) : null}

      <section className="nexus-work-project-detail__milestones">
        <h4>Milestones</h4>
        {!project.milestones?.length ? (
          <p className="nexus-work-project-detail__empty">No milestones.</p>
        ) : (
          <ul>
            {project.milestones.map((m) => (
              <li key={m.id} className="nexus-work-project-detail__milestone">
                <span>{m.name}</span>
                {m.status ? <span className="nexus-work-project-detail__milestone-status">{m.status}</span> : null}
                {m.dueDate ? <span className="nexus-work-project-detail__milestone-due">{m.dueDate}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="nexus-work-project-detail__shares">
        <h4>Shared with</h4>
        {!project.shares?.length ? (
          <p className="nexus-work-project-detail__empty">Not shared.</p>
        ) : (
          <ul>
            {project.shares.map((s) => (
              <li key={s.id} className="nexus-work-project-detail__share">
                <span>{s.target?.kind || 'target'}</span>
                {s.access ? <span className="nexus-work-project-detail__share-access">{s.access}</span> : null}
                <FederationBadge share={s as never} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

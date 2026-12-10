/**
 * Project list (React).
 *
 * Presentational: the host supplies the rows and wires the actions.
 */
export interface ProjectListRow {
  id: string;
  name: string;
  key?: string;
  projectType?: string;
  status?: string;
  tasksCount?: number;
  identityLabel?: string;
}

export interface ProjectListProps {
  projects: ProjectListRow[];
  onOpen?: (id: string) => void;
  emptyLabel?: string;
}

export function ProjectList({ projects, onOpen, emptyLabel }: ProjectListProps) {
  if (!projects.length) {
    return (
      <div className="nexus-work-project-list nexus-work-project-list--empty">
        {emptyLabel ?? 'No projects'}
      </div>
    );
  }
  return (
    <ul className="nexus-work-project-list">
      {projects.map((p) => (
        <li
          key={p.id}
          className="nexus-work-project-list__row"
          onClick={() => onOpen?.(p.id)}
          style={{ cursor: onOpen ? 'pointer' : undefined }}
        >
          <span className="nexus-work-project-list__name">{p.name}</span>
          {p.key ? <span className="nexus-work-project-list__key">{p.key}</span> : null}
          <span className="nexus-work-project-list__type">{p.projectType || 'general'}</span>
          <span className={`nexus-work-project-list__status nexus-work-project-list__status--${p.status || 'active'}`}>
            {p.status || 'active'}
          </span>
          {typeof p.tasksCount === 'number' ? (
            <span className="nexus-work-project-list__count">{p.tasksCount} tasks</span>
          ) : null}
          {p.identityLabel ? (
            <span className="nexus-work-project-list__identity">{p.identityLabel}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

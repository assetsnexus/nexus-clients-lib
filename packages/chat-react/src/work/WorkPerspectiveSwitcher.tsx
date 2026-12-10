/**
 * Perspective switcher (React): Gantt / Kanban / List / Search / Calendar.
 */
export interface WorkPerspectiveOption {
  id: string;
  label: string;
}

export interface WorkPerspectiveSwitcherProps {
  value: string;
  options: WorkPerspectiveOption[];
  onChange: (id: string) => void;
}

export function WorkPerspectiveSwitcher({ value, options, onChange }: WorkPerspectiveSwitcherProps) {
  return (
    <div className="nexus-work-perspective-switcher" role="tablist">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={o.id === value}
          className={`nexus-work-perspective-switcher__tab${o.id === value ? ' nexus-work-perspective-switcher__tab--active' : ''}`}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

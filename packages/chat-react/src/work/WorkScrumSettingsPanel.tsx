/**
 * Scrum settings panel (React).
 *
 * Presentational: edits a project's scrum config (ceremonies, meeting provider,
 * calendar, update deadline, agent self-invite) and calls `onSave`. The backend
 * validates and the scrum-master agent reads this config.
 */
import { useEffect, useState } from 'react';

export interface WorkCeremony {
  kind: 'daily' | 'weekly' | 'custom';
  hour?: number;
  dayOfWeek?: number;
  expression?: string;
}

export interface WorkScrumConfig {
  ceremonies?: WorkCeremony[];
  meetingProvider?: string;
  calendarId?: string;
  updateDeadlineHours?: number;
  agentSelfInvite?: boolean;
}

export interface WorkScrumSettingsPanelProps {
  config?: WorkScrumConfig | null;
  saving?: boolean;
  error?: string | null;
  onSave: (config: WorkScrumConfig) => void;
}

const PROVIDERS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'nexus_room', label: 'Nexus room' },
  { value: 'zoom', label: 'Zoom' },
  { value: 'teams', label: 'Microsoft Teams' },
  { value: 'google_meet', label: 'Google Meet' },
  { value: 'webex', label: 'Webex' },
  { value: 'custom', label: 'Custom URL' },
];

const CEREMONY_KINDS: ReadonlyArray<{ value: WorkCeremony['kind']; label: string }> = [
  { value: 'daily', label: 'Daily standup' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'custom', label: 'Custom' },
];

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function WorkScrumSettingsPanel({
  config,
  saving,
  error,
  onSave,
}: WorkScrumSettingsPanelProps) {
  const [ceremonies, setCeremonies] = useState<WorkCeremony[]>(config?.ceremonies || []);
  const [meetingProvider, setMeetingProvider] = useState(config?.meetingProvider || 'nexus_room');
  const [calendarId, setCalendarId] = useState(config?.calendarId || '');
  const [updateDeadlineHours, setUpdateDeadlineHours] = useState(
    String(config?.updateDeadlineHours ?? 24),
  );
  const [agentSelfInvite, setAgentSelfInvite] = useState(config?.agentSelfInvite !== false);

  useEffect(() => {
    setCeremonies(config?.ceremonies || []);
    setMeetingProvider(config?.meetingProvider || 'nexus_room');
    setCalendarId(config?.calendarId || '');
    setUpdateDeadlineHours(String(config?.updateDeadlineHours ?? 24));
    setAgentSelfInvite(config?.agentSelfInvite !== false);
  }, [config]);

  const updateCeremony = (index: number, patch: Partial<WorkCeremony>) => {
    setCeremonies((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  };

  const addCeremony = () => {
    setCeremonies((prev) => [...prev, { kind: 'weekly', hour: 9, dayOfWeek: 1 }]);
  };

  const removeCeremony = (index: number) => {
    setCeremonies((prev) => prev.filter((_, i) => i !== index));
  };

  const save = () => {
    const hours = Number(updateDeadlineHours);
    onSave({
      ceremonies,
      meetingProvider,
      calendarId: calendarId.trim() || undefined,
      updateDeadlineHours: Number.isFinite(hours) && hours > 0 ? Math.floor(hours) : undefined,
      agentSelfInvite,
    });
  };

  return (
    <section className="nexus-work-scrum">
      <h4 className="nexus-work-scrum__title">Scrum</h4>

      <div className="nexus-work-scrum__ceremonies">
        <div className="nexus-work-scrum__ceremonies-head">
          <span>Ceremonies</span>
          <button type="button" onClick={addCeremony}>
            + Add ceremony
          </button>
        </div>
        {ceremonies.length === 0 ? (
          <p className="nexus-work-scrum__empty">No ceremonies yet.</p>
        ) : (
          <ul className="nexus-work-scrum__list">
            {ceremonies.map((c, i) => (
              <li key={i} className="nexus-work-scrum__row">
                <select
                  value={c.kind}
                  onChange={(e) => updateCeremony(i, { kind: e.target.value as WorkCeremony['kind'] })}
                >
                  {CEREMONY_KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
                {c.kind === 'weekly' ? (
                  <select
                    value={c.dayOfWeek ?? 1}
                    onChange={(e) => updateCeremony(i, { dayOfWeek: Number(e.target.value) })}
                  >
                    {WEEKDAYS.map((d, idx) => (
                      <option key={d} value={idx}>
                        {d}
                      </option>
                    ))}
                  </select>
                ) : null}
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={c.hour ?? 9}
                  onChange={(e) => updateCeremony(i, { hour: Number(e.target.value) })}
                  aria-label="Hour (UTC)"
                />
                <button type="button" onClick={() => removeCeremony(i)}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <label className="nexus-work-field">
        <span>Meeting provider</span>
        <select value={meetingProvider} onChange={(e) => setMeetingProvider(e.target.value)}>
          {PROVIDERS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </label>

      <label className="nexus-work-field">
        <span>Calendar id (optional)</span>
        <input
          type="text"
          value={calendarId}
          onChange={(e) => setCalendarId(e.target.value)}
          placeholder="Calendar to schedule ceremonies on"
        />
      </label>

      <label className="nexus-work-field">
        <span>Ticket update deadline (hours before)</span>
        <input
          type="number"
          min={1}
          value={updateDeadlineHours}
          onChange={(e) => setUpdateDeadlineHours(e.target.value)}
        />
      </label>

      <label className="nexus-work-field nexus-work-field--inline">
        <input
          type="checkbox"
          checked={agentSelfInvite}
          onChange={(e) => setAgentSelfInvite(e.target.checked)}
        />
        <span>Agent joins the meeting as a participant</span>
      </label>

      {error ? <div className="nexus-work-scrum__error">{error}</div> : null}

      <div className="nexus-work-scrum__actions">
        <button type="button" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save scrum settings'}
        </button>
      </div>
    </section>
  );
}

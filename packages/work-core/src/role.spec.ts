import { describe, expect, it } from 'vitest';
import { agentRoleLabel, agentRoleTone } from './role';

describe('agent role badge', () => {
  it('prefers a custom role title', () => {
    expect(agentRoleLabel({ role: 'reviewer', customRole: { title: 'Release coordinator' } })).toBe(
      'Release coordinator',
    );
  });

  it('labels known roles and humanizes unknown ones', () => {
    expect(agentRoleLabel({ role: 'scrum_master' })).toBe('Scrum master');
    expect(agentRoleLabel({ templateId: 'project_manager' })).toBe('Project manager');
    expect(agentRoleLabel({ role: 'release_coordinator' })).toBe('Release Coordinator');
    expect(agentRoleLabel({ mode: 'follow' })).toBe('Follower');
    expect(agentRoleLabel(null)).toBe('Assignment');
  });

  it('maps roles to tones', () => {
    expect(agentRoleTone({ role: 'project_manager' })).toBe('primary');
    expect(agentRoleTone({ role: 'scrum_master' })).toBe('info');
    expect(agentRoleTone({ role: 'reviewer' })).toBe('warning');
    expect(agentRoleTone({ role: 'watcher' })).toBe('neutral');
    expect(agentRoleTone({ role: 'custom' })).toBe('neutral');
  });
});

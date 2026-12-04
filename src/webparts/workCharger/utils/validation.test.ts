import type { IAssignment } from '../models/IAssignment';
import { parseIsoDay } from './dates';
import {
  defaultHandoverInput,
  draftToAssignment,
  hasErrors,
  planHandover,
  validateDraft
} from './validation';

const TODAY = parseIsoDay('2026-12-04');
const kim = { id: 'kim', displayName: '김민준' };
const lee = { id: 'lee', displayName: '이서연' };

const existing: IAssignment[] = [
  { id: 1, projectId: 1, assignee: kim, role: 'Primary', startDate: '2024-01-01', endDate: '2024-12-31' },
  { id: 2, projectId: 1, assignee: lee, role: 'Primary', startDate: '2025-01-01' }
];

describe('validateDraft', () => {
  it('requires project, assignee and start date', () => {
    const r = validateDraft({ role: 'Primary' }, existing, TODAY);
    expect(Object.keys(r.errors).sort()).toEqual(['assignee', 'projectId', 'startDate']);
  });

  it('rejects end before start and invalid dates', () => {
    expect(validateDraft({ projectId: 2, assignee: kim, role: 'Primary', startDate: '2025-05-01', endDate: '2025-04-30' }, [], TODAY).errors.endDate).toBeDefined();
    expect(validateDraft({ projectId: 2, assignee: kim, role: 'Primary', startDate: '2025-02-30' }, [], TODAY).errors.startDate).toBeDefined();
  });

  it('blocks overlapping records for the same person, project and role', () => {
    const r = validateDraft({ projectId: 1, assignee: kim, role: 'Primary', startDate: '2024-06-01', endDate: '2024-06-30' }, existing, TODAY);
    expect(r.errors.startDate).toContain('겹칩니다');
  });

  it('only warns when another primary overlaps (handover period)', () => {
    const r = validateDraft({ projectId: 1, assignee: { id: 'park', displayName: '박지호' }, role: 'Primary', startDate: '2026-11-20' }, existing, TODAY);
    expect(hasErrors(r)).toBe(false);
    expect(r.warnings.length).toBe(1);
    expect(r.warnings[0]).toContain('이서연');
  });

  it('ignores the record being edited', () => {
    const r = validateDraft({ id: 1, projectId: 1, assignee: kim, role: 'Primary', startDate: '2024-01-01', endDate: '2024-12-31' }, existing, TODAY);
    expect(hasErrors(r)).toBe(false);
    expect(r.warnings).toEqual([]);
  });

  it('allows a secondary role alongside a primary without warnings', () => {
    const r = validateDraft({ projectId: 1, assignee: kim, role: 'Secondary', startDate: '2025-03-01' }, existing, TODAY);
    expect(hasErrors(r)).toBe(false);
    expect(r.warnings).toEqual([]);
  });

  it('trims empty notes and end dates when converting', () => {
    const a = draftToAssignment({ projectId: 1, assignee: kim, role: 'Primary', startDate: '2025-01-01', endDate: '', handoverNote: '  ' });
    expect(a.endDate).toBeUndefined();
    expect(a.handoverNote).toBeUndefined();
  });
});

describe('planHandover', () => {
  const current = existing[1];
  const park = { id: 'park', displayName: '박지호' };

  it('defaults to a same-day handover with no gap', () => {
    expect(defaultHandoverInput('2026-12-04')).toEqual({ handoverDate: '2026-12-04', previousEndDate: '2026-12-03' });
    const plan = planHandover(current, { ...defaultHandoverInput('2026-12-04'), newAssignee: park });
    expect(plan.errors).toEqual({});
    expect(plan.updated).toEqual({ ...current, endDate: '2026-12-03' });
    expect(plan.created).toEqual({ projectId: 1, assignee: park, role: 'Primary', startDate: '2026-12-04', handoverNote: undefined });
    expect(plan.summary).toContain('바로 인계');
  });

  it('describes overlap and gap periods', () => {
    expect(planHandover(current, { handoverDate: '2026-12-01', previousEndDate: '2026-12-14', newAssignee: park }).summary).toContain('14일 동안 두 사람이 병행');
    expect(planHandover(current, { handoverDate: '2026-12-10', previousEndDate: '2026-11-30', newAssignee: park }).summary).toContain('9일 동안 주담당이 비게');
  });

  it('rejects same assignee, missing assignee and dates before the current start', () => {
    expect(planHandover(current, { ...defaultHandoverInput('2026-12-04'), newAssignee: lee }).errors.newAssignee).toBeDefined();
    expect(planHandover(current, defaultHandoverInput('2026-12-04')).errors.newAssignee).toBeDefined();
    expect(planHandover(current, { handoverDate: '2025-01-01', previousEndDate: '2024-12-31', newAssignee: park }).errors).toEqual({
      handoverDate: '인계일은 기존 담당 시작일(2025.01.01) 이후여야 합니다.',
      previousEndDate: '종료일은 기존 담당 시작일(2025.01.01) 이후여야 합니다.'
    });
  });

  it('shows the transition before an assignee is picked, but does not produce changes', () => {
    const plan = planHandover(current, defaultHandoverInput('2026-12-04'));
    expect(plan.transition).toBe('direct');
    expect(plan.updated).toBeUndefined();
    expect(plan.created).toBeUndefined();
  });

  it('refuses already ended assignments', () => {
    expect(planHandover(existing[0], { ...defaultHandoverInput('2026-12-04'), newAssignee: park }).errors.handoverDate).toContain('이미 종료');
  });
});

import { MockAssignmentRepository } from './MockAssignmentRepository';

describe('MockAssignmentRepository', () => {
  it('applies a handover as end + create', async () => {
    const repo = new MockAssignmentRepository();
    const before = await repo.getAssignments();
    const current = before.filter((a) => a.assignee.displayName === '정하준')[0];
    const newcomer = (await repo.searchPeople('한예'))[0];
    const created = await repo.applyHandover(
      { ...current, endDate: '2026-12-03' },
      { projectId: current.projectId, assignee: newcomer, role: 'Primary', startDate: '2026-12-04' }
    );
    const after = await repo.getAssignments();
    expect(after.length).toBe(before.length + 1);
    expect(after.filter((a) => a.id === current.id)[0].endDate).toBe('2026-12-03');
    expect(after.filter((a) => a.id === created.id)[0].assignee.displayName).toBe('한예준');
  });

  it('does not change anything when the handover target is missing', async () => {
    const repo = new MockAssignmentRepository();
    const before = await repo.getAssignments();
    await expect(
      repo.applyHandover({ ...before[0], id: 9999 }, { projectId: 1, assignee: before[0].assignee, role: 'Primary', startDate: '2026-12-04' })
    ).rejects.toThrow('not found');
    expect((await repo.getAssignments()).length).toBe(before.length);
  });

  it('returns copies so callers cannot mutate the store', async () => {
    const repo = new MockAssignmentRepository();
    const list = await repo.getAssignments();
    list[0].assignee.displayName = 'changed';
    expect((await repo.getAssignments())[0].assignee.displayName).not.toBe('changed');
  });

  it('searches people by name and returns nothing for blank queries', async () => {
    const repo = new MockAssignmentRepository();
    expect((await repo.searchPeople('  ')).length).toBe(0);
    expect((await repo.searchPeople('서')).map((p) => p.displayName).sort()).toEqual(['오서윤', '이서연']);
  });
});

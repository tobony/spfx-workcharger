import type { IAssignment, IAssignmentFilter, IProject } from '../models/IAssignment';
import { dayToIso, formatDuration, parseIsoDay } from './dates';
import {
  assignLanes,
  buildAssigneeRows,
  buildAxis,
  buildHandoverChain,
  buildProjectRows,
  findCoverageIssues,
  resolveViewRange,
  yearsOf
} from './timeline';

const TODAY = parseIsoDay('2026-12-04');
const noFilter: IAssignmentFilter = { projectIds: [], assigneeIds: [] };

const kim = { id: 'kim', displayName: '김민준' };
const lee = { id: 'lee', displayName: '이서연' };
const park = { id: 'park', displayName: '박지호' };

const projects: IProject[] = [
  { id: 1, title: 'B 프로젝트' },
  { id: 2, title: 'A 프로젝트' }
];

function asg(id: number, projectId: number, person: typeof kim, role: IAssignment['role'], s: string, e?: string): IAssignment {
  return { id, projectId, assignee: person, role, startDate: s, endDate: e };
}

const data: IAssignment[] = [
  asg(1, 1, kim, 'Primary', '2022-01-01', '2022-12-31'),
  asg(2, 1, lee, 'Primary', '2023-01-01', '2023-06-30'),
  asg(3, 1, park, 'Primary', '2023-08-01'),
  asg(4, 1, kim, 'Secondary', '2023-01-01', '2023-12-31'),
  asg(5, 2, lee, 'Primary', '2024-01-01', '2024-12-31'),
  asg(6, 2, park, 'Primary', '2024-12-01', '2025-12-31')
];

describe('dates', () => {
  it('round-trips ISO dates through day numbers', () => {
    expect(dayToIso(parseIsoDay('2024-02-29'))).toBe('2024-02-29');
    expect(parseIsoDay('2024-03-01') - parseIsoDay('2024-02-28')).toBe(2);
  });

  it('formats durations', () => {
    expect(formatDuration(12)).toBe('12일');
    expect(formatDuration(365)).toBe('1년');
    expect(formatDuration(30 * 15)).toBe('1년 3개월');
  });
});

describe('assignLanes', () => {
  it('stacks overlapping ranges into separate lanes', () => {
    const lanes = assignLanes([
      { from: 0, to: 10 },
      { from: 5, to: 15 },
      { from: 11, to: 20 }
    ]);
    expect(lanes.length).toBe(2);
    expect(lanes[0]).toEqual([{ from: 0, to: 10 }, { from: 11, to: 20 }]);
  });

  it('treats touching days (same day) as overlapping', () => {
    expect(assignLanes([{ from: 0, to: 10 }, { from: 10, to: 12 }]).length).toBe(2);
  });
});

describe('findCoverageIssues', () => {
  it('detects gaps between primary assignees and ignores secondary roles', () => {
    const issues = findCoverageIssues(data.filter((a) => a.projectId === 1), TODAY);
    expect(issues.length).toBe(1);
    expect(issues[0].kind).toBe('gap');
    expect(dayToIso(issues[0].from)).toBe('2023-07-01');
    expect(dayToIso(issues[0].to)).toBe('2023-07-31');
  });

  it('detects handover overlaps', () => {
    const issues = findCoverageIssues(data.filter((a) => a.projectId === 2), TODAY);
    expect(issues.length).toBe(1);
    expect(issues[0].kind).toBe('overlap');
    expect(issues[0].to - issues[0].from + 1).toBe(31);
  });

  it('reports nothing for back-to-back handovers', () => {
    const issues = findCoverageIssues(
      [asg(1, 9, kim, 'Primary', '2022-01-01', '2022-12-31'), asg(2, 9, lee, 'Primary', '2023-01-01')],
      TODAY
    );
    expect(issues).toEqual([]);
  });
});

describe('view range', () => {
  it('expands data extent to whole years and runs open assignments to today', () => {
    const r = resolveViewRange(noFilter, data, TODAY);
    expect(dayToIso(r.from)).toBe('2022-01-01');
    expect(dayToIso(r.to)).toBe('2026-12-31');
    expect(yearsOf(data, TODAY)).toEqual([2022, 2023, 2024, 2025, 2026]);
  });

  it('uses explicit filter dates', () => {
    const r = resolveViewRange({ ...noFilter, from: '2023-01-01', to: '2023-12-31' }, data, TODAY);
    expect(dayToIso(r.from)).toBe('2023-01-01');
    expect(dayToIso(r.to)).toBe('2023-12-31');
  });
});

describe('buildProjectRows', () => {
  const view = resolveViewRange(noFilter, data, TODAY);

  it('sorts projects by title and lanes overlapping assignments', () => {
    const rows = buildProjectRows(projects, data, noFilter, view, TODAY);
    expect(rows.map((r) => r.label)).toEqual(['A 프로젝트', 'B 프로젝트']);
    const b = rows[1];
    expect(b.lanes.length).toBe(2);
    expect(b.markers.map((m) => m.kind)).toEqual(['gap']);
    const parkBar = b.lanes[0].filter((bar) => bar.label === '박지호')[0];
    expect(parkBar.ongoing).toBe(true);
    expect(parkBar.to).toBe(TODAY);
  });

  it('filters rows by assignee and dims other assignees', () => {
    const rows = buildProjectRows(projects, data, { ...noFilter, assigneeIds: ['kim'] }, view, TODAY);
    expect(rows.map((r) => r.label)).toEqual(['B 프로젝트']);
    const bars = rows[0].lanes.reduce((all, lane) => all.concat(lane), [] as typeof rows[0]['lanes'][0]);
    expect(bars.filter((bar) => !bar.dimmed).map((bar) => bar.label)).toEqual(['김민준', '김민준']);
  });

  it('clips bars to the view range and drops rows outside it', () => {
    const year = resolveViewRange({ ...noFilter, from: '2022-06-01', to: '2022-12-31' }, data, TODAY);
    const rows = buildProjectRows(projects, data, noFilter, year, TODAY);
    expect(rows.length).toBe(1);
    expect(dayToIso(rows[0].lanes[0][0].from)).toBe('2022-06-01');
  });
});

describe('buildAssigneeRows', () => {
  const view = resolveViewRange(noFilter, data, TODAY);

  it('creates one row per assignee with concurrent roles in lanes', () => {
    const rows = buildAssigneeRows(projects, data, noFilter, view, TODAY);
    expect(rows.map((r) => r.label)).toEqual(['김민준', '박지호', '이서연']);
    expect(rows[1].lanes.length).toBe(2);
    expect(rows[1].sublabel).toBe('최대 2개 겸임');
  });

  it('filters by project and dims bars of other projects', () => {
    const rows = buildAssigneeRows(projects, data, { ...noFilter, projectIds: [2] }, view, TODAY);
    expect(rows.map((r) => r.label)).toEqual(['박지호', '이서연']);
  });
});

describe('buildHandoverChain', () => {
  it('orders primary assignees and classifies transitions', () => {
    const chain = buildHandoverChain(1, data, TODAY);
    expect(chain.primary.map((s) => s.assignment.assignee.displayName)).toEqual(['김민준', '이서연', '박지호']);
    expect(chain.primary[0].transition).toEqual({ kind: 'direct', days: 0 });
    expect(chain.primary[1].transition).toEqual({ kind: 'gap', days: 31 });
    expect(chain.primary[2].transition).toBeUndefined();
    expect(chain.secondary.map((a) => a.id)).toEqual([4]);
  });
});

describe('buildAxis', () => {
  it('creates quarter ticks within the view', () => {
    const axis = buildAxis({ from: parseIsoDay('2023-02-01'), to: parseIsoDay('2023-12-31') }, 'quarter');
    expect(axis.years.map((t) => t.label)).toEqual(['2023']);
    expect(axis.minor.map((t) => t.label)).toEqual(['Q2', 'Q3', 'Q4']);
  });

  it('has no minor ticks at year zoom', () => {
    expect(buildAxis({ from: parseIsoDay('2022-01-01'), to: parseIsoDay('2023-12-31') }, 'year').minor).toEqual([]);
  });
});

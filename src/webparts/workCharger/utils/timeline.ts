import type {
  AssignmentRole,
  IAssignment,
  IAssignmentFilter,
  IPerson,
  IProject,
  ZoomLevel
} from '../models/IAssignment';
import { dayToIso, formatDuration, formatIso, parseIsoDay, yearOfDay } from './dates';

/** 양 끝을 포함하는 일 번호 구간. */
export interface IDayRange {
  from: number;
  to: number;
}

export interface ITimelineBar {
  key: string;
  assignmentId: number;
  from: number;
  to: number;
  label: string;
  role: AssignmentRole;
  /** 종료일이 없어 오늘까지 진행 중. */
  ongoing: boolean;
  /** 필터에서 선택되지 않은 대상 → 흐리게 표시. */
  dimmed: boolean;
  /** 툴팁/스크린리더용 설명 줄. */
  details: string[];
}

export type CoverageIssueKind = 'gap' | 'overlap';

export interface ICoverageIssue {
  kind: CoverageIssueKind;
  from: number;
  to: number;
  before: IAssignment;
  after: IAssignment;
}

export interface ITimelineMarker {
  key: string;
  kind: CoverageIssueKind;
  from: number;
  to: number;
  description: string;
}

export interface ITimelineRow {
  key: string;
  label: string;
  sublabel?: string;
  lanes: ITimelineBar[][];
  markers: ITimelineMarker[];
}

export const ROLE_LABEL: Record<AssignmentRole, string> = {
  Primary: '주담당',
  Secondary: '부담당'
};

/** 줌 단계별 하루당 픽셀 수. */
export const PX_PER_DAY: Record<ZoomLevel, number> = {
  year: 0.6,
  quarter: 1.5,
  month: 4
};

export function assignmentRange(a: IAssignment, todayDay: number): IDayRange {
  const from = parseIsoDay(a.startDate);
  const to = a.endDate ? parseIsoDay(a.endDate) : Math.max(todayDay, from);
  return { from, to };
}

export function overlaps(a: IDayRange, b: IDayRange): boolean {
  return a.from <= b.to && b.from <= a.to;
}

export function yearRange(year: number): { from: string; to: string } {
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

/** 데이터 전체가 들어가는 범위 (연 단위로 확장). */
export function dataExtent(assignments: IAssignment[], todayDay: number): IDayRange | undefined {
  if (assignments.length === 0) {
    return undefined;
  }
  let min = Number.MAX_VALUE;
  let max = -Number.MAX_VALUE;
  assignments.forEach((a) => {
    const r = assignmentRange(a, todayDay);
    min = Math.min(min, r.from);
    max = Math.max(max, r.to);
  });
  return {
    from: parseIsoDay(`${yearOfDay(min)}-01-01`),
    to: parseIsoDay(`${yearOfDay(max)}-12-31`)
  };
}

/** 필터의 기간 + 데이터 범위로 실제 보기 범위를 정한다. */
export function resolveViewRange(
  filter: IAssignmentFilter,
  assignments: IAssignment[],
  todayDay: number
): IDayRange {
  const extent = dataExtent(assignments, todayDay) || {
    from: parseIsoDay(`${yearOfDay(todayDay)}-01-01`),
    to: parseIsoDay(`${yearOfDay(todayDay)}-12-31`)
  };
  const from = filter.from ? parseIsoDay(filter.from) : extent.from;
  const to = filter.to ? parseIsoDay(filter.to) : extent.to;
  return from <= to ? { from, to } : { from: to, to: from };
}

/** 데이터에 등장하는 연도 목록 (오름차순). */
export function yearsOf(assignments: IAssignment[], todayDay: number): number[] {
  const extent = dataExtent(assignments, todayDay);
  if (!extent) {
    return [yearOfDay(todayDay)];
  }
  const years: number[] = [];
  for (let y = yearOfDay(extent.from); y <= yearOfDay(extent.to); y++) {
    years.push(y);
  }
  return years;
}

export function uniqueAssignees(assignments: IAssignment[]): IPerson[] {
  const byId: { [id: string]: IPerson } = {};
  assignments.forEach((a) => {
    byId[a.assignee.id] = a.assignee;
  });
  return Object.keys(byId)
    .map((id) => byId[id])
    .sort((x, y) => x.displayName.localeCompare(y.displayName, 'ko'));
}

function compareAssignments(x: IAssignment, y: IAssignment): number {
  if (x.startDate !== y.startDate) {
    return x.startDate < y.startDate ? -1 : 1;
  }
  if (x.role !== y.role) {
    return x.role === 'Primary' ? -1 : 1;
  }
  return x.id - y.id;
}

/** 겹치는 막대를 서로 다른 줄(lane)에 배치한다 (그리디). */
export function assignLanes<T extends IDayRange>(items: T[]): T[][] {
  const sorted = items.slice().sort((a, b) => a.from - b.from || a.to - b.to);
  const lanes: T[][] = [];
  const laneEnds: number[] = [];
  sorted.forEach((item) => {
    let placed = false;
    for (let i = 0; i < lanes.length; i++) {
      if (laneEnds[i] < item.from) {
        lanes[i].push(item);
        laneEnds[i] = item.to;
        placed = true;
        break;
      }
    }
    if (!placed) {
      lanes.push([item]);
      laneEnds.push(item.to);
    }
  });
  return lanes;
}

/**
 * 한 프로젝트의 주담당 이력에서 공백(아무도 주담당이 아닌 기간)과
 * 중복(주담당이 동시에 2명 이상 = 인수인계 기간)을 찾는다.
 */
export function findCoverageIssues(projectAssignments: IAssignment[], todayDay: number): ICoverageIssue[] {
  const primaries = projectAssignments.filter((a) => a.role === 'Primary').sort(compareAssignments);
  const issues: ICoverageIssue[] = [];
  let current: IAssignment | undefined;
  let currentEnd = -Number.MAX_VALUE;
  primaries.forEach((a) => {
    const r = assignmentRange(a, todayDay);
    if (current) {
      if (r.from > currentEnd + 1) {
        issues.push({ kind: 'gap', from: currentEnd + 1, to: r.from - 1, before: current, after: a });
      } else if (r.from <= currentEnd) {
        issues.push({ kind: 'overlap', from: r.from, to: Math.min(currentEnd, r.to), before: current, after: a });
      }
    }
    if (!current || r.to > currentEnd) {
      current = a;
      currentEnd = r.to;
    }
  });
  return issues;
}

function periodText(a: IAssignment, r: IDayRange): string {
  const end = a.endDate ? formatIso(a.endDate) : '현재';
  return `${formatIso(a.startDate)} ~ ${end} (${formatDuration(r.to - r.from + 1)})`;
}

function issueDescription(issue: ICoverageIssue): string {
  const days = issue.to - issue.from + 1;
  const period = `${formatIso(dayToIso(issue.from))} ~ ${formatIso(dayToIso(issue.to))}`;
  return issue.kind === 'gap'
    ? `주담당 공백 ${days}일 (${period}) · ${issue.before.assignee.displayName} → ${issue.after.assignee.displayName}`
    : `인수인계 중복 ${days}일 (${period}) · ${issue.before.assignee.displayName} → ${issue.after.assignee.displayName}`;
}

function clip(r: IDayRange, view: IDayRange): IDayRange | undefined {
  if (!overlaps(r, view)) {
    return undefined;
  }
  return { from: Math.max(r.from, view.from), to: Math.min(r.to, view.to) };
}

function includesValue<T>(list: T[], value: T): boolean {
  return list.indexOf(value) >= 0;
}

/**
 * 프로젝트별 타임라인 행.
 * - 프로젝트 필터: 표시할 행을 고른다.
 * - 담당자 필터: 그 담당자가 참여한 프로젝트만 남기고, 다른 담당자의 막대는 흐리게.
 */
export function buildProjectRows(
  projects: IProject[],
  assignments: IAssignment[],
  filter: IAssignmentFilter,
  view: IDayRange,
  todayDay: number
): ITimelineRow[] {
  const rows: ITimelineRow[] = [];
  const sortedProjects = projects.slice().sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  sortedProjects.forEach((project) => {
    if (filter.projectIds.length > 0 && !includesValue(filter.projectIds, project.id)) {
      return;
    }
    const own = assignments.filter((a) => a.projectId === project.id);
    const visible = own.filter((a) => overlaps(assignmentRange(a, todayDay), view));
    if (visible.length === 0) {
      return;
    }
    if (filter.assigneeIds.length > 0 && !visible.some((a) => includesValue(filter.assigneeIds, a.assignee.id))) {
      return;
    }
    const bars: ITimelineBar[] = [];
    visible.forEach((a) => {
      const full = assignmentRange(a, todayDay);
      const r = clip(full, view);
      if (!r) {
        return;
      }
      bars.push({
        key: `p${project.id}-a${a.id}`,
        assignmentId: a.id,
        from: r.from,
        to: r.to,
        label: a.assignee.displayName,
        role: a.role,
        ongoing: !a.endDate,
        dimmed: filter.assigneeIds.length > 0 && !includesValue(filter.assigneeIds, a.assignee.id),
        details: [
          `${a.assignee.displayName} · ${ROLE_LABEL[a.role]}`,
          project.title,
          periodText(a, full)
        ]
      });
    });
    const markers: ITimelineMarker[] = [];
    findCoverageIssues(own, todayDay).forEach((issue, i) => {
      const r = clip(issue, view);
      if (r) {
        markers.push({
          key: `p${project.id}-i${i}`,
          kind: issue.kind,
          from: r.from,
          to: r.to,
          description: issueDescription(issue)
        });
      }
    });
    rows.push({
      key: `p${project.id}`,
      label: project.title,
      sublabel: project.code,
      lanes: assignLanes(bars),
      markers
    });
  });
  return rows;
}

/**
 * 담당자별 타임라인 행.
 * - 담당자 필터: 표시할 행을 고른다.
 * - 프로젝트 필터: 그 프로젝트에 참여한 담당자만 남기고, 다른 프로젝트 막대는 흐리게.
 */
export function buildAssigneeRows(
  projects: IProject[],
  assignments: IAssignment[],
  filter: IAssignmentFilter,
  view: IDayRange,
  todayDay: number
): ITimelineRow[] {
  const projectById: { [id: number]: IProject } = {};
  projects.forEach((p) => {
    projectById[p.id] = p;
  });
  const rows: ITimelineRow[] = [];
  uniqueAssignees(assignments).forEach((person) => {
    if (filter.assigneeIds.length > 0 && !includesValue(filter.assigneeIds, person.id)) {
      return;
    }
    const visible = assignments.filter(
      (a) => a.assignee.id === person.id && overlaps(assignmentRange(a, todayDay), view)
    );
    if (visible.length === 0) {
      return;
    }
    if (filter.projectIds.length > 0 && !visible.some((a) => includesValue(filter.projectIds, a.projectId))) {
      return;
    }
    const bars: ITimelineBar[] = [];
    visible.forEach((a) => {
      const full = assignmentRange(a, todayDay);
      const r = clip(full, view);
      const project = projectById[a.projectId];
      if (!r) {
        return;
      }
      const title = project ? project.title : `#${a.projectId}`;
      bars.push({
        key: `u${person.id}-a${a.id}`,
        assignmentId: a.id,
        from: r.from,
        to: r.to,
        label: title,
        role: a.role,
        ongoing: !a.endDate,
        dimmed: filter.projectIds.length > 0 && !includesValue(filter.projectIds, a.projectId),
        details: [`${title} · ${ROLE_LABEL[a.role]}`, person.displayName, periodText(a, full)]
      });
    });
    const concurrent = assignLanes(bars).length;
    rows.push({
      key: `u${person.id}`,
      label: person.displayName,
      sublabel: concurrent > 1 ? `최대 ${concurrent}개 겸임` : undefined,
      lanes: assignLanes(bars),
      markers: []
    });
  });
  return rows;
}

export interface IHandoverStep {
  assignment: IAssignment;
  durationDays: number;
  /** 다음 주담당으로 넘어갈 때의 연결 상태 (마지막 단계는 없음). */
  transition?: { kind: 'gap' | 'overlap' | 'direct'; days: number };
}

export interface IHandoverChain {
  primary: IHandoverStep[];
  secondary: IAssignment[];
}

/** 프로젝트의 주담당 인계 순서 + 부담당 목록. */
export function buildHandoverChain(
  projectId: number,
  assignments: IAssignment[],
  todayDay: number
): IHandoverChain {
  const own = assignments.filter((a) => a.projectId === projectId).sort(compareAssignments);
  const primaries = own.filter((a) => a.role === 'Primary');
  const steps: IHandoverStep[] = primaries.map((a, i) => {
    const r = assignmentRange(a, todayDay);
    const step: IHandoverStep = { assignment: a, durationDays: r.to - r.from + 1 };
    const next = primaries[i + 1];
    if (next) {
      const nextFrom = parseIsoDay(next.startDate);
      if (nextFrom > r.to + 1) {
        step.transition = { kind: 'gap', days: nextFrom - r.to - 1 };
      } else if (nextFrom <= r.to) {
        step.transition = { kind: 'overlap', days: r.to - nextFrom + 1 };
      } else {
        step.transition = { kind: 'direct', days: 0 };
      }
    }
    return step;
  });
  return { primary: steps, secondary: own.filter((a) => a.role === 'Secondary') };
}

export interface IAxisTick {
  day: number;
  label: string;
}

export interface IAxis {
  /** 상단: 연도 구간 시작. */
  years: IAxisTick[];
  /** 하단: 분기 또는 월 시작 (연 단위 줌이면 비어 있음). */
  minor: IAxisTick[];
}

export function buildAxis(view: IDayRange, zoom: ZoomLevel): IAxis {
  const years: IAxisTick[] = [];
  const minor: IAxisTick[] = [];
  const firstYear = yearOfDay(view.from);
  const lastYear = yearOfDay(view.to);
  for (let y = firstYear; y <= lastYear; y++) {
    const yearStart = parseIsoDay(`${y}-01-01`);
    years.push({ day: Math.max(yearStart, view.from), label: String(y) });
    if (zoom === 'year') {
      continue;
    }
    const step = zoom === 'quarter' ? 3 : 1;
    for (let m = 1; m <= 12; m += step) {
      const day = parseIsoDay(`${y}-${m < 10 ? '0' : ''}${m}-01`);
      if (day < view.from || day > view.to) {
        continue;
      }
      minor.push({ day, label: zoom === 'quarter' ? `Q${(m - 1) / 3 + 1}` : `${m}월` });
    }
  }
  return { years, minor };
}

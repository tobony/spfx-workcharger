/** 담당 역할. SharePoint Choice 컬럼 값과 1:1로 대응한다. */
export type AssignmentRole = 'Primary' | 'Secondary';

export interface IPerson {
  /** 사용자 식별자 (SharePoint 사용자 ID 또는 로그인 이름). */
  id: string;
  displayName: string;
  email?: string;
}

export interface IProject {
  id: number;
  title: string;
  code?: string;
  status?: string;
}

/** 담당 이력 1건 = 한 담당자가 한 프로젝트를 맡은 한 기간. */
export interface IAssignment {
  id: number;
  projectId: number;
  assignee: IPerson;
  role: AssignmentRole;
  /** ISO 날짜 `YYYY-MM-DD` (시간대 영향을 받지 않도록 날짜만 다룬다). */
  startDate: string;
  /** 비어 있으면 현재까지 담당 중. */
  endDate?: string;
  handoverNote?: string;
}

export type ViewTab = 'project' | 'assignee' | 'handover';
export type ZoomLevel = 'year' | 'quarter' | 'month';

export interface IAssignmentFilter {
  /** 보기 기간 시작 (ISO). 비어 있으면 데이터 범위 사용. */
  from?: string;
  /** 보기 기간 끝 (ISO). 비어 있으면 데이터 범위 사용. */
  to?: string;
  projectIds: number[];
  assigneeIds: string[];
}

import type { AssignmentRole, IAssignment, IPerson } from '../models/IAssignment';
import type { NewAssignment } from '../services/IAssignmentRepository';
import { dayToIso, formatIso, parseIsoDay } from './dates';
import { assignmentRange, overlaps } from './timeline';

/** 편집 폼 상태. 아직 입력되지 않은 값은 undefined. */
export interface IAssignmentDraft {
  id?: number;
  projectId?: number;
  assignee?: IPerson;
  role: AssignmentRole;
  startDate?: string;
  endDate?: string;
  handoverNote?: string;
}

export type DraftField = 'projectId' | 'assignee' | 'startDate' | 'endDate';

export interface IValidationResult {
  /** 저장을 막는 오류 (필드별). */
  errors: { [field in DraftField]?: string };
  /** 저장은 가능하지만 확인이 필요한 내용. */
  warnings: string[];
}

export function hasErrors(result: IValidationResult): boolean {
  return Object.keys(result.errors).length > 0;
}

export function draftFromAssignment(a: IAssignment): IAssignmentDraft {
  return {
    id: a.id,
    projectId: a.projectId,
    assignee: a.assignee,
    role: a.role,
    startDate: a.startDate,
    endDate: a.endDate,
    handoverNote: a.handoverNote
  };
}

export function emptyDraft(projectId?: number, today?: string): IAssignmentDraft {
  return { projectId, role: 'Primary', startDate: today };
}

function isIsoDate(value: string | undefined): value is string {
  if (!value) {
    return false;
  }
  try {
    return dayToIso(parseIsoDay(value)) === value;
  } catch {
    return false;
  }
}

/**
 * 담당 이력 1건 검증.
 * - 오류: 필수값 누락, 날짜 형식, 종료일 < 시작일, 같은 사람·프로젝트·역할의 기간 중복
 * - 경고: 같은 프로젝트에 다른 주담당과 기간이 겹침 (인수인계 병행일 수 있으므로 허용)
 */
export function validateDraft(
  draft: IAssignmentDraft,
  existing: IAssignment[],
  todayDay: number
): IValidationResult {
  const result: IValidationResult = { errors: {}, warnings: [] };
  if (draft.projectId === undefined) {
    result.errors.projectId = '프로젝트를 선택하세요.';
  }
  if (!draft.assignee) {
    result.errors.assignee = '담당자를 선택하세요.';
  }
  if (!draft.startDate) {
    result.errors.startDate = '시작일을 입력하세요.';
  } else if (!isIsoDate(draft.startDate)) {
    result.errors.startDate = '시작일 형식이 올바르지 않습니다.';
  }
  if (draft.endDate) {
    if (!isIsoDate(draft.endDate)) {
      result.errors.endDate = '종료일 형식이 올바르지 않습니다.';
    } else if (draft.startDate && isIsoDate(draft.startDate) && draft.endDate < draft.startDate) {
      result.errors.endDate = '종료일은 시작일과 같거나 이후여야 합니다.';
    }
  }
  if (hasErrors(result) || !draft.assignee || draft.projectId === undefined || !draft.startDate) {
    return result;
  }

  const range = assignmentRange(
    { id: -1, projectId: draft.projectId, assignee: draft.assignee, role: draft.role, startDate: draft.startDate, endDate: draft.endDate },
    todayDay
  );
  existing
    .filter((a) => a.id !== draft.id && a.projectId === draft.projectId)
    .forEach((a) => {
      if (!overlaps(assignmentRange(a, todayDay), range)) {
        return;
      }
      if (a.assignee.id === draft.assignee!.id && a.role === draft.role) {
        result.errors.startDate = `같은 담당자의 같은 역할 이력(${formatIso(a.startDate)} ~ ${a.endDate ? formatIso(a.endDate) : '현재'})과 기간이 겹칩니다.`;
      } else if (a.role === 'Primary' && draft.role === 'Primary') {
        result.warnings.push(
          `${a.assignee.displayName}님의 주담당 기간(${formatIso(a.startDate)} ~ ${a.endDate ? formatIso(a.endDate) : '현재'})과 겹칩니다. 인수인계 병행 기간이 맞는지 확인하세요.`
        );
      }
    });
  return result;
}

export function draftToAssignment(draft: IAssignmentDraft): NewAssignment {
  if (draft.projectId === undefined || !draft.assignee || !draft.startDate) {
    throw new Error('Draft is incomplete');
  }
  return {
    projectId: draft.projectId,
    assignee: draft.assignee,
    role: draft.role,
    startDate: draft.startDate,
    endDate: draft.endDate || undefined,
    handoverNote: draft.handoverNote ? draft.handoverNote.trim() || undefined : undefined
  };
}

// ---------------------------------------------------------------------------
// 담당자 변경 (인수인계): 기존 담당 종료 + 새 담당 등록을 한 번에 처리한다.

export interface IHandoverInput {
  /** 새 담당자가 맡기 시작하는 날. */
  handoverDate?: string;
  /** 기존 담당자의 마지막 날. 인계일 이후면 병행 인수인계 기간이 된다. */
  previousEndDate?: string;
  newAssignee?: IPerson;
  note?: string;
}

export type HandoverField = 'handoverDate' | 'previousEndDate' | 'newAssignee';

export interface IHandoverPlan {
  errors: { [field in HandoverField]?: string };
  /** 오류가 없을 때 저장할 내용. */
  updated?: IAssignment;
  created?: NewAssignment;
  /** 인계 연결 상태와 사용자에게 보여줄 요약 (예: "3일 동안 두 사람이 병행..."). */
  transition?: 'gap' | 'overlap' | 'direct';
  summary?: string;
}

/** 기본값: 오늘 인계, 기존 담당은 전날 종료 (공백·중복 없음). */
export function defaultHandoverInput(todayIsoDate: string): IHandoverInput {
  return { handoverDate: todayIsoDate, previousEndDate: dayToIso(parseIsoDay(todayIsoDate) - 1) };
}

export function planHandover(current: IAssignment, input: IHandoverInput): IHandoverPlan {
  const plan: IHandoverPlan = { errors: {} };
  if (current.endDate) {
    plan.errors.handoverDate = '이미 종료된 담당 이력입니다. 종료되지 않은 이력에서만 담당자를 변경할 수 있습니다.';
    return plan;
  }
  if (!input.newAssignee) {
    plan.errors.newAssignee = '새 담당자를 선택하세요.';
  } else if (input.newAssignee.id === current.assignee.id) {
    plan.errors.newAssignee = '현재 담당자와 다른 사람을 선택하세요.';
  }
  if (!isIsoDate(input.handoverDate)) {
    plan.errors.handoverDate = '인계일을 입력하세요.';
  } else if (input.handoverDate <= current.startDate) {
    plan.errors.handoverDate = `인계일은 기존 담당 시작일(${formatIso(current.startDate)}) 이후여야 합니다.`;
  }
  if (!isIsoDate(input.previousEndDate)) {
    plan.errors.previousEndDate = '기존 담당 종료일을 입력하세요.';
  } else if (input.previousEndDate < current.startDate) {
    plan.errors.previousEndDate = `종료일은 기존 담당 시작일(${formatIso(current.startDate)}) 이후여야 합니다.`;
  }
  // 날짜가 유효하면 새 담당자를 고르기 전이라도 인계 형태(공백/병행/바로)를 알려준다.
  if (!plan.errors.handoverDate && !plan.errors.previousEndDate && input.handoverDate && input.previousEndDate) {
    const gapDays = parseIsoDay(input.handoverDate) - parseIsoDay(input.previousEndDate) - 1;
    plan.transition = gapDays > 0 ? 'gap' : gapDays < 0 ? 'overlap' : 'direct';
    if (gapDays > 0) {
      plan.summary = `${gapDays}일 동안 주담당이 비게 됩니다.`;
    } else if (gapDays < 0) {
      plan.summary = `${-gapDays}일 동안 두 사람이 병행해 인수인계합니다.`;
    } else {
      plan.summary = '공백·중복 없이 바로 인계합니다.';
    }
  }
  if (Object.keys(plan.errors).length > 0 || !input.handoverDate || !input.previousEndDate || !input.newAssignee) {
    return plan;
  }
  plan.updated = { ...current, endDate: input.previousEndDate };
  plan.created = {
    projectId: current.projectId,
    assignee: input.newAssignee,
    role: current.role,
    startDate: input.handoverDate,
    handoverNote: input.note ? input.note.trim() || undefined : undefined
  };
  return plan;
}

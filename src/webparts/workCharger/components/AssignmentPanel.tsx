import * as React from 'react';
import {
  DefaultButton,
  Dialog,
  DialogFooter,
  DialogType,
  MessageBar,
  MessageBarType,
  Panel,
  PanelType,
  PrimaryButton,
  Spinner,
  SpinnerSize,
  Stack
} from '@fluentui/react';
import styles from './WorkCharger.module.scss';
import type { IAssignment, IPerson, IProject } from '../models/IAssignment';
import { formatDuration, formatIso } from '../utils/dates';
import { assignmentRange, ROLE_LABEL } from '../utils/timeline';
import {
  defaultHandoverInput,
  draftFromAssignment,
  emptyDraft,
  hasErrors,
  type IAssignmentDraft,
  type IHandoverInput,
  type IHandoverPlan,
  planHandover,
  validateDraft
} from '../utils/validation';
import { AssignmentForm } from './AssignmentForm';
import { HandoverForm } from './HandoverForm';

export type PanelState =
  | { kind: 'closed' }
  | { kind: 'view'; id: number }
  | { kind: 'edit'; id: number }
  | { kind: 'create'; projectId?: number }
  | { kind: 'handover'; id: number };

export interface IAssignmentPanelProps {
  state: PanelState;
  projects: IProject[];
  assignments: IAssignment[];
  todayIso: string;
  todayDay: number;
  canEdit: boolean;
  isDarkTheme: boolean;
  search: (query: string) => Promise<IPerson[]>;
  onStateChange: (state: PanelState) => void;
  onSave: (draft: IAssignmentDraft) => Promise<IAssignment>;
  onHandover: (plan: IHandoverPlan) => Promise<IAssignment>;
  onDelete: (id: number) => Promise<void>;
}

const TITLE: Record<PanelState['kind'], string> = {
  closed: '',
  view: '담당 이력 상세',
  edit: '담당 이력 수정',
  create: '담당 이력 추가',
  handover: '담당자 변경'
};

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function DetailView(props: { assignment: IAssignment; project?: IProject; todayDay: number }): React.ReactElement {
  const { assignment, project, todayDay } = props;
  const r = assignmentRange(assignment, todayDay);
  const rows: [string, string][] = [
    ['프로젝트', project ? `${project.title}${project.code ? ` (${project.code})` : ''}` : `#${assignment.projectId}`],
    ['담당자', assignment.assignee.displayName],
    ['역할', ROLE_LABEL[assignment.role]],
    ['시작일', formatIso(assignment.startDate)],
    ['종료일', assignment.endDate ? formatIso(assignment.endDate) : '현재 담당 중'],
    ['기간', formatDuration(r.to - r.from + 1)],
    ['메모', assignment.handoverNote || '-']
  ];
  return (
    <div>
      {rows.map(([k, v]) => (
        <div key={k} className={styles.detailRow}>
          <span className={styles.detailKey}>{k}</span>
          <span>{v}</span>
        </div>
      ))}
    </div>
  );
}

/** 상세 보기 / 수정 / 추가 / 담당자 변경을 한 패널에서 처리한다. */
export function AssignmentPanel(props: IAssignmentPanelProps): React.ReactElement {
  const { state, projects, assignments, todayIso, todayDay, canEdit, isDarkTheme, search, onStateChange } = props;
  const current = state.kind === 'view' || state.kind === 'edit' || state.kind === 'handover'
    ? assignments.filter((a) => a.id === state.id)[0]
    : undefined;
  const project = current ? projects.filter((p) => p.id === current.projectId)[0] : undefined;

  const [draft, setDraft] = React.useState<IAssignmentDraft>(emptyDraft());
  const [handover, setHandover] = React.useState<IHandoverInput>(defaultHandoverInput(todayIso));
  const [showErrors, setShowErrors] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | undefined>(undefined);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  // 모드가 바뀔 때마다 폼을 새로 채운다.
  const stateKey = `${state.kind}:${'id' in state ? state.id : ''}:${state.kind === 'create' ? state.projectId : ''}`;
  React.useEffect(() => {
    setShowErrors(false);
    setSaveError(undefined);
    setSaving(false);
    setConfirmDelete(false);
    if (state.kind === 'edit' && current) {
      setDraft(draftFromAssignment(current));
    } else if (state.kind === 'create') {
      setDraft(emptyDraft(state.projectId, todayIso));
    } else if (state.kind === 'handover') {
      setHandover(defaultHandoverInput(todayIso));
    }
  }, [stateKey]);

  const validation = React.useMemo(() => validateDraft(draft, assignments, todayDay), [draft, assignments, todayDay]);
  const plan = React.useMemo(
    () => (current ? planHandover(current, handover) : { errors: {} }),
    [current, handover]
  );

  const close = (): void => onStateChange({ kind: 'closed' });

  /** 저장 작업 실행: 진행 표시 + 실패 시 패널 안에 오류 표시. 성공 후 이동은 action이 정한다. */
  const run = (action: () => Promise<void>): void => {
    setSaving(true);
    setSaveError(undefined);
    // 저장소 구현이 동기 예외를 던져도 진행 표시가 멈추지 않도록 Promise로 감싼다.
    Promise.resolve()
      .then(action)
      .then(() => setSaving(false))
      .catch((e: unknown) => {
        setSaving(false);
        setSaveError(errorText(e));
      });
  };

  const submitDraft = (): void => {
    setShowErrors(true);
    if (hasErrors(validation)) {
      return;
    }
    run(() => props.onSave(draft).then((saved) => onStateChange({ kind: 'view', id: saved.id })));
  };

  const submitHandover = (): void => {
    setShowErrors(true);
    if (Object.keys(plan.errors).length > 0) {
      return;
    }
    run(() => props.onHandover(plan).then((created) => onStateChange({ kind: 'view', id: created.id })));
  };

  const footer = (): React.ReactElement => {
    if (saving) {
      return <Spinner size={SpinnerSize.small} label="저장 중..." labelPosition="right" />;
    }
    if (state.kind === 'view' && current) {
      return (
        <Stack horizontal wrap tokens={{ childrenGap: 8 }}>
          {canEdit && <PrimaryButton text="수정" onClick={() => onStateChange({ kind: 'edit', id: current.id })} />}
          {canEdit && !current.endDate && (
            <DefaultButton text="담당자 변경" iconProps={{ iconName: 'Switch' }} onClick={() => onStateChange({ kind: 'handover', id: current.id })} />
          )}
          {canEdit && <DefaultButton text="삭제" iconProps={{ iconName: 'Delete' }} onClick={() => setConfirmDelete(true)} />}
          <DefaultButton text="닫기" onClick={close} />
        </Stack>
      );
    }
    if (state.kind === 'edit' || state.kind === 'create') {
      return (
        <Stack horizontal tokens={{ childrenGap: 8 }}>
          <PrimaryButton text="저장" onClick={() => submitDraft()} />
          <DefaultButton
            text="취소"
            onClick={() => (state.kind === 'edit' ? onStateChange({ kind: 'view', id: state.id }) : close())}
          />
        </Stack>
      );
    }
    if (state.kind === 'handover') {
      return (
        <Stack horizontal tokens={{ childrenGap: 8 }}>
          <PrimaryButton text="변경 저장" onClick={() => submitHandover()} />
          <DefaultButton text="취소" onClick={() => onStateChange({ kind: 'view', id: state.id })} />
        </Stack>
      );
    }
    return <></>;
  };

  let body: React.ReactNode = undefined;
  if ((state.kind === 'view' || state.kind === 'edit' || state.kind === 'handover') && !current) {
    body = <MessageBar messageBarType={MessageBarType.warning}>이 이력은 삭제되었거나 찾을 수 없습니다.</MessageBar>;
  } else if (state.kind === 'view' && current) {
    body = <DetailView assignment={current} project={project} todayDay={todayDay} />;
  } else if (state.kind === 'edit' || state.kind === 'create') {
    body = (
      <AssignmentForm
        draft={draft}
        projects={projects}
        validation={validation}
        showErrors={showErrors}
        search={search}
        onChange={setDraft}
      />
    );
  } else if (state.kind === 'handover' && current) {
    body = (
      <HandoverForm
        current={current}
        projectTitle={project ? project.title : `#${current.projectId}`}
        input={handover}
        plan={plan}
        showErrors={showErrors}
        search={search}
        onChange={setHandover}
      />
    );
  }

  return (
    <Panel
      isOpen={state.kind !== 'closed'}
      type={PanelType.medium}
      headerText={TITLE[state.kind]}
      closeButtonAriaLabel="닫기"
      // 입력 중 바깥 클릭으로 닫혀 내용을 잃지 않도록, 조회 모드에서만 바깥 클릭 닫기를 허용한다.
      isLightDismiss={state.kind === 'view'}
      isBlocking={state.kind !== 'view'}
      onDismiss={close}
      onRenderFooterContent={footer}
      isFooterAtBottom
    >
      {/* Panel은 웹파트 DOM 밖 레이어에 그려지므로 색 토큰을 다시 적용한다. */}
      <div className={`${styles.workCharger} ${isDarkTheme ? styles.dark : ''}`}>
        {saveError && (
          <MessageBar messageBarType={MessageBarType.error} isMultiline onDismiss={() => setSaveError(undefined)}>
            저장하지 못했습니다: {saveError}
          </MessageBar>
        )}
        {body}
      </div>
      <Dialog
        hidden={!confirmDelete}
        onDismiss={() => setConfirmDelete(false)}
        dialogContentProps={{
          type: DialogType.normal,
          title: '담당 이력 삭제',
          subText: current
            ? `${project ? project.title : ''} · ${current.assignee.displayName} (${formatIso(current.startDate)} ~ ${current.endDate ? formatIso(current.endDate) : '현재'}) 이력을 삭제할까요? 되돌릴 수 없습니다.`
            : ''
        }}
        modalProps={{ isBlocking: true }}
      >
        <DialogFooter>
          <PrimaryButton
            text="삭제"
            onClick={() => {
              setConfirmDelete(false);
              if (current) {
                run(() => props.onDelete(current.id).then(close));
              }
            }}
          />
          <DefaultButton text="취소" onClick={() => setConfirmDelete(false)} />
        </DialogFooter>
      </Dialog>
    </Panel>
  );
}

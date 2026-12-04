import * as React from 'react';
import {
  MessageBar,
  MessageBarType,
  Pivot,
  PivotItem,
  PrimaryButton,
  Spinner,
  SpinnerSize,
  ThemeProvider
} from '@fluentui/react';
import styles from './WorkCharger.module.scss';
import type { IWorkChargerProps } from './IWorkChargerProps';
import type { IAssignment, IAssignmentFilter, IProject, ViewTab, ZoomLevel } from '../models/IAssignment';
import { parseIsoDay, todayIso } from '../utils/dates';
import {
  assignmentRange,
  buildAssigneeRows,
  buildProjectRows,
  overlaps,
  resolveViewRange,
  uniqueAssignees,
  yearsOf
} from '../utils/timeline';
import { FilterBar, type PeriodMode } from './FilterBar';
import { TimelineChart, TimelineLegend } from './TimelineChart';
import { HandoverFlow } from './HandoverFlow';
import { AssignmentTable } from './AssignmentTable';
import { AssignmentPanel, type PanelState } from './AssignmentPanel';
import { draftToAssignment, type IAssignmentDraft, type IHandoverPlan } from '../utils/validation';

interface IDataState {
  loading: boolean;
  error?: string;
  projects: IProject[];
  assignments: IAssignment[];
}

const TAB_LABEL: Record<ViewTab, string> = {
  project: '프로젝트별',
  assignee: '담당자별',
  handover: '인수인계 흐름'
};

export default function WorkCharger(props: IWorkChargerProps): React.ReactElement {
  const { repository, title, defaultTab, defaultZoom, isDarkTheme, isSampleData, theme, canEdit } = props;
  const today = props.today || todayIso();
  const todayDay = parseIsoDay(today);

  const [data, setData] = React.useState<IDataState>({ loading: true, projects: [], assignments: [] });
  const [tab, setTab] = React.useState<ViewTab>(defaultTab);
  const [zoom, setZoom] = React.useState<ZoomLevel>(defaultZoom);
  const [filter, setFilter] = React.useState<IAssignmentFilter>({ projectIds: [], assigneeIds: [] });
  const [period, setPeriod] = React.useState<PeriodMode>('all');
  const [showTable, setShowTable] = React.useState(false);
  const [panel, setPanel] = React.useState<PanelState>({ kind: 'closed' });
  const selectedId = 'id' in panel ? panel.id : undefined;
  const openDetail = React.useCallback((id: number) => setPanel({ kind: 'view', id }), []);

  const load = React.useCallback((): Promise<void> => {
    return Promise.all([repository.getProjects(), repository.getAssignments()]).then(([projects, assignments]) => {
      setData({ loading: false, projects, assignments });
    });
  }, [repository]);

  React.useEffect(() => {
    let cancelled = false;
    setData((d) => ({ ...d, loading: true, error: undefined }));
    load().catch((e: Error) => {
      if (!cancelled) {
        setData({ loading: false, projects: [], assignments: [], error: e.message || String(e) });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  /** 저장 후 목록을 다시 읽어 화면과 저장소를 맞춘다. */
  const saveDraft = (draft: IAssignmentDraft): Promise<IAssignment> => {
    const item = draftToAssignment(draft);
    const saving = draft.id !== undefined ? repository.updateAssignment({ ...item, id: draft.id }) : repository.addAssignment(item);
    return saving.then((saved) => load().then(() => saved));
  };

  const saveHandover = (plan: IHandoverPlan): Promise<IAssignment> => {
    if (!plan.updated || !plan.created) {
      return Promise.reject(new Error('인계 정보가 올바르지 않습니다.'));
    }
    return repository.applyHandover(plan.updated, plan.created).then((created) => load().then(() => created));
  };

  const deleteAssignment = (id: number): Promise<void> => repository.deleteAssignment(id).then(load);

  React.useEffect(() => setTab(defaultTab), [defaultTab]);
  React.useEffect(() => setZoom(defaultZoom), [defaultZoom]);

  const { projects, assignments } = data;
  const view = React.useMemo(
    () => resolveViewRange(filter, assignments, todayDay),
    [filter, assignments, todayDay]
  );
  const assignees = React.useMemo(() => uniqueAssignees(assignments), [assignments]);
  const years = React.useMemo(() => yearsOf(assignments, todayDay), [assignments, todayDay]);

  const rows = React.useMemo(
    () =>
      tab === 'assignee'
        ? buildAssigneeRows(projects, assignments, filter, view, todayDay)
        : buildProjectRows(projects, assignments, filter, view, todayDay),
    [tab, projects, assignments, filter, view, todayDay]
  );

  const tableItems = React.useMemo(
    () =>
      assignments.filter(
        (a) =>
          overlaps(assignmentRange(a, todayDay), view) &&
          (filter.projectIds.length === 0 || filter.projectIds.indexOf(a.projectId) >= 0) &&
          (filter.assigneeIds.length === 0 || filter.assigneeIds.indexOf(a.assignee.id) >= 0)
      ),
    [assignments, filter, view, todayDay]
  );

  const rootClass = `${styles.workCharger} ${isDarkTheme ? styles.dark : ''}`;

  if (data.loading) {
    return (
      <ThemeProvider theme={theme} className={rootClass} as="section">
        <Spinner size={SpinnerSize.large} label="담당 이력을 불러오는 중..." />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={theme} className={rootClass} as="section">
      <div className={styles.header}>
        <h2 className={styles.title}>{title}</h2>
        <span className={styles.headerRight}>
          <span className={styles.subtitle}>
            프로젝트 {projects.length}개 · 담당자 {assignees.length}명 · 이력 {assignments.length}건
          </span>
          {canEdit && !data.error && (
            <PrimaryButton
              text="이력 추가"
              iconProps={{ iconName: 'Add' }}
              onClick={() => setPanel({ kind: 'create', projectId: filter.projectIds.length === 1 ? filter.projectIds[0] : undefined })}
            />
          )}
        </span>
      </div>

      {data.error && (
        <MessageBar messageBarType={MessageBarType.error}>담당 이력을 불러오지 못했습니다: {data.error}</MessageBar>
      )}
      {isSampleData && !data.error && (
        <MessageBar messageBarType={MessageBarType.info}>
          샘플 데이터로 표시 중입니다. 추가·수정한 내용은 페이지를 새로 고치면 초기화됩니다.
        </MessageBar>
      )}

      <Pivot
        selectedKey={tab}
        onLinkClick={(item) => item && item.props.itemKey && setTab(item.props.itemKey as ViewTab)}
        headersOnly
        aria-label="보기 선택"
      >
        {(Object.keys(TAB_LABEL) as ViewTab[]).map((key) => (
          <PivotItem key={key} itemKey={key} headerText={TAB_LABEL[key]} />
        ))}
      </Pivot>

      <FilterBar
        projects={projects}
        assignees={assignees}
        years={years}
        filter={filter}
        period={period}
        zoom={zoom}
        showTable={showTable}
        showViewControls={true}
        onFilterChange={(f, p) => {
          setFilter(f);
          setPeriod(p);
        }}
        onZoomChange={setZoom}
        onShowTableChange={setShowTable}
      />

      {tab === 'handover' ? (
        <HandoverFlow
          projects={projects}
          assignments={assignments}
          filter={filter}
          view={view}
          zoom={zoom}
          todayDay={todayDay}
          selectedAssignmentId={selectedId}
          onSelect={openDetail}
        />
      ) : showTable ? (
        <AssignmentTable projects={projects} assignments={tableItems} todayDay={todayDay} onSelect={openDetail} />
      ) : (
        <>
          <TimelineLegend showIssues={tab === 'project'} />
          <TimelineChart
            rows={rows}
            view={view}
            zoom={zoom}
            todayDay={todayDay}
            rowHeader={tab === 'assignee' ? '담당자' : '프로젝트'}
            selectedAssignmentId={selectedId}
            emptyText="선택한 조건에 해당하는 담당 이력이 없습니다."
            onSelect={openDetail}
          />
        </>
      )}

      <AssignmentPanel
        state={panel}
        projects={projects}
        assignments={assignments}
        todayIso={today}
        todayDay={todayDay}
        canEdit={canEdit}
        isDarkTheme={isDarkTheme}
        search={(q) => repository.searchPeople(q)}
        onStateChange={setPanel}
        onSave={saveDraft}
        onHandover={saveHandover}
        onDelete={deleteAssignment}
      />
    </ThemeProvider>
  );
}

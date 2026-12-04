import * as React from 'react';
import { Dropdown } from '@fluentui/react';
import styles from './WorkCharger.module.scss';
import type { IAssignment, IAssignmentFilter, IProject, ZoomLevel } from '../models/IAssignment';
import { formatDuration, formatYearMonth, parseIsoDay } from '../utils/dates';
import { buildHandoverChain, buildProjectRows, type IDayRange, type IHandoverStep } from '../utils/timeline';
import { TimelineChart, TimelineLegend } from './TimelineChart';

export interface IHandoverFlowProps {
  projects: IProject[];
  assignments: IAssignment[];
  filter: IAssignmentFilter;
  view: IDayRange;
  zoom: ZoomLevel;
  todayDay: number;
  selectedAssignmentId?: number;
  onSelect: (assignmentId: number) => void;
}

function period(a: IAssignment): string {
  return `${formatYearMonth(a.startDate)} ~ ${a.endDate ? formatYearMonth(a.endDate) : '현재'}`;
}

function Connector({ step }: { step: IHandoverStep }): React.ReactElement {
  const t = step.transition;
  if (!t) {
    return <></>;
  }
  let text: React.ReactNode;
  if (t.kind === 'gap') {
    text = (
      <span className={styles.connectorWarn}>
        <span className={styles.warnIcon} aria-hidden="true">
          ⚠
        </span>
        {formatDuration(t.days)} 공백
      </span>
    );
  } else if (t.kind === 'overlap') {
    text = <span>{formatDuration(t.days)} 병행 인수인계</span>;
  } else {
    text = <span>바로 인계</span>;
  }
  return (
    <div className={styles.connector}>
      <span className={styles.connectorArrow} aria-hidden="true">
        →
      </span>
      {text}
    </div>
  );
}

export function HandoverFlow(props: IHandoverFlowProps): React.ReactElement {
  const { projects, assignments, filter, view, zoom, todayDay, selectedAssignmentId, onSelect } = props;

  // 인계 이력이 있는 프로젝트만 선택지로 둔다. 필터에서 고른 프로젝트가 있으면 그 범위로 좁힌다.
  const candidates = projects
    .filter((p) => assignments.some((a) => a.projectId === p.id))
    .filter((p) => filter.projectIds.length === 0 || filter.projectIds.indexOf(p.id) >= 0)
    .sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  const [projectId, setProjectId] = React.useState<number | undefined>(undefined);
  const activeId =
    projectId !== undefined && candidates.some((p) => p.id === projectId)
      ? projectId
      : candidates.length > 0
      ? candidates[0].id
      : undefined;

  if (activeId === undefined) {
    return <div className={styles.empty}>선택한 조건에 해당하는 프로젝트가 없습니다.</div>;
  }

  const project = candidates.filter((p) => p.id === activeId)[0];
  const chain = buildHandoverChain(activeId, assignments, todayDay);
  const rows = buildProjectRows(
    [project],
    assignments,
    { projectIds: [activeId], assigneeIds: [] },
    view,
    todayDay
  );

  return (
    <div className={styles.handover}>
      <Dropdown
        className={styles.filterWide}
        label="프로젝트 선택"
        selectedKey={String(activeId)}
        options={candidates.map((p) => ({ key: String(p.id), text: p.code ? `${p.title} (${p.code})` : p.title }))}
        onChange={(_e, option) => option && setProjectId(Number(option.key))}
      />

      <section aria-label="주담당 인계 순서">
        <h3 className={styles.sectionTitle}>주담당 인계 순서 ({chain.primary.length}명)</h3>
        {chain.primary.length === 0 ? (
          <div className={styles.empty}>주담당 이력이 없습니다.</div>
        ) : (
          <ol className={styles.flow} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {chain.primary.map((step, i) => {
              const a = step.assignment;
              const current = !a.endDate || parseIsoDay(a.endDate) >= todayDay;
              return (
                <li key={a.id} style={{ display: 'contents' }}>
                  <button
                    type="button"
                    className={`${styles.step} ${current ? styles.stepCurrent : ''}`}
                    aria-pressed={a.id === selectedAssignmentId}
                    onClick={() => onSelect(a.id)}
                  >
                    <span className={styles.stepHead}>
                      <span className={styles.stepNo}>{i + 1}</span>
                      <span className={styles.stepName}>{a.assignee.displayName}</span>
                    </span>
                    <span className={styles.stepMeta}>{period(a)}</span>
                    <span className={styles.stepMeta}>{formatDuration(step.durationDays)}</span>
                    {current && <span className={styles.badge}>현재 담당</span>}
                    {a.handoverNote && <span className={styles.stepNote}>{a.handoverNote}</span>}
                  </button>
                  <Connector step={step} />
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section aria-label="부담당">
        <h3 className={styles.sectionTitle}>부담당 ({chain.secondary.length}명)</h3>
        {chain.secondary.length === 0 ? (
          <span className={styles.muted}>부담당 이력이 없습니다.</span>
        ) : (
          <div className={styles.chips}>
            {chain.secondary.map((a) => (
              <button key={a.id} type="button" className={styles.chip} onClick={() => onSelect(a.id)}>
                <span className={`${styles.swatch} ${styles.swatchSecondary}`} aria-hidden="true" />
                {a.assignee.displayName}
                <span className={styles.muted}>{period(a)}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section aria-label="기간 보기">
        <h3 className={styles.sectionTitle}>기간 보기</h3>
        <TimelineLegend showIssues={true} />
        <TimelineChart
          rows={rows}
          view={view}
          zoom={zoom}
          todayDay={todayDay}
          rowHeader="프로젝트"
          selectedAssignmentId={selectedAssignmentId}
          emptyText="선택한 기간에 담당 이력이 없습니다."
          onSelect={onSelect}
        />
      </section>
    </div>
  );
}

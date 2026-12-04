import * as React from 'react';
import { DetailsList, DetailsListLayoutMode, type IColumn, SelectionMode } from '@fluentui/react';
import styles from './WorkCharger.module.scss';
import type { IAssignment, IProject } from '../models/IAssignment';
import { formatDuration, formatIso } from '../utils/dates';
import { assignmentRange, ROLE_LABEL } from '../utils/timeline';

export interface IAssignmentTableProps {
  projects: IProject[];
  assignments: IAssignment[];
  todayDay: number;
  onSelect: (assignmentId: number) => void;
}

interface IRow {
  key: string;
  id: number;
  project: string;
  assignee: string;
  role: string;
  start: string;
  end: string;
  duration: string;
  note: string;
}

const columns: IColumn[] = [
  { key: 'project', name: '프로젝트', fieldName: 'project', minWidth: 140, maxWidth: 220, isResizable: true },
  { key: 'assignee', name: '담당자', fieldName: 'assignee', minWidth: 80, maxWidth: 120, isResizable: true },
  { key: 'role', name: '역할', fieldName: 'role', minWidth: 60, maxWidth: 70 },
  { key: 'start', name: '시작일', fieldName: 'start', minWidth: 90, maxWidth: 100 },
  { key: 'end', name: '종료일', fieldName: 'end', minWidth: 90, maxWidth: 100 },
  { key: 'duration', name: '기간', fieldName: 'duration', minWidth: 80, maxWidth: 100 },
  { key: 'note', name: '인수인계 메모', fieldName: 'note', minWidth: 160, isResizable: true, isMultiline: true }
];

/** 차트의 접근성 대체 수단이자 정확한 값 확인용 표 보기. */
export function AssignmentTable(props: IAssignmentTableProps): React.ReactElement {
  const { projects, assignments, todayDay, onSelect } = props;
  const titleOf: { [id: number]: string } = {};
  projects.forEach((p) => {
    titleOf[p.id] = p.title;
  });
  const items: IRow[] = assignments
    .slice()
    .sort((a, b) => {
      const pa = titleOf[a.projectId] || '';
      const pb = titleOf[b.projectId] || '';
      return pa !== pb ? pa.localeCompare(pb, 'ko') : a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0;
    })
    .map((a) => {
      const r = assignmentRange(a, todayDay);
      return {
        key: String(a.id),
        id: a.id,
        project: titleOf[a.projectId] || `#${a.projectId}`,
        assignee: a.assignee.displayName,
        role: ROLE_LABEL[a.role],
        start: formatIso(a.startDate),
        end: a.endDate ? formatIso(a.endDate) : '현재',
        duration: formatDuration(r.to - r.from + 1),
        note: a.handoverNote || ''
      };
    });

  if (items.length === 0) {
    return <div className={styles.empty}>선택한 조건에 해당하는 담당 이력이 없습니다.</div>;
  }

  return (
    <DetailsList
      items={items}
      columns={columns}
      compact
      selectionMode={SelectionMode.none}
      layoutMode={DetailsListLayoutMode.justified}
      onItemInvoked={(item: IRow) => onSelect(item.id)}
      ariaLabelForGrid="담당 이력 표"
    />
  );
}

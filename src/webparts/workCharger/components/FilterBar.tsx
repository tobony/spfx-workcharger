import * as React from 'react';
import {
  DatePicker,
  DayOfWeek,
  DefaultButton,
  Dropdown,
  type IDropdownOption,
  Toggle
} from '@fluentui/react';
import styles from './WorkCharger.module.scss';
import type { IAssignmentFilter, IPerson, IProject, ZoomLevel } from '../models/IAssignment';
import { dateToIso, formatIso, isoToDate } from '../utils/dates';
import { yearRange } from '../utils/timeline';
import { datePickerStrings } from './datePickerStrings';

export type PeriodMode = 'all' | 'custom' | number;

export interface IFilterBarProps {
  projects: IProject[];
  assignees: IPerson[];
  years: number[];
  filter: IAssignmentFilter;
  period: PeriodMode;
  zoom: ZoomLevel;
  showTable: boolean;
  /** 담당자별/프로젝트별 탭에서만 의미 있는 컨트롤을 숨길 때 사용. */
  showViewControls: boolean;
  onFilterChange: (filter: IAssignmentFilter, period: PeriodMode) => void;
  onZoomChange: (zoom: ZoomLevel) => void;
  onShowTableChange: (show: boolean) => void;
}


const zoomOptions: IDropdownOption[] = [
  { key: 'year', text: '연 단위' },
  { key: 'quarter', text: '분기 단위' },
  { key: 'month', text: '월 단위' }
];

function toggleKey<T>(list: T[], key: T, selected: boolean | undefined): T[] {
  const without = list.filter((k) => k !== key);
  return selected ? without.concat([key]) : without;
}

export function FilterBar(props: IFilterBarProps): React.ReactElement {
  const { projects, assignees, years, filter, period, zoom, showTable, showViewControls } = props;

  const periodOptions: IDropdownOption[] = [{ key: 'all', text: '전체 기간' }]
    .concat(years.slice().reverse().map((y) => ({ key: String(y), text: `${y}년` })))
    .concat([{ key: 'custom', text: '기간 직접 지정' }]);

  const onPeriodChange = (_e: unknown, option?: IDropdownOption): void => {
    if (!option) {
      return;
    }
    if (option.key === 'all') {
      props.onFilterChange({ ...filter, from: undefined, to: undefined }, 'all');
    } else if (option.key === 'custom') {
      props.onFilterChange(filter, 'custom');
    } else {
      const year = Number(option.key);
      props.onFilterChange({ ...filter, ...yearRange(year) }, year);
    }
  };

  const onDate = (which: 'from' | 'to'): ((date: Date | null | undefined) => void) => (date) => {
    props.onFilterChange({ ...filter, [which]: date ? dateToIso(date) : undefined }, 'custom');
  };

  const hasFilter =
    period !== 'all' || filter.projectIds.length > 0 || filter.assigneeIds.length > 0;

  return (
    <div className={styles.filterBar} role="search" aria-label="필터">
      <Dropdown
        className={styles.filterItem}
        label="기간"
        selectedKey={typeof period === 'number' ? String(period) : period}
        options={periodOptions}
        onChange={onPeriodChange}
      />
      {period === 'custom' && (
        <>
          <DatePicker
            className={styles.filterItem}
            label="시작일"
            strings={datePickerStrings}
            firstDayOfWeek={DayOfWeek.Monday}
            value={filter.from ? isoToDate(filter.from) : undefined}
            formatDate={(d) => (d ? formatIso(dateToIso(d)) : '')}
            onSelectDate={onDate('from')}
            placeholder="처음부터"
          />
          <DatePicker
            className={styles.filterItem}
            label="종료일"
            strings={datePickerStrings}
            firstDayOfWeek={DayOfWeek.Monday}
            value={filter.to ? isoToDate(filter.to) : undefined}
            formatDate={(d) => (d ? formatIso(dateToIso(d)) : '')}
            onSelectDate={onDate('to')}
            placeholder="끝까지"
          />
        </>
      )}
      <Dropdown
        className={styles.filterWide}
        label="프로젝트"
        placeholder="전체 프로젝트"
        multiSelect
        selectedKeys={filter.projectIds.map(String)}
        options={projects.map((p) => ({ key: String(p.id), text: p.title }))}
        onChange={(_e, option) =>
          option &&
          props.onFilterChange({ ...filter, projectIds: toggleKey(filter.projectIds, Number(option.key), option.selected) }, period)
        }
      />
      <Dropdown
        className={styles.filterWide}
        label="담당자"
        placeholder="전체 담당자"
        multiSelect
        selectedKeys={filter.assigneeIds}
        options={assignees.map((p) => ({ key: p.id, text: p.displayName }))}
        onChange={(_e, option) =>
          option &&
          props.onFilterChange({ ...filter, assigneeIds: toggleKey(filter.assigneeIds, String(option.key), option.selected) }, period)
        }
      />
      {showViewControls && (
        <>
          <Dropdown
            className={styles.filterItem}
            label="눈금"
            selectedKey={zoom}
            options={zoomOptions}
            onChange={(_e, option) => option && props.onZoomChange(option.key as ZoomLevel)}
          />
          <Toggle label="표로 보기" checked={showTable} onChange={(_e, checked) => props.onShowTableChange(!!checked)} />
        </>
      )}
      <DefaultButton
        text="필터 초기화"
        disabled={!hasFilter}
        onClick={() => props.onFilterChange({ projectIds: [], assigneeIds: [] }, 'all')}
      />
    </div>
  );
}

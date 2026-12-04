import * as React from 'react';
import {
  Checkbox,
  ChoiceGroup,
  DatePicker,
  DayOfWeek,
  Dropdown,
  MessageBar,
  MessageBarType,
  Stack,
  TextField
} from '@fluentui/react';
import type { AssignmentRole, IPerson, IProject } from '../models/IAssignment';
import { dateToIso, formatIso, isoToDate } from '../utils/dates';
import type { IAssignmentDraft, IValidationResult } from '../utils/validation';
import { datePickerStrings } from './datePickerStrings';
import { PeoplePickerField } from './PeoplePickerField';

export interface IAssignmentFormProps {
  draft: IAssignmentDraft;
  projects: IProject[];
  validation: IValidationResult;
  /** 저장 시도 후에만 오류를 보여준다 (입력 도중 빨간 글씨 방지). */
  showErrors: boolean;
  search: (query: string) => Promise<IPerson[]>;
  onChange: (draft: IAssignmentDraft) => void;
}

const formatDate = (d?: Date): string => (d ? formatIso(dateToIso(d)) : '');

export function AssignmentForm(props: IAssignmentFormProps): React.ReactElement {
  const { draft, projects, validation, showErrors, search, onChange } = props;
  const errors = showErrors ? validation.errors : {};
  const ongoing = !draft.endDate;

  return (
    <Stack tokens={{ childrenGap: 12 }}>
      <Dropdown
        label="프로젝트"
        required
        placeholder="프로젝트 선택"
        selectedKey={draft.projectId !== undefined ? String(draft.projectId) : undefined}
        options={projects
          .slice()
          .sort((a, b) => a.title.localeCompare(b.title, 'ko'))
          .map((p) => ({ key: String(p.id), text: p.code ? `${p.title} (${p.code})` : p.title }))}
        errorMessage={errors.projectId}
        onChange={(_e, o) => o && onChange({ ...draft, projectId: Number(o.key) })}
      />
      <PeoplePickerField
        label="담당자"
        required
        value={draft.assignee}
        errorMessage={errors.assignee}
        search={search}
        onChange={(assignee) => onChange({ ...draft, assignee })}
      />
      <ChoiceGroup
        label="역할"
        selectedKey={draft.role}
        options={[
          { key: 'Primary', text: '주담당' },
          { key: 'Secondary', text: '부담당' }
        ]}
        styles={{ flexContainer: { display: 'flex', gap: 16 } }}
        onChange={(_e, o) => o && onChange({ ...draft, role: o.key as AssignmentRole })}
      />
      <DatePicker
        label="시작일"
        isRequired
        strings={datePickerStrings}
        firstDayOfWeek={DayOfWeek.Monday}
        value={draft.startDate ? isoToDate(draft.startDate) : undefined}
        formatDate={formatDate}
        onSelectDate={(d) => onChange({ ...draft, startDate: d ? dateToIso(d) : undefined })}
        textField={{ errorMessage: errors.startDate }}
      />
      <Checkbox
        label="현재 담당 중 (종료일 없음)"
        checked={ongoing}
        onChange={(_e, checked) =>
          onChange({ ...draft, endDate: checked ? undefined : draft.startDate && draft.startDate > dateToIso(new Date()) ? draft.startDate : dateToIso(new Date()) })
        }
      />
      {!ongoing && (
        <DatePicker
          label="종료일"
          strings={datePickerStrings}
          firstDayOfWeek={DayOfWeek.Monday}
          value={draft.endDate ? isoToDate(draft.endDate) : undefined}
          minDate={draft.startDate ? isoToDate(draft.startDate) : undefined}
          formatDate={formatDate}
          onSelectDate={(d) => onChange({ ...draft, endDate: d ? dateToIso(d) : undefined })}
          textField={{ errorMessage: errors.endDate }}
        />
      )}
      <TextField
        label="인수인계 메모"
        multiline
        rows={3}
        maxLength={1000}
        value={draft.handoverNote || ''}
        onChange={(_e, v) => onChange({ ...draft, handoverNote: v })}
      />
      {validation.warnings.map((w, i) => (
        <MessageBar key={i} messageBarType={MessageBarType.warning} isMultiline>
          {w}
        </MessageBar>
      ))}
    </Stack>
  );
}

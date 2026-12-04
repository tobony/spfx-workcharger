import * as React from 'react';
import { DatePicker, DayOfWeek, MessageBar, MessageBarType, Stack, Text, TextField } from '@fluentui/react';
import type { IAssignment, IPerson } from '../models/IAssignment';
import { dateToIso, formatIso, isoToDate } from '../utils/dates';
import type { IHandoverInput, IHandoverPlan } from '../utils/validation';
import { datePickerStrings } from './datePickerStrings';
import { PeoplePickerField } from './PeoplePickerField';

export interface IHandoverFormProps {
  current: IAssignment;
  projectTitle: string;
  input: IHandoverInput;
  plan: IHandoverPlan;
  showErrors: boolean;
  search: (query: string) => Promise<IPerson[]>;
  onChange: (input: IHandoverInput) => void;
}

const formatDate = (d?: Date): string => (d ? formatIso(dateToIso(d)) : '');

export function HandoverForm(props: IHandoverFormProps): React.ReactElement {
  const { current, projectTitle, input, plan, showErrors, search, onChange } = props;
  const errors = showErrors ? plan.errors : {};
  return (
    <Stack tokens={{ childrenGap: 12 }}>
      <Text>
        <strong>{projectTitle}</strong>의 {current.role === 'Primary' ? '주담당' : '부담당'}을{' '}
        <strong>{current.assignee.displayName}</strong>님에서 다른 사람으로 변경합니다.
      </Text>
      <PeoplePickerField
        label="새 담당자"
        required
        value={input.newAssignee}
        errorMessage={errors.newAssignee}
        search={search}
        onChange={(newAssignee) => onChange({ ...input, newAssignee })}
      />
      <DatePicker
        label="인계일 (새 담당 시작일)"
        isRequired
        strings={datePickerStrings}
        firstDayOfWeek={DayOfWeek.Monday}
        value={input.handoverDate ? isoToDate(input.handoverDate) : undefined}
        formatDate={formatDate}
        onSelectDate={(d) => onChange({ ...input, handoverDate: d ? dateToIso(d) : undefined })}
        textField={{ errorMessage: errors.handoverDate }}
      />
      <DatePicker
        label={`${current.assignee.displayName}님 마지막 담당일`}
        isRequired
        strings={datePickerStrings}
        firstDayOfWeek={DayOfWeek.Monday}
        value={input.previousEndDate ? isoToDate(input.previousEndDate) : undefined}
        formatDate={formatDate}
        onSelectDate={(d) => onChange({ ...input, previousEndDate: d ? dateToIso(d) : undefined })}
        textField={{
          errorMessage: errors.previousEndDate,
          description: '인계일 이후로 지정하면 두 사람이 함께 담당하는 병행 인수인계 기간이 됩니다.'
        }}
      />
      <TextField
        label="인수인계 메모"
        multiline
        rows={3}
        maxLength={1000}
        value={input.note || ''}
        onChange={(_e, v) => onChange({ ...input, note: v })}
      />
      {plan.summary && (
        <MessageBar
          messageBarType={plan.transition === 'gap' ? MessageBarType.warning : MessageBarType.info}
          isMultiline
        >
          {plan.summary}
        </MessageBar>
      )}
    </Stack>
  );
}

import * as React from 'react';
import { Label, NormalPeoplePicker, type IPersonaProps, Text } from '@fluentui/react';
import type { IPerson } from '../models/IAssignment';

export interface IPeoplePickerFieldProps {
  label: string;
  value?: IPerson;
  required?: boolean;
  errorMessage?: string;
  search: (query: string) => Promise<IPerson[]>;
  onChange: (person: IPerson | undefined) => void;
}

interface IPersonaWithPerson extends IPersonaProps {
  person: IPerson;
}

function toPersona(p: IPerson): IPersonaWithPerson {
  return { key: p.id, text: p.displayName, secondaryText: p.email, person: p };
}

/** 담당자 1명 선택 (Fluent NormalPeoplePicker). */
export function PeoplePickerField(props: IPeoplePickerFieldProps): React.ReactElement {
  const { label, value, required, errorMessage, search, onChange } = props;
  const id = React.useMemo(() => `wc-people-${Math.random().toString(36).slice(2, 8)}`, []);

  const resolve = (filter: string, selected?: IPersonaProps[]): Promise<IPersonaProps[]> => {
    const selectedKeys = (selected || []).map((s) => s.key);
    return search(filter).then((people) => people.filter((p) => selectedKeys.indexOf(p.id) < 0).map(toPersona));
  };

  return (
    <div>
      <Label htmlFor={id} required={required}>
        {label}
      </Label>
      <NormalPeoplePicker
        itemLimit={1}
        selectedItems={value ? [toPersona(value)] : []}
        onResolveSuggestions={resolve}
        onChange={(items) => {
          const first = items && items[0] ? (items[0] as IPersonaWithPerson).person : undefined;
          onChange(first);
        }}
        pickerSuggestionsProps={{
          noResultsFoundText: '검색 결과가 없습니다.',
          loadingText: '검색 중...',
          suggestionsHeaderText: '사용자'
        }}
        inputProps={{ id, placeholder: value ? '' : '이름으로 검색', 'aria-label': label }}
        resolveDelay={250}
      />
      {errorMessage && (
        <Text variant="small" styles={{ root: { color: '#a4262c', marginTop: 4, display: 'block' } }} role="alert">
          {errorMessage}
        </Text>
      )}
    </div>
  );
}

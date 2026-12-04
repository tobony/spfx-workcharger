import type { PartialTheme } from '@fluentui/react';
import type { ViewTab, ZoomLevel } from '../models/IAssignment';
import type { IAssignmentRepository } from '../services/IAssignmentRepository';

export interface IWorkChargerProps {
  repository: IAssignmentRepository;
  title: string;
  defaultTab: ViewTab;
  defaultZoom: ZoomLevel;
  isDarkTheme: boolean;
  /** SharePoint 섹션 테마 (어두운 섹션 등). Fluent 컨트롤에 그대로 전달한다. */
  theme?: PartialTheme;
  /** 샘플 데이터로 동작 중임을 사용자에게 알릴지 여부. */
  isSampleData: boolean;
  /** 이력 추가·수정·삭제·담당자 변경 허용 여부 (4단계에서 리스트 권한으로 결정). */
  canEdit: boolean;
  /** 테스트에서 날짜를 고정하기 위한 값 (ISO). 비우면 오늘. */
  today?: string;
}

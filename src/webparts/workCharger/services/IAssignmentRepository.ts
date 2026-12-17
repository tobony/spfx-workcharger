import type { IAssignment, IPerson, IProject } from '../models/IAssignment';

export type NewAssignment = Omit<IAssignment, 'id'>;

/**
 * 담당 이력 데이터 접근 계층.
 * 2~3단계: MockAssignmentRepository (메모리), 4단계: SharePoint List 구현 추가 예정.
 */
export interface IAssignmentRepository {
  getProjects(): Promise<IProject[]>;
  getAssignments(): Promise<IAssignment[]>;
  addAssignment(item: NewAssignment): Promise<IAssignment>;
  updateAssignment(item: IAssignment): Promise<IAssignment>;
  deleteAssignment(id: number): Promise<void>;
  /**
   * 담당자 변경: 기존 이력 종료 + 새 이력 등록.
   * SharePoint 구현에서는 한쪽만 저장되는 상황을 줄이기 위해 실패 시 되돌림을 시도한다.
   */
  applyHandover(updated: IAssignment, created: NewAssignment): Promise<IAssignment>;
  /** 담당자 선택기용 사용자 검색. */
  searchPeople(query: string): Promise<IPerson[]>;
}

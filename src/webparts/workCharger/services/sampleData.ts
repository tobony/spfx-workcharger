import type { IAssignment, IPerson, IProject } from '../models/IAssignment';

/** 개발·데모용 가상 데이터. 실존 인물/프로젝트와 무관하다. */
const people: { [key: string]: IPerson } = {
  kim: { id: 'u-kim', displayName: '김민준' },
  lee: { id: 'u-lee', displayName: '이서연' },
  park: { id: 'u-park', displayName: '박지호' },
  choi: { id: 'u-choi', displayName: '최유진' },
  jung: { id: 'u-jung', displayName: '정하준' },
  kang: { id: 'u-kang', displayName: '강수아' },
  cho: { id: 'u-cho', displayName: '조도윤' },
  yoon: { id: 'u-yoon', displayName: '윤지아' },
  jang: { id: 'u-jang', displayName: '장시우' },
  // 아직 담당 이력이 없는 사용자 (담당자 선택기 검색용)
  han: { id: 'u-han', displayName: '한예준' },
  oh: { id: 'u-oh', displayName: '오서윤' }
};

/** 담당자 선택기에서 검색되는 전체 사용자 목록. */
export const samplePeople: IPerson[] = Object.keys(people).map((key) => people[key]);

export const sampleProjects: IProject[] = [
  { id: 1, title: 'MES 고도화', code: 'PRJ-101', status: '진행' },
  { id: 2, title: '설비 예지보전 플랫폼', code: 'PRJ-102', status: '진행' },
  { id: 3, title: '협력사 포털 재구축', code: 'PRJ-103', status: '완료' },
  { id: 4, title: '품질 데이터 분석', code: 'PRJ-104', status: '진행' },
  { id: 5, title: '전자결재 연동', code: 'PRJ-105', status: '완료' },
  { id: 6, title: '현장 안전 모바일앱', code: 'PRJ-106', status: '진행' }
];

let nextId = 1;
function a(
  projectId: number,
  person: IPerson,
  role: IAssignment['role'],
  startDate: string,
  endDate?: string,
  handoverNote?: string
): IAssignment {
  return { id: nextId++, projectId, assignee: person, role, startDate, endDate, handoverNote };
}

export const sampleAssignments: IAssignment[] = [
  // MES 고도화: 김민준 → 이서연 → 박지호 (인수인계 2주 중복)
  a(1, people.kim, 'Primary', '2021-03-01', '2022-12-31', '초기 요구사항 정의 및 1차 오픈'),
  a(1, people.lee, 'Primary', '2023-01-01', '2024-06-30', '2차 고도화, 공정 모니터링 추가'),
  a(1, people.park, 'Primary', '2024-06-17', undefined, '6월 2주간 이서연과 병행 인수인계'),
  a(1, people.yoon, 'Secondary', '2023-03-01', '2024-12-31'),
  // 설비 예지보전: 최유진 → (공백 1개월) → 정하준
  a(2, people.choi, 'Primary', '2022-01-10', '2023-08-31', 'PoC 및 센서 데이터 수집 구축'),
  a(2, people.jung, 'Primary', '2023-10-01', undefined, '담당자 퇴사로 1개월 공백 후 인계'),
  a(2, people.kim, 'Secondary', '2023-01-01', '2025-06-30'),
  // 협력사 포털: 강수아 → 조도윤 (완료)
  a(3, people.kang, 'Primary', '2021-06-01', '2022-09-30', '포털 1차 오픈'),
  a(3, people.cho, 'Primary', '2022-10-01', '2024-03-31', '운영 안정화 후 종료'),
  // 품질 데이터 분석: 이서연 → 장시우 → 윤지아
  a(4, people.lee, 'Primary', '2022-04-01', '2022-12-31', '분석 과제 정의'),
  a(4, people.jang, 'Primary', '2023-01-01', '2025-02-28', '대시보드 구축'),
  a(4, people.yoon, 'Primary', '2025-03-01', undefined, '예측 모델 확장'),
  a(4, people.choi, 'Secondary', '2024-01-01', undefined),
  // 전자결재 연동: 박지호 단독 (완료)
  a(5, people.park, 'Primary', '2021-01-04', '2022-06-30', '결재 API 연동 완료'),
  // 현장 안전 모바일앱: 조도윤 → 강수아
  a(6, people.cho, 'Primary', '2024-04-01', '2025-09-30', '앱 1차 출시'),
  a(6, people.kang, 'Primary', '2025-10-01', undefined, '2차 기능(점검표) 개발'),
  a(6, people.jang, 'Secondary', '2025-03-01', undefined)
];

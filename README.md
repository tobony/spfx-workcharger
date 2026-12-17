# spfx-workcharger

프로젝트별·담당자별 담당 이력과 인수인계 흐름을 타임라인으로 보여주는 SharePoint Framework 웹파트.

## 개발 환경

| 항목 | 버전 |
|---|---|
| SPFx | 1.24.2 (Heft 툴체인) |
| Node.js | 26 LTS — `mise.toml`로 고정 (`.nvmrc`도 유지) |
| React | 18.3.1 |
| UI | Fluent UI v8 |

```bash
mise install          # Node 26 설치 (최초 1회)
npm install
npm run build         # 빌드 + lint + 테스트 + .sppkg 패키징
npm run start         # 호스티드 워크벤치용 개발 서버 (테넌트 필요)
```

mise가 활성화되지 않은 셸에서는 `mise exec -- npm run build` 형태로 실행한다.

> ⚠️ 셸에 `NODE_ENV=production` 이 걸려 있으면 테스트가 React production 빌드를 로드해
> `act(...) is not supported in production builds of React` 로 실패한다.
> 이 경우 `env -u NODE_ENV npm run build` 로 실행한다.

## SharePoint 목록 프로비저닝 (4단계)

```bash
node scripts/provision-lists.mjs --site https://<tenant>.sharepoint.com/sites/<site>
```

- `m365 login` 으로 로그인된 상태에서 실행한다.
- 멱등: 이미 있는 목록·필드는 그대로 두고, 없으면 만든 뒤 다시 읽어 검증한다.
- `--dry-run` 은 변경 없이 할 작업만 출력한다.
- 목록 이름은 `--projects-list`, `--assignments-list` 로 바꿀 수 있다.

| 목록 | 필드 |
|---|---|
| `WorkChargerProjects` | `Title`(프로젝트명), `Code`(텍스트), `Status`(텍스트) |
| `WorkChargerAssignments` | `Title`, `Project`(Lookup→WorkChargerProjects), `Assignee`(User), `Role`(Choice: Primary/Secondary), `StartDate`/`EndDate`(DateTime DateOnly), `HandoverNote`(Note) |

웹파트 속성 창의 **데이터** 그룹에서 사이트 URL·목록 이름을 바꿀 수 있다.
비워 두면 웹파트가 놓인 사이트와 기본 목록 이름을 사용한다.

프로젝트 목록(`WorkChargerProjects`)은 현재 별도 관리 UI 없이 SharePoint 목록에서 직접 관리한다.
담당 이력 추가 폼은 이 목록의 프로젝트를 선택한다.

## 구조

```
src/webparts/workCharger/
  models/IAssignment.ts            데이터 모델 (프로젝트, 담당 이력, 필터)
  services/IAssignmentRepository.ts 데이터 접근 인터페이스
  services/MockAssignmentRepository.ts 메모리 저장소 + sampleData.ts (가상 데이터)
  services/SharePointAssignmentRepository.ts SharePoint 목록 저장소 (REST, People Picker)
  scripts/provision-lists.mjs      목록·필드 프로비저닝 (m365 CLI, 멱등, dry-run)
  utils/dates.ts                    ISO 날짜 ↔ 일 번호, 기간 표기
  utils/timeline.ts                 행/막대/줄 배치, 공백·중복 검출, 인계 순서, 축 눈금
  components/WorkCharger.tsx        탭 + 필터 상태
  components/TimelineChart.tsx      프로젝트별/담당자별 공용 타임라인
  components/HandoverFlow.tsx       인수인계 흐름 (주담당 순서 카드 + 기간 보기)
  components/AssignmentTable.tsx    표 보기 (접근성 대체 수단)
  components/AssignmentPanel.tsx    상세 / 수정 / 추가 / 담당자 변경 패널
  components/AssignmentForm.tsx     이력 입력 폼
  components/HandoverForm.tsx       담당자 변경(인수인계) 폼
  components/PeoplePickerField.tsx  담당자 선택기 (저장소의 searchPeople 사용)
  utils/validation.ts               저장 전 검증, 담당자 변경 계획(planHandover)
```

## 시각화 규칙

- 막대 색 = 역할(주담당 파랑 / 부담당 주황). 담당자 수가 많아도 구분이 무너지지 않도록 담당자 이름은 막대 안 글자로 표시한다.
- 오른쪽 끝이 각진 막대 = 종료일 없음(현재 담당 중), 세로선 = 오늘.
- 주담당 공백은 노란 빗금 + `!`, 인수인계 중복 기간은 회색 빗금 + `⇄`.
- 필터: 프로젝트/담당자 선택은 행을 고르고, 다른 차원의 막대는 흐리게 표시한다.

## 편집 규칙

- 저장을 막는 오류: 필수값 누락, 종료일 < 시작일, 같은 사람·프로젝트·역할의 기간 중복.
- 경고만 표시: 다른 주담당과 기간이 겹침 (병행 인수인계일 수 있음).
- 담당자 변경은 종료되지 않은 이력에서만 가능. 기본값은 오늘 인계·전날 종료(공백·중복 없음)이며,
  마지막 담당일을 인계일 이후로 두면 병행 기간, 이전으로 두면 공백으로 안내한다.

## 진행 상황

- [x] 1단계: 개발 환경 (SPFx 1.24.2, Node 26 via mise)
- [x] 2단계: 샘플 데이터로 3개 화면 (프로젝트별 / 담당자별 / 인수인계 흐름) + 표 보기 + 상세 패널
- [x] 3단계: 이력 추가·수정·삭제, 담당자 변경(기존 종료 + 신규 등록 한 번에)
- [x] 4단계: SharePoint List 프로비저닝 + 저장소 구현
- [x] 5단계: 패키징·배포 (개발 테넌트 앱 카탈로그 배포·사이트 설치까지 확인)

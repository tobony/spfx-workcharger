import * as React from 'react';
// React 18.3의 React.act (설치된 @types/react 18.2에는 아직 선언이 없다)
const act = (React as unknown as { act: (cb: () => unknown) => Promise<void> | void }).act;
import { createRoot, type Root } from 'react-dom/client';
import { setIconOptions } from '@fluentui/react';
import WorkCharger from './WorkCharger';
import { MockAssignmentRepository } from '../services/MockAssignmentRepository';

// React 18 act() 환경 표시
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('WorkCharger (smoke)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    // 아이콘 폰트는 SharePoint가 등록하므로 테스트에서는 경고를 끈다.
    setIconOptions({ disableWarnings: true });
    // jsdom에는 canvas가 없으므로 텍스트 폭 측정을 비활성화한다 (추정값 사용).
    HTMLCanvasElement.prototype.getContext = (() => undefined) as unknown as HTMLCanvasElement['getContext'];
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  async function render(tab: 'project' | 'assignee' | 'handover'): Promise<void> {
    await act(async () => {
      root.render(
        <WorkCharger
          repository={new MockAssignmentRepository()}
          title="프로젝트 담당자 이력"
          defaultTab={tab}
          defaultZoom="quarter"
          isDarkTheme={false}
          isSampleData={true}
          canEdit={true}
          today="2026-12-04"
        />
      );
    });
  }

  it('renders project rows with assignee bars and coverage markers', async () => {
    await render('project');
    const text = container.textContent || '';
    expect(text).toContain('MES 고도화');
    expect(text).toContain('프로젝트 6개 · 담당자 9명 · 이력 17건');
    const labels = Array.prototype.map.call(container.querySelectorAll('button[aria-label]'), (b: Element) =>
      b.getAttribute('aria-label')
    ) as string[];
    expect(labels.some((l) => l.indexOf('박지호 · 주담당') === 0)).toBe(true);
    expect(labels.some((l) => l.indexOf('주담당 공백') === 0)).toBe(true);
    expect(labels.some((l) => l.indexOf('인수인계 중복') === 0)).toBe(true);
  });

  it('renders one row per assignee', async () => {
    await render('assignee');
    const groups = container.querySelectorAll('[role="group"]');
    expect(groups.length).toBe(9);
  });

  it('renders the handover chain for the first project (Korean title order)', async () => {
    await render('handover');
    const text = container.textContent || '';
    expect(text).toContain('설비 예지보전 플랫폼 (PRJ-102)');
    expect(text).toContain('주담당 인계 순서 (2명)');
    expect(text).toContain('30일 공백');
    expect(text).toContain('현재 담당');
  });

  function buttonByText(text: string): HTMLButtonElement {
    const buttons = Array.prototype.slice.call(document.body.querySelectorAll('button')) as HTMLButtonElement[];
    const found = buttons.filter((b) => (b.textContent || '').trim() === text)[0];
    if (!found) {
      throw new Error(`button "${text}" not found`);
    }
    return found;
  }

  it('opens the detail panel and deletes an assignment after confirmation', async () => {
    await render('project');
    const bar = container.querySelector('button[aria-label^="박지호 · 주담당, 전자결재 연동"]') as HTMLButtonElement;
    expect(bar).not.toBeNull();
    await act(async () => bar.click());
    expect(document.body.textContent).toContain('담당 이력 상세');
    expect(document.body.textContent).not.toContain('담당자 변경'); // 종료된 이력은 담당자 변경 불가

    await act(async () => buttonByText('삭제').click());
    expect(document.body.textContent).toContain('되돌릴 수 없습니다');
    const confirm = Array.prototype.slice
      .call(document.body.querySelectorAll('.ms-Dialog-action button, .ms-Dialog button'))
      .filter((b: HTMLButtonElement) => (b.textContent || '').trim() === '삭제')[0] as HTMLButtonElement;
    await act(async () => confirm.click());
    expect(container.textContent).toContain('이력 16건');
  });

  it('offers handover only for ongoing assignments', async () => {
    await render('project');
    const bar = container.querySelector('button[aria-label^="정하준 · 주담당"]') as HTMLButtonElement;
    await act(async () => bar.click());
    await act(async () => buttonByText('담당자 변경').click());
    expect(document.body.textContent).toContain('정하준님에서 다른 사람으로 변경합니다');
    expect(document.body.textContent).toContain('공백·중복 없이 바로 인계합니다');
  });
});

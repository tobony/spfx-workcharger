import * as React from 'react';
import { DirectionalHint, TooltipHost } from '@fluentui/react';
import styles from './WorkCharger.module.scss';
import type { ZoomLevel } from '../models/IAssignment';
import {
  buildAxis,
  type IDayRange,
  type ITimelineBar,
  type ITimelineMarker,
  type ITimelineRow,
  PX_PER_DAY
} from '../utils/timeline';

export interface ITimelineChartProps {
  rows: ITimelineRow[];
  view: IDayRange;
  zoom: ZoomLevel;
  todayDay: number;
  /** 좌측 행 머리글 제목 (예: "프로젝트", "담당자"). */
  rowHeader: string;
  selectedAssignmentId?: number;
  emptyText: string;
  onSelect: (assignmentId: number) => void;
}

const LABEL_WIDTH = 200;
const LANE_HEIGHT = 30;
const BAR_HEIGHT = 22;
const ROW_PADDING = 8;
/** 막대 사이 표면 간격 (dataviz: 2px surface gap). */
const BAR_GAP = 2;
const MIN_PLOT_WIDTH = 480;
/** 연 단위 맞춤 보기에서 허용하는 최소 배율 (약 10년 이상이면 가로 스크롤). */
const MIN_YEAR_PX_PER_DAY = 0.25;
const TODAY_LABEL_HALF = 18;

let measureContext: CanvasRenderingContext2D | undefined;
let measureTried = false;
function textWidth(text: string): number {
  if (!measureTried) {
    measureTried = true;
    try {
      measureContext = document.createElement('canvas').getContext('2d') || undefined;
      if (measureContext) {
        measureContext.font = '12px system-ui, -apple-system, "Segoe UI", sans-serif';
      }
    } catch {
      measureContext = undefined;
    }
  }
  // 측정 불가(테스트 환경 등) 시 한글 폭 기준으로 넉넉히 추정한다.
  return measureContext ? measureContext.measureText(text).width : text.length * 12;
}

function TooltipBody(props: { lines: string[] }): React.ReactElement {
  return (
    <div>
      {props.lines.map((line, i) => (
        <div key={i} className={i === 0 ? `${styles.tooltipLine} ${styles.tooltipTitle}` : styles.tooltipLine}>
          {line}
        </div>
      ))}
    </div>
  );
}

interface IBarProps {
  bar: ITimelineBar;
  lane: number;
  x: (day: number) => number;
  ppd: number;
  selected: boolean;
  onSelect: (id: number) => void;
}

function Bar({ bar, lane, x, ppd, selected, onSelect }: IBarProps): React.ReactElement {
  const left = x(bar.from);
  const width = Math.max(4, (bar.to - bar.from + 1) * ppd - BAR_GAP);
  const top = ROW_PADDING + lane * LANE_HEIGHT + (LANE_HEIGHT - BAR_HEIGHT) / 2;
  // 라벨은 막대 안에 들어갈 때만 표시하고, 아니면 툴팁/표 보기로 넘긴다 (잘린 글자 금지).
  const showLabel = textWidth(bar.label) + 12 <= width;
  const classNames = [
    styles.bar,
    bar.role === 'Primary' ? styles.barPrimary : styles.barSecondary,
    bar.ongoing ? styles.barOngoing : '',
    bar.dimmed ? styles.barDimmed : '',
    selected ? styles.barSelected : ''
  ].join(' ');
  return (
    <TooltipHost
      content={<TooltipBody lines={bar.details} />}
      directionalHint={DirectionalHint.topCenter}
      calloutProps={{ gapSpace: 4 }}
      styles={{ root: { position: 'absolute', left, top, width, height: BAR_HEIGHT, zIndex: 1 } }}
    >
      <button
        type="button"
        className={classNames}
        aria-label={bar.details.join(', ')}
        aria-pressed={selected}
        onClick={() => onSelect(bar.assignmentId)}
      >
        {/* 가로 스크롤로 막대 시작점이 가려져도 이름이 보이도록 좌측에 붙인다. */}
        {showLabel && (
          <span className={styles.barLabel} style={{ left: LABEL_WIDTH + 6 }}>
            {bar.label}
          </span>
        )}
      </button>
    </TooltipHost>
  );
}

function Marker({ marker, x, ppd }: { marker: ITimelineMarker; x: (day: number) => number; ppd: number }): React.ReactElement {
  const left = x(marker.from);
  const width = Math.max(2, (marker.to - marker.from + 1) * ppd);
  return (
    <>
      <div
        className={`${styles.marker} ${marker.kind === 'gap' ? styles.markerGap : styles.markerOverlap}`}
        style={{ left, width }}
        aria-hidden="true"
      />
      <TooltipHost
        content={marker.description}
        directionalHint={DirectionalHint.topCenter}
        styles={{ root: { position: 'absolute', left: left + width / 2, top: 0, zIndex: 2 } }}
      >
        <button type="button" className={styles.markerBadge} aria-label={marker.description}>
          {marker.kind === 'gap' ? '!' : '⇄'}
        </button>
      </TooltipHost>
    </>
  );
}

export function TimelineChart(props: ITimelineChartProps): React.ReactElement {
  const { rows, view, zoom, todayDay, rowHeader, selectedAssignmentId, emptyText, onSelect } = props;
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = React.useState(0);
  React.useEffect(() => {
    const el = scrollRef.current;
    if (!el) {
      return undefined;
    }
    const update = (): void => setContainerWidth(el.clientWidth);
    update();
    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [rows.length > 0]);

  const days = view.to - view.from + 1;
  const available = containerWidth > 0 ? containerWidth - LABEL_WIDTH - 2 : 0;
  // 연 단위: 전체 기간을 화면 너비에 맞춘다 (너무 길면 최소 배율로 가로 스크롤).
  // 분기/월 단위: 고정 배율, 화면보다 짧으면 너비를 채운다.
  const plotWidth =
    zoom === 'year' && available > 0
      ? Math.max(MIN_PLOT_WIDTH, available, Math.round(days * MIN_YEAR_PX_PER_DAY))
      : Math.max(MIN_PLOT_WIDTH, available, Math.round(days * PX_PER_DAY[zoom]));
  const effectivePpd = plotWidth / days;
  const x = React.useCallback((day: number) => Math.round((day - view.from) * effectivePpd), [view.from, effectivePpd]);
  const axis = React.useMemo(() => buildAxis(view, zoom), [view, zoom]);
  const showToday = todayDay >= view.from && todayDay <= view.to;
  const axisHeight = axis.minor.length > 0 ? 48 : 28;

  // 처음 그릴 때 오늘 위치가 보이도록 가로 스크롤을 맞춘다.
  React.useEffect(() => {
    const el = scrollRef.current;
    if (el && showToday) {
      el.scrollLeft = Math.max(0, LABEL_WIDTH + x(todayDay) - el.clientWidth + 80);
    }
  }, [zoom, view.from, view.to]);

  if (rows.length === 0) {
    return <div className={styles.empty}>{emptyText}</div>;
  }

  const gridDays = (axis.minor.length > 0 ? axis.minor : axis.years).map((t) => t.day);

  return (
    <div className={styles.timeline} ref={scrollRef} role="region" aria-label={`${rowHeader}별 담당 타임라인`} tabIndex={0}>
      <div className={styles.timelineInner} style={{ width: LABEL_WIDTH + plotWidth }}>
        <div className={styles.axisRow} style={{ height: axisHeight }}>
          <div className={styles.corner} style={{ width: LABEL_WIDTH }}>
            {rowHeader}
          </div>
          <div className={styles.axis} style={{ width: plotWidth, height: axisHeight }} aria-hidden="true">
            {axis.years.map((t, i) => {
              const next = axis.years[i + 1];
              const end = next ? x(next.day) : plotWidth;
              return (
                <div
                  key={`y${t.label}`}
                  className={`${styles.axisTick} ${styles.axisYear}`}
                  style={{ left: x(t.day), width: end - x(t.day) }}
                >
                  {t.label}
                </div>
              );
            })}
            {axis.minor.map((t) => (
              <div key={`m${t.day}`} className={`${styles.axisTick} ${styles.axisMinor}`} style={{ left: x(t.day) }}>
                {t.label}
              </div>
            ))}
            {showToday && (
              <div
                className={styles.todayLabel}
                style={{ left: Math.min(Math.max(x(todayDay), TODAY_LABEL_HALF), plotWidth - TODAY_LABEL_HALF) }}
              >
                오늘
              </div>
            )}
          </div>
        </div>
        <div className={styles.body}>
          <div className={styles.gridOverlay} style={{ left: LABEL_WIDTH, width: plotWidth }} aria-hidden="true">
            {gridDays.map((day) => (
              <div key={day} className={styles.gridLine} style={{ left: x(day) }} />
            ))}
            {showToday && <div className={styles.todayLine} style={{ left: x(todayDay) }} />}
          </div>
          {rows.map((row) => {
            const height = Math.max(1, row.lanes.length) * LANE_HEIGHT + ROW_PADDING * 2;
            return (
              <div key={row.key} className={styles.row} role="group" aria-label={row.label}>
                <div className={styles.rowLabel} style={{ width: LABEL_WIDTH, minHeight: height }}>
                  <span className={styles.rowLabelText} title={row.label}>
                    {row.label}
                  </span>
                  {row.sublabel && <span className={styles.rowSublabel}>{row.sublabel}</span>}
                </div>
                <div className={styles.plot} style={{ width: plotWidth, height }}>
                  {row.markers.map((m) => (
                    <Marker key={m.key} marker={m} x={x} ppd={effectivePpd} />
                  ))}
                  {row.lanes.map((lane, laneIndex) =>
                    lane.map((bar) => (
                      <Bar
                        key={bar.key}
                        bar={bar}
                        lane={laneIndex}
                        x={x}
                        ppd={effectivePpd}
                        selected={bar.assignmentId === selectedAssignmentId}
                        onSelect={onSelect}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function TimelineLegend(props: { showIssues: boolean }): React.ReactElement {
  return (
    <div className={styles.legend} aria-label="범례">
      <span className={styles.legendItem}>
        <span className={`${styles.swatch} ${styles.swatchPrimary}`} />
        주담당
      </span>
      <span className={styles.legendItem}>
        <span className={`${styles.swatch} ${styles.swatchSecondary}`} />
        부담당
      </span>
      <span className={styles.legendItem}>
        <span className={`${styles.swatch} ${styles.swatchOngoing}`} />
        오른쪽 끝이 각진 막대 = 현재 담당 중
      </span>
      <span className={styles.legendItem}>
        <span className={`${styles.swatch} ${styles.swatchToday}`} />
        오늘
      </span>
      {props.showIssues && (
        <>
          <span className={styles.legendItem}>
            <span className={`${styles.swatch} ${styles.swatchGap}`} />! 주담당 공백
          </span>
          <span className={styles.legendItem}>
            <span className={`${styles.swatch} ${styles.swatchOverlap}`} />⇄ 인수인계 중복 기간
          </span>
        </>
      )}
    </div>
  );
}

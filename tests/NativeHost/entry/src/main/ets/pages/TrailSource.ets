import { FrameCallback, UIContext } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';

export interface Trail {
  id: number;
  city: string;
  name: string;
  minutes: number;
  saved: boolean;
  note: string;
}

export interface Snapshot {
  rows: Trail[];
  detail?: Trail;
  savedOnly: boolean;
  dark: boolean;
  rowHeight: number;
}

@ObservedV2
export class RowModel {
  @Trace trail: Trail;
  constructor(trail: Trail) { this.trail = trail; }
}

export class TrailSource implements IDataSource {
  private rows: RowModel[] = [];
  private listeners: DataChangeListener[] = [];

  totalCount(): number { return this.rows.length; }
  getData(index: number): RowModel { return this.rows[index]; }
  registerDataChangeListener(listener: DataChangeListener): void {
    if (!this.listeners.includes(listener)) this.listeners.push(listener);
  }
  unregisterDataChangeListener(listener: DataChangeListener): void {
    this.listeners = this.listeners.filter((entry: DataChangeListener) => entry !== listener);
  }

  replace(next: Trail[]): void {
    const existing = new Map<number, RowModel>();
    this.rows.forEach((row: RowModel) => { existing.set(row.trail.id, row); });
    const reordered = this.rows.length !== next.length ||
      next.some((trail: Trail, index: number) => trail.id !== this.rows[index].trail.id);
    this.rows = next.map((trail: Trail) => {
      const row = existing.get(trail.id);
      if (!row) return new RowModel(trail);
      if (row.trail.saved !== trail.saved) row.trail = trail;
      return row;
    });
    if (reordered) this.listeners.forEach((listener: DataChangeListener) => listener.onDataReloaded());
  }
}

// Only sample a live scroll. A pending callback after page teardown must not reschedule itself.
export class ScrollFrames extends FrameCallback {
  private previous: number = 0;
  private intervals: number[] = [];
  private context?: UIContext;
  private pending: boolean = false;

  start(context: UIContext): void {
    if (this.context) return;
    this.context = context;
    this.previous = 0;
    if (!this.pending) {
      this.pending = true;
      context.postFrameCallback(this);
    }
  }

  onFrame(time: number): void {
    this.pending = false;
    if (!this.context) return;
    if (this.previous && time > this.previous) this.intervals.push(Math.round((time - this.previous) / 1000));
    this.previous = time;
    if (this.intervals.length === 60) this.flush();
    this.pending = true;
    this.context.postFrameCallback(this);
  }

  stop(): void {
    this.context = undefined;
    this.flush();
  }

  private flush(): void {
    if (!this.intervals.length) return;
    hilog.info(0, 'OHTrails', 'frameUs=%{public}s', this.intervals.join(','));
    this.intervals = [];
  }
}

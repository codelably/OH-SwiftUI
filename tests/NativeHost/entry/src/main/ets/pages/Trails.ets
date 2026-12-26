import type { TrailSession } from 'libquickstart.so';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { RowModel, ScrollFrames, Snapshot, Trail, TrailSource } from './TrailSource';

class Palette {
  canvas: string = '#F4F7F5';
  paper: string = '#FFFFFF';
  ink: string = '#153A38';
  muted: string = '#536965';
  tint: string = '#D5EFE5';
  accent: string = '#146452';
  danger: string = '#A33328';

  constructor(dark: boolean) {
    if (dark) {
      this.canvas = '#102321';
      this.paper = '#19332F';
      this.ink = '#F2FBF6';
      this.muted = '#B2CFC5';
      this.tint = '#284C43';
      this.accent = '#89E3C0';
      this.danger = '#FFAAA2';
    }
  }
}

@ReusableV2
@ComponentV2
struct TrailCell {
  @Require @Param model: RowModel;
  @Require @Param colors: Palette;
  @Event open: (id: number) => void = () => {};
  @Event save: (id: number) => void = () => {};

  build() {
    Row({ space: 10 }) {
      Row({ space: 14 }) {
        Text(this.model.trail.city).width(50).height(48).textAlign(TextAlign.Center).borderRadius(13)
          .fontSize(15).fontWeight(FontWeight.Medium).fontColor(this.colors.accent).backgroundColor(this.colors.tint)
        Column({ space: 4 }) {
          Text(this.model.trail.name).fontSize(17).fontWeight(FontWeight.Medium)
            .fontColor(this.colors.ink).maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
          Text($r('app.string.walk_summary', this.model.trail.id, this.model.trail.minutes))
            .fontSize(13).fontColor(this.colors.muted).maxLines(1)
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      }.id('trail-' + this.model.trail.id).height('100%').layoutWeight(1)
      .onClick(() => this.open(this.model.trail.id))
      Button(this.model.trail.saved ? $r('app.string.saved') : $r('app.string.save'))
        .id('save-' + this.model.trail.id).height(40).width(78).fontSize(14)
        .backgroundColor(this.model.trail.saved ? this.colors.tint : this.colors.canvas)
        .fontColor(this.model.trail.saved ? this.colors.accent : this.colors.muted)
        .onClick(() => this.save(this.model.trail.id))
    }.width('100%').height('100%').padding({ left: 14, right: 12 }).borderRadius(18)
    .backgroundColor(this.colors.paper)
  }
}

@ComponentV2
export struct Trails {
  @Require @Param session: TrailSession;
  @Require @Param paths: NavPathStack;
  @Event exitPage: () => void = () => {};
  @Local private snapshot: Snapshot = { rows: [], savedOnly: false, dark: false, rowHeight: 76 };
  @Local private colors: Palette = new Palette(false);
  @Local private compact: boolean = false;
  private source: TrailSource = new TrailSource();
  private frames: ScrollFrames = new ScrollFrames();
  private scroll: Scroller = new Scroller();
  private active: boolean = false;
  private stageWindow?: window.Window;
  private bars?: window.SystemBarProperties;

  aboutToAppear(): void {
    this.active = true;
    this.send('read');
    const context = this.getUIContext().getHostContext();
    if (context) {
      window.getLastWindow(context).then((win: window.Window) => {
        if (!this.active) return;
        this.bars = win.getWindowSystemBarProperties();
        this.stageWindow = win;
        if (this.snapshot.dark) this.updateBars(true);
      }).catch(() => hilog.warn(0, 'OHTrails', 'Window unavailable'));
    }
  }

  private updateBars(dark: boolean): void {
    if (!this.stageWindow || !this.bars) return;
    const style: window.SystemBarProperties = dark ?
      { statusBarContentColor: '#FFFFFF', navigationBarContentColor: '#FFFFFF' } : this.bars;
    this.stageWindow.setWindowSystemBarProperties(style)
      .catch(() => hilog.warn(0, 'OHTrails', 'System bar update failed'));
  }

  aboutToDisappear(): void {
    this.active = false;
    this.frames.stop();
    if (this.snapshot.dark) this.updateBars(false);
  }

  private send(action: string, id: number = 0): void {
    const next = JSON.parse(this.session.update(action, id)) as Snapshot;
    if (this.snapshot.dark !== next.dark) {
      this.colors = new Palette(next.dark);
      this.updateBars(next.dark);
    }
    const hadRows = this.snapshot.rows.length > 0;
    this.source.replace(next.rows);
    this.snapshot = next;
    if (hadRows && (action === 'filter' || action === 'add')) this.scroll.scrollEdge(Edge.Top);
  }

  private open(id: number): void {
    if (this.paths.size() !== 0) return;
    this.send('open', id);
    if (this.snapshot.detail?.id === id) {
      this.paths.pushPathByName('detail', id, true);
    }
  }

  private closeDetail(remove: boolean): void {
    if (!this.paths.size()) return;
    this.paths.pop(true);
    this.send(remove ? 'delete' : 'back');
  }

  @Builder
  detail(trail: Trail) {
    Column({ space: 18 }) {
      Button($r('app.string.back_to_list')).id('backToList')
        .backgroundColor(this.colors.tint).fontColor(this.colors.accent).onClick(() => this.closeDetail(false))
      Column({ space: 16 }) {
        Text(trail.city).fontSize(16).fontColor(this.colors.accent)
        Text(trail.name).fontSize(30).fontWeight(FontWeight.Bold).fontColor(this.colors.ink)
        Text($r('app.string.walk_summary', trail.id, trail.minutes)).id('detailSummary')
          .fontSize(15).fontColor(this.colors.muted)
        Text(trail.note).fontSize(18).lineHeight(30).fontColor(this.colors.ink)
      }.alignItems(HorizontalAlign.Start).width('100%').padding(24)
      .borderRadius(24).backgroundColor(this.colors.paper)
      Row({ space: 12 }) {
        Button(this.snapshot.detail?.saved ? $r('app.string.unsave') : $r('app.string.save')).id('detailSave')
          .layoutWeight(1).height(48).fontColor(this.colors.paper).backgroundColor(this.colors.accent)
          .onClick(() => this.send('save', trail.id))
        Button($r('app.string.delete_walk')).id('deleteTrail').layoutWeight(1).height(48)
          .fontColor(this.colors.danger).backgroundColor(this.colors.paper).onClick(() => this.closeDetail(true))
      }
    }.alignItems(HorizontalAlign.Start).width('100%').constraintSize({ maxWidth: 600 }).padding(20)
  }

  @Builder
  destination(name: string) {
    NavDestination() {
      Scroll() {
        if (this.snapshot.detail) {
          this.detail(this.snapshot.detail)
        }
      }.width('100%').height('100%').align(Alignment.Top)
    }.hideTitleBar(true).backgroundColor(this.colors.canvas)
    .onBackPressed(() => { this.closeDetail(false); return true; })
  }

  @Builder
  trailHeader() {
    Row({ space: 8 }) {
      Button($r('app.string.close_counter')).id('closeTrails').onClick(() => this.exitPage())
        .fontSize(14).backgroundColor(this.colors.paper).fontColor(this.colors.ink)
      Blank()
      Button(this.compact ? $r('app.string.wide') : $r('app.string.narrow')).id('resizeTrails')
        .fontSize(14).backgroundColor(this.colors.paper).fontColor(this.colors.ink)
        .onClick(() => { this.compact = !this.compact })
      Button(this.snapshot.dark ? $r('app.string.light_mode') : $r('app.string.dark_mode')).id('trailTheme')
        .fontSize(14).backgroundColor(this.colors.paper).fontColor(this.colors.ink)
        .onClick(() => this.send('theme'))
    }.width('100%')
    Row() {
      Text($r('app.string.trails')).fontSize(29).fontWeight(FontWeight.Bold).fontColor(this.colors.ink)
      Blank()
      Button($r('app.string.add_walk')).id('addTrail').fontSize(15).height(42)
        .backgroundColor(this.colors.accent).fontColor(this.colors.paper).onClick(() => this.send('add'))
    }.width('100%')
    Row({ space: 10 }) {
      Button($r('app.string.all_walks')).id('allTrails')
        .fontColor(this.colors.ink).backgroundColor(this.snapshot.savedOnly ? this.colors.paper : this.colors.tint)
        .onClick(() => { if (this.snapshot.savedOnly) this.send('filter') })
      Button($r('app.string.saved_walks')).id('savedTrails')
        .fontColor(this.colors.ink).backgroundColor(this.snapshot.savedOnly ? this.colors.tint : this.colors.paper)
        .onClick(() => { if (!this.snapshot.savedOnly) this.send('filter') })
      Blank()
      Text($r('app.string.walk_count', this.snapshot.rows.length)).id('trailCount')
        .fontSize(14).fontColor(this.colors.muted)
    }.width('100%')
  }

  build() {
    Navigation(this.paths) {
      Column({ space: 16 }) {
        this.trailHeader()
        if (!this.snapshot.rows.length) {
          Text($r('app.string.empty_walks')).id('emptyTrails').fontColor(this.colors.muted).layoutWeight(1)
        } else {
          List({ space: 8, scroller: this.scroll }) {
            LazyForEach(this.source, (model: RowModel) => {
              ListItem() {
                TrailCell({ model: model, colors: this.colors,
                  open: (id: number) => this.open(id), save: (id: number) => this.send('save', id) })
              }.height(this.snapshot.rowHeight)
            }, (model: RowModel) => model.trail.id.toString())
          }.id('trailList').width('100%').layoutWeight(1).cachedCount(10)
          .onScrollStart(() => this.frames.start(this.getUIContext()))
          .onScrollStop(() => this.frames.stop())
        }
      }.width('100%').constraintSize({ maxWidth: this.compact ? 380 : 600 })
      .animation({ duration: 220, curve: Curve.EaseOut }).height('100%').padding(16)
    }.hideTitleBar(true).mode(NavigationMode.Stack).navDestination(this.destination)
    .width('100%').height('100%').backgroundColor(this.colors.canvas)
  }
}

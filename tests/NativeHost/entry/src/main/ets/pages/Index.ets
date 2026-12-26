import { PRODUCT_NAME } from 'BuildProfile';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { NodeContent } from '@kit.ArkUI';
import type { SettingsSession, TrailSession } from 'libquickstart.so';
import { Trails } from './Trails';
import { Settings } from './Settings';

@Entry
@ComponentV2
struct Index {
  @Local private result: number | undefined = undefined;
  @Local private failed: boolean = false;
  @Local private showingCounter: boolean = false;
  @Local private compact: boolean = false;
  private readonly content: NodeContent = new NodeContent();
  @Local private reference: boolean = false;
  private mount?: (reference: boolean) => void;
  private unmount?: () => void;
  private createTrails?: () => TrailSession;
  @Local private trails?: TrailSession;
  private createSettings?: () => SettingsSession;
  private profile?: SettingsSession;
  @Local private showingSettings: boolean = false;
  private paths: NavPathStack = new NavPathStack();
  private readonly product: string = PRODUCT_NAME;
  private readonly isBaseline: boolean = this.product === 'baseline';
  private readonly isPrebuilt: boolean = this.product === 'prebuilt';
  private readonly isOpenSwiftUI: boolean = this.product === 'openswiftui';

  aboutToAppear(): void {
    this.calculate();
  }

  aboutToDisappear(): void {
    this.profile?.close();
    this.profile = undefined;
    this.showingSettings = false;
    this.closeTrails();
    this.closeCounter();
  }

  onBackPress(): boolean {
    if (this.showingSettings) {
      this.showingSettings = false;
      return true;
    }
    if (this.trails) {
      if (this.paths.size()) {
        this.paths.pop(true);
        this.trails.update('back', 0);
      } else {
        this.closeTrails();
      }
      return true;
    }
    if (!this.showingCounter) return false;
    this.closeCounter();
    return true;
  }

  private closeTrails(): void {
    this.trails?.close();
    this.trails = undefined;
  }

  private closeCounter(): void {
    if (this.showingCounter) {
      this.unmount?.();
      this.showingCounter = false;
      this.compact = false;
    }
  }

  private openCounter(reference: boolean = false): void {
    if (this.showingCounter || !this.mount) return;
    try {
      this.mount(reference);
      this.reference = reference;
      this.showingCounter = true;
    } catch (error) {
      this.failed = true;
      hilog.error(0, 'OHQuickStart', 'Counter failed: %{public}s', String(error));
    }
  }

  private async calculate(): Promise<void> {
    this.failed = false;
    try {
      if (this.isBaseline) {
        this.result = 40 + 2;
      } else {
        const swift = await import('libquickstart.so');
        this.result = swift.default.answer();
        this.mount = (reference: boolean) => swift.default.mountCounter(this.content, reference, this.getUIContext().vp2px(1));
        this.unmount = () => swift.default.unmountCounter(this.content);
        this.createTrails = swift.default.createTrails;
        this.createSettings = swift.default.createSettings;
      }
      hilog.info(0x0000, 'OHQuickStart', '%{public}s answer=%{public}d', PRODUCT_NAME, this.result);
    } catch (error) {
      this.result = undefined;
      this.failed = true;
      hilog.error(0x0000, 'OHQuickStart', 'Swift load failed: %{public}s', String(error));
    }
  }

  @Builder
  resultPanel() {
    Column({ space: 12 }) {
      Text($r('app.string.result')).fontSize(16).fontColor('#516660')
      if (this.result !== undefined) {
        Text(this.result.toString()).id('answer').fontSize(84).fontWeight(FontWeight.Bold).fontColor('#153A38')
      } else {
        Text(this.failed ? $r('app.string.load_failed') : $r('app.string.pending'))
          .fontColor(this.failed ? '#A33328' : '#516660').fontSize(18)
      }
      Text(this.isBaseline ? $r('app.string.baseline_hint') :
        (this.isPrebuilt ? $r('app.string.prebuilt_hint') : $r('app.string.source_hint')))
        .textAlign(TextAlign.Center).fontSize(15).lineHeight(24).fontColor('#516660')
    }
    .width('100%').padding(32).backgroundColor(Color.White).borderRadius(24)
    Button($r('app.string.retry')).width('100%').height(52).fontSize(17)
      .backgroundColor('#146452').onClick(() => this.calculate())
    if (!this.isBaseline && this.result !== undefined) {
      Button($r('app.string.open_counter')).id('openCounter').width('100%').height(52).fontSize(17)
        .backgroundColor('#D5EFE5').fontColor('#105042').onClick(() => this.openCounter())
      if (this.isOpenSwiftUI) {
        Button($r('app.string.open_settings')).id('openSettings').width('100%').height(52).fontSize(17)
          .backgroundColor('#255663').fontColor(Color.White).onClick(() => {
            this.profile = this.profile ?? this.createSettings?.();
            this.showingSettings = this.profile !== undefined;
          })
        Button($r('app.string.open_trails')).id('openTrails').width('100%').height(52).fontSize(17)
          .backgroundColor('#255663').fontColor(Color.White).onClick(() => { this.trails = this.createTrails?.() })
        Button($r('app.string.open_reference')).id('openReference').width('100%').height(48).fontSize(16)
          .backgroundColor('#E8F5F2').fontColor('#105042').onClick(() => this.openCounter(true))
      }
      if (this.failed) {
        Text($r('app.string.counter_failed')).fontColor('#A33328')
      }
    }
  }

  @Builder
  home() {
    Scroll() {
      Column({ space: 20 }) {
        Row({ space: 12 }) {
          Image($r('app.media.app_icon')).width(44).height(44).accessibilityLevel('no')
          Text($r('app.string.app_name')).fontSize(22).fontWeight(FontWeight.Bold).fontColor('#153A38')
          Blank()
          Text(this.isOpenSwiftUI ? $r('app.string.open_swiftui') : this.isBaseline ? $r('app.string.baseline') :
            (this.isPrebuilt ? $r('app.string.prebuilt') : $r('app.string.source')))
            .fontSize(13).fontColor('#156651')
        }.width('100%')
        if (this.showingCounter) {
          Text(this.reference ? $r('app.string.reference_hint') :
            (this.isOpenSwiftUI ? $r('app.string.state_hint') : $r('app.string.counter_hint'))).fontSize(15).fontColor('#516660')
          Column() {
            ContentSlot(this.content)
          }.width(this.compact ? '80%' : '100%')
          Row({ space: 12 }) {
            Button(this.compact ? $r('app.string.expand_counter') : $r('app.string.shrink_counter'))
              .id('resizeCounter').layoutWeight(1).height(48)
              .backgroundColor('#D5EFE5').fontColor('#105042').onClick(() => { this.compact = !this.compact })
            Button($r('app.string.close_counter')).id('closeCounter').layoutWeight(1).height(48)
              .backgroundColor('#D5EFE5').fontColor('#105042').onClick(() => this.closeCounter())
          }.width('100%')
        } else {
          this.resultPanel()
        }
      }
      .width('100%').constraintSize({ maxWidth: 520 }).padding(24)
    }
    .width('100%').height('100%').backgroundColor($r('app.color.canvas'))
  }

  build() {
    if (this.showingSettings && this.profile) {
      Settings({ session: this.profile, exitPage: () => { this.showingSettings = false } })
    } else if (this.trails) {
      Trails({ session: this.trails, paths: this.paths, exitPage: () => this.closeTrails() })
    } else {
      this.home()
    }
  }
}

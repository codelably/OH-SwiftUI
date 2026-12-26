import { hilog } from '@kit.PerformanceAnalysisKit';
import { resourceManager } from '@kit.LocalizationKit';
import type { SettingsSession } from 'libquickstart.so';
import { LengthMetrics } from '@kit.ArkUI';
import { SettingsInput } from './SettingsInput';

interface Profile {
  name: string;
  city: string;
  largeText: boolean;
}

export interface SettingsSnapshot {
  draft: Profile;
  preview: string;
  nameLength: number;
  cityLength: number;
  valid: boolean;
  dirty: boolean;
}

@ComponentV2
export struct Settings {
  @Require @Param session: SettingsSession;
  @Event exitPage: () => void = () => {};
  @Local private model: SettingsSnapshot = {
    draft: { name: '', city: '', largeText: false }, preview: '',
    nameLength: 0, cityLength: 0, valid: false, dirty: false
  };
  @Local private strings?: resourceManager.ResourceManager;
  @Local private english: boolean = false;
  private input: SettingsInput = new SettingsInput();
  @Local private composing: boolean = false;
  @Local private saved: boolean = false;

  aboutToAppear(): void {
    this.strings = this.getUIContext().getHostContext()?.resourceManager;
    this.english = this.strings?.getConfigurationSync().locale.startsWith('en') ?? false;
    this.update('begin');
  }

  private message(key: Resource): string {
    try {
      return this.strings?.getStringSync(key.id) ?? '';
    } catch {
      hilog.warn(0, 'OHSettings', 'Missing localized resource %{public}d', key.id);
      return '';
    }
  }

  private switchLanguage(): void {
    const manager = this.getUIContext().getHostContext()?.resourceManager;
    if (!manager) return;
    const configuration = manager.getConfigurationSync();
    configuration.locale = this.english ? 'zh-CN' : 'en-US';
    this.strings = manager.getOverrideResourceManager(configuration);
    this.english = !this.english;
  }

  private update(action: string, value: string = ''): void {
    this.model = JSON.parse(this.session.update(action, value)) as SettingsSnapshot;
    this.saved = action === 'save' && this.model.valid && !this.model.dirty;
  }

  private syncComposition(): void {
    if (this.composing !== this.input.composing) {
      this.composing = this.input.composing;
      hilog.info(0, 'OHSettings', this.composing ? 'composition began' : 'composition ended');
    }
  }

  private edit(field: string, value: string, preview?: PreviewText): void {
    const current = field === 'name' ? this.model.draft.name : this.model.draft.city;
    const commit = this.input.shouldCommit(field, current, value, preview?.value ?? '');
    this.syncComposition();
    if (commit) this.update(field, value);
  }

  private accessibilityFocus(field: string, focused: boolean): void {
    if (focused) hilog.info(0, 'OHSettings', 'accessibility focus=%{public}s', field);
  }

  private scaledFont(fp: number): number {
    return this.model.draft.largeText ? Math.round(fp * 1.3) : fp;
  }

  private statusText(): string {
    if (this.composing) return this.message($r('app.string.settings_editing'));
    if (this.model.nameLength > 24 || this.model.cityLength > 24) return this.message($r('app.string.settings_limit'));
    if (this.model.dirty && !this.model.valid) return this.message($r('app.string.settings_required'));
    if (this.saved) return this.message($r('app.string.settings_saved'));
    if (this.model.dirty) return this.message($r('app.string.settings_draft'));
    return this.message($r('app.string.settings_rules'));
  }

  @Builder
  field(key: string, title: Resource, placeholder: Resource, order: number) {
    Column({ space: 7 }) {
      Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.SpaceBetween, space: { main: LengthMetrics.vp(8) } }) {
        Text(this.message(title)).fontSize(this.scaledFont(15)).fontWeight(FontWeight.Medium).fontColor('#153A38')
          .accessibilityLevel('no')
        Text((key === 'name' ? this.model.nameLength : this.model.cityLength) + ' / 24')
          .id(key + 'Length').fontSize(this.scaledFont(13)).fontColor('#536965')
      }.width('100%')
      TextInput({ text: key === 'name' ? this.model.draft.name : this.model.draft.city,
        placeholder: this.message(placeholder) })
        .id('settings-' + key).width('100%').constraintSize({ minHeight: 52 })
        .fontSize(this.scaledFont(17)).fontColor('#153A38').placeholderColor('#536965')
        .borderRadius(14).backgroundColor('#EFF5F2').caretColor('#146452')
        .tabIndex(order).accessibilityText(this.message(title))
        .accessibilityDescription(this.message($r('app.string.settings_rules')))
        .enterKeyType(key === 'name' ? EnterKeyType.Next : EnterKeyType.Done)
        .enablePreviewText(true)
        .onChange((value: string, preview?: PreviewText) => this.edit(key, value, preview))
        .onTextSelectionChange((start: number, end: number) => {
          if (end > start) hilog.info(0, 'OHSettings', 'selection active');
        })
        .onFocus(() => hilog.info(0, 'OHSettings', 'focus=%{public}s', key))
        .onBlur(() => {
          this.input.blur(key);
          this.syncComposition();
        })
        .onAccessibilityFocus((focused: boolean) => this.accessibilityFocus(key, focused))
        .onPaste(() => hilog.info(0, 'OHSettings', 'paste'))
        .onSubmit(() => {
          if (key === 'name') this.getUIContext().getFocusController().requestFocus('settings-city');
        })
    }.width('100%')
  }

  build() {
    Scroll() {
      Column({ space: 18 }) {
        Row() {
          Button(this.message($r('app.string.settings_done'))).id('closeSettings').tabIndex(7)
            .fontColor('#105042').fontSize(this.scaledFont(15)).backgroundColor(Color.White).onClick(() => this.exitPage())
          Blank()
          Button(this.message($r('app.string.settings_language'))).id('settingsLanguage').tabIndex(6)
            .fontColor('#105042').fontSize(this.scaledFont(15)).backgroundColor(Color.White).onClick(() => this.switchLanguage())
        }.width('100%')
        Text(this.message($r('app.string.settings_title'))).id('settingsTitle')
          .fontColor('#153A38').fontSize(this.scaledFont(30)).fontWeight(FontWeight.Bold)
        Column({ space: 18 }) {
          this.field('name', $r('app.string.settings_name'), $r('app.string.settings_name_hint'), 1)
          this.field('city', $r('app.string.settings_city'), $r('app.string.settings_city_hint'), 2)
          Row({ space: 12 }) {
            Text(this.message($r('app.string.settings_large'))).id('largeLabel')
              .fontColor('#153A38').fontSize(this.scaledFont(16)).layoutWeight(1).accessibilityLevel('no')
            Toggle({ type: ToggleType.Switch, isOn: this.model.draft.largeText }).id('largeText').tabIndex(3)
              .selectedColor('#146452').accessibilityText(this.message($r('app.string.settings_large')))
              .accessibilityChecked(this.model.draft.largeText)
              .onAccessibilityFocus((focused: boolean) => this.accessibilityFocus('largeText', focused))
              .onChange((on: boolean) => this.update('largeText', on ? '1' : '0'))
          }.width('100%')
        }.padding(20).width('100%').borderRadius(22).backgroundColor(Color.White)
        Column({ space: 8 }) {
          Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.SpaceBetween,
            space: { main: LengthMetrics.vp(10), cross: LengthMetrics.vp(4) } }) {
            Text(this.message($r('app.string.settings_preview'))).id('previewLabel')
              .fontColor('#A9E2CC').fontSize(this.scaledFont(14))
            Text(this.message($r('app.string.settings_swift'))).id('previewSource')
              .fontColor('#A9E2CC').fontSize(this.scaledFont(13))
          }.width('100%')
          Text(this.model.preview || this.message($r('app.string.settings_empty'))).id('profilePreview')
            .fontColor(Color.White).fontSize(this.scaledFont(20)).fontWeight(FontWeight.Medium)
            .maxLines(2).textOverflow({ overflow: TextOverflow.Ellipsis })
        }.padding(20).width('100%').alignItems(HorizontalAlign.Start).borderRadius(20).backgroundColor('#174941')
        Text(this.statusText()).id('settingsStatus').fontSize(this.scaledFont(14))
          .fontColor(this.model.dirty && !this.model.valid ? '#A33328' : '#445E55')
        Row({ space: 12 }) {
          Button(this.message($r('app.string.settings_cancel'))).id('revertSettings').layoutWeight(1)
            .tabIndex(5).constraintSize({ minHeight: 50 }).fontSize(this.scaledFont(16)).fontColor('#105042')
            .backgroundColor('#D5EFE5').enabled(this.model.dirty && !this.composing)
            .onClick(() => this.update('cancel'))
          Button(this.message($r('app.string.settings_save'))).id('saveSettings').layoutWeight(1)
            .tabIndex(4).constraintSize({ minHeight: 50 }).fontSize(this.scaledFont(16)).fontColor(Color.White)
            .backgroundColor('#146452').enabled(this.model.valid && this.model.dirty && !this.composing)
            .onAccessibilityFocus((focused: boolean) => this.accessibilityFocus('save', focused))
            .onClick(() => this.update('save'))
        }.width('100%')
      }.alignItems(HorizontalAlign.Start).width('100%').constraintSize({ maxWidth: 540 }).padding(20)
    }.width('100%').height('100%').backgroundColor($r('app.color.canvas'))
  }
}

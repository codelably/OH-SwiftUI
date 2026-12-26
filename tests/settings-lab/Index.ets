import type { SettingsSession } from 'libquickstart.so';
import { Settings, SettingsSnapshot } from './Settings';

// x86_64 test double for the UI contract only. Unicode validation belongs to the ARM64 Swift probe.
class Fixture implements SettingsSession {
  private name: string = '';
  private city: string = '';
  private largeText: boolean = false;
  private saved: string = '';
  private savedCity: string = '';
  private savedLarge: boolean = false;

  update(action: string, value: string): string {
    if (action === 'begin' || action === 'cancel') {
      this.name = this.saved;
      this.city = this.savedCity;
      this.largeText = this.savedLarge;
    }
    if (action === 'name') this.name = value;
    if (action === 'city') this.city = value;
    if (action === 'largeText') this.largeText = value === '1';
    const valid = this.name.trim().length > 0 && this.name.length <= 24 && this.city.length <= 24;
    if (action === 'save' && valid) {
      this.saved = this.name;
      this.savedCity = this.city;
      this.savedLarge = this.largeText;
    }
    const snapshot: SettingsSnapshot = {
      draft: { name: this.name, city: this.city, largeText: this.largeText },
      preview: [this.name, this.city].filter((s: string) => s.trim().length > 0).join(' · '),
      nameLength: this.name.length, cityLength: this.city.length, valid: valid,
      dirty: this.name !== this.saved || this.city !== this.savedCity || this.largeText !== this.savedLarge
    };
    return JSON.stringify(snapshot);
  }
  close(): void {}
}

@Entry
@ComponentV2
struct Index {
  private fixture: Fixture = new Fixture();
  @Local private opened: boolean = true;

  onBackPress(): boolean {
    if (!this.opened) return false;
    this.opened = false;
    return true;
  }

  build() {
    if (this.opened) {
      Settings({ session: this.fixture, exitPage: () => { this.opened = false } })
    } else {
      Column({ space: 16 }) {
        Text('Settings Lab · ArkUI / x86_64')
        Button($r('app.string.open_settings')).id('openSettings').onClick(() => { this.opened = true })
      }.width('100%').height('100%').justifyContent(FlexAlign.Center)
    }
  }
}

import { InputMethodExtensionAbility, inputMethodEngine } from '@kit.IMEKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { BusinessError } from '@kit.BasicServicesKit';

// Disposable simulator test. No keyboard listeners, editor text reads, network or storage.
export default class PreviewInput extends InputMethodExtensionAbility {
  private generation: number = 0;
  private stop = (): void => { this.generation++; };

  onCreate(): void {
    const ime = inputMethodEngine.getInputMethodAbility();
    ime.on('inputStop', this.stop);
    ime.on('inputStart', (_: inputMethodEngine.KeyboardController, client: inputMethodEngine.InputClient) => {
      const generation = ++this.generation;
      this.play(client, generation).catch((error: BusinessError) => {
        hilog.error(0, 'LabPreview', 'Probe failed %{public}d', error.code);
      });
    });
  }

  onDestroy(): void {
    this.generation++;
    const ime = inputMethodEngine.getInputMethodAbility();
    ime.off('inputStart');
    ime.off('inputStop', this.stop);
  }

  private allowed(client: inputMethodEngine.InputClient, generation: number): boolean {
    if (generation !== this.generation) return false;
    const attrs = client.getEditorAttributeSync();
    return attrs.bundleName === 'com.codelably.ohswiftui.settingslab' && attrs.isTextPreviewSupported;
  }

  private wait(ms: number): Promise<void> {
    return new Promise<void>((resolve) => { setTimeout(() => resolve(), ms); });
  }

  private async play(client: inputMethodEngine.InputClient, generation: number): Promise<void> {
    const range: inputMethodEngine.Range = { start: -1, end: -1 };
    await this.wait(650);
    if (!this.allowed(client, generation)) {
      hilog.info(0, 'LabPreview', 'Skipped unsupported or unrelated editor');
      return;
    }
    await client.setPreviewText('ni', range);
    hilog.info(0, 'LabPreview', 'Preview started');
    await this.wait(4200);
    if (!this.allowed(client, generation)) return;
    await client.setPreviewText('', range);
    if (!this.allowed(client, generation)) return;
    await client.finishTextPreview();
    hilog.info(0, 'LabPreview', 'Preview cancelled');
    await this.wait(3600);
    if (!this.allowed(client, generation)) return;
    await client.setPreviewText('hao', range);
    await this.wait(4000);
    if (!this.allowed(client, generation)) return;
    await client.insertText('好');
    hilog.info(0, 'LabPreview', 'Candidate committed');
  }
}

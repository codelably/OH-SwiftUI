import { UIAbility } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';

export default class EntryAbility extends UIAbility {
  onWindowStageCreate(stage: window.WindowStage): void {
    try {
      stage.loadContent('pages/Index', (error) => {
        if (error.code) {
          hilog.error(0x0000, 'OHQuickStart', 'Page load failed: %{public}s', error.message);
        }
      });
    } catch (error) {
      hilog.error(0x0000, 'OHQuickStart', 'Window unavailable: %{public}s', String(error));
    }
  }
}

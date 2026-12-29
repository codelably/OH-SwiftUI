import { NodeContent } from '@kit.ArkUI';
import swift from 'liboh_swift_ui.so';

@ComponentV2
export struct SwiftNode {
  @Param name: string = 'Index';
  @Local private error: string = '';
  private readonly content: NodeContent = new NodeContent();
  private mounted: boolean = false;

  aboutToAppear(): void {
    this.attach();
  }

  @Monitor('name')
  private changeView(): void {
    this.detach();
    this.attach();
  }

  private attach(): void {
    if (this.mounted) return;
    try {
      swift.mount(this.content, true, this.getUIContext().vp2px(1), this.name);
      this.mounted = true;
      this.error = '';
    } catch (error) {
      const detail = (error as Error).message;
      this.error = 'SwiftNode ' + this.name + ' 加载失败，' +
        (detail?.includes('ABI mismatch') ? detail : '请检查视图名称和 Swift 构建日志');
    }
  }

  aboutToDisappear(): void {
    this.detach();
  }

  private detach(): void {
    if (this.mounted) swift.unmount(this.content);
    this.mounted = false;
  }

  build() {
    Stack() {
      ContentSlot(this.content)
      if (this.error) {
        Text(this.error)
      }
    }.width('100%').height('100%')
  }
}

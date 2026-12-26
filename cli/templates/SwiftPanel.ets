import { NodeContent } from '@kit.ArkUI';
import swift from 'liboh_swift_ui.so';

@ComponentV2
export struct SwiftPanel {
  private readonly content: NodeContent = new NodeContent();
  private mounted: boolean = false;

  aboutToAppear(): void {
    swift.mount(this.content, false, this.getUIContext().vp2px(1));
    this.mounted = true;
  }

  aboutToDisappear(): void {
    if (this.mounted) swift.unmount(this.content);
    this.mounted = false;
  }

  build() {
    Column({ space: 16 }) {
      Text('Hello, Swift').fontSize(28).fontWeight(FontWeight.Bold).fontColor('#153A38')
      Text(swift.answer().toString()).id('swiftAnswer').fontSize(64).fontWeight(FontWeight.Bold).fontColor('#146452')
      ContentSlot(this.content)
    }.width('100%').constraintSize({ maxWidth: 520 }).padding(20)
  }
}

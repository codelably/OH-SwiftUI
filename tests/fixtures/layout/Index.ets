import { ProfileDemo } from './ProfileDemo';
import { SwiftNode } from '@codelably/oh-swift-ui';

@Entry
@ComponentV2
struct Index {
  @Local wide: boolean = false;

  @Local interop: boolean = false;
  @Local shop: boolean = false;

  build() {
    Column({ space: 12 }) {
      Row({ space: 12 }) {
        Button(this.wide ? '240 vp' : '360 vp')
          .onClick(() => { this.wide = !this.wide; })
        Button(this.shop ? 'Layout' : 'Shop')
          .onClick(() => { this.shop = !this.shop; })
        Button('Interop').onClick(() => { this.interop = !this.interop; })
      }
      if (this.interop) {
        ProfileDemo()
      } else {
        SwiftNode({ name: this.shop ? 'Shop' : 'LayoutLab' })
          .width(this.wide ? 360 : 240)
          .height(this.shop ? 320 : 196)
      }
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
  }
}

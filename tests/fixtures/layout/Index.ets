import { SwiftNode } from '@codelably/oh-swift-ui';

@Entry
@ComponentV2
struct Index {
  @Local wide: boolean = false;

  build() {
    Column({ space: 12 }) {
      Button(this.wide ? '240 vp' : '360 vp')
        .onClick(() => { this.wide = !this.wide; })
      SwiftNode({ name: 'LayoutLab' })
        .width(this.wide ? 360 : 240)
        .height(196)
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
  }
}

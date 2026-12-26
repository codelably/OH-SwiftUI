import { SwiftPanel } from './SwiftPanel';

@Entry
@ComponentV2
struct Index {
  build() {
    Scroll() {
      SwiftPanel()
    }.width('100%').height('100%').backgroundColor($r('app.color.canvas'))
  }
}

import { SwiftNode } from '@codelably/oh-swift-ui';

@Entry
@ComponentV2
struct Index {
  build() {
    Column({ space: 16 }) {
      Text('OH-SwiftUI').fontSize(26).fontWeight(FontWeight.Bold)
      SwiftNode().width('100%').height(88)
      Text('点按上方文字，或分别试试下面的计数器').fontSize(14)
      SwiftNode({ name: 'CounterView' }).width('100%').height(80)
      SwiftNode({ name: 'CounterView' }).width('100%').height(80)
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
  }
}

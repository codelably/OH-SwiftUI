import { SwiftNode } from '@codelably/oh-swift-ui';

@Entry
@ComponentV2
struct Index {
  build() {
    Column({ space: 12 }) {
      SwiftNode().width('100%').height(100)
      SwiftNode({ name: 'CountView' }).width('100%').height(100)
      SwiftNode({ name: 'CountView' }).width('100%').height(100)
    }.width('100%').height('100%').justifyContent(FlexAlign.Center)
  }
}

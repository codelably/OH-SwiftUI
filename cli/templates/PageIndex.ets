import { SwiftNode } from './SwiftNode';

@Entry
@ComponentV2
struct Index {
  build() {
    Stack() {
      SwiftNode()
    }.width('100%').height('100%')
  }
}

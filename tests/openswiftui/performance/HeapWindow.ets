// Appended to the shared imports and ArkLayout by instrument.cjs.
@Entry
@ComponentV2
struct Index {
  @Local visible: boolean = false;
  private scenario: number = 0;
  private timer: number = -1;
  private mounted: number = 0;
  private released: number = 0;

  aboutToDisappear(): void {
    clearTimeout(this.timer);
  }

  private run(kind: number): void {
    if (this.timer !== -1) return;
    this.scenario = kind;
    this.toggle(0);
  }

  private toggle(index: number): void {
    if (index % 200 === 0) {
      console.info('HeapWindow stage=' + index / 2 + ' kind=' + this.scenario +
        ' mounted=' + this.mounted + ' released=' + this.released);
      if (index === 1000) return;
    }
    this.timer = setTimeout(() => {
      this.visible = !this.visible;
      this.timer = setTimeout(() => { this.toggle(index + 1); }, 60);
    }, index % 200 === 0 ? 2400 : 0);
  }

  build() {
    Column({ space: 12 }) {
      Row() {
        Button('Swift').width(80).onClick(() => { this.run(0); })
        Button('Ark').width(80).onClick(() => { this.run(1); })
        Button('Surface').width(80).onClick(() => { this.run(2); })
      }.height(40)
      Stack() {
        if (this.visible) {
          Stack() {
            if (this.scenario === 0) {
              SwiftNode({ name: 'LayoutLab' })
            } else if (this.scenario === 1) {
              ArkLayout()
            } else {
              XComponent({ id: 'heapSurface', type: XComponentType.SURFACE })
            }
          }.width(240).height(196)
          .onAppear(() => { this.mounted++; })
          .onDisAppear(() => { this.released++; })
        }
      }.width(240).height(196)
    }.width('100%').height('100%').justifyContent(FlexAlign.Center)
  }
}

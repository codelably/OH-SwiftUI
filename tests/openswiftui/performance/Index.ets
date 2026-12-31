import { SwiftNode } from '@codelably/oh-swift-ui';
import { systemDateTime } from '@kit.BasicServicesKit';
import { FrameCallback } from '@kit.ArkUI';
// EVENT_IMPORT

function now(): number {
  return systemDateTime.getUptime(systemDateTime.TimeType.ACTIVE, true);
}

class FrameSample extends FrameCallback {
  start: number = 0;
  sequence: number = 0;

  onFrame(frameTimeInNano: number): void {
    const elapsed = now() - this.start;
    console.info('LabFrame seq=' + this.sequence + ' nextNs=' + elapsed + ' vsync=' + frameTimeInNano);
  }
}

@ComponentV2
struct ArkLayout {
  @Local count: number = 0;
  private sample: FrameSample = new FrameSample();

  build() {
    Column({ space: 12 }) {
      Row() {
        Text('Count ' + this.count).width(116).height(48).textAlign(TextAlign.Center)
        Blank().layoutWeight(1)
        Stack() {
          Button('Under').width(88).height(48).onClick(() => { this.count = -1; })
          Button('Add').width(64).height(40).onClick((event: ClickEvent) => {
            this.sample.start = now();
            this.count++;
            this.sample.sequence = this.count;
            this.getUIContext().postFrameCallback(this.sample);
            console.info('LabAdd seq=' + this.count + ' input=' + event.timestamp + ' start=' + this.sample.start);
          })
        }
      }.width('100%')
      Button('Async').width(120).height(44)
        .onClick(() => { setTimeout(() => { this.count += 2; }, 0); })
      Text('Long title with spaces for wrapping on a small screen').maxLines(2).height(56)
    }.padding(12).width(240).height(196)
  }
}

@Entry
@ComponentV2
struct Index {
  @Local mode: number = 0;
  private timer: number = -1;

  aboutToDisappear(): void {
    clearInterval(this.timer);
  }

  private cycle(): void {
    if (this.timer !== -1) return;
    this.mode = 2;
    let remaining = 100;
    this.timer = setInterval(() => {
      this.mode = remaining % 2 === 0 ? 0 : 2;
      if (--remaining === 0) {
        clearInterval(this.timer);
        this.timer = -1;
        console.info('LabCycles done');
      }
    }, 200);
  }

  build() {
    Column({ space: 12 }) {
      Row() {
        Button('Swift').width(80).onClick(() => { this.mode = 0; })
        Button('Ark').width(80).onClick(() => { this.mode = 1; })
        Button('Clear').width(80).onClick(() => { this.mode = 2; })
        Button('Cycle').width(80).onClick(() => { this.cycle(); })
        Button('Event').width(80).onClick(() => { this.mode = 3; })
      }.height(40)
      Stack() {
        if (this.mode === 0) {
          SwiftNode({ name: 'LayoutLab' }).width(240).height(196)
        } else if (this.mode === 1) {
          ArkLayout()
        } else if (this.mode === 3) {
          Text("No probe") // EVENT_VIEW
        }
      }.width(240).height(196)
    }.width('100%').height('100%').justifyContent(FlexAlign.Center)
  }
}

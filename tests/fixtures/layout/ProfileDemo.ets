import { SwiftNode, SwiftNodeData, SwiftNodeError, SwiftNodeEvent } from '@codelably/oh-swift-ui';

@ComponentV2
export struct ProfileDemo {
  @Local first: SwiftNodeData = { user: 'Ann' };
  @Local dark: boolean = false;
  @Local result: string = 'Edit then Submit';
  @Local revision: number = 0;
  @Local show: boolean = true;

  private receive(side: string, event: SwiftNodeEvent): void {
    this.result = side + ' ' + event.instanceId + ' ' + event.name + ' ' + JSON.stringify(event.data);
    console.info('ProfileDemo ' + this.result);
    if (side === 'A' && event.name === 'submit') {
      this.first = { user: 'Saved', locked: true };
    }
  }

  private fail(issue: SwiftNodeError): void {
    this.result = issue.code + ' ' + issue.path + ' ' + issue.message;
    console.info('ProfileDemo ' + this.result);
  }

  build() {
    Column({ space: 8 }) {
      Text(this.result).height(36)
      Row({ space: 8 }) {
        Button('Update').onClick(() => {
          this.revision++;
          this.first = { user: 'Ann' + this.revision, locked: false };
        })
        Button('Theme').onClick(() => { this.dark = !this.dark; })
        Button('Error').onClick(() => { this.first = { score: Number.NaN }; })
        Button('Switch').onClick(() => { this.show = !this.show; })
      }
      Row({ space: 12 }) {
        SwiftNode({
          name: this.show ? 'Profile' : 'Index', input: this.first,
          darkMode: this.dark, fontScale: this.dark ? 1.5 : 1,
          onEvent: (event: SwiftNodeEvent) => this.receive('A', event),
          onError: (issue: SwiftNodeError) => this.fail(issue)
        }).width(300).height(190)
        SwiftNode({
          name: 'Profile', input: { user: 'Ben' },
          onEvent: (event: SwiftNodeEvent) => this.receive('B', event),
          onError: (issue: SwiftNodeError) => this.fail(issue)
        }).width(300).height(190)
      }
    }
  }
}

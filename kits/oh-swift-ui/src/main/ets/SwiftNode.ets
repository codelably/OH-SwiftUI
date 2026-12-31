import { NodeContent } from '@kit.ArkUI';
import swift from 'liboh_swift_ui.so';

export type SwiftNodeData = Record<string, string | number | boolean | null>;

export interface SwiftNodeEvent {
  instanceId: string;
  name: string;
  data: SwiftNodeData;
}

export interface SwiftNodeError {
  instanceId: string;
  code: string;
  path: string;
  message: string;
}

interface Message extends SwiftNodeEvent {
  path: string;
  message: string;
}

@ComponentV2
export struct SwiftNode {
  @Param name: string = 'Index';
  @Param input: SwiftNodeData = {};
  @Param darkMode: boolean = false;
  @Param fontScale: number = 1;
  @Event onEvent: (event: SwiftNodeEvent) => void = () => {};
  @Event onError: (issue: SwiftNodeError) => void = () => {};
  @Local private error: string = '';
  private readonly content: NodeContent = new NodeContent();
  private instanceId: string = '';
  private currentName: string = '';
  private active: boolean = false;

  aboutToAppear(): void {
    this.active = true;
    this.sync();
  }

  private fail(code: string, path: string, message: string): void {
    if (!this.instanceId) this.error = 'SwiftNode ' + this.name + ' ' + path + ' ' + message;
    this.onError({ instanceId: this.instanceId, code, path, message });
  }

  private receive(json: string): void {
    const event = JSON.parse(json) as Message;
    if (!this.active || !this.instanceId || event.instanceId !== this.instanceId) return;
    if (event.name.length === 0) {
      this.fail('SWIFT', event.path, event.message);
    } else {
      this.onEvent(event);
    }
  }

  @Monitor('name', 'input', 'darkMode', 'fontScale')
  private sync(): void {
    if (!this.active) return;
    if (this.currentName !== this.name) this.detach();
    if (!Number.isFinite(this.fontScale) || this.fontScale <= 0) {
      this.fail('INPUT', 'fontScale', '需要正的有限数值');
      return;
    }
    if (!this.input || typeof this.input !== 'object' || Array.isArray(this.input)) {
      this.fail('INPUT', 'input', '需要键值对象');
      return;
    }
    for (const key of Object.keys(this.input)) {
      const value = this.input[key];
      if (value !== null && typeof value !== 'string' && typeof value !== 'boolean' &&
        !(typeof value === 'number' && Number.isFinite(value))) {
        this.fail('INPUT', 'input.' + key, '仅支持字符串、有限数值、布尔值或 null');
        return;
      }
    }
    try {
      const json = JSON.stringify(this.input);
      if (this.instanceId) {
        swift.update(this.content, json, this.darkMode, this.fontScale);
      } else {
        this.instanceId = swift.mount(this.content, true, this.getUIContext().vp2px(1), this.name,
          json, this.darkMode, this.fontScale, (message: string) => this.receive(message));
        this.currentName = this.name;
      }
      this.error = '';
    } catch (error) {
      const detail = (error as Error).message;
      if (this.instanceId) {
        this.fail('INPUT', 'input', detail);
      } else {
        this.fail('MOUNT', 'name', detail?.includes('ABI mismatch') ? detail : '加载失败，请检查视图名称和 Swift 构建日志');
      }
    }
  }

  aboutToDisappear(): void {
    this.active = false;
    this.detach();
  }

  private detach(): void {
    if (!this.instanceId) return;
    this.instanceId = '';
    this.currentName = '';
    swift.unmount(this.content);
  }

  build() {
    Stack() {
      ContentSlot(this.content)
      if (this.error) {
        Text(this.error)
      }
    }.width('100%').height('100%')
  }
}

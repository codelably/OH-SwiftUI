import { NodeContent } from '@kit.ArkUI';

interface SwiftHost {
  mount(content: NodeContent, reference: boolean, density: number, name: string): void;
  unmount(content: NodeContent): void;
}
declare const swift: SwiftHost;
export default swift;

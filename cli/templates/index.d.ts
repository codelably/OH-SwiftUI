import { NodeContent } from '@kit.ArkUI';

interface SwiftHost {
  answer(): number;
  mount(content: NodeContent, reference: boolean, density: number): void;
  unmount(content: NodeContent): void;
}
declare const swift: SwiftHost;
export default swift;

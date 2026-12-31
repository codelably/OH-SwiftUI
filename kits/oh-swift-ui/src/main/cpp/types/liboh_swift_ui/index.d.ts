import { NodeContent } from '@kit.ArkUI';

interface SwiftHost {
  mount(content: NodeContent, reference: boolean, density: number, name: string, input: string,
    dark: boolean, scale: number, receive: (message: string) => void): string;
  update(content: NodeContent, input: string, dark: boolean, scale: number): void;
  unmount(content: NodeContent): void;
}
declare const swift: SwiftHost;
export default swift;

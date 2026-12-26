import { NodeContent } from '@kit.ArkUI';

export interface TrailSession {
  update(action: string, id: number): string;
  close(): void;
}

export interface SettingsSession {
  update(action: string, value: string): string;
  close(): void;
}

interface QuickStart {
  createSettings?(): SettingsSession;
  createTrails?(): TrailSession;
  answer(): number;
  mountCounter(content: NodeContent, reference?: boolean, density?: number): void;
  unmountCounter(content: NodeContent): void;
}

declare const quickstart: QuickStart;
export default quickstart;

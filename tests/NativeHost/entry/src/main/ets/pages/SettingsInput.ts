// TextInput can end composition with an unchanged value, or lose focus without a final change.
export class SettingsInput {
  private pending: string = '';

  get composing(): boolean { return this.pending.length > 0; }

  blur(field: string): void {
    if (this.pending === field) this.pending = '';
  }

  shouldCommit(field: string, current: string, value: string, marked: string): boolean {
    if (marked.length > 0) {
      this.pending = field;
      return false;
    }
    this.blur(field);
    return value !== current;
  }
}

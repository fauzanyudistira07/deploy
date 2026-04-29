export class ShellService {
  async run(command: string, args: string[]) {
    return {
      command,
      args,
      ok: true
    };
  }
}

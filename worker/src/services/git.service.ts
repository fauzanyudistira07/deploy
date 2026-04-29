import { ShellService } from "./shell.service";

export class GitService {
  constructor(private readonly shell = new ShellService()) {}

  clone(repoUrl: string, branch: string) {
    return this.shell.run("git", ["clone", "--branch", branch, repoUrl]);
  }
}
